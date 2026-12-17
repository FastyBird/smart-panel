# Buddy Bot Idempotency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a Telegram, WhatsApp or Discord message that reaches the backend a second time never creates a second user
message or reply, never repeats tool actions, and never sends a second or misleading chat reply (#1854, follow-up of
#1837 / PR #1852 and #1887 / PR #1923).

**Architecture:** each bot plugin derives an idempotency key from the platform message id: a UUID v5 of the platform
name and the ids that make the message unique. It passes the key to `BuddyConversationService.sendMessage`, which
already stores it in the `buddy_module_message_requests` ledger. The service gets one small optional callback,
`onRepeat`, that tells the caller when the key was already known. A plugin that hears it sends nothing to the chat. The
first delivery has already replied, or is still running and will reply.

**Tech Stack:** NestJS 11, TypeORM 0.3 (SQLite), `uuid` 13 (already a backend dependency, v5 is new usage), Telegraf
4.16, `@whiskeysockets/baileys` 7.0.0-rc12, discord.js 14, Jest.

**Spec:** issue #1854 (its acceptance list is the contract). Code read on `main`:

- `apps/backend/src/modules/buddy/services/buddy-conversation.service.ts`: `BuddySendMessageOptions` :61-63,
  `sendMessage` :156-221 (no key → plain send :166-176, `claim` :178, repeated-claim log :180-182, `completed` →
  stored reply :185-195, `pending` → `BuddyMessageInProgressException` :196-197, `failed` →
  `BuddyMessageRequestFailedException` :198-199, fresh failure → `fail()` and `toFailedSend` :202-220).
- `apps/backend/src/modules/buddy/services/buddy-message-request.service.ts`: `claim` :39-90 (prunes expired rows,
  inserts `pending`, a different content hash throws `BuddyIdempotencyKeyReusedException`), `failInterrupted` :119-126
  (bootstrap turns `pending` into `failed`).
- `apps/backend/src/modules/buddy/buddy.constants.ts` (`BUDDY_MESSAGE_REQUEST_TTL_MS`, 24 h),
  `buddy.exceptions.ts` :112-142, `buddy.utils.ts` `getSendFailureReply` :288-298.
- `apps/backend/src/plugins/buddy-telegram/platforms/telegram-bot.provider.ts`: text handler :209-237 (inline closure
  in `startBot`), `getOrCreateConversation` :319-336 (in-memory `userConversations`), `launch({ dropPendingUpdates:
  true })` :285.
- `apps/backend/src/plugins/buddy-whatsapp/platforms/whatsapp-bot.provider.ts`: `messages.upsert` listener :351-364
  (fire-and-forget `handleMessage` per message), `handleMessage` :424-472, `getOrCreateConversation` :496-512.
- `apps/backend/src/plugins/buddy-discord/platforms/discord-bot.provider.ts`: `messageCreate` listener :227-229
  (fire-and-forget), `handleMessage` :347-435, `getOrCreateConversation` :440-463.
- Libraries: `telegraf/lib/core/network/polling.js` and `telegraf/lib/telegraf.js` 4.16.3,
  `@whiskeysockets/baileys/lib/Socket/messages-recv.js` 7.0.0-rc12.

## How each platform can deliver a message twice (facts the decisions rely on)

1. **Telegram (long polling, the only mode the plugin uses).** Telegraf fetches a batch with `getUpdates(offset)`,
   advances its local offset to `last.update_id + 1`, runs every update of the batch with `Promise.all`, and only then
   calls `getUpdates` again, which confirms the batch on the server (`polling.js` `loop`). Updates of one batch are
   distinct, and the next batch waits, so a duplicate can never arrive while the first copy runs. A batch is delivered
   again only when the process stops before the confirming call, and on the next start `launch({ dropPendingUpdates:
   true })` discards everything queued. Telegram keeps unconfirmed updates for at most 24 h (Bot API, "Getting
   updates"). A webhook would be redelivered on a non-2xx answer, but the plugin does not use one. The id of a message
   is `message_id`, unique within one chat of one bot. In a private chat `chat.id` is the user id, the same for every
   bot. `update_id` identifies the update, not the message.
2. **WhatsApp (Baileys, the WhatsApp Web protocol, not the Cloud API).** Baileys sends the delivery receipt before it
   emits `messages.upsert` (`messages-recv.js` `handleMessage`), and the plugin's listener does not wait for Buddy. The
   server sends a message again when it did not get the receipt, for example after the connection dropped. The copy
   comes after the reconnect, as an offline message (`type: 'append'`, which the plugin does not filter), while the
   first copy may still be running in the same process. A message that failed to decrypt first arrives as a stub
   without `message` (skipped by the plugin) and again, decrypted, with the same `key.id` after a retry request. The id
   is `msg.key.id`, chosen by the sender's client. The platform documents no upper bound for queued messages. A
   redelivery normally comes within seconds or minutes of the reconnect.
3. **Discord (gateway).** discord.js resumes a dropped session, and the gateway replays the events after the last
   sequence number the client reported. The gateway does not promise exactly-once delivery, so a copy is rare but
   possible, and only within the resume window of a few minutes. A full re-identify drops missed events instead of
   replaying them. The handler is fire-and-forget, so a copy can arrive while the first one runs. The id is
   `message.id`, a snowflake that is unique across Discord.
4. **The ledger is per conversation and lives 24 h** after the claim. Every plugin maps a chat to its conversation in
   memory (`userConversations`, `jidConversations`, `channelConversations`). The maps survive a plugin restart
   (config change) but not a backend restart, after which the same chat gets a new conversation. A backend restart
   also turns every `pending` row into `failed` (`failInterrupted`).
5. **What the service does with a known key** (PR #1852, #1923): `completed` returns the stored assistant message,
   `pending` throws `BuddyMessageInProgressException` (409), `failed` throws `BuddyMessageRequestFailedException` with
   the stored status and `actionsMayHaveRun`, different content throws `BuddyIdempotencyKeyReusedException` (422). A
   fresh failure with a key of status ≥ 500 throws the same `BuddyMessageRequestFailedException` class, so a plugin
   cannot tell a replayed failure from a fresh one by the error alone. The returned message of a `completed` key looks
   like any other reply.
6. **The plugins' replies are fixed English strings** (`getSendFailureReply`, the `/start` greeting, the authorization
   refusal). No plugin has a "still working" message.

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| D1 | **Key = UUID v5 of `JSON.stringify([platform, ...ids])`** in a fixed namespace `BUDDY_PLATFORM_MESSAGE_KEY_NAMESPACE` (a constant UUID in `buddy.constants.ts`), built by `getBuddyPlatformMessageKey(platform, ...ids)` in `buddy.utils.ts`, with `uuid`'s `v5`. | Deterministic, so every copy of a message gives the same key. The ledger keeps one format (a 36-character UUID), and the service does not need to accept free-form keys. A JSON array cannot be confused by ids that contain `:` (WhatsApp JIDs can). |
| D2 | **Ids per platform.** Telegram: `['telegram', botId, chatId, messageId]` with `ctx.botInfo.id`, `ctx.chat.id`, `ctx.message.message_id`. WhatsApp: `['whatsapp', remoteJid, key.id]`. Discord: `['discord', channelId, message.id]`. | Fact 1: `message_id` is unique only within one chat of one bot, and a private `chat.id` is the same for every bot. Without the bot id, replacing the bot token would let the new bot's message 1 hit the old bot's message 1 within 24 h in the same conversation (the map survives the restart), so a new message could be swallowed as a repeat. `update_id` is not used because it names the update, not the message. WhatsApp ids are chosen by the sender, so the chat is part of the key. The Discord snowflake alone is unique, the channel id costs nothing. |
| D3 | **A WhatsApp message without `key.id` is sent without a key**, as today, with a `debug` log. | Baileys always sets it. Dropping the message would be worse than not deduplicating it. |
| D4 | **Service change: one optional callback `onRepeat?: (kind: 'completed' \| 'pending' \| 'failed') => void` on `BuddySendMessageOptions`,** called right after a claim that is not `new`, before the stored reply or error. Nothing else in the service changes. | Fact 5: without it a plugin cannot tell a stored reply or a replayed failure from a fresh one. Returning a result object would change the signature that the admin controller, the audio path and the tests use, and #1853 is changing the same method in parallel. A callback is three lines next to the existing repeat log. |
| D5 | **A repeat sends nothing to the chat**, whatever its kind. `pending`: the first copy is running and will reply. `completed`: the first copy already replied (fact 1-3: a copy can arrive only after the first was received in the same process, and the reply is sent right after the commit). `failed`: the first copy already sent the failure text. The plugin logs one `debug` line with the platform, the chat id and the kind. | Acceptance: no second reply. A "still working" message would be a new string in three plugins (fact 6) for a case the user does not cause and normally never sees. Re-sending a stored reply or a failure text would duplicate it. |
| D6 | **`BuddyIdempotencyKeyReusedException` is treated as a repeat**: no reply, a `warn` log without the content. | It means the same platform message id arrived with different text. The plugins skip edits (Telegram `edited_message` and Discord `messageUpdate` are not handled, a WhatsApp edit has no text the plugin extracts), so this should not happen. Answering "please try again" would be misleading, since the id was already processed. |
| D7 | **The key goes into the existing ledger, no schema change and no migration.** | The ledger (PR #1852) already stores any string key per conversation. |
| D8 | **The Telegram text handler moves out of the `startBot` closure into `handleTextMessage(ctx)`,** with a narrow context type, so it can be tested without Telegraf. The handler body is otherwise unchanged. | The other two plugins already have a `handleMessage` method. |
| D9 | **No age limit on platform messages.** | Fact 1-3: a redelivery arrives within minutes, far inside the 24 h ledger window. A message queued for more than 24 h would be a first delivery (the backend never received it), and whether to drop stale commands is a product choice, not part of this issue (open question 2). |
| D10 | **No change to the admin, the panel, the HTTP API or the OpenAPI spec.** | The callback is not part of the DTO, and the bots call the service directly. |

## Open questions

1. **A backend restart between two copies** gives the second copy a new conversation (fact 4), so the ledger cannot
   match it. **Recommended default: accept.** Telegram drops queued updates on start, Baileys acknowledges before
   the handler runs, and a fresh Discord session does not replay old events, so this needs a crash in a window of
   milliseconds. Persisting the chat → conversation maps is a separate change.
2. **Stale commands.** A WhatsApp message queued while the backend was off for days runs when it finally arrives.
   **Recommended default: leave as is** and raise an issue if dropping old messages is wanted.
3. **Found while reading, out of scope:** Telegraf's default `handlerTimeout` is 90 s and its default error handler
   rethrows, which ends long polling. A Buddy send that takes longer than 90 s therefore stops the Telegram bot while
   the plugin still reports `started`. The plugin also awaits `bot.launch()`, which in Telegraf 4.16 resolves only
   when polling stops. **Recommended default: a separate issue.**

## Global Constraints

- PR title `feat(backend): use platform message ids as buddy idempotency keys in the bot plugins`, body
  `Closes #1854`. Commits `<type>(backend): <lowercase subject>` ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push to `main`. Never use bare `git stash`.
- No migration (D7). No generated file changes.
- Logs name the platform, the chat id, the conversation id and the claim kind only. Never the key, the message text,
  a token or a phone number beyond what the plugins already log.
- Backend style: tabs, single quotes, semicolons, print width 120, imports external → `../` → `./`.
- Checks from `apps/backend`: `pnpm exec jest <spec paths>`, `pnpm exec tsc --noEmit -p tsconfig.json`,
  `pnpm exec eslint <touched files>`, `pnpm exec prettier --check <touched files>`.

## Review Focus

1. **A repeat while the first copy runs.** The second copy must not reach the LLM and must not reply, and the first
   copy must still reply once.
2. **A repeat after the first copy completed or failed.** No second reply and no failure text.
3. **Two different messages with the same text** in one chat must both run (different ids, different keys).
4. **A Telegram bot token change** must not make a new message look like a repeat (D2).

---

### Task 1: Key helper and the service callback

**Files:**
- Modify: `apps/backend/src/modules/buddy/buddy.constants.ts`, `buddy.utils.ts`,
  `services/buddy-conversation.service.ts`
- Test: `apps/backend/src/modules/buddy/buddy.utils.spec.ts`, `services/buddy-conversation.service.spec.ts`

- [ ] **Step 1: Failing tests.** `getBuddyPlatformMessageKey`: the same ids give the same key, a different platform,
  chat or message id gives a different key, the key is a valid UUID (version 5), and `['a:b', 'c']` differs from
  `['a', 'b:c']`. `sendMessage`: `onRepeat` is called with `completed`, `pending` and `failed` for those claims (before
  the stored reply is returned or the error thrown), and not for a `new` claim or a send without a key.
- [ ] **Step 2: Implement** the namespace constant, the helper and the `onRepeat` call next to the existing repeat log.
- [ ] **Step 3: Run** the two specs, `tsc`, eslint and prettier on the touched files. Commit
  `feat(backend): report repeated buddy message keys to the caller`.

### Task 2: Telegram

**Files:** Modify `apps/backend/src/plugins/buddy-telegram/platforms/telegram-bot.provider.ts`. Test
`telegram-bot.provider.spec.ts`.

- [ ] **Step 1: Failing tests** against `handleTextMessage` with a fake conversation service that keeps a real
  in-memory ledger (key → `pending` / `completed` / `failed`, calls `onRepeat`, throws the service's exceptions):
  the key passed is `getBuddyPlatformMessageKey('telegram', botId, chatId, messageId)`; a second copy while the first
  is running gets no reply and the fake's send body runs once, and the first copy then replies once; a copy after the
  first completed gets no reply; a copy after the first failed gets no second failure text; a different message id
  with the same text runs again; the same message id under another bot id runs again; a reused key with other text
  gets no reply.
- [ ] **Step 2: Implement** D2, D5, D6, D8.
- [ ] **Step 3: Run** the spec and the checks. Commit `feat(backend): pass telegram message ids as buddy idempotency keys`.

### Task 3: WhatsApp

**Files:** Modify `apps/backend/src/plugins/buddy-whatsapp/platforms/whatsapp-bot.provider.ts`. Test
`whatsapp-bot.provider.spec.ts`.

- [ ] **Step 1: Failing tests** against `handleMessage` with the same fake and a fake socket: the key is
  `getBuddyPlatformMessageKey('whatsapp', jid, key.id)`; the repeat-while-running, after-completed, after-failed,
  different-id and reused-key cases as in Task 2; a message without `key.id` is sent without a key (D3).
- [ ] **Step 2: Implement** D2, D3, D5, D6.
- [ ] **Step 3: Run** the spec and the checks. Commit `feat(backend): pass whatsapp message ids as buddy idempotency keys`.

### Task 4: Discord

**Files:** Modify `apps/backend/src/plugins/buddy-discord/platforms/discord-bot.provider.ts`. Test
`discord-bot.provider.spec.ts`.

- [ ] **Step 1: Failing tests** against `handleMessage` with the same fake and a fake channel: the key is
  `getBuddyPlatformMessageKey('discord', channelId, message.id)`, then the same cases as Task 2.
- [ ] **Step 2: Implement** D2, D5, D6.
- [ ] **Step 3: Run** the spec and the checks. Commit `feat(backend): pass discord message ids as buddy idempotency keys`.

### Task 5: Verification and PR

- [ ] All buddy module and buddy plugin specs, backend `tsc --noEmit`, `pnpm run lint:js`.
- [ ] Review the diff against the acceptance list and the Review Focus. No e2e: no HTTP endpoint changes.
- [ ] Open the PR with `Closes #1854`, the decisions above, the tests run, and what was not tested (live Telegram,
  WhatsApp and Discord).
