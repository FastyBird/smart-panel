# Display Token Refresh Grace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a display that never received the answer to `POST /api/v1/modules/displays/me/refresh-token` can present
its previous display token to the same endpoint again for 60 s and gets the token that was already issued, instead of
having to be paired again. A previous display token presented after those 60 s, or after the display was paired again,
revoked, unregistered or deleted, is still rejected (#1856, follow-up of #1839 / PR #1855, open question 2 of
`docs/superpowers/plans/2026-12-06-refresh-rotation-grace.md`).

**Architecture:** the same approach as the user refresh grace (#1855), applied to the display's long-lived token. A
refresh first only **signs** the successor token in memory (`DisplayTokenService.prepare()`); nothing is stored yet.
Then `TokensService.rotateDisplayToken()` runs **one transaction** that claims the presented token row with one
conditional `UPDATE … WHERE revoked = false AND rotatedAt IS NULL` (setting `revoked`, `rotatedAt` and
`successorId`), inserts the successor row, and revokes the display's other live tokens. Either all three writes
commit or none does, so a failure, a crash or a lost race never leaves an unreturned successor live. A refresh that
presents a rotated token, inside the grace period, with a live successor, gets the successor back. The successor is signed again from data its row already holds
(the JWT `jti` is the row id, `iat` follows from the stored `expiresAt`) and returned only if it hashes to the stored
hash. Nothing new is stored, no token value is stored, and no migration is needed: the `rotatedAt` and `successorId`
columns already exist on `auth_module_tokens` (migration `1000000000066`).

**Tech Stack:** NestJS 11, TypeORM 0.3 (SQLite, single-table inheritance `auth_module_tokens`), `@nestjs/jwt`
(HS256, `jsonwebtoken`), Jest with real in-memory SQLite for the integration specs, supertest for the e2e spec.

**Spec:** issue #1856 (its "Expected" list is the contract). Code read:
`apps/backend/src/modules/displays/services/registration.service.ts` (`refreshDisplayToken` :100-137,
`generateDisplayToken` :139-168, `registerDisplay` :45-98),
`apps/backend/src/modules/displays/controllers/displays.controller.ts` (`refreshToken` :133-166, `unregisterMe`
:168-189), `apps/backend/src/modules/auth/guards/auth.guard.ts` (`validateToken` :146-186, `validateDisplayToken`
:217-258), `apps/backend/src/modules/auth/services/token-metadata.service.ts` (`AuthenticationToken`, `query` :203),
`apps/backend/src/modules/auth/services/tokens.service.ts` (`claimRefreshRotation` :139, `findOneByHashedToken` :413,
`revokeByOwnerId` :370, `create` :456), `apps/backend/src/modules/auth/services/token-pair.service.ts` (`issue`,
`reissue`), `apps/backend/src/modules/auth/entities/auth.entity.ts` (`RefreshTokenEntity.rotatedAt` :188-194),
`apps/backend/src/modules/auth/auth.constants.ts` (`REFRESH_TOKEN_REUSE_GRACE_MS`), and the panel:
`apps/panel/lib/modules/displays/repositories/display.dart` (`refreshToken` :165-235, `fetchCurrentDisplay` :288-370),
`apps/panel/lib/core/interceptors/token_refresh_interceptor.dart`, `apps/panel/lib/core/interceptors/retry_interceptor.dart`,
`apps/panel/lib/core/services/startup_manager.dart:255-265, 784-795` (interceptor order).

> **Revision (after the DiffNode review of #1930):** D6 and D7 originally stored the successor before claiming the
> presented token and cleaned it up on a lost claim. They now sign the successor up front and store it inside the
> rotation transaction (D6, D7, D7a); the clean-up path is gone. Open question 4 (#1931) was added.

## How a display-token refresh works today (facts the decisions rely on)

1. The route sits behind the global `AuthGuard`. A display token is a JWT `{ sub: displayId, type: 'display', mac }`
   signed with `expiresIn: '365d'` and stored as a `LongLiveTokenEntity` (`ownerType = display`). The guard rejects it
   when its row is missing, **revoked**, expired, or owned by another display (`auth.guard.ts:217-242`). So a
   revoked token never reaches `refreshDisplayToken`: any recovery has to pass the guard first.
2. `refreshDisplayToken(displayId, token)` loads the display (404 when deleted), loads **every** token of the display
   and compares hashes in JS, rejects a missing or revoked row, then calls `revokeByOwnerId(displayId, DISPLAY)` (all
   of the display's tokens), then generates and stores a new token. The old token is revoked before the new one
   exists, so a lost response leaves the display with only a revoked token.
3. Two concurrent refreshes with the same token both pass the `revoked` check. Depending on the interleaving, the
   second `revokeByOwnerId` revokes the first caller's new token, so one caller gets a token that is already dead.
4. The row's `expiresAt` is `now + 1 calendar year`, computed separately from the JWT `exp` (`'365d'`). The response
   `expiresAt` is computed a third time.
5. `jsonwebtoken` with HS256, an explicit `iat` in the payload and a numeric `expiresIn` computes
   `exp = iat + expiresIn` and signs deterministically. The same claims and secret give the same string. This is what
   `TokenPairService.reissue` relies on for user refresh tokens.
6. `auth_module_tokens` already has `rotatedAt datetime NULL` and `successorId varchar NULL` (migration
   `1000000000066`), declared only on `RefreshTokenEntity`. All refresh-token housekeeping
   (`removeRotatedRefreshTokens`, `removeExpiredRotatedRefreshTokens`, `revokeRefreshFamily`) goes through the
   `RefreshTokenEntity` repository or filters on `familyId`, so it never touches long-lived rows.
7. `TokenMetadataService` caches long-lived token facts (`id, hashedToken, ownerType, ownerId, revoked, expiresAt`)
   only for unrevoked tokens and drops the cache on any token-row insert, update or remove.
8. **The panel refreshes only after a 401.** `TokenRefreshInterceptor` (added to the shared Dio after
   `RetryInterceptor`) and `fetchCurrentDisplay` call `DisplayRepository.refreshToken()` on a 401. The refresh request
   itself goes through `RetryInterceptor`: a connection error, a send/receive timeout or a 408/429/5xx answer is
   retried up to 3 times with backoff (0.5 s, 1 s, 2 s, +30 % jitter, at most 10 s each), with the **same request
   options**, so with the same old token in `Authorization`. A refresh that still fails returns `failed`, the panel
   keeps the old token, and the next 401 starts another refresh with it.
9. With today's backend that retry hits a revoked token and gets 401, so the display ends signed out. The 401 of the
   refresh request then reaches `TokenRefreshInterceptor`, which calls `refreshToken()` again; it returns `failed`
   at once because `_isRefreshingToken` is still set, so there is no loop.

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| D1 | **Grace period: reuse `REFRESH_TOKEN_REUSE_GRACE_MS` (60 s)** from `auth.constants.ts`. Inclusive: a replay is accepted while `Date.now() <= rotatedAt + 60_000`. Not configurable. | The panel's automatic retries of a lost refresh end within about 5 s (fact 8), and a refresh started by the next 401 normally comes within the same minute. One grace length for both token kinds keeps the rule simple. A short window keeps the extra life of a stolen, already-rotated token small. |
| D2 | **A replay inside the grace returns the same, already-issued token**, signed again. It does not issue another token and does not revoke the successor. | Idempotent: a lost response and a concurrent double refresh both end with one live display token. Issuing another token would either leave two live tokens or kill the one the first request may have delivered. Replays never mint tokens, so retries cannot produce unbounded tokens. |
| D3 | **No token value and no extra claim is stored.** The display token gets a `jti` equal to its row id (passed as the create DTO's existing optional `id`) and an explicit `iat`. On replay `iat = successor.expiresAt / 1000 − DISPLAY_TOKEN_LIFETIME_SECONDS`, the payload is rebuilt from the display (`sub`, `type`, `mac`), and the token is returned only when `hashToken(token) === successor.hashedToken`. Otherwise the replay is rejected. | Same reasoning as Q3 of the #1855 plan: ids and expiry are already stored, re-signing needs `FB_TOKEN_SECRET`, and the hash check fails closed if anything differs (a different secret, a changed MAC, a changed lifetime). Tokens issued before this change keep working; only tokens issued by the new code can be returned by a replay, and a successor is always issued by the new code. |
| D4 | **`DISPLAY_TOKEN_LIFETIME_SECONDS = 365 * 24 * 60 * 60`** in `displays.constants.ts` replaces the `'365d'` literal and the calendar-year arithmetic. The row's `expiresAt` is exactly the JWT `exp`, and the response `expiresAt` is the stored row's `expiresAt`. | Fact 4. A replay can only recover `iat` when the stored expiry is exactly `iat + lifetime`. The lifetime stays 365 days; the row expiry moves by at most one day in a leap year. |
| D5 | **No migration. `rotatedAt` and `successorId` move from `RefreshTokenEntity` to the abstract `TokenEntity`**, keeping `@Exclude()`, no Swagger decorator and the same column definitions, so `LongLiveTokenEntity` maps them too. `familyId` stays on `RefreshTokenEntity`. | Fact 6: the physical columns exist already on the single table. Declaring them once on the base avoids a duplicate column in the inheritance tree. Refresh housekeeping is filtered by type, so display rows are never swept by it. `spec/api/v1/openapi.json` does not change. If the SQLite schema-sync check disagrees, fall back to declaring both columns on `LongLiveTokenEntity` as well and record it in the PR. |
| D6 | **The successor is signed up front and stored only inside the rotation transaction.** `DisplayTokenService.prepare(display)` signs the successor (new row id as `jti`, `iat`, expiry) without touching the database. `TokensService.rotateDisplayToken({ tokenId, displayId, successor })` then runs one transaction: (1) `UPDATE … SET revoked = true, rotatedAt = now, successorId WHERE id = :tokenId AND ownerType = display AND tokenOwnerId = :displayId AND revoked = false AND rotatedAt IS NULL`; only when exactly one row changed, (2) insert the successor row (the entity's insert listener stores only its hash) and (3) `UPDATE … SET revoked = true` on every other unrevoked token of the display except the successor. It returns `false` and writes nothing when the claim matches no row. | Keeps today's "one live token per display" rule (fact 2) and makes the rotation all or nothing. The successor never exists as a live row outside a committed rotation, so there is nothing to clean up. `rotatedAt` is stamped inside the transaction, so a queued rotation does not start its grace early. |
| D7 | **Failures and lost races write nothing.** If any statement of the rotation throws (a lock, a lost connection, a crash), the transaction rolls back: no successor row, the presented token stays live and unrotated, and the display can retry with it. A request whose claim matches no row (a concurrent refresh won) stored nothing, reads the presented token again and answers like a replay (D2), so both concurrent requests return the identical token. If the presented token was revoked without rotation meanwhile, it answers 401. There is no delete-or-revoke clean-up path. | Fact 3, and the DiffNode review of #1930: storing the successor before the claim could leave an unreturned live token after a failed claim, a crash between the steps, or a re-pair that revoked the presented token first. |
| D7a | **Coordination with re-pairing, revoke and unregister.** Re-pairing (`registerDisplay` → `revokeByOwnerId`, then issue its own token), self-unregister and an admin revoke of the presented token each revoke with a single statement. The SQLite data source gives its one connection to one transaction until it settles, so such a revoke runs wholly before the rotation (the claim fails, nothing is stored, the refresh answers 401) or wholly after it (it revokes the successor too). A re-pair revokes before it issues its token, so the rotation's "revoke the other tokens" step can never revoke the re-pair's token. | After a re-pair that races a refresh, only the re-pair's token is live. No extra locking is needed on SQLite. |
| D8 | **The guard admits a rotated display token only on routes marked `@AcceptRotatedDisplayToken()`** (new decorator next to `Public` in `auth.guard.ts`, used only by `POST /displays/me/refresh-token`), and only while `rotatedAt + grace` has not passed. `AuthenticationToken` facts gain `rotatedAt`. Every other route, and the websocket, keep rejecting a revoked token. No usage is recorded for an admitted rotated token. | Fact 1: the replay must get past the guard. Scoping it to the one route means the old token cannot read or control anything after rotation; all it can do for 60 s is fetch the already-issued successor. The service still checks the successor (D9). |
| D9 | **A replay is rejected (401) when any of these holds:** the row is revoked but not rotated (as today); the grace has passed; `successorId` is null or the successor row is missing, revoked, expired, not a display token of this display, or rotated itself; or the re-sign check fails. A deleted display still answers 404 from `getOneOrThrow`, as today. The service logs one `warn` with the token row id, the display id and a reason code: `grace_expired`, `successor_invalid`, `successor_rotated`, `reissue_mismatch`. | Issue "Expected" 2. Re-pairing (`registerDisplay` → `revokeByOwnerId`), revoking the token in the admin, self-unregister and a later refresh all revoke or rotate the successor, so they all end the grace. Deleting a display from the admin does not revoke its tokens today (#1931, open question 4). |
| D10 | **Lookup by hash:** `refreshDisplayToken` uses the indexed `TokensService.findOneByHashedToken` and requires `ownerType === display` and `tokenOwnerId === displayId`. | Replaces the `O(tokens)` scan (fact 2). The owner check keeps today's binding of the token to the display. |
| D11 | **Signing moves into a new `DisplayTokenService`** (displays module): `prepare(display)` (sign only), `issue(display)` (`prepare` + store, used by pairing) and `reissue(display, row)`. `RegistrationService.registerDisplay` uses `issue`, `refreshDisplayToken` uses `prepare` and `reissue`; `generateDisplayToken` is deleted. | `prepare`, `issue` and `reissue` must build the payload identically, so they live together and can be tested with a real `JwtService` and SQLite. Mirrors `TokenPairService` (#1855 Q12) without bending it to a second token shape. |
| D12 | **Rotated display rows stay as revoked rows.** No new clean-up. | Today every refresh and every re-pairing already leaves a revoked row behind. The panel refreshes rarely (fact 8). A sweep, if ever wanted, belongs to all revoked display tokens, not only rotated ones (open question 3). |
| D13 | **Logs carry row ids, display ids and reason codes only.** No token, hash, `jti` or claim. Rotation, replay answered and lost rotation: `debug`. Rejected replay: `warn`. | Issue "Expected" 3. Tests spy on every logger method of the services involved and assert that no logged argument contains a token string. |
| D14 | **No panel change, no admin change.** The OpenAPI contract does not change (the operation description is reworded only if its text becomes wrong; it does not: it still returns a new token and revokes the old one). | Fact 8: the panel already retries a lost refresh with the old token, within seconds, and starts another refresh with the old token on the next 401. With D1-D9 both paths recover. A panel test is not added because the panel code does not change. |

## Open questions

1. **The panel never refreshes before its token expires.** It refreshes only after a 401, and an expired display
   token is rejected by the guard before the refresh handler runs, so a display whose token reaches its 365-day
   expiry has to be paired again. **Recommended default: a separate issue** (proactive refresh some days before
   `exp`), because it is a different problem from the lost response.
2. **Reuse detection for display tokens.** A rotated display token presented after the grace is rejected and logged,
   but the successor is not revoked. **Recommended default: not in this change**, same as #1855 open question 1 at
   the time; displays have no family id.
3. **Revoked display token rows are never removed** (today already). **Recommended default: accept**, raise a sweep of
   revoked display tokens as its own issue if the table is observed to grow.
4. **Deleting a display from the admin does not revoke its tokens** (`DisplaysService.remove`, today already). The
   display token stays live after the deletion whether or not a refresh races it; a refresh then answers 404 because
   the display lookup fails. Found while reviewing #1930. **Tracked as #1931**, not changed here.

## Global Constraints

- Plan PR: `docs(docs): add the display token refresh grace plan`, body `Refs #1856`.
- Implementation PR title `feat(backend): keep the display signed in when its token refresh answer is lost`, body
  `Closes #1856`. Commits use `<type>(backend): <lowercase subject>` and end with the trailer
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never use bare `git stash`. Never push to `main`.
- No migration (D5). If one turns out to be needed, use the next free number in `apps/backend/src/migrations/` on
  `origin/main` (`1000000000070` at plan time) and say so in the PR.
- Never edit generated files. Run `pnpm run generate:openapi` in the last task and expect **no** change.
- No token value, token hash, `jti` or claim in any log line, exception message or response other than the token
  itself.
- Backend style: tabs, single quotes, semicolons, print width 120, imports external → `../` → `./`.
- Integration specs use a real in-memory `SqliteDataSource` with
  `entities: [UserEntity, TokenEntity, AccessTokenEntity, RefreshTokenEntity, LongLiveTokenEntity, DisplayEntity, …]`
  and `synchronize: true`, built like `auth/services/refresh-rotation-store.integration.spec.ts`, and a real
  `JwtService({ secret: 'test-secret' })`. Time is moved by backdating `rotatedAt` in the database, not with fake
  timers.
- Checks before each commit, from `apps/backend`: `pnpm exec jest <spec paths>`, `pnpm exec tsc --noEmit -p tsconfig.json`,
  `pnpm exec eslint <touched files>`, `pnpm exec prettier --check <touched files>`.

## Review Focus

1. **A concurrent double refresh.** Both requests must return the identical token and leave exactly one live display
   token. Task 3 forces the losing path deterministically and also runs two refreshes with `Promise.all`.
2. **A failed or interrupted rotation, and a re-pair racing a refresh.** A rotation that throws after the successor
   was signed, or after it was inserted, must leave only the presented token live (never two, never an orphan). A
   re-pair that lands before or races a refresh must leave only the re-pair's token live. Task 2 (store) and Task 3
   (service) cover each case.
3. **The grace outliving the pairing.** After re-registration, after an admin revoke of the successor, after
   self-unregister, and after the successor was rotated, a replay must fail. Task 3 has one test each.
4. **The old token doing anything but refresh.** After rotation, the old token must be rejected on
   `GET /displays/me` and on the websocket path, inside the grace too. Task 2 (guard) and Task 4 (e2e) cover it.
5. **A re-signed token that differs from the stored one** (different MAC, different secret). It must be rejected, not
   returned as an unusable token. Task 1 covers it.
6. **A token value reaching a log.** Task 3 spies on every logger method of `RegistrationService`,
   `DisplayTokenService` and `TokensService` across all paths.

---

### Task 1: Rotation columns for long-lived tokens and deterministic display token issuance

**Files:**
- Modify: `apps/backend/src/modules/auth/entities/auth.entity.ts` (move `rotatedAt`, `successorId` to `TokenEntity`),
  `apps/backend/src/modules/displays/displays.constants.ts` (`DISPLAY_TOKEN_LIFETIME_SECONDS`),
  `apps/backend/src/modules/displays/displays.module.ts` (provider)
- Create: `apps/backend/src/modules/displays/services/display-token.service.ts`,
  `apps/backend/src/modules/displays/services/display-token.integration.spec.ts`
- Test: `apps/backend/src/modules/auth/entities/auth.entity.spec.ts` (long-lived rotation columns never serialised)

**Interfaces:**

```ts
export const DISPLAY_TOKEN_LIFETIME_SECONDS = 365 * 24 * 60 * 60;
export interface IssuedDisplayToken { accessToken: string; tokenId: string; expiresAt: Date }
export interface PreparedDisplayToken extends IssuedDisplayToken { name: string; description: string }
@Injectable() export class DisplayTokenService {
	prepare(display: DisplayEntity): PreparedDisplayToken; // signs only, no DB access
	issue(display: DisplayEntity): Promise<IssuedDisplayToken>; // prepare + store (pairing)
	reissue(display: DisplayEntity, stored: LongLiveTokenEntity): IssuedDisplayToken | null; // no DB access
}
```

- [ ] Tests first: `prepare` signs a token whose `jti` is its id and stores nothing; issued token's `jti` is its row id, `exp − iat === DISPLAY_TOKEN_LIFETIME_SECONDS`, row
  `expiresAt === exp * 1000`, row is a display token of the display; `reissue` returns the identical string; `reissue`
  returns `null` for another MAC, a row of a token signed with another secret, or a row whose `expiresAt` is not a
  whole second; long-lived entity serialisation has no `rotatedAt`/`successorId`.
- [ ] Implement, run the specs, `pnpm exec jest src/modules/auth src/common/database`, tsc, eslint, prettier.
- [ ] Commit `feat(backend): issue display tokens that can be signed again from their row`

### Task 2: Atomic rotation and the guard admission

**Files:**
- Modify: `apps/backend/src/modules/auth/services/tokens.service.ts` (`rotateDisplayToken`),
  `apps/backend/src/modules/auth/services/token-metadata.service.ts` (`rotatedAt` in facts),
  `apps/backend/src/modules/auth/guards/auth.guard.ts` (`AcceptRotatedDisplayToken`, `validateDisplayToken`)
- Test: `apps/backend/src/modules/auth/services/display-token-rotation-store.integration.spec.ts`,
  `apps/backend/src/modules/auth/guards/auth.guard.spec.ts`

- [ ] Tests first: a rotation claims the token, stores the successor and revokes the display's other live tokens in one
  write; a second rotation returns false and stores nothing; a revoked, unrotated token cannot be rotated and nothing
  is stored; another display's tokens are untouched; a successor insert that fails after the claim rolls everything
  back (only the presented token live); a throw in the last statement (revoking the other tokens) rolls back the
  stored successor too; a re-pair revoke that lands first makes the rotation fail and store nothing; a revoke racing
  the rotation leaves nothing of the display live; the guard admits a rotated display token in grace only on a route with the decorator, rejects
  it after the grace, rejects it on a route without the decorator, and rejects a revoked, unrotated token everywhere.
- [ ] Implement, run, tsc, eslint, prettier.
- [ ] Commit `feat(backend): let a rotated display token reach the refresh route during its grace`

### Task 3: Refresh rotation and replay in `RegistrationService`

**Files:**
- Modify: `apps/backend/src/modules/displays/services/registration.service.ts`,
  `apps/backend/src/modules/displays/controllers/displays.controller.ts` (decorator on `refreshToken`),
  `apps/backend/src/modules/displays/services/registration.service.spec.ts` (mocks follow the new collaborators)
- Create: `apps/backend/src/modules/displays/services/display-token-refresh.integration.spec.ts`

- [ ] Tests first (real SQLite, real `TokensService`, real `DisplayTokenService`): rotation returns a working token
  and marks the old row rotated with the successor; a replay in grace returns the identical token and creates no row;
  a replay after the grace is rejected (`grace_expired`); after re-registration, after revoking the successor, after
  the successor rotated, and with a successor of another display, a replay is rejected; a revoked, unrotated token is
  rejected; `Promise.all` of two refreshes returns the same token and leaves one live token; a forced lost rotation
  stores nothing and returns the winner's token; a rotation that fails after the successor was signed leaves only the
  presented token live and a retry then succeeds; a rotation interrupted after the successor was stored leaves no
  orphan; a re-pair that lands before the rotation writes, and one racing a refresh with `Promise.all`, leave only the
  re-pair's token live; no logger argument contains a token string.
- [ ] Implement, run, tsc, eslint, prettier.
- [ ] Commit `feat(backend): answer a repeated display token refresh with the token already issued`

### Task 4: End-to-end and contract check

**Files:**
- Create: `apps/backend/test/display-token-refresh.e2e-spec.ts`

- [ ] Register a display; refresh → 201 with a new token; `GET /displays/me` with the old token → 401; refresh again
  with the old token → 201 with the identical token; the new token works on `GET /displays/me`; backdate the old
  row's `rotatedAt` past the grace → refresh with the old token → 401; the new token still works.
- [ ] `pnpm run generate:openapi`, expect no change. Run the full `pnpm exec jest src/modules/auth src/modules/displays`
  and the e2e spec.
- [ ] Commit `test(backend): cover the display token refresh grace end to end`
