# Refresh Rotation Grace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a client that never received the answer to `POST /modules/auth/auth/refresh` can present the same refresh
token again for 60 s and gets the pair that was already issued, instead of being signed out. A rotated refresh token
presented after those 60 s, or after the session was revoked or moved on, is still rejected (#1839, follow-up of
#1831 / PR #1835, DiffNode thread `discussion_r4817779822`).

**Architecture:** a rotation no longer deletes the presented refresh token. It creates the new pair first, then claims
the old row with one conditional `UPDATE … WHERE revoked = false` that sets `revoked`, `rotatedAt` and `successorId`,
and revokes the old access token in the same transaction. A request that presents a refresh token whose row is
rotated, inside the grace period, with a live successor, gets that successor pair back. The pair is signed again from
data the rows already hold (the JWT `jti` is the row id, `iat` follows from the stored `expiresAt`), and it is returned
only if both re-signed tokens hash to the stored hashes. Nothing new is written, and no token value or claim is stored.
Rotated rows are removed once their grace has passed, at the owner's next rotation.

**Tech Stack:** NestJS 11, TypeORM 0.3 (SQLite, single-table inheritance `auth_module_tokens`), `@nestjs/jwt`
(HS256, `jsonwebtoken`), Jest with real in-memory SQLite for the integration specs.

**Spec:** issue #1839 (its acceptance list is the contract). Code read: `apps/backend/src/modules/auth/services/auth.service.ts`
(`refreshAccessToken` :212-286, `createTokenPair` :288-331, `generateToken` :66-81), `services/tokens.service.ts`
(`findAllByOwner`, `create`, `update`, `remove`, `revokeUserCredentials`), `services/token-metadata.service.ts`
(access-token facts cache, invalidated by TypeORM subscriber events), `guards/auth.guard.ts:200` (rejects a revoked
access token or one whose refresh child is revoked), `entities/auth.entity.ts`, `controllers/auth.controller.ts:113-143`
(maps `AuthUnauthorizedException` to 403), `auth.module.ts:77` (`signOptions.expiresIn = DEFAULT_TOKEN_EXPIRATION`,
`'1h'`), `src/migrations/1000000000002-AddTokenLastUsedAt.ts` (+ its round-trip spec), and the clients:
`apps/admin/src/modules/auth/store/session.store.ts:363-447`, `apps/panel/lib/core/interceptors/token_refresh_interceptor.dart`,
`apps/panel/lib/modules/displays/repositories/display.dart:165`, `apps/backend/src/modules/displays/services/registration.service.ts:99`.

## How a refresh works today (facts the decisions rely on)

1. `refreshAccessToken(token)` verifies the JWT, loads **every** refresh row of `payload.sub` and compares
   `hashToken(token)` in JS (`O(rows)` per refresh).
2. It rejects when the row is missing, expired, revoked, not a refresh token or has no owner.
3. It sets `revoked = true` on the row, calls `createTokenPair(user)`, then `tokensService.remove(parent.id)`. `remove`
   deletes the old access token **and its children**, so the presented refresh row is deleted too. A replay therefore
   finds no row and gets 401 (403 from the controller). There is no reuse detection beyond that.
4. Two concurrent refreshes with the same token both pass the `revoked` check, both issue a pair, and the second
   `remove` throws (`getOneOrThrow`), so one caller gets a 500 and its pair may survive as an orphan.
5. A JWT is `sign({ sub, role, iat, jti }, options)`. With HS256, an `iat` in the payload and a numeric `expiresIn`,
   `jsonwebtoken` computes `exp = iat + expiresIn` and the signature is deterministic. The same claims and secret give
   the same string.
6. The guard accepts an access token only when its row is not revoked and its single refresh child is not revoked.
   `TokenMetadataService` caches those facts and drops the cache on any token-row insert, update or remove, also inside
   a transaction.
7. Only the admin calls `/auth/refresh`. It joins concurrent refreshes, lets the request run to 30 s, saves a late
   success and keeps the old refresh cookie after a timeout, so the next request retries with it (PR #1835). The panel
   does **not** use this endpoint. It refreshes a long-lived display token through `POST /displays/me/refresh-token`
   (`RegistrationService.refreshDisplayToken`). Long-lived (personal) tokens are not refreshable.

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| Q1 | **Grace period `REFRESH_TOKEN_REUSE_GRACE_MS = 60_000`** in `auth.constants.ts`. Inclusive: a replay is accepted while `Date.now() <= rotatedAt + 60_000`. Not configurable. | The admin gives up waiting at 10 s and its transport cap is 30 s. A refresh abandoned at 30 s is retried by the next request, normally well inside 60 s. A short window keeps the extra life of a stolen, already-rotated token small. The endpoint is already throttled to 5 requests per minute per client. |
| Q2 | **A replay inside the grace returns the same, already-issued pair**, signed again. It does not issue a new pair and does not revoke the successor. | Idempotent: a lost response and a concurrent double-submit (two tabs reading the same cookie) both end with one live pair, so no tab is signed out because another one refreshed. Issuing a fresh pair would either fork the session into two live chains (orphaned 30-day refresh tokens) or, if it revoked the earlier successor, sign out the tab that did receive it. |
| Q3 | **No token value and no extra claim is stored.** The JWT `jti` of each new token **is** its row id (passed as the create DTO's existing optional `id`). Both tokens of a pair share one `iat`. On replay `iat = successor.expiresAt / 1000 − REFRESH_TOKEN_LIFETIME_SECONDS`, and the access token is signed with the module default lifetime as before. The re-signed pair is returned only when `hashToken(access) === successor.parent.hashedToken` and `hashToken(refresh) === successor.hashedToken`. Otherwise the replay is rejected. | The issue forbids storing raw tokens. Ids and expiry are already stored, and recreating a token from them needs `FB_TOKEN_SECRET`, which can mint any token anyway, so the database alone gains nothing. The hash check makes the re-sign fail closed if anything differs (a role change, a changed lifetime, a different secret after a restart). |
| Q4 | **`REFRESH_TOKEN_LIFETIME_SECONDS = 30 * 24 * 60 * 60`** replaces the `'30d'` literal and is passed as a number to `expiresIn`. | The same 30 days, as a number the replay can subtract. |
| Q5 | **New columns, refresh rows only: `rotatedAt datetime NULL`, `successorId varchar NULL`** (migration `1000000000065-AddRefreshTokenRotationGrace`, or the next free number when implementing). `successorId` is a plain column, not a relation. Both carry `@Exclude()` and no Swagger decorator. | A plain id avoids new cascade paths. A deleted successor simply fails the lookup. `@Exclude()` keeps them out of any response, so `spec/api/v1/openapi.json` does not change. |
| Q6 | **Rotation order: issue the new pair, then claim the old row atomically.** `TokensService.claimRefreshRotation()` runs in one transaction: `UPDATE refresh SET revoked = true, rotatedAt, successorId WHERE id = :id AND revoked = false`, and only when one row changed, `UPDATE access SET revoked = true WHERE id = :parentId`. It returns whether it claimed. | The claim and the successor link become one write, so a concurrent request never sees a rotated row without a successor. SQLite serialises the update, so exactly one request wins. A failure between issuing and claiming leaves the presented token unrotated and the client can retry. |
| Q7 | **A request that loses the claim removes its own new pair and answers like a replay** (Q2), so both concurrent requests return the identical pair. | Fact 4. No orphaned pair, no 500. |
| Q8 | **The old access token is revoked, not deleted, at rotation.** It is removed with its refresh child once the grace has passed (Q10). | The old refresh row is a child of the old access token, and `remove` deletes children. A revoked access token is rejected by the guard (fact 6), as the deleted one was. |
| Q9 | **A replay is rejected (401 from the service, 403 from the controller, as today) when any of these holds:** the row is not rotated (`rotatedAt` null) but revoked; the grace has passed; `successorId` is null or the successor row is missing, revoked, expired, owned by someone else, already rotated itself, or has no live parent access token; or the re-sign check fails. A user that cannot be loaded fails as today. The service logs one `warn` with the row id, the user id and a reason code: `grace_expired`, `successor_invalid`, `successor_rotated`, `reissue_mismatch`. | Acceptance 2. Requiring a live, unrotated successor ties the grace to the same session: `revokeUserCredentials` (password reset, user disabled), deleting the session's access token, or a later rotation all end it. A replay after the chain moved on is a theft signal and is not answered. |
| Q10 | **Clean-up: after a successful claim, `TokensService.removeRotatedRefreshTokens(ownerId, rotatedBefore)` removes that owner's refresh rows with `rotatedAt < now − grace`**, each through its parent access token (which removes the child), or alone when it has no parent. Best effort: an error is logged (no values) and the refresh still succeeds. | Keeps at most the latest rotated row per active session. No new scheduler. A user who never refreshes again keeps their last rotated rows until any of their sessions rotates, or until the user is deleted. That is a row with no usable token, so it is acceptable (open question 3). |
| Q11 | **Lookup by hash: `TokensService.findRefreshTokenByHash(hashedToken)`** with `owner` and `parent` joined, filtered on the indexed `hashedToken` column. The service also requires `row.owner.id === payload.sub`. | Replaces the `O(rows)` scan (fact 1), which would grow now that rotated rows stay for a while. The owner check keeps today's binding of the token to its subject. |
| Q12 | **Pair issuance moves into a new `TokenPairService`** (`issue`, `reissue`). `AuthService.login` and `refreshAccessToken` use it. `AuthService.generateToken` stays as it is. | `issue` and `reissue` must build the payload identically, so they live together, and they can be tested with a real `JwtService` without the rest of `AuthService`. Keeps `AuthService` from absorbing the rotation details. |
| Q13 | **Logs carry row ids, user ids and reason codes only.** No token, hash, `jti` or claim. Rotation: `debug`. Replay answered: `debug`. Lost claim: `debug`. Rejected replay: `warn`. | Acceptance 3. The `jti` equals the row id, but it is not logged as a claim. Tests assert that no logged argument contains any token string. |
| Q14 | **No admin change and no panel change.** The OpenAPI contract does not change. | Fact 7: the admin already retries with the old refresh token after a lost or late response, which is what the grace serves. The panel does not call this endpoint (open question 2). |

## Open questions

1. **Reuse detection beyond rejection.** A rotated token presented outside the grace is rejected and logged (Q9), but
   the live successor is not revoked. Revoking the whole chain (OAuth 2.0 Security BCP refresh-token reuse detection)
   would need a family id and rotated rows kept until their 30-day expiry. **Recommended default: not in this change.**
   Rows are kept only until the next rotation, so detection would be inconsistent. Raise it as its own issue if wanted.
2. **The panel's display-token refresh has the same lost-response problem.** `refreshDisplayToken` revokes all display
   tokens before it returns the new one. **Recommended default: a follow-up issue for the displays module**, because it
   is a different token type, endpoint and client.
3. **Rotated rows of users who never refresh again** stay until that user's next rotation. **Recommended
   default: accept.** Add a sweep to an existing periodic job only if the table is observed to grow.
4. **Grace length.** **Recommended default: 60 s, a constant** (Q1). Make it configurable only if a client with a
   longer request timeout appears.

## Global Constraints

- PR title `feat(backend): make refresh token rotation recoverable when the response is lost`, body `Closes #1839`.
  Commits use `<type>(backend): <lowercase subject>` and end with the trailer
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never use bare `git stash`. Never push to `main`.
- Migration policy: a new incremental migration only. Never edit `1000000000000-*` or any existing migration. Use the
  next free number in `apps/backend/src/migrations/` at implementation time (`1000000000065` on `main` at plan time).
- Never edit generated files. Run `pnpm run generate:openapi` in the last task and expect **no** change to
  `spec/api/v1/openapi.json` or `apps/backend/src/modules/auth` Swagger output.
- No token value, token hash, `jti` or claim in any log line, exception message or response other than the pair itself.
- Backend style: tabs, single quotes, semicolons, print width 120, imports external → `../` → `./`.
- Integration specs use a real in-memory SQLite `DataSource` with
  `entities: [UserEntity, TokenEntity, AccessTokenEntity, RefreshTokenEntity, LongLiveTokenEntity]` and
  `synchronize: true`, built like `services/access-token-lookup.integration.spec.ts`, and a real
  `new JwtService({ secret: 'test-secret', signOptions: { expiresIn: DEFAULT_TOKEN_EXPIRATION } })`. Time is moved by
  backdating `rotatedAt` in the database, not with fake timers (the SQLite driver uses real callbacks).
- Checks before each commit, from `apps/backend`: `pnpm exec jest <spec paths>`, `pnpm exec tsc --noEmit -p tsconfig.json`,
  `pnpm exec eslint <touched files>`, `pnpm exec prettier --check <touched files>`.

## Review Focus

1. **A concurrent double-submit.** Both requests must return the identical pair and leave one live pair. Task 4 forces
   the losing path deterministically and also runs two refreshes with `Promise.all`.
2. **The grace outliving the session.** After `revokeUserCredentials`, after deleting the session's access token, or
   after the successor was rotated, a replay must fail. Task 5 has one test each.
3. **The old access token still working after rotation**, for example from a primed `TokenMetadataService` cache.
   Task 4 primes the cache with the old access token, rotates, and expects it revoked.
4. **A re-signed pair that differs from the stored one** (role changed, different lifetime). It must be rejected, not
   returned as an unusable pair. Task 3 and Task 5 cover the role change.
5. **A token value reaching a log.** Task 5 spies on every logger method of `AuthService`, `TokensService` and
   `TokenPairService` across all paths.

---

### Task 1: Rotation columns and migration

**Files:**
- Create: `apps/backend/src/migrations/1000000000065-AddRefreshTokenRotationGrace.ts`,
  `apps/backend/src/migrations/__tests__/1000000000065-AddRefreshTokenRotationGrace.spec.ts`
- Modify: `apps/backend/src/modules/auth/entities/auth.entity.ts` (`RefreshTokenEntity`)
- Test: `apps/backend/src/modules/auth/entities/auth.entity.spec.ts`

**Interfaces:**
- Produces on `RefreshTokenEntity`:

```ts
@Exclude() @Column({ type: 'datetime', nullable: true, default: null }) rotatedAt: Date | null;
@Exclude() @Column({ type: 'varchar', nullable: true, default: null }) successorId: string | null;
```

- Migration class `AddRefreshTokenRotationGrace1000000000065`: `up` adds `"rotatedAt" datetime` and
  `"successorId" varchar` to `"auth_module_tokens"`. `down` drops both.

- [ ] **Step 1: Write the failing tests.** The migration spec follows `1000000000002-AddTokenLastUsedAt.spec.ts`:

```ts
it('preserves token rows when reverting and running again', ...);
  // table with id + hashedToken, one row; up; set both columns; down → both columns gone; up → row back with
  // rotatedAt null and successorId null
```

In `auth.entity.spec.ts`:

```ts
it('never serialises the rotation columns of a refresh token', ...);
  // instanceToPlain(Object.assign(new RefreshTokenEntity(), { id, hashedToken: 'h', rotatedAt: new Date(), successorId: 'x' }))
  // has no key rotatedAt, rotated_at or successorId
```

- [ ] **Step 2: Run** `pnpm exec jest src/migrations/__tests__/1000000000065-AddRefreshTokenRotationGrace.spec.ts src/modules/auth/entities`. Expected: FAIL (module not found, keys present).
- [ ] **Step 3: Implement** the migration and the two columns (import `Exclude` from `class-transformer`).
- [ ] **Step 4: Run** the same command, then `pnpm exec jest src/modules/auth src/common/database/sqlite-schema-sync.spec.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(backend): add refresh token rotation columns`

### Task 2: Token store operations for rotation

**Files:**
- Modify: `apps/backend/src/modules/auth/services/tokens.service.ts`
- Create: `apps/backend/src/modules/auth/services/refresh-rotation-store.integration.spec.ts`

**Interfaces:**
- Consumes: Task 1 columns.
- Produces on `TokensService`:

```ts
findRefreshTokenByHash(hashedToken: string): Promise<RefreshTokenEntity | null>;            // owner + parent joined
claimRefreshRotation(claim: {
	refreshTokenId: string; parentAccessTokenId: string | null; successorId: string; rotatedAt: Date;
}): Promise<boolean>;                                                                         // Q6, one transaction
removeRotatedRefreshTokens(ownerId: string, rotatedBefore: Date): Promise<number>;           // Q10, returns rows removed
```

- [ ] **Step 1: Write the failing tests** with rows inserted through the query builder with `callListeners(false)` and
  precomputed hashes, as in `access-token-lookup.integration.spec.ts`:

```ts
it('finds a refresh token by its hash with its owner and parent', ...);   // owner.id, parent.id set
it('does not return an access or long-lived token with the same hash', ...);
it('claims an unrotated refresh token once and revokes its access token in the same write', ...);
  // true; refresh row revoked, rotatedAt equals the given Date, successorId set; access row revoked
it('refuses a second claim and leaves the first successor in place', ...); // second call false; successorId unchanged
it('refuses to claim a refresh token that was revoked without rotation', ...); // revoked=true, rotatedAt null → false; rotatedAt stays null
it('marks the old access token revoked for authentication after a claim, also when it was cached', ...);
  // findAuthenticationAccessToken(owner, accessHash) before the claim → revoked false; after → revoked true
it('removes rotated refresh tokens older than the cut-off together with their access tokens', ...);
  // one rotated 2 min ago (removed, its parent too), one rotated now (kept), one unrotated (kept), another owner's old one (kept); returns 1
```

- [ ] **Step 2: Run** `pnpm exec jest src/modules/auth/services/refresh-rotation-store.integration.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `findRefreshTokenByHash`: query builder on `RefreshTokenEntity`, `leftJoinAndSelect` owner
  and parent, `where('token.hashedToken = :hashedToken')`. `claimRefreshRotation`: `this.dataSource.transaction` with
  `manager.getRepository(RefreshTokenEntity).update({ id, revoked: false }, { revoked: true, rotatedAt, successorId })`,
  return `false` unless `affected === 1`, then revoke the parent through `manager.getRepository(AccessTokenEntity).update`.
  `removeRotatedRefreshTokens`: find with `{ ownerId, rotatedAt: LessThan(rotatedBefore) }`, then `this.remove(parentId)`
  or `this.remove(id)` per row.
- [ ] **Step 4: Run** the same command plus `src/modules/auth`. Expected: PASS. Then `tsc`, eslint, prettier.
- [ ] **Step 5: Commit** `feat(backend): add atomic refresh token rotation claim`

### Task 3: Deterministic token pair issuance

**Files:**
- Create: `apps/backend/src/modules/auth/services/token-pair.service.ts`,
  `apps/backend/src/modules/auth/services/token-pair.integration.spec.ts`
- Modify: `apps/backend/src/modules/auth/auth.constants.ts` (`REFRESH_TOKEN_LIFETIME_SECONDS`,
  `REFRESH_TOKEN_REUSE_GRACE_MS`), `apps/backend/src/modules/auth/auth.module.ts` (provider),
  `apps/backend/src/modules/auth/services/auth.service.ts` (`login` uses `TokenPairService.issue`; delete
  `createTokenPair`), `apps/backend/src/modules/auth/services/auth.service.spec.ts` (provide the real
  `TokenPairService` with the existing mocks)

**Interfaces:**
- Consumes: Task 1 columns (read only).
- Produces:

```ts
export const REFRESH_TOKEN_LIFETIME_SECONDS = 30 * 24 * 60 * 60;
export const REFRESH_TOKEN_REUSE_GRACE_MS = 60_000;
export interface IssuedTokenPair { accessToken: string; refreshToken: string; accessTokenId: string; refreshTokenId: string }
@Injectable() export class TokenPairService {
	constructor(tokensService: TokensService, jwtService: JwtService);
	issue(user: UserEntity): Promise<IssuedTokenPair>;
	reissue(user: UserEntity, successor: RefreshTokenEntity): IssuedTokenPair | null;   // successor.parent loaded; no DB access
}
```

- [ ] **Step 1: Write the failing tests** in `token-pair.integration.spec.ts` (real SQLite, `TokensService`, `JwtService`):

```ts
it('issues a pair whose jti is each row id and whose iat is shared', ...);
  // decode both: access.jti === accessTokenId, refresh.jti === refreshTokenId, equal iat; rows exist with those ids;
  // refresh exp - iat === REFRESH_TOKEN_LIFETIME_SECONDS; access exp - iat === 3600
it('signs the identical pair again from the stored rows', ...);
  // issue; load the refresh row with parent via findRefreshTokenByHash; reissue(user, row) → same four values
it('returns null when the user role changed since the pair was issued', ...);
it('returns null when the successor has no parent access token loaded', ...);
```

  In `auth.service.spec.ts`, the existing `login` tests must stay green with `TokenPairService` added to the module.
- [ ] **Step 2: Run** `pnpm exec jest src/modules/auth/services/token-pair.integration.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** per Q3, Q4 and Q12. `issue`: `iat = Math.floor(Date.now() / 1000)`, `accessTokenId` and
  `refreshTokenId` from `uuid()`, payload `{ sub: user.id, role: user.role, iat, jti }` in that key order for both, the
  refresh token with `{ expiresIn: REFRESH_TOKEN_LIFETIME_SECONDS }`, rows created as in today's `createTokenPair` plus
  `id`, and a `createExtensionLogger(AUTH_MODULE_NAME, 'TokenPairService')` logger for its error lines. Keep its error messages and `AuthException`s. `reissue`: `iat = successor.expiresAt.getTime() / 1000 −
  REFRESH_TOKEN_LIFETIME_SECONDS` (return `null` if `expiresAt` or `parent` is missing or `iat` is not an integer), sign
  both, compare hashes, return `null` on mismatch. `login` maps only `accessToken` and `refreshToken` into
  `LoggedInModel`.
- [ ] **Step 4: Run** the same command plus `src/modules/auth`. Expected: PASS. Then `tsc`, eslint, prettier.
- [ ] **Step 5: Commit** `refactor(backend): issue token pairs that can be signed again from their rows`

### Task 4: Rotate by claim and answer a concurrent double-submit

**Files:**
- Modify: `apps/backend/src/modules/auth/services/auth.service.ts` (`refreshAccessToken`)
- Create: `apps/backend/src/modules/auth/services/auth-refresh.integration.spec.ts`

**Interfaces:**
- Consumes: Task 2 `findRefreshTokenByHash`, `claimRefreshRotation`, `removeRotatedRefreshTokens`; Task 3
  `TokenPairService.issue`, `reissue`, `REFRESH_TOKEN_REUSE_GRACE_MS`.
- Produces: `AuthService` constructor gains `TokenPairService`. Private
  `answerRotatedToken(row: RefreshTokenEntity, user: UserEntity): Promise<RefreshTokenModel>`, which Task 5 extends;
  in this task it handles only the lost claim.

- [ ] **Step 1: Write the failing tests.** The spec builds `AuthService` with real `TokensService`, `TokenPairService`
  and `JwtService`, `UsersService` as `{ getOneOrThrow: jest.fn(async (id) => repository.findOneByOrFail({ id })) }`
  and a `notify` mock. A helper `signIn()` calls `authService.login` with `bcrypt.compare` mocked true, or issues
  through `TokenPairService.issue`.

```ts
it('rotates: returns a new pair, marks the presented token rotated and revokes the old access token', ...);
  // row: revoked, rotatedAt set, successorId === new refresh row id; old access row revoked; new access accepted by
  // findAuthenticationAccessToken (revoked false, refreshRevoked false)
it('rejects the old access token after rotation even when its facts were cached', ...);
it('answers both of two concurrent refreshes with the same pair and keeps one live pair', ...);
  // jest.spyOn(tokensService, 'claimRefreshRotation').mockImplementationOnce(async (claim) => {
  //   competitor = await authService.refreshAccessToken(r0); return original.call(tokensService, claim); })
  // → both results deep-equal; unrevoked refresh rows of the owner: 1; the loser's two rows are gone
it('keeps one live pair when two refreshes run at once', ...);   // Promise.all → identical pairs; 1 unrevoked refresh row
it('removes rotated tokens whose grace has passed on the next rotation', ...);
  // backdate rotatedAt of the first rotated row by GRACE + 1 s; rotate again → that row and its access row are gone
it('rejects a long-lived token, an unknown token and a token whose subject is not the row owner', ...);
it('rejects a token that was revoked without rotation', ...);              // revoked through the tokens API, rotatedAt null
```

- [ ] **Step 2: Run** `pnpm exec jest src/modules/auth/services/auth-refresh.integration.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** per Q6–Q8, Q10, Q11: verify the JWT as today; `findRefreshTokenByHash(hashToken(token))`;
  reject (401, same message as today) if missing, expired, owner missing or `owner.id !== payload.sub`; if `revoked`,
  go to `answerRotatedToken` when `rotatedAt` is set, else reject. Otherwise load the user, `issue(user)`,
  `claimRefreshRotation({ refreshTokenId: row.id, parentAccessTokenId: row.parent?.id ?? null, successorId:
  pair.refreshTokenId, rotatedAt: new Date() })`. When it returns `false`: `remove(pair.accessTokenId)` and answer from
  the re-read row with `answerRotatedToken`. When `true`: `removeRotatedRefreshTokens(user.id, new Date(Date.now() −
  REFRESH_TOKEN_REUSE_GRACE_MS))` in a `try`/`catch` that logs and continues, then return the model as today.
  `answerRotatedToken` in this task: load the successor (`findOne(successorId, RefreshTokenEntity)` with parent), call
  `reissue`, return the model or reject. It has no grace or session checks yet: Task 5 adds them, and both tasks ship
  in one PR. Remove the old revoke-then-`remove(parent)` code.
- [ ] **Step 4: Run** the same command plus `src/modules/auth`. Expected: PASS. Then `tsc`, eslint, prettier.
- [ ] **Step 5: Commit** `fix(backend): rotate refresh tokens with an atomic claim`

### Task 5: Grace replay rules, rejection logging and no token values in logs

**Files:**
- Modify: `apps/backend/src/modules/auth/services/auth.service.ts` (`answerRotatedToken`)
- Test: `apps/backend/src/modules/auth/services/auth-refresh.integration.spec.ts`

**Interfaces:**
- Consumes: Task 4 `answerRotatedToken`, Task 3 `reissue`.
- Produces: `type RotatedTokenRejection = 'grace_expired' | 'successor_invalid' | 'successor_rotated' | 'reissue_mismatch'`
  (module-private), logged as `warn('Rotated refresh token rejected', { tokenId, userId, reason })`.

- [ ] **Step 1: Write the failing tests.** "Backdate" means
  `UPDATE auth_module_tokens SET rotatedAt = :t WHERE id = :id` through the query builder with `callListeners(false)`.

```ts
it('returns the same pair for the rotated token inside the grace period and writes nothing', ...);
  // rotate → P1; replay r0 → deep-equal P1; token row count and every row's revoked flag unchanged
it('accepts a replay 1 s before the grace period ends', ...);              // rotatedAt = now − GRACE + 1000
it('rejects a replay after the grace period and keeps the successor working', ...);
  // rotatedAt = now − GRACE − 1000 → AuthUnauthorizedException; warn reason 'grace_expired'; refresh with P1.refreshToken succeeds
it('rejects a replay after the successor was rotated', ...);               // refresh P1 → replay r0 → 'successor_rotated'
it('rejects a replay after the user credentials were revoked', ...);       // revokeUserCredentials(user.id) → 'successor_invalid'
it('rejects a replay after the successor session was deleted', ...);      // remove(P1 access id) → 'successor_invalid'
it('rejects a replay when the user role changed', ...);                    // update role → 'reissue_mismatch'
it('never logs a token value', ...);
  // spy on debug/log/warn/error of authService['logger'], tokensService['logger'], tokenPairService['logger'];
  // run login, rotation, replay, rejected replay, lost claim; JSON.stringify every call's arguments; none contains any
  // issued access or refresh token, nor hashToken() of one
```

- [ ] **Step 2: Run** `pnpm exec jest src/modules/auth/services/auth-refresh.integration.spec.ts`. Expected: the grace-expired, successor and role tests FAIL. The "same pair" and log tests may already pass after Task 4; they pin the behaviour.
- [ ] **Step 3: Implement** the checks of Q9 in `answerRotatedToken`, in this order: grace (`grace_expired`),
  `successorId`/successor row/parent/owner/revoked/expired (`successor_invalid`), successor `rotatedAt` set
  (`successor_rotated`), `reissue` returns `null` (`reissue_mismatch`). Each rejection logs the `warn` and throws
  `AuthUnauthorizedException('Invalid or expired token')`. A successful replay logs `debug('Rotated refresh token
  replayed within its grace period', { tokenId, userId })`. Exception messages stay the existing fixed strings.
- [ ] **Step 4: Run** the same command plus `src/modules/auth`. Expected: PASS. Then `tsc`, eslint, prettier.
- [ ] **Step 5: Commit** `feat(backend): answer a lost refresh response within a grace period`

### Task 6: Module docs and whole-backend verification

**Files:**
- Modify: `apps/backend/src/modules/auth/auth.module.ts` (readme text, the `JWT authentication` and `/auth/refresh` lines)

- [ ] **Step 1: Update the readme text.** The refresh line becomes: `` `POST /api/v1/modules/auth/refresh` — rotate a refresh token into a new access / refresh token pair; presenting the same refresh token again within 60 s returns that pair ``.
- [ ] **Step 2: Run** `pnpm run generate:openapi` from the repo root. Expected: `git status --short spec apps/admin/src/openapi.ts apps/panel/lib/api` shows no change. If it does, a new field leaked into Swagger: fix the entity decorators, do not commit generated output.
- [ ] **Step 3: Run** `pnpm run test:unit` and `pnpm run lint:js` from the repo root, and `pnpm --filter ./apps/backend exec tsc --noEmit`. Expected: green. Admin and panel are unchanged (Q14), so their suites are not required.
- [ ] **Step 4: Manual check** (`pnpm run start:dev`): sign in to the admin, copy the `refresh_token` cookie, call
  `POST /api/v1/modules/auth/refresh` with it twice within a minute (same pair both times), then once more after
  61 s (403). Check the backend log for the two lines of Q13 and no token value.
- [ ] **Step 5: Commit** `docs(backend): describe the refresh rotation grace in the auth module readme`

---

## Acceptance → tests

| #1839 acceptance | Tests |
|---|---|
| Presenting a refresh token again within the grace period returns a usable pair and does not revoke the session | Task 5: "returns the same pair … writes nothing", "1 s before the grace period ends". Task 4: both concurrent-refresh tests. Task 3: "signs the identical pair again" |
| Presenting it after the grace period is still rejected | Task 5: "after the grace period", plus the successor rotated, credentials revoked, session deleted and role changed cases |
| No token values appear in logs | Task 5: "never logs a token value" across every path |
| Unit tests cover both cases | Tasks 2–5 run under `pnpm run test:unit` (`*.spec.ts` in `src`), with a real in-memory SQLite and a real `JwtService` |

## Self-review notes

- Names used across tasks: `rotatedAt`, `successorId`, `AddRefreshTokenRotationGrace1000000000065`,
  `findRefreshTokenByHash`, `claimRefreshRotation`, `removeRotatedRefreshTokens`, `TokenPairService.issue`,
  `TokenPairService.reissue`, `IssuedTokenPair`, `REFRESH_TOKEN_LIFETIME_SECONDS`, `REFRESH_TOKEN_REUSE_GRACE_MS`,
  `answerRotatedToken`, reason codes `grace_expired`, `successor_invalid`, `successor_rotated`, `reissue_mismatch`.
- Not in scope: chain revocation on reuse (open question 1), the display-token refresh (open question 2), a periodic
  sweep (open question 3), and any admin or panel change.
