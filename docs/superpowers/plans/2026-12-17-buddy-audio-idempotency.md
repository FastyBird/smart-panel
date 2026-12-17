# Buddy Audio Idempotency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a repeated `POST /modules/buddy/conversations/{id}/audio` with the same idempotency key never creates a second
user message or reply and never repeats tool actions (#1853, follow-up of #1837 / PR #1852 and #1887 / PR #1923). The
panel's voice input sends one key per recording and reuses it on every resend of that recording.

**Architecture:** the audio endpoint takes an optional multipart field `idempotency_key` (UUID v4). The controller reads
the whole upload, then hands `BuddyConversationService.sendMessage` a *deferred* message: the SHA-256 of the audio
bytes for the ledger's content check, and a callback that transcribes. The service claims the key **before** it
transcribes, so a repeat (stored reply, `409` while running, stored failure, `422` for other audio) never reaches the
STT provider, the LLM or a tool. A transcription failure ends the keyed send like any other failure and is stored. The
panel builds a fresh `FormData` per post (a finalized one cannot be sent again), polls on `409` like text sends, and the
shared `RetryInterceptor` clones a `FormData` body before it resends it.

**Tech Stack:** NestJS 11 on Fastify with `@fastify/multipart`, TypeORM 0.3 (SQLite), Jest (unit + e2e with
`FastifyAdapter`), Flutter 3.41.5 / Dio 5.9.2, `flutter_test` with a fake `HttpClientAdapter`.

**Spec:** issue #1853 (its acceptance list is the contract).

## How an audio send works today (facts the decisions rely on)

1. `BuddyConversationsController.sendAudioMessage`
   (`apps/backend/src/modules/buddy/controllers/buddy-conversations.controller.ts:243-305`) checks the conversation and
   that STT is configured, reads the **first file** with `req.file()` (:260), checks the MIME type and size, transcribes
   (:285), rejects an empty transcription with `400`, then calls `conversationService.sendMessage(id, transcription)`
   **without a key** (:294). Its Swagger body (:226-238) declares only `audio`.
2. `BuddyConversationService.sendMessage` (`services/buddy-conversation.service.ts:156-221`) already supports
   `{ idempotencyKey }`: it claims the key in `buddy_module_message_requests`
   (`services/buddy-message-request.service.ts:39`), returns the stored reply for `completed`, throws `409`
   (`BuddyMessageInProgressException`) for `pending`, and `BuddyMessageRequestFailedException` (`code:
   'message-request-failed'`, `actions_may_have_run`) for `failed`. A failure of a new keyed send is stored with its
   status; a status `>= 500` is answered wrapped in `BuddyMessageRequestFailedException`.
3. The ledger's content check hashes the text as UTF-16 (`hashBuddyMessageContent`, :19) and stores it in the
   `contentHash` varchar column. A different hash under the same key gives `422` (`BuddyIdempotencyKeyReusedException`).
4. Speech-to-text output is not deterministic across calls: providers (OpenAI, ElevenLabs, local Whisper) may differ in
   punctuation, casing or words for the same audio. A repeated upload that is transcribed again may hash differently.
5. `@fastify/multipart` (`apps/backend/src/main.ts:100`) exposes fields that arrive **before** a file on `file.fields`;
   a field after the file is only seen by iterating `req.parts()`.
6. The panel posts audio once per recording from `voice_input_overlay.dart:124` and `module.dart:67` (voice activation)
   through `BuddyRepository.sendAudioMessage` (`apps/panel/lib/modules/buddy/repositories/buddy.dart:530-627`), with no
   key, no `replySettleDeadline` and no `409` handling. Neither UI offers to resend a recording: a failed recording is
   discarded and the user records again.
7. The panel's `RetryInterceptor` (`apps/panel/lib/core/interceptors/retry_interceptor.dart:159`) resends with
   `_dio.fetch(requestOptions)`. Dio finalizes a `FormData` body when it sends it (`dio_mixin.dart` `_transformData`),
   and a second `finalize()` throws `StateError`. **An audio resend by the interceptor fails today** before it reaches
   the network. `FormData.clone()` keeps the boundary, so a clone can be sent again under the same `Content-Type`.
8. The admin does **not** send audio. `useBuddyChat.ts` only `GET`s TTS audio of a reply
   (`/conversations/{id}/messages/{messageId}/audio`, :601). Nothing in `apps/admin` posts to `/conversations/{id}/audio`.

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| D1 | **Transport: a multipart form field `idempotency_key`**, optional, UUID v4, documented in the endpoint's `@ApiBody` schema next to `audio`. No `Idempotency-Key` header. | Same name and format as `data.idempotency_key` on the text endpoint, so one convention across both sends. It fits the existing inline multipart schema in Swagger; a header would add the only `@ApiHeader` in the module and a second way to say the same thing. |
| D2 | **The controller reads the upload with `req.parts()`**, so `idempotency_key` is accepted before or after the file. The first file in field `audio` is the recording; any other file is drained and ignored (as `req.file()` ignores them today). A repeated `idempotency_key` field, or one that is not a UUID v4, is rejected with `400` in the same `[{"field":"idempotency_key","reason":…}]` shape the validation pipe gives the text endpoint. | Fact 5: with `req.file()` a key sent after the file would be dropped silently and the send would run unkeyed, the very failure this issue removes. |
| D3 | **The content check compares a hash of the audio bytes**, not the transcription: `hashBuddyAudioContent(buffer) = 'audio:' + sha256(buffer)`. The MIME type is not part of it. | Fact 4: hashing the transcription would answer `422` to an honest resend whenever the second transcription differs, and it would need a second STT call per resend. The prefix keeps an audio hash from ever equalling a text hash, so a key reused across the two endpoints is always `422`. |
| D4 | **The key is claimed before transcription.** `sendMessage(conversationId, content, options)` accepts `content: string \| BuddyDeferredMessageContent` where `BuddyDeferredMessageContent = { hash: string; resolve: () => Promise<string> }`. The service hashes a string itself, takes `hash` from a deferred content, and calls `resolve()` inside the same `try` that runs the send. `BuddyMessageRequestService.claim` accepts the same union. | A repeat must not transcribe again: the panel's `409` poll re-posts every 5 s for up to 15 min, and each re-transcription would cost an STT call. Claiming first also means a repeat cannot end differently because the STT provider failed the second time. The union keeps the change to `sendMessage` to three lines (signature, hash, resolve), which keeps the conflict surface with #1854 (bot plugin keys, in flight) small; the text path and every existing caller are unchanged. |
| D5 | **The transcription runs in the deferred `resolve`, together with the empty-transcription check** (`BuddyTranscriptionEmptyException`). A failure there is handled like any failure of a keyed send: stored with its status (`actions_may_have_run: false`), `< 500` answered as is, `>= 500` answered as `message-request-failed`. A replay returns the stored failure. | One rule for every keyed send. A failure that ran nothing is cheap to recover from: the user records again (fact 6), which is a new key. Releasing the key after an STT failure would make audio the only send whose failures are not replayed. |
| D6 | **Checks that need no transcription stay before the claim**: conversation exists (`404`), STT configured (`503`), `audio` present (`400`), MIME type (`415`), size (`413`), key format (`400`). They are not stored. | They describe the request, not its outcome, and do not depend on which attempt reached the backend first. The same order as today. |
| D7 | **Unkeyed audio sends keep working** and behave as today, now also through the deferred content. | Other clients (and older panels) post without a key. |
| D8 | **No migration.** The audio hash goes in the existing `contentHash` varchar. | The ledger schema already fits; 069 stays the highest migration. |
| D9 | **Panel: one key per `sendAudioMessage` call** (`_idempotencyKeyFactory()`), reused by the `RetryInterceptor` resends and by the `409` poll of that call. No `_unsettledSends` entry for audio. | Fact 6: a recording cannot be sent again from the UI, so there is no later call that could reuse the key. A new recording is new audio and gets a new key. |
| D10 | **Panel: the audio post uses the text send's `409` wait and deadline.** `_postMessage` becomes a generic `_postUntilAnswered(path, body(), deadline)` where `body` builds a fresh request body per post (a new `FormData` for audio, the same map for text). `sendAudioMessage` gets the `replySettleDeadline` timer and `CancelToken`, passes them to `_reconcileMessages`, and adds the reply only while its conversation is active and not yet shown. | Same behaviour as text sends, one implementation. A fresh `FormData` per post avoids fact 7 for the poll loop. |
| D11 | **Panel: `RetryInterceptor` sends a clone of a `FormData` body when it retries** (`requestOptions.data = (data as FormData).clone()`). | Fact 7. Without it, interceptor resends of audio, which this issue is about, never reach the backend. The clone keeps the boundary, so the `Content-Type` header set on the first attempt still matches. |
| D12 | **Panel error mapping is unchanged.** `_parseAudioError` already maps `message-request-failed` with `actions_may_have_run` to `actionsMayHaveRun`, and a `503` by message. | A stored `503` replayed without its message is mapped to "STT not configured"; the STT check runs before the claim, so only an LLM `503` can be stored. See open question 2. |
| D13 | **Admin: no change.** | Fact 8. |
| D14 | **OpenAPI:** the endpoint's `@ApiBody` gains `idempotency_key`, its description mentions the key, and it gains `@ApiConflictResponse` and `@ApiUnprocessableEntityResponse` like the text endpoint. Regenerate with `pnpm run generate:openapi` and commit the output. | The backend is the source of truth for the spec. |

## Test plan

Backend unit (`apps/backend`):

- `buddy-message-request.service.spec.ts`: `claim` with a deferred content stores and compares `hash`; the same key
  with a text and then with audio is `422`; `hashBuddyAudioContent` is stable for equal bytes, differs for other bytes,
  and never equals `hashBuddyMessageContent` of a string with the same bytes.
- `buddy-conversation.service.spec.ts`: a deferred content is resolved once for a new key and **not at all** for a
  `completed`, `pending` or `failed` key or a `422`; a `resolve` failure is stored as failed with its status and
  `actionsMayHaveRun: false`; an unkeyed deferred send resolves and sends.
- A new `buddy-conversations.controller.spec.ts` for the audio parsing: key before and after the file, missing key,
  invalid and repeated key (`400`), no audio (`400`), the hash passed is of the audio bytes, and the transcription is
  only asked for through `resolve`.

Backend e2e (`apps/backend/test/buddy-audio.e2e-spec.ts`, Fastify adapter with `@fastify/multipart`, the LLM and STT
providers mocked): a duplicate key returns the same reply, transcribes once, calls the LLM once and leaves two messages;
a key whose first send is still running answers `409`; a failed key replays the stored failure with
`code: 'message-request-failed'` and no second transcription; different audio under the same key is `422`; an invalid
key is `400`; an unkeyed upload still works.

Panel (`apps/panel`):

- `test/modules/buddy/buddy_repository_send_test.dart`: the audio post carries an `idempotency_key` field and the
  `audio` file; a dropped post resent by the `RetryInterceptor` carries the same key and the full audio; a `409` is
  polled with the same key until the reply; two recordings use two keys; a reply for a conversation that is no longer
  active is not added; the deadline ends a stalled audio send.
- `test/core/interceptors/retry_interceptor_test.dart`: a `FormData` body is resent (cloned) with the same fields and
  files instead of failing with `StateError`.

Checks: `pnpm exec jest` on the touched specs, `pnpm run test:e2e -- buddy`, `tsc --noEmit`, eslint and prettier on the
touched files, `pnpm run generate:openapi`, and with Flutter 3.41.5 `flutter test test/modules/buddy
test/core/interceptors` and `dart analyze` on the touched files.

## Open questions

1. **Upload on every `409` poll.** The panel re-uploads the recording every 5 s while the first send runs, because the
   backend needs the bytes to check the hash. **Recommended default: accept.** Recordings are short and the panel is on
   the local network. A header-only status check would need a new endpoint.
2. **A replayed `503` loses its message**, so the panel cannot tell an LLM `503` from an STT `503` on a replay (D12).
   **Recommended default: accept**; store the failure message in the ledger in a separate issue if it is seen.
3. **STT failures are no longer retried by the interceptor for keyed sends** (D5): they are final
   `message-request-failed` answers. **Recommended default: accept**, as for text sends; the user records again.

## Global Constraints

- Implementation PR title `feat(cross): accept an idempotency key on buddy audio message sends` (backend, panel and the
  regenerated spec), body `Closes #1853`. Commits per surface, `<type>(<scope>): <lowercase subject>`, ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push to `main`, never use bare `git stash`.
- No migration (D8). Never edit generated files by hand.
- No audio bytes, transcription text beyond the existing debug excerpt, or key in any log line or error message.
- Backend: tabs, single quotes, semicolons, print width 120. Panel: package imports only.

## Tasks

- [ ] **Task 1 — ledger.** `hashBuddyAudioContent` and the `claim` union in `buddy-message-request.service.ts`, with
  specs first.
- [ ] **Task 2 — service.** `BuddyDeferredMessageContent` and the deferred path in `sendMessage`, with specs first.
- [ ] **Task 3 — controller.** `req.parts()` parsing, key validation, deferred content, Swagger; controller spec and
  e2e spec first. Regenerate OpenAPI.
- [ ] **Task 4 — panel interceptor.** `FormData` clone on retry, test first.
- [ ] **Task 5 — panel repository.** Key per recording, generic `409` wait, deadline, active-conversation guard, tests
  first.
- [ ] **Task 6 — verify** against the acceptance list and this plan; open the PR.
