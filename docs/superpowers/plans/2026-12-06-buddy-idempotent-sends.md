# Buddy Idempotent Sends Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a Buddy text message carries a client-generated idempotency key. A repeated send with the same key returns
the stored reply, reports that the first send is still in progress, or replays its failure. It never creates a second
user message or reply and never repeats tool actions. The admin and the panel generate one key per message and reuse it
on every retry (#1837, follow-up of the declined DiffNode thread `discussion_r4814031610` on PR #1835).

**Architecture:** a new ledger table `buddy_module_message_requests` (one row per conversation and key) records each
keyed send as `pending`, `completed` (with the assistant message id) or `failed` (with the HTTP status). A new
`BuddyMessageRequestService` claims a key by inserting a `pending` row. The table's primary key makes the claim atomic.
`BuddyConversationService.sendMessage` claims first. It marks the row `completed` in the same transaction that stores
both messages, and `failed` when processing throws. A repeated key returns `201` with the stored reply, `409` while
`pending`, the stored status while `failed`, and `422` when the content differs. Rows expire 24 h after the claim. The
admin settles a send by posting the same key again: after a reply timeout, and every 5 s while the backend answers `409`,
until a deadline. The panel posts the same key again while it gets `409`. Its Dio retry interceptor already resends the
same body, so its automatic retries carry the key.

**Tech Stack:** NestJS 11 + TypeORM (SQLite), class-validator, Jest; Vue 3 + `openapi-fetch` + Vitest (fake timers);
Flutter + Dio + `flutter_test` (`fake_async`, `uuid` 4.x are already dependencies).

**Spec:** issue #1837 (its acceptance list is the contract) and the DiffNode thread on PR #1835
(`gh api repos/FastyBird/smart-panel/pulls/1835/comments`, comment `4814031610` and its replies). Code read on `main`
at `3d0a5c678`: `apps/backend/src/modules/buddy/services/buddy-conversation.service.ts` (`sendMessage` 133-247,
`remove` 249-261), `controllers/buddy-conversations.controller.ts` (`sendMessage` 175-207, `sendAudioMessage` 209-295),
`dto/send-message.dto.ts`, `entities/buddy-message.entity.ts`, `services/module-reset.service.ts`, `buddy.module.ts`,
`buddy.exceptions.ts`, `buddy.constants.ts`, `migrations/1000000000062-AddShellyV1AdoptedIdentity.ts` and its spec,
`test/buddy.e2e-spec.ts`; `apps/admin/src/modules/buddy/composables/useBuddyChat.ts` (`sendMessage`),
`components/buddy-chat-area.vue`, `views/view-buddy-conversation.vue`, `buddy.constants.ts`, `locales/*.json`;
`apps/panel/lib/modules/buddy/repositories/buddy.dart` (`sendMessage` 264-366), `lib/core/interceptors/retry_interceptor.dart`,
`lib/core/services/startup_manager.dart:255-265`.

## Facts the decisions rely on

1. `sendMessage` stores nothing until the LLM and tool loop finish. Both messages are saved in one transaction at the
   end (service lines 189-224). While a send runs there is no row that a second request could find, so the in-progress
   state needs its own record.
2. The tool loop runs device actions (`sendWithToolExecution`). A second run of the same message repeats them.
3. The admin posts with `requestTimeoutMs: BUDDY_REPLY_REQUEST_TIMEOUT_MS` (180 s). On timeout it reloads the
   conversation and lets the user send again, which today starts a second run.
4. The panel posts through the shared Dio (`startup_manager.dart:255-265`). It has no receive timeout, and its
   `RetryInterceptor` resends the same `RequestOptions` up to 3 times on network errors and on 408/429/500/502/503/504.
   A `BuddyProviderTimeoutException` (504) or `BuddyProviderErrorException` (500) thrown after a tool already ran is
   resent today and runs the tools again. A key in the body travels with those resends unchanged.
5. The Telegram, WhatsApp and Discord plugins call `BuddyConversationService.sendMessage(conversationId, text)` directly,
   and the audio endpoint calls it with the transcription. None of them sends a key.
6. The e2e app uses `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`, so the new body field needs
   class-validator decorators or it is rejected.
7. Entities load by glob (`src/**/*.entity{.ts,.js}`) and the schema comes from migrations only. The newest migration
   on `main` is `1000000000064-AddShellyV1IdentityRevision`.
8. The admin already depends on `uuid` (`import { v4 as uuid } from 'uuid'`). `crypto.randomUUID` exists only in secure
   contexts, and the admin is often opened over plain HTTP on the LAN.

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| D1 | **The key is an optional body field `data.idempotency_key`, a UUID v4** (`SendMessageDto.idempotencyKey`, `@Expose({ name: 'idempotency_key' })`, `@IsOptional() @IsUUID('4')`). Without it, a send behaves exactly as today. | Body fields follow the DTO conventions and appear in OpenAPI through the existing decorators. Optional keeps the bot plugins, the audio endpoint and older panels working (fact 5). UUID v4 is easy to generate in both clients and bounds the length. |
| D2 | **Keys are scoped per conversation.** The ledger's primary key is `(conversationId, idempotencyKey)`. | A key reused in another conversation is a different send, not a duplicate. Deleting a conversation removes its rows. |
| D3 | **Storage is a new ledger table, not a column on `buddy_module_messages`.** Columns: `conversationId` varchar, `idempotencyKey` varchar, `contentHash` varchar (SHA-256 hex of the trimmed content), `status` varchar (`pending`/`completed`/`failed`), `assistantMessageId` varchar null, `errorStatus` integer null, `expiresAt` integer (epoch ms). Migration `1000000000065-AddBuddyMessageRequests` (incremental, the initial migration is untouched). | Fact 1: a column on the message row cannot represent `pending` or `failed`, because no message row exists yet. A separate table keeps the message entity and its API schema unchanged. `expiresAt` as epoch ms avoids SQLite datetime-string comparisons in the TTL query. |
| D4 | **The claim is an `INSERT` of a `pending` row. A unique violation means the key exists.** `QueryFailedError` with `code === 'SQLITE_CONSTRAINT'` (the pattern in `devices-wled/services/hardware-identity.service.ts:8`) → read the existing row. | The primary key makes two concurrent sends of the same key race-free without an in-memory lock, and it survives restarts. |
| D5 | **A repeated key:** `completed` → `201` with the stored assistant message, no LLM call, no events. `pending` → `409 BuddyMessageInProgressException`. `failed` → the stored status via `BuddyMessageRequestFailedException(status)`, with a fixed message. Different content → `422 BuddyIdempotencyKeyReusedException`. | Acceptance 1 and the issue's "reports it as still in progress". Replaying a failure (as Stripe does for keys whose processing started) is the only safe answer once a tool may have run (fact 2). A fixed message keeps the backend's text out of the replay. A content check stops a client bug from returning an unrelated reply. |
| D6 | **The row is marked `completed` inside the existing persistence transaction**, so the stored messages and the ledger never disagree. A throw anywhere after the claim marks it `failed` with `error instanceof HttpException ? error.getStatus() : 500` and rethrows the original error. | A completed row always points at a stored reply. The first request still gets its real error. |
| D7 | **TTL `BUDDY_MESSAGE_REQUEST_TTL_MS = 86_400_000` (24 h).** Every claim first deletes rows with `expiresAt <= now` (any status). An expired key is a new send. | Acceptance 3. The longest client reuse window is 1 h (D11), so 24 h leaves a wide margin. Pruning on claim needs no scheduler, and the table only grows with sends. |
| D8 | **At startup, rows still `pending` become `failed` with status 500** (`OnApplicationBootstrap`). | A restart ends every running send without storing it. Releasing the row would let a retry repeat tools that already ran. With `failed`, the client shows an error and the user sends again (a new key). |
| D9 | **Conversation delete and the module factory reset remove ledger rows.** `remove()` deletes the conversation's rows before its messages. `ModuleResetService.reset()` clears the table before the messages. | No row can point at a deleted message. Not relying on FK cascades matches how `remove()` deletes messages today. |
| D10 | **The admin settles a send by posting the same key again**, not by polling `GET …/messages` or listening to the websocket. Loop: post → `2xx` done; `409` → `isAwaitingReply = true`, wait `BUDDY_REPLY_POLL_INTERVAL_MS` (5 s), post again; reply timeout → `isAwaitingReply = true`, post again at once; any other API error or a thrown error → existing error handling. The loop stops at `BUDDY_REPLY_SETTLE_DEADLINE_MS` (15 min), then does today's timeout path (quiet reload, drop the pending bubble, `replyTimedOut`). Each post uses `requestTimeoutMs: Math.min(BUDDY_REPLY_REQUEST_TIMEOUT_MS, remaining)`. | One endpoint answers "done, running or failed" with the stored reply. The messages list would need the key exposed on messages, and the admin chat does not subscribe to Buddy websocket events today. 15 min covers the backend worst case: (`DEFAULT_MAX_TOOL_ITERATIONS` 5 + 1) LLM calls × `PROVIDER_TIMEOUT_MAX_MS` 120 s = 12 min, plus context and tools. |
| D11 | **The admin remembers a send that did not settle** (deadline reached, or a thrown non-timeout error such as a network error) per conversation: `{ content, key, at }`. A new send in that conversation with the same trimmed content within `BUDDY_UNSETTLED_SEND_REUSE_MS` (1 h) reuses the key. Any other content, an older entry, a `2xx` or an API error response forgets it. | Acceptance 2 ("reuses the key when it retries a timed-out send"). The user's retry is typing the same message again. The window stops a deliberate repeat of the same question hours later from returning the old reply. |
| D12 | **The admin shows the in-progress state** with a new prop `isAwaitingReply` on `buddy-chat-area.vue`. While it is true, the existing status bubble shows `buddyModule.texts.stillWorking` instead of `buddyModule.texts.thinking`. | Acceptance 2 ("shows the in-progress state while the backend reports it"). Same place, same look, different text. |
| D13 | **The panel generates a key per `sendMessage` (`const Uuid().v4()`) and, on a `409`, waits 5 s and posts again with the same key, until a non-409 answer or 15 min.** The `Thinking…` indicator stays on meanwhile (`_activeSendCount` stays incremented). The deadline ends as a `requestTimeout` error. No new panel strings. | Fact 4: the key alone makes the interceptor's resends safe. A resend that meets the first run still in progress gets `409`, and the panel then waits for it instead of failing. |
| D14 | **Out of scope:** the audio endpoint, the bot plugins, the admin's untranslated thrown-error text (#1838). | See open questions 2 and 3. |

## Open questions (recommended default in bold)

1. **Should a `failed` key replay its error, or be released so a retry runs again?** **Replay (D5).** Releasing is
   friendlier for an early failure (for example the provider was not configured) but repeats tool actions after a late
   one, and the backend cannot tell them apart. Clients use a new key after a definitive error, so the cost is low.
2. **The audio endpoint (`POST …/audio`) also runs the LLM and the panel's voice input sends it through the retry
   interceptor.** **Follow-up issue.** It is multipart, so the key would be a form field or an `Idempotency-Key`
   header, and the panel's voice flow needs its own tests. `sendMessage(…, { idempotencyKey })` from this plan makes it
   a small change.
3. **The bot plugins could pass the platform's message id as the key** (Telegram `update_id`, WhatsApp message id) to
   absorb webhook redeliveries. **Follow-up issue**, after checking each platform's redelivery behaviour.
4. **TTL 24 h and the admin reuse window 1 h.** **Keep.** Both are constants. Shorter TTLs risk expiring a key while a
   client still retries; longer ones only cost table rows.
5. **Settle by websocket instead of repeated posts?** **No, keep D10.** A later change can add the websocket as a
   faster signal. The repeated post stays the authority, because a missed event must not leave the chat waiting.

## Global Constraints

- PR title `feat(cross): make buddy message sends idempotent`, body `Closes #1837`. Commits use
  `<type>(<scope>): <lowercase subject>` with scope `backend`, `admin` or `panel` (`spec` for the regenerated
  `spec/api/v1/openapi.json`, or keep it in the backend commit), each ending with the trailer
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never use bare `git stash`. Never push to `main`.
- Never edit generated files: `spec/api/v1/openapi.json`, `apps/backend/src/spec/`, `apps/admin/src/openapi.ts`,
  `apps/panel/lib/api/`, `apps/panel/lib/spec/`. Regenerate with `pnpm run generate:openapi` (and `melos rebuild-all`
  for the panel client) after the DTO and controller change.
- Migrations are incremental: add `1000000000065-AddBuddyMessageRequests.ts`. If `065` is taken on `main` when you
  start, use the next free number and rename everywhere. Never edit `1000000000000-InitialSetup.ts`.
- Naming: `SendMessageDto` gains the field (DTO, input only). The ledger is `BuddyMessageRequestEntity` (internal, never
  in a response, so no `@ApiProperty`). Responses keep `MessageResponseModel`.
- No key, URL, token, content or backend message in UI text or logs. Backend logs name the conversation id and the
  ledger status only. The admin shows translated keys only.
- Every new or changed admin string in all six locales (`cs-CZ`, `de-DE`, `en-US`, `es-ES`, `pl-PL`, `sk-SK`), with the
  texts given in Task 6.
- Backend style: tabs, single quotes, print width 120. Admin: print width 150. Dart: package imports only.
- Tests never touch the network or the LLM. Backend ledger tests use an in-memory SQLite `DataSource` (as the
  migration specs do). Time is controlled with `jest.spyOn(Date, 'now')` (backend), `vi.useFakeTimers({ toFake:
  ['setTimeout', 'clearTimeout', 'Date'] })` (admin) and `fakeAsync` (panel).
- Checks before each commit, from the repo root: backend `pnpm --filter ./apps/backend exec jest <spec paths>`,
  `pnpm run lint:js`; admin `pnpm --filter ./apps/admin exec vitest run <spec paths>`,
  `pnpm --filter ./apps/admin run type-check`; panel `cd apps/panel && flutter test <test paths> && melos analyze`.

## Review Focus

1. **Two sends with the same key arrive together.** Both must not pass the claim. Task 2 inserts twice through a real
   SQLite primary key and expects `pending` for the second, and Task 3 runs two `sendMessage` calls before the first
   resolves.
2. **A send fails after a tool ran, and the panel's interceptor resends it.** The resend must not reach the LLM again.
   Task 3 asserts the replayed `500` with the LLM called once, and Task 7 asserts the key is in the resent body.
3. **The backend restarts while a send runs.** The row must not stay `pending` forever, and a retry must not run the
   tools again. Task 2 tests `failInterrupted()` and Task 3 wires it to bootstrap.
4. **The admin chat is closed or another conversation is opened while it waits.** The loop must stop on unmount and
   must not write another conversation's messages. Task 5 has an unmount test and a conversation-switch test.
5. **A deliberate repeat of the same question.** After a settled send, sending the same text again must use a new key
   and get a new reply. Task 5 asserts a new key after a `201`, and after the reuse window.

---

### Task 1: Ledger entity and migration

**Files:**
- Create: `apps/backend/src/modules/buddy/entities/buddy-message-request.entity.ts`
- Create: `apps/backend/src/migrations/1000000000065-AddBuddyMessageRequests.ts`
- Modify: `apps/backend/src/modules/buddy/buddy.constants.ts` (status enum, TTL)
- Test: `apps/backend/src/migrations/__tests__/1000000000065-AddBuddyMessageRequests.spec.ts`

**Interfaces:**
- Produces:

```ts
// buddy.constants.ts
export enum BuddyMessageRequestStatus { PENDING = 'pending', COMPLETED = 'completed', FAILED = 'failed' }
export const BUDDY_MESSAGE_REQUEST_TTL_MS = 86_400_000;

// buddy-message-request.entity.ts — @Entity('buddy_module_message_requests')
export class BuddyMessageRequestEntity {
	conversationId: string;          // @PrimaryColumn({ type: 'varchar' })
	idempotencyKey: string;          // @PrimaryColumn({ type: 'varchar' })
	contentHash: string;             // @Column({ type: 'varchar' })
	status: BuddyMessageRequestStatus; // @Column({ type: 'varchar' })
	assistantMessageId: string | null; // @Column({ type: 'varchar', nullable: true, default: null })
	errorStatus: number | null;      // @Column({ type: 'integer', nullable: true, default: null })
	expiresAt: number;               // @Column({ type: 'integer' }), epoch ms
}
```

Migration SQL (`up`):

```sql
CREATE TABLE "buddy_module_message_requests" (
	"conversationId" varchar NOT NULL,
	"idempotencyKey" varchar NOT NULL,
	"contentHash" varchar NOT NULL,
	"status" varchar NOT NULL,
	"assistantMessageId" varchar,
	"errorStatus" integer,
	"expiresAt" integer NOT NULL,
	PRIMARY KEY ("conversationId", "idempotencyKey")
)
CREATE INDEX "IDX_buddy_module_message_requests_expiresAt" ON "buddy_module_message_requests" ("expiresAt")
```

`down` drops the index and the table.

- [ ] **Step 1: Write the failing test** (pattern: `1000000000062-AddShellyV1AdoptedIdentity.spec.ts`, in-memory
  SQLite `DataSource` with `entities: [BuddyMessageRequestEntity]`, no `synchronize`):

```ts
it('creates the ledger with a primary key per conversation and key', ...);
  // up(); insert ('c-1','k-1'); insert ('c-2','k-1') succeeds; insert ('c-1','k-1') again rejects with code SQLITE_CONSTRAINT
it('maps rows to BuddyMessageRequestEntity', ...);
  // repository.save({..., status: 'pending', expiresAt: 1_700_000_000_000}) → findOneBy returns the same values, nulls for the optional columns
it('drops the ledger on down', ...);
  // down(); SELECT name FROM sqlite_master WHERE name = 'buddy_module_message_requests' → []
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/backend exec jest src/migrations/__tests__/1000000000065-AddBuddyMessageRequests.spec.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the constants, the entity and the migration (class `AddBuddyMessageRequests1000000000065`, `name` set as in `…064`).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(backend): add the buddy message request ledger`

### Task 2: `BuddyMessageRequestService`

**Files:**
- Create: `apps/backend/src/modules/buddy/services/buddy-message-request.service.ts`
- Modify: `apps/backend/src/modules/buddy/buddy.exceptions.ts`
- Test: `apps/backend/src/modules/buddy/services/buddy-message-request.service.spec.ts`

**Interfaces:**
- Consumes: Task 1 entity, `BuddyMessageRequestStatus`, `BUDDY_MESSAGE_REQUEST_TTL_MS`.
- Produces:

```ts
export type BuddyMessageRequestClaim =
	| { kind: 'new' }
	| { kind: 'completed'; assistantMessageId: string }
	| { kind: 'pending' }
	| { kind: 'failed'; status: number };

@Injectable()
export class BuddyMessageRequestService implements OnApplicationBootstrap {
	constructor(@InjectRepository(BuddyMessageRequestEntity) repository: Repository<BuddyMessageRequestEntity>);
	/** Deletes expired rows, then inserts a pending row. Throws BuddyIdempotencyKeyReusedException on a content mismatch. */
	claim(conversationId: string, idempotencyKey: string, content: string): Promise<BuddyMessageRequestClaim>;
	/** Called inside the transaction that stores both messages. */
	complete(manager: EntityManager, conversationId: string, idempotencyKey: string, assistantMessageId: string): Promise<void>;
	fail(conversationId: string, idempotencyKey: string, status: number): Promise<void>;
	/** pending → failed (500). Runs at bootstrap. */
	failInterrupted(): Promise<number>;
	removeForConversation(conversationId: string): Promise<void>;
	clear(): Promise<void>;
	onApplicationBootstrap(): Promise<void>; // await failInterrupted(), log the count at debug
}

export const hashBuddyMessageContent = (content: string): string; // sha256 hex of content.trim(), node:crypto

// buddy.exceptions.ts
export class BuddyMessageInProgressException extends ConflictException {}            // 'This message is still being processed.'
export class BuddyIdempotencyKeyReusedException extends UnprocessableEntityException {} // 'The idempotency key was already used for a different message.'
export class BuddyMessageRequestFailedException extends HttpException {               // constructor(status: number)
	// message 'The original request with this idempotency key failed. Send the message again with a new key.'
}
```

- [ ] **Step 1: Write the failing tests** (in-memory SQLite `DataSource` with the entity and `synchronize: true`;
  `jest.spyOn(Date, 'now')` pins time):

```ts
it('claims a new key as pending with expiresAt = now + BUDDY_MESSAGE_REQUEST_TTL_MS', ...);   // { kind: 'new' }; row status 'pending'
it('reports a key that is still running as pending', ...);                                    // second claim → { kind: 'pending' }
it('reports two concurrent claims of one key as one new and one pending', ...);               // Promise.all([claim, claim]) → kinds sorted ['new','pending']
it('returns the assistant message id of a completed key', ...);                               // complete(dataSource.manager, …,'m-2') → claim → { kind: 'completed', assistantMessageId: 'm-2' }
it('replays the status of a failed key', ...);                                                // fail(…, 504) → claim → { kind: 'failed', status: 504 }
it('rejects a key reused with different content', ...);                                        // claim('c-1','k-1','a') then claim('c-1','k-1','b') → BuddyIdempotencyKeyReusedException
it('treats the same text with surrounding whitespace as the same content', ...);               // ' a ' then 'a' → pending
it('keeps keys of different conversations apart', ...);                                       // claim('c-1','k') and claim('c-2','k') → both new
it('treats an expired key as new and prunes expired rows', ...);                               // complete; Date.now += TTL; claim → { kind: 'new' }; an unrelated expired row is gone
it('keeps a key that expires later', ...);                                                     // Date.now += TTL - 1 → completed
it('marks pending rows failed with 500 on failInterrupted and leaves others alone', ...);    // returns 1; claim → { kind: 'failed', status: 500 }; completed row unchanged
it('removes the rows of one conversation', ...);
it('rethrows a database error that is not a unique violation', ...);                          // repository.insert mocked to reject with a QueryFailedError code 'SQLITE_BUSY' → claim rejects with it
it('gives the replayed failure the stored status and a fixed message', ...);                  // new BuddyMessageRequestFailedException(503).getStatus() === 503; message has no detail
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/backend exec jest src/modules/buddy/services/buddy-message-request.service.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `claim`: `delete({ expiresAt: LessThanOrEqual(Date.now()) })`; `insert(...)` and return
  `new`; on a `QueryFailedError` whose `code` is `SQLITE_CONSTRAINT`, `findOneBy` the row (if it vanished in between,
  insert again once), compare `contentHash` (mismatch → throw), then map `status`. `complete` uses
  `manager.update(BuddyMessageRequestEntity, { conversationId, idempotencyKey }, { status: COMPLETED, assistantMessageId })`.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `pnpm run lint:js`.
- [ ] **Step 5: Commit** `feat(backend): claim, complete and expire buddy message idempotency keys`

### Task 3: Keyed sends in `BuddyConversationService`

**Files:**
- Modify: `apps/backend/src/modules/buddy/services/buddy-conversation.service.ts` (`sendMessage`, `remove`, constructor)
- Modify: `apps/backend/src/modules/buddy/services/module-reset.service.ts`
- Modify: `apps/backend/src/modules/buddy/buddy.module.ts` (`TypeOrmModule.forFeature` + provider)
- Modify: every spec that constructs `BuddyConversationService` or `ModuleResetService` by hand (find with
  `rg -n "new BuddyConversationService\(|new ModuleResetService\(" apps/backend/src`) to pass the new argument
- Test: `apps/backend/src/modules/buddy/services/buddy-conversation.service.spec.ts`, `services/module-reset.service.spec.ts`

**Interfaces:**
- Consumes: Task 2 `BuddyMessageRequestService`, the three exceptions.
- Produces:

```ts
export interface BuddySendMessageOptions { idempotencyKey?: string }
// BuddyConversationService — the new service is the LAST constructor parameter
sendMessage(conversationId: string, content: string, options?: BuddySendMessageOptions): Promise<BuddyMessageEntity>;
```

- [ ] **Step 1: Write the failing tests** (a `messageRequests` mock with `claim`, `complete`, `fail`,
  `removeForConversation` as `jest.fn()`; the existing `dataSource.transaction` mock passes its manager):

```ts
describe('idempotent sends')
  it('sends without a key exactly as before and never touches the ledger', ...);              // claim not called; LLM called once
  it('claims the key after the conversation is found and completes it in the persistence transaction', ...);
    // claim('c-1', key, content) before llmProvider.sendMessage; complete(manager, 'c-1', key, savedAssistant.id) called inside transaction
  it('returns the stored reply for a completed key without calling the LLM or emitting events', ...);
    // claim → { kind: 'completed', assistantMessageId: 'm-2' }; messageRepository.findOne → m-2; llm not called; eventEmitter.emit not called
  it('throws BuddyMessageInProgressException for a pending key without calling the LLM', ...);
  it('replays a failed key as BuddyMessageRequestFailedException with its status', ...);       // { kind: 'failed', status: 504 } → getStatus() 504; llm not called
  it('marks the key failed with the error status and rethrows the original error', ...);
    // llm rejects with BuddyProviderTimeoutException → fail('c-1', key, 504); rejects with that same instance
  it('marks the key failed with 500 for an error that is not an HttpException', ...);
  it('does not claim a key for a conversation that does not exist', ...);                     // BuddyConversationNotFoundException; claim not called
  it('throws BuddyMessageNotFoundException when a completed key points at a missing message', ...);
  it('runs the LLM once for two concurrent sends of one key', ...);
    // claim returns new, then pending; first LLM call deferred; second send rejects 409 before the first resolves
it('removes the ledger rows of a deleted conversation before its messages', ...);             // removeForConversation called before messageRepository.delete

// module-reset.service.spec.ts
it('clears the message request ledger before the messages', ...);
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/backend exec jest src/modules/buddy/services/buddy-conversation.service.spec.ts src/modules/buddy/services/module-reset.service.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `sendMessage`, after `findOneOrThrow` and only when `options?.idempotencyKey` is set:
  claim and handle `completed`/`pending`/`failed` per D5. For `new`, wrap everything up to the return in
  `try { … } catch (error) { await this.messageRequests.fail(…, status).catch(() => undefined); throw error; }` and call
  `complete(manager, …)` inside the existing transaction after `persistedAssistant`. Log only the conversation id and the
  claim kind. `remove()` calls `removeForConversation` first. `ModuleResetService` injects the ledger repository and
  clears it before the messages. Register the entity and the service in `buddy.module.ts`.
- [ ] **Step 4: Run** the same command, then `pnpm --filter ./apps/backend exec jest src/modules/buddy src/plugins/buddy-telegram src/plugins/buddy-whatsapp src/plugins/buddy-discord`. Expected: PASS (existing callers are unchanged).
- [ ] **Step 5: Commit** `feat(backend): return the stored buddy reply for a repeated idempotency key`

### Task 4: API field, OpenAPI and e2e

**Files:**
- Modify: `apps/backend/src/modules/buddy/dto/send-message.dto.ts`
- Modify: `apps/backend/src/modules/buddy/controllers/buddy-conversations.controller.ts` (`sendMessage` only)
- Regenerate: `spec/api/v1/openapi.json`, `apps/admin/src/openapi.ts` (gitignored), `apps/panel/lib/api/` via `pnpm run generate:openapi` and `melos rebuild-all`
- Test: `apps/backend/src/modules/buddy/dto/send-message.dto.spec.ts`, `apps/backend/test/buddy.e2e-spec.ts`

**Interfaces:**
- Consumes: Task 3 `sendMessage(id, content, { idempotencyKey })`.
- Produces: request body `{ data: { content: string; idempotency_key?: string /* uuid v4 */ } }` on
  `send-buddy-module-conversation-message`, with documented `409` and `422` responses.

DTO field:

```ts
@ApiPropertyOptional({
	name: 'idempotency_key',
	description: 'Client-generated UUID v4. A repeated send with the same key returns the stored reply, 409 while the first send is still running, or the status of its failure. Keys expire after 24 hours.',
	type: 'string',
	format: 'uuid',
})
@Expose({ name: 'idempotency_key' })
@IsOptional()
@IsUUID('4', { message: '[{"field":"idempotency_key","reason":"Idempotency key must be a valid UUID v4."}]' })
idempotencyKey?: string;
```

Controller: add `@ApiConflictResponse('The message with this idempotency key is still being processed')` and
`@ApiUnprocessableEntityResponse('The idempotency key was already used for a different message')`, extend the
`description` by one sentence on the key, and call `sendMessage(id, body.data.content, { idempotencyKey: body.data.idempotencyKey })`.

- [ ] **Step 1: Write the failing tests**

```ts
// send-message.dto.spec.ts
it('accepts a message without an idempotency key', ...);
it('maps idempotency_key to idempotencyKey', ...);            // plainToInstance(SendMessageDto, { content: 'hi', idempotency_key: uuid }) → idempotencyKey === uuid, no errors
it('rejects an idempotency key that is not a UUID v4', ...);   // 'abc' → one error on idempotencyKey

// buddy.e2e-spec.ts, describe('POST /modules/buddy/conversations/:id/messages')
it('returns the stored reply for a repeated idempotency key without asking the provider again', ...);
  // two posts with one key → both 201, same data.id; LlmProviderService mock sendMessage called once for them; GET messages has 2 new rows
it('answers 409 while the first send with the key is still running', ...);
  // LLM mock returns a deferred promise for one call; second post → 409; resolve; first post → 201
it('answers 422 when a key is reused with different content', ...);
it('rejects an invalid idempotency key with 400', ...);
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/backend exec jest src/modules/buddy/dto` and `pnpm --filter ./apps/backend run test:e2e -- buddy`. Expected: FAIL.
- [ ] **Step 3: Implement** the DTO field and the controller change, then run `pnpm run generate:openapi` and, in
  `apps/panel`, `melos rebuild-all`. Commit the regenerated `spec/api/v1/openapi.json` and panel client files as
  generated (never hand-edited).
- [ ] **Step 4: Run** the same commands. Expected: PASS. `git diff spec/api/v1/openapi.json` shows only the new field,
  the two responses and the description.
- [ ] **Step 5: Commit** `feat(backend): accept an idempotency key on buddy message sends`

### Task 5: Admin send loop with one key per message

**Files:**
- Modify: `apps/admin/src/modules/buddy/buddy.constants.ts`
- Modify: `apps/admin/src/modules/buddy/composables/useBuddyChat.ts` (`sendMessage`, `IUseBuddyChat`, unmount)
- Test: `apps/admin/src/modules/buddy/composables/useBuddyChat.spec.ts`

**Interfaces:**
- Consumes: Task 4 body `{ data: { content, idempotency_key } }`.
- Produces:

```ts
// buddy.constants.ts
export const BUDDY_REPLY_POLL_INTERVAL_MS = 5_000;
export const BUDDY_REPLY_SETTLE_DEADLINE_MS = 900_000;
export const BUDDY_UNSETTLED_SEND_REUSE_MS = 3_600_000;
// IUseBuddyChat
isAwaitingReply: Ref<boolean>; // true from the first 409 or reply timeout until the send settles
```

- [ ] **Step 1: Write the failing tests** (`vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })` in
  this describe, restored in `afterEach`; read the key from `mocks.POST.mock.calls[n][1].body.data.idempotency_key`):

```ts
describe('idempotent sends')
  it('sends a new UUID v4 idempotency key with each new message', ...);
    // two sends of different text, both 201 → keys match /^[0-9a-f-]{36}$/ and differ
  it('uses a new key for the same text after the first send settled', ...);                   // 201, then same text → different key
  it('posts the same key again every BUDDY_REPLY_POLL_INTERVAL_MS while the backend answers 409, and shows it is still working', ...);
    // POST → { error: {}, response: { status: 409 } }; isAwaitingReply true, isSending true, no flash; advance 4_999 → 1 POST; advance 1 → 2nd POST same key → 201
    // → isAwaitingReply false, isSending false, messages fetched, pending bubble gone
  it('posts the same key again right after a reply timeout', ...);
    // POST rejects ApiRequestTimeoutError → 2nd POST same key (no wait) → 201; no replyTimedOut flash
  it('bounds each post by the time left before BUDDY_REPLY_SETTLE_DEADLINE_MS', ...);          // after 899 s of 409s, the next POST has requestTimeoutMs ≤ 1_000
  it('gives up at BUDDY_REPLY_SETTLE_DEADLINE_MS, reloads the conversation and flashes replyTimedOut once', ...);
    // POST always 409 → after the deadline: quiet GET, pending dropped, flash 'buddyModule.messages.errors.replyTimedOut' once, isSending/isAwaitingReply false
  it('reuses the key when the same text is sent again after giving up', ...);                  // duplicate: key of the retry === key of the first send
  it('reuses the key after a network error', ...);                                             // POST rejects TypeError → same text again → same key
  it('uses a new key for the same text after BUDDY_UNSETTLED_SEND_REUSE_MS', ...);             // expired: give up; advance 3_600_000; same text → new key
  it('uses a new key for different text after giving up', ...);
  it('drops the remembered key after an API error answer and flashes sendMessage', ...);       // 500 response → flash 'buddyModule.messages.errors.sendMessage'; same text → new key
  it('keeps the providerUnavailable message for a 503', ...);
  it('stops posting when the chat is unmounted while it waits', ...);                           // 409; unmount; advance 60_000 → POST count unchanged
  it('does not write the messages of a conversation that is no longer open when its send settles', ...);
    // send in c-1 → 409; selectConversation('c-2'); advance; 201 → messages are c-2's
```

  Rewrite the two existing reply-timeout tests ("reloads the conversation after a reply timeout …" and "drops the
  optimistic message when the reload after a reply timeout fails"): a timeout now posts again, so they become the
  deadline variants (POST rejects with `ApiRequestTimeoutError` until the deadline, then the same assertions).
- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/buddy/composables/useBuddyChat.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** per D10–D11: a module-level `uuid()` from `'uuid'`; `unsettledSends: Map<string, { content:
  string; key: string; at: number }>` inside the composable; a `disposed` flag and the poll timer cleared in the existing
  `onBeforeUnmount`; a `wait(ms)` that resolves early when disposed. The existing success path (fetch, drop pending,
  sort conversations) runs once on settle. `isAwaitingReply` resets in `finally`.
- [ ] **Step 4: Run** the same command, then `pnpm --filter ./apps/admin run type-check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(admin): reuse one idempotency key per buddy message until the send settles`

### Task 6: Admin "still working" state and texts

**Files:**
- Modify: `apps/admin/src/modules/buddy/components/buddy-chat-area.vue` (prop, status bubble text)
- Modify: `apps/admin/src/modules/buddy/views/view-buddy-conversation.vue` (pass `isAwaitingReply`)
- Modify: `apps/admin/src/modules/buddy/locales/{cs-CZ,de-DE,en-US,es-ES,pl-PL,sk-SK}.json`
- Test: `apps/admin/src/modules/buddy/components/buddy-chat-area.spec.ts`, `views/view-buddy-chat.spec.ts` if it mounts the conversation view with a mocked `useBuddyChat` (add `isAwaitingReply: ref(false)` to its mock)

**Interfaces:**
- Consumes: Task 5 `isAwaitingReply`.
- Produces: prop `isAwaitingReply?: boolean` (default `false`) on `BuddyChatArea`.

Texts (`buddyModule.texts.stillWorking` new, `buddyModule.messages.errors.replyTimedOut` replaced):

| Locale | `texts.stillWorking` | `messages.errors.replyTimedOut` |
|---|---|---|
| en-US | `Still working on your message...` | `The assistant did not answer in time. The conversation now shows what was saved. Sending the same message again will not repeat it.` |
| cs-CZ | `Na vaší zprávě se stále pracuje...` | `Asistent neodpověděl včas. Konverzace teď ukazuje, co se uložilo. Opětovné odeslání stejné zprávy ji nezopakuje.` |
| de-DE | `Ihre Nachricht wird noch bearbeitet...` | `Der Assistent hat nicht rechtzeitig geantwortet. Die Unterhaltung zeigt jetzt, was gespeichert wurde. Wenn Sie dieselbe Nachricht erneut senden, wird sie nicht wiederholt.` |
| es-ES | `Tu mensaje todavía se está procesando...` | `El asistente no respondió a tiempo. La conversación muestra ahora lo que se guardó. Volver a enviar el mismo mensaje no lo repetirá.` |
| pl-PL | `Twoja wiadomość jest nadal przetwarzana...` | `Asystent nie odpowiedział na czas. Rozmowa pokazuje teraz, co zostało zapisane. Ponowne wysłanie tej samej wiadomości jej nie powtórzy.` |
| sk-SK | `Na vašej správe sa stále pracuje...` | `Asistent neodpovedal včas. Konverzácia teraz zobrazuje, čo sa uložilo. Opätovné odoslanie rovnakej správy ju nezopakuje.` |

- [ ] **Step 1: Write the failing tests**

```ts
// buddy-chat-area.spec.ts
it('shows the thinking text while sending', ...);                                    // isSending true → status text 'buddyModule.texts.thinking'
it('shows the still-working text while the reply is awaited', ...);                  // isSending true, isAwaitingReply true → 'buddyModule.texts.stillWorking'
it('keeps the composer disabled while the reply is awaited', ...);                    // send button disabled
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/buddy/components/buddy-chat-area.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the prop, the conditional text, the view binding and the six locale entries.
- [ ] **Step 4: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/buddy`, `type-check`, and
  `pnpm --filter ./apps/admin exec eslint src/modules/buddy` plus `prettier --check` on the touched files. Expected:
  PASS. Check by hand that all six locale files have both keys and parse.
- [ ] **Step 5: Commit** `feat(admin): show that buddy is still working on a message`

### Task 7: Panel key per message and in-progress wait

**Files:**
- Modify: `apps/panel/lib/modules/buddy/constants.dart` (two durations)
- Modify: `apps/panel/lib/modules/buddy/repositories/buddy.dart` (`sendMessage`, constructor)
- Test: `apps/panel/test/modules/buddy/buddy_repository_send_test.dart` (new)

**Interfaces:**
- Consumes: Task 4 body field.
- Produces:

```dart
// BuddyModuleConstants
static const Duration replyPollInterval = Duration(seconds: 5);
static const Duration replySettleDeadline = Duration(minutes: 15);
// BuddyRepository
BuddyRepository({required Dio dio, String Function()? idempotencyKeyFactory}); // default: () => const Uuid().v4()
```

- [ ] **Step 1: Write the failing tests** (a fake `HttpClientAdapter` on a plain `Dio` that records request bodies and
  returns queued responses, as in `test/core/interceptors/retry_interceptor_test.dart`; time with `fakeAsync`):

```dart
test('sends content and a new idempotency key with each message', ...);              // two sends → bodies have 'idempotency_key', keys differ
test('posts the same key again after replyPollInterval while the backend answers 409', ...);
  // 409, then 201 with an assistant message → 2 posts, same key; isSendingMessage true during the wait; result is the assistant message
test('keeps waiting while 409 repeats and gives up at replySettleDeadline as requestTimeout', ...);
  // always 409 → after 15 min: errorType == BuddyErrorType.requestTimeout, optimistic message removed, isSendingMessage false
test('resends the same key when the retry interceptor repeats the request', ...);
  // Dio with RetryInterceptor(testConfig); first response 503, second 201 → both bodies carry the same key
test('keeps the existing error handling for a 503', ...);                             // providerNotConfigured, no second post
```

- [ ] **Step 2: Run** `cd apps/panel && flutter test test/modules/buddy/buddy_repository_send_test.dart`. Expected: FAIL.
- [ ] **Step 3: Implement** per D13. Generate the key once before the first post. Put the 409 wait in a loop around the
  existing `_dio.post` (a `DioException` with `response?.statusCode == 409` → `await Future.delayed(replyPollInterval)`
  and post again, until the deadline measured with a `Stopwatch`). Everything else in `sendMessage` stays.
- [ ] **Step 4: Run** the same test, then `melos analyze`. Expected: PASS, no new analyzer issues.
- [ ] **Step 5: Commit** `feat(panel): send one idempotency key per buddy message and wait while it is in progress`

### Task 8: Whole-repo verification

- [ ] **Step 1: Run** `pnpm run test:unit`, `pnpm run test:e2e`, `pnpm --filter ./apps/admin run test:unit`,
  `pnpm --filter ./apps/admin run type-check`, `pnpm run lint:js`, and in `apps/panel` `flutter test` and
  `melos analyze`. Expected: all green.
- [ ] **Step 2: Check** `git status` shows no hand-edited generated file and that `pnpm run generate:openapi` on the
  final tree leaves `spec/api/v1/openapi.json` unchanged.
- [ ] **Step 3: Manual check** (`pnpm run start:dev` plus the admin dev server, an LLM provider configured). In dev
  tools, block the response of one message post (or set a breakpoint in the provider) so it exceeds 180 s. The chat
  shows "Still working on your message...", then the reply, and the conversation has one user message and one reply.
  Restart the backend during a send: the next post with that key gets an error, and a new send works.
- [ ] **Step 4:** No commit unless a step needed a fix. A fix goes into its own task's area with its own test.

---

## Acceptance → tests

| #1837 acceptance | Tests |
|---|---|
| A repeated send with the same key never creates a second user message or reply and never repeats tool actions | Task 2: pending, concurrent claims, completed, failed replay. Task 3: completed returns stored reply without LLM or events, pending 409, failed replay, concurrent sends run the LLM once. Task 4 e2e: duplicate key → same reply, provider called once, two rows. Task 7: interceptor resends carry the key |
| The admin reuses the key when it retries a timed-out send, and shows the in-progress state while the backend reports it | Task 5: same key after a timeout, after 409s, and when the same text is sent again after giving up or a network error; `isAwaitingReply`. Task 6: the still-working text |
| Keys expire after a bounded time | Task 2: expired key is new and pruned, key before expiry kept. Task 5: reuse window expires (`BUDDY_UNSETTLED_SEND_REUSE_MS`) |
| Backend and admin unit tests cover a duplicate, an in-progress and an expired key | Backend: Task 2 and Task 3 (`completed`, `pending`, expired). Admin: Task 5 (reuse after giving up, 409 loop, reuse window expired). Panel: Task 7 (409 loop) |

## Self-review notes

- Names used across tasks: `BuddyMessageRequestStatus`, `BUDDY_MESSAGE_REQUEST_TTL_MS`, `BuddyMessageRequestEntity`
  (`buddy_module_message_requests`), `BuddyMessageRequestService` (`claim`, `complete`, `fail`, `failInterrupted`,
  `removeForConversation`, `clear`), `BuddyMessageRequestClaim`, `hashBuddyMessageContent`,
  `BuddyMessageInProgressException` (409), `BuddyIdempotencyKeyReusedException` (422),
  `BuddyMessageRequestFailedException(status)`, `BuddySendMessageOptions.idempotencyKey`, body field
  `idempotency_key`, admin `BUDDY_REPLY_POLL_INTERVAL_MS`, `BUDDY_REPLY_SETTLE_DEADLINE_MS`,
  `BUDDY_UNSETTLED_SEND_REUSE_MS`, `isAwaitingReply`, locale key `buddyModule.texts.stillWorking`, panel
  `replyPollInterval`, `replySettleDeadline`, `idempotencyKeyFactory`.
- Not in scope: the audio endpoint and the bot plugins (open questions 2 and 3), the admin's thrown-error text (#1838),
  and any change to the message entity or its response schema.
