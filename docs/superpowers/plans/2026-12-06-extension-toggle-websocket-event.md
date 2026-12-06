# Extension Toggle Websocket Event Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the backend announces every committed write of an extension's enabled state on the websocket, and the admin
extensions store applies it. A plugin enable or disable that commits after the admin gave up on its request then
updates the extensions switch and runs the onboarding follow-up (discovery after an enable, device cleanup after a
disable) without the admin reading the plugin again on a timer (#1836, follow-up of the declined DiffNode threads on
PR #1835).

**Architecture:** every path that stores an extension's `enabled` flag ends in `ConfigService.setModuleConfig` or
`setPluginConfig`, which already emit `ConfigModule.Configuration.Changed` (`{ source, type }`) after the config file is
saved. A new listener in the extensions module reacts to that event, builds the extension with
`ExtensionsService.findOne(source)`, and for a toggleable extension emits `ExtensionsModule.Extension.Updated` with
`{ type, kind, enabled }`. The websocket gateway forwards every bus event. The new prefix goes to the owner/admin room
only, like the extensions REST API. In the admin, the extensions module handles the event by setting `enabled` on the
entry the store holds, and re-reads the store after a reconnect. The timed-out toggle paths read the plugin once, and
then wait for the store to show the change instead of reading it again after 5 s.

**Tech Stack:** NestJS 11 + `@nestjs/event-emitter` (EventEmitter2), Socket.IO gateway, Jest. Vue 3, Pinia,
`watch` in a detached `effectScope`, Vitest (jsdom, fake timers) with `@vue/test-utils`.

**Spec:** issue #1836 (its acceptance list is the contract). The DiffNode threads on PR #1835 that it resolves:
`discussion_r4814031613` (`useExtensionActions.ts`), `r4814031619` (`step-integrations.vue`), `r4816256474`
(`reconcile-enabled.ts:37`) and `r4816864434` (`step-integrations.vue:667`, cleanup racing a later enable). Code read:
`apps/backend/src/modules/extensions/services/extensions.service.ts` (`updateEnabled`, `findOne`, `build*Extension`),
`extensions-bulk.service.ts`, `controllers/extensions.controller.ts`, `modules/config/services/config.service.ts`
(`setPluginConfig` L443–505, `setModuleConfig` L635–687), `modules/config/controllers/config.controller.ts`,
`modules/mcp/listeners/mcp-config.listener.ts` (listener pattern),
`modules/websocket/gateway/websocket.gateway.ts` (`handleBusEvent`, `ADMIN_ONLY_EVENT_PREFIXES` L412),
`apps/admin/src/modules/config/config.module.ts` + `utils/config-change-event.ts` (event handler pattern),
`modules/notifications/notifications.module.ts` (admin-only event + `dataRefreshRegistry`),
`common/services/data-refresh.ts`, `modules/extensions/store/extensions.store.ts`,
`modules/extensions/utils/reconcile-enabled.ts`, `composables/useExtensionActions.ts`,
`modules/onboarding/components/step-integrations.vue` (`isPluginBackOn`, `removePluginDevices`, `afterToggle`,
`onToggle`, `commit`).

## Paths that change an extension's enabled state (facts the decisions rely on)

1. `PATCH /extensions/:type` → `ExtensionsService.updateEnabled` → `ConfigService.updateModuleConfig` /
   `updatePluginConfig` → `setModuleConfig` / `setPluginConfig`. The admin extensions page and the onboarding step both
   use this endpoint through `extensionsStore.update`.
2. `POST /extensions/bulk-update` → `ExtensionsBulkService.setEnabled` → `updateEnabled` once per type (path 1).
3. `PATCH /config/plugin/:type` and `PATCH /config/module/:type` (`ConfigController`) accept `enabled`, because every
   plugin config DTO extends `UpdatePluginConfigDto`. They also end in `set*Config`.
4. Plugins that write their own config (`devices-homekit`, `remote-access-cloudflare-tunnel`, `buddy` OAuth callback)
   and `system` onboarding (`setModuleConfig(SYSTEM_MODULE_NAME, …)`, not toggleable) call `set*Config` too.
5. There is no CLI command that changes `enabled`. The extensions CLI only starts, stops and lists managed services.
6. `set*Config` saves the file, reloads the cache, then calls
   `eventEmitter.emit(EventType.CONFIG_UPDATED, { source, type: 'module' | 'plugin' })` synchronously, before the HTTP
   response is written. EventEmitter2 calls `@OnEvent` listeners synchronously, so an exception thrown by a listener
   would propagate out of `set*Config` and fail the request after the write was committed.
7. `WebsocketGateway` subscribes with `eventEmitter.onAny` and forwards every bus event that is not internal. Events
   matching `ADMIN_ONLY_EVENT_PREFIXES` go to `ADMIN_ROOM` (owner/admin user sockets, joined at connection), the rest
   to the display room and the exchange room. Websocket events are not part of the OpenAPI document.
8. The admin socket client delivers every message to each `sockets.on('event', …)` handler. Socket.IO does not replay
   events missed while disconnected. `DataRefreshRegistry` runs every registered handler after a reconnect or wake.

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| Q1 | **Emit from a listener on `CONFIG_UPDATED`, not from `ExtensionsService.updateEnabled`.** New `ExtensionStateListener` (`apps/backend/src/modules/extensions/listeners/extension-state.listener.ts`) with `@OnEvent(ConfigEventType.CONFIG_UPDATED) onConfigUpdated(event)`. | Facts 1–4: every path ends in `set*Config`, so one listener covers the extensions API, bulk, the config API and plugin-internal writes. Emitting in `updateEnabled` would miss path 3. |
| Q2 | **Event `ExtensionsModule.Extension.Updated`** (`EventType.EXTENSION_UPDATED` in the backend `extensions.constants.ts`), payload `ExtensionUpdatedEventPayload { type: string; kind: ExtensionKind; enabled: boolean }`. | The issue requires no secrets or configuration values. The flag is all a receiver needs. The other fields of `ExtensionModel` come from registration metadata and do not change on a config write. The `Module.Entity.Verb` name matches `NotificationsModule.Notification.Updated`. The admin already has `EXTENSIONS_MODULE_EVENT_PREFIX = 'ExtensionsModule.'`. |
| Q3 | **Stateless: emitted after every committed module/plugin config write of a toggleable extension, with its current `enabled`, whether or not the flag changed.** Skipped when the event is not `module`/`plugin`, when `findOne(source)` throws (a config type with no registered extension), and when `canToggleEnabled` is false. | A late commit can never be suppressed by a stale "previous value". A snapshot (the `McpConfigListener` pattern) would need seeding for every extension at boot. Receivers apply the value idempotently, and config writes are rare. See open question 1. |
| Q4 | **The listener catches and logs everything (`logger.warn` with the type only) and never rethrows.** | Fact 6: a throw would fail a request whose write is already committed. |
| Q5 | **`'ExtensionsModule.'` is added to `ADMIN_ONLY_EVENT_PREFIXES`.** | The extensions REST API requires owner or admin. A USER-role socket in the exchange room and panel displays must not receive it, as for `AutomationsModule.`. |
| Q6 | **No panel (Flutter) change.** | The panel uses no extensions endpoint or store. It joins the display room, which never receives admin-only events. Its config handling (`ConfigModule.Configuration.Changed`) is unchanged. |
| Q7 | **Admin store action `applyEnabled(payload: { type: string; enabled: boolean }): IExtension \| null`.** It sets `enabled` on the entry the store holds (spread, then `ExtensionSchema` parse like `set`) and returns it. When the store holds no entry for that type it returns `null` and inserts nothing. It does not look at `semaphore.updating`. | The event lacks the fields needed for a new entry (name, kind metadata). An entry the store does not hold will come with the next list read. An in-flight `update` of the same type ends with the server's own answer, which carries the same or a later committed value. |
| Q8 | **Handler `handleExtensionChangeEvent(data, { extensionsStore, logger })` in `apps/admin/src/modules/extensions/utils/extension-change-event.ts`**, registered in `extensions.module.ts` with `sockets.on('event', …)`. It ignores events without the prefix, and for `EXTENSION_UPDATED` requires a non-empty string `type` and a boolean `enabled`. Otherwise it `logger.warn`s with the event name only and ignores the event. It never logs the payload. | Same shape and testability as `handleConfigChangeEvent`. |
| Q9 | **The extensions store gets `isLoaded()` (`firstLoadFinished() \|\| findAll().length > 0`) and `refresh()` (`fetch()`), and the module registers `dataRefreshRegistry.register(extensionsAdminModuleKey, () => refreshLoadedStores([extensionsStore]))`.** | Fact 8: an event missed while the socket was down is replaced by a re-read when it comes back. Same contract as `config-plugins.store.ts`. |
| Q10 | **`reconcile-enabled.ts` and `EXTENSION_TOGGLE_RECONCILE_DELAY_MS` are deleted. They are replaced by `utils/settle-enabled.ts` with two functions:** `readExtensionEnabled(store, type, enabled): Promise<boolean>` (one `store.get`, `false` on error or other state) and `waitForExtensionEnabled(store, type, enabled, timeoutMs = EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS): Promise<boolean>`. | A timed read is what the DiffNode threads rejected. With Q7–Q9 the store learns a late commit by itself. No compatibility alias is kept. |
| Q11 | **`waitForExtensionEnabled` watches the store (Vue `watch` with `flush: 'sync'` in a detached `effectScope(true)`, so it outlives a component).** It resolves `true` as soon as `store.data[type]?.enabled === enabled` (checked immediately as well). It resolves `false` when `store.semaphore.updating` starts to include `type` (a newer toggle of the same extension took over). When `timeoutMs` passes, it makes **one final** `readExtensionEnabled` and resolves its result. The scope and timer are disposed on every outcome. `EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS = 60_000`. | The event (or the reconnect re-read) settles the wait. The single read at the end is the fallback for a socket that never delivered anything (blocked websocket, never connected). It is one bounded read per unknown outcome, not polling. 60 s is longer than the 30 s admin request limit, so a request still running on the backend when the admin gave up has committed or failed by then. See open question 2. |
| Q12 | **Extensions page (`useExtensionActions.toggleEnabled`): on `isApiRequestTimeout(error)` it keeps the `requestTimedOut` flash, awaits `readExtensionEnabled`, and when that is `false` starts `void waitForExtensionEnabled(…)` without awaiting it.** It returns `false` as today. | The switch is bound to the store, so a late event updates it with nothing else to run. The wait only gives the final fallback read. The caller is no longer held for 5 s. |
| Q13 | **Onboarding (`onToggle`): after an unknown outcome it awaits `readExtensionEnabled`. `true` → `afterToggle` as today. `false` → the row is released (the existing `finally` removes it from `togglingPlugins`) and a late follow-up is started: `void waitForExtensionEnabled(extensionsStore, type, enabled).then(lateApplied)`. When the wait resolves `true`, `lateApplied` deletes the suggestion for an enable (`delete suggestions[type]`) and calls `afterToggle(type, enabled)`.** `afterToggle` keeps its guards: the enable follow-up only while mounted, the disable cleanup also after unmount, with `isPluginBackOn` checked before each delete. | Holding the row for up to 60 s would hold Next, so the row now shows the state the backend last reported. A late commit then drives the same follow-up as a success. A newer toggle of the same plugin ends the wait (Q11), so a stale follow-up cannot run after it. |
| Q14 | **`isPluginBackOn` is unchanged.** | It reads the store, which now also learns enables made in another browser or tab (through the event), so the remaining cross-client window in `r4816864434` is closed. At most one delete that was already sent can still overlap an enable, which the client cannot cancel (recorded on #1835). |
| Q15 | **No backend migration, no OpenAPI change, no new UI text.** | The event is not in the OpenAPI document (fact 7), nothing is stored in the database, and the existing `requestTimedOut` / `enableFailed` messages stay. |

## Open questions

1. **Emit only when the flag changed?** Recommended default: no (Q3). Every module/plugin config write of a toggleable
   extension sends one small admin-only event. If that turns out to be noisy, the listener can keep a per-type
   snapshot seeded on `onApplicationBootstrap`, as `McpConfigListener` does, without changing the event contract.
2. **`EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS = 60_000`.** Recommended default: keep it. It only bounds the fallback read and
   the background watcher. Late commits are delivered by the event whatever its value.
3. **Config reset and reload (`CONFIG_RESET` on factory reset, `CONFIG_RELOAD` after a backup restore) emit no extension
   event.** Recommended default: out of scope. A factory reset ends the session, and a restore reloads the backend. The
   reconnect re-read (Q9) brings the store up to date afterwards. Open a follow-up if a restore without a backend
   restart appears.
4. **A late event for a type the store does not hold is dropped (Q7).** Recommended default: keep it. Fetching it
   instead (`get`) would need a guard against reading during the first list load.

## Global Constraints

- PR title `feat(cross): emit a websocket event when an extension is enabled or disabled`, body `Closes #1836`.
  Commits use `<type>(backend|admin): <lowercase subject>` and end with the trailer
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never use bare `git stash`. Never push to `main`.
- Never edit generated files (`spec/api/v1/openapi.json`, `apps/backend/src/spec/`, `apps/admin/src/openapi.ts`,
  `apps/panel/lib/api/`, `apps/panel/lib/spec/`). `openapi.ts` is gitignored: run `pnpm run generate:openapi` before
  the admin `type-check` if it is absent. In a fresh worktree run `pnpm install` first.
- No migration. Never modify an existing migration.
- The event payload is exactly `{ type, kind, enabled }`. No configuration value, secret, URL or token is sent, logged
  or shown. Log lines name the extension type and event name only, never a payload.
- No new UI string. If one turns out necessary, add it in all six locales (`cs-CZ`, `de-DE`, `en-US`, `es-ES`,
  `pl-PL`, `sk-SK`) under a key, and never show a backend message.
- Backend style: tabs, single quotes, semicolons, print width 120. Admin: print width 150. Imports external → `../` → `./`.
- Tests never touch the network. Admin timers are faked with `vi.useFakeTimers()` and restored with `vi.useRealTimers()`.
- Checks before each commit, from the repo root:
  backend `pnpm --filter ./apps/backend exec jest <spec paths>`, `pnpm --filter ./apps/backend exec eslint <touched files>`,
  `pnpm --filter ./apps/backend exec prettier --check <touched files>`;
  admin `pnpm --filter ./apps/admin exec vitest run <spec paths>`, `pnpm --filter ./apps/admin run type-check`,
  `pnpm --filter ./apps/admin exec eslint <touched files>`, `pnpm --filter ./apps/admin exec prettier --check <touched files>`.

## Review Focus

1. **A listener exception fails a committed config write** (fact 6). Task 1 has a test where `findOne` throws an
   unexpected error and `onConfigUpdated` must return without throwing.
2. **The event leaks to a USER socket or a display.** Task 2 asserts owner/admin only, like `AutomationsModule.`.
3. **A config write that is not an enabled change (e.g. a Home Assistant token update) sends the token.** The payload
   must be built from `ExtensionModel` fields only. Task 1 asserts the emitted payload `toStrictEqual` the three keys.
4. **A stale late follow-up runs after a newer toggle.** A late disable must not clean up after the user enabled the
   plugin again in the step. Task 4 tests that a newer `update` ends the wait with `false`, and Task 5 that no cleanup
   runs.
5. **A watcher that never settles** (no event, socket down). Task 4 tests the single final read at the timeout and that
   no further read happens after it.

---

### Task 1: Backend listener that emits `ExtensionsModule.Extension.Updated`

**Files:**
- Modify: `apps/backend/src/modules/extensions/extensions.constants.ts` (add `EventType`, `ExtensionUpdatedEventPayload`)
- Create: `apps/backend/src/modules/extensions/listeners/extension-state.listener.ts`,
  `apps/backend/src/modules/extensions/listeners/extension-state.listener.spec.ts`
- Modify: `apps/backend/src/modules/extensions/extensions.module.ts` (add `ExtensionStateListener` to `providers`)

**Interfaces:**
- Produces:

```ts
export enum EventType { EXTENSION_UPDATED = 'ExtensionsModule.Extension.Updated' }
export interface ExtensionUpdatedEventPayload { type: string; kind: ExtensionKind; enabled: boolean }
@Injectable() export class ExtensionStateListener {
	constructor(extensionsService: ExtensionsService, eventEmitter: EventEmitter2);
	@OnEvent(ConfigEventType.CONFIG_UPDATED) onConfigUpdated(event?: { source?: string; type?: string }): void;
}
```

- [ ] **Step 1: Write the failing tests** in `extension-state.listener.spec.ts`. Build a testing module with
  `EventEmitterModule.forRoot()`, `ExtensionStateListener`, and `{ provide: ExtensionsService, useValue: { findOne: jest.fn() } }`.
  Call `await app.init()` so `@OnEvent` is wired, spy `jest.spyOn(eventEmitter, 'emit')`, and trigger the listener by
  emitting `ConfigEventType.CONFIG_UPDATED` on the real emitter.

```ts
it('emits ExtensionsModule.Extension.Updated with only type, kind and enabled for a toggleable plugin', ...);
  // findOne → { type: 'devices-shelly-ng-plugin', kind: 'plugin', enabled: false, canToggleEnabled: true, name: 'Shelly', links: {...} }
  // emit CONFIG_UPDATED { source: 'devices-shelly-ng-plugin', type: 'plugin' }
  // → emit called with EventType.EXTENSION_UPDATED and a payload toStrictEqual({ type: 'devices-shelly-ng-plugin', kind: 'plugin', enabled: false })
it('emits for a toggleable module', ...);                        // type: 'module', kind 'module', enabled true
it('emits even when the flag did not change', ...);              // same CONFIG_UPDATED twice → two EXTENSION_UPDATED emits
it('emits nothing for an extension that cannot be toggled', ...); // canToggleEnabled false (e.g. 'system-module')
it('emits nothing for a config type with no registered extension', ...);   // findOne throws ExtensionNotFoundException
it.each([undefined, { source: 'x', type: 'section' }, { type: 'plugin' }, { source: '', type: 'plugin' }])(
  'ignores the config event %p', ...);                           // findOne not called
it('never throws into the config write when building the extension fails', ...);
  // findOne throws new Error('boom') → eventEmitter.emit(CONFIG_UPDATED, …) does not throw; no EXTENSION_UPDATED emit
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/backend exec jest src/modules/extensions/listeners/extension-state.listener.spec.ts`.
  Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the constants and the listener per Q1–Q4. Import the config enum as
  `import { EventType as ConfigEventType } from '../../config/config.constants'` (as `managed-service-manager.service.ts`
  does). Build the payload explicitly from `extension.type`, `extension.kind` and `extension.enabled`. Wrap the body in
  `try/catch`: `ExtensionNotFoundException` → `logger.debug`, anything else → `logger.warn` naming `source` only. Add the
  provider to `ExtensionsModule`.
- [ ] **Step 4: Run** the same command plus `src/modules/extensions` and `src/modules/config`. Expected: PASS. Then eslint
  and prettier on the touched files.
- [ ] **Step 5: Commit** `feat(backend): emit an extension updated event after its config is stored`

### Task 2: Route extension events to owner and admin sockets only

**Files:**
- Modify: `apps/backend/src/modules/websocket/gateway/websocket.gateway.ts:412` (`ADMIN_ONLY_EVENT_PREFIXES` gains
  `'ExtensionsModule.', // Extensions are owner/admin-only, like their REST API`)
- Test: `apps/backend/src/modules/websocket/gateway/websocket.gateway.spec.ts` (`describe('admin-only event routing (ADMIN_ROOM)')`)

**Interfaces:**
- Consumes: Task 1 `EventType.EXTENSION_UPDATED`.

- [ ] **Step 1: Write the failing test** next to the `AutomationsModule` case:

```ts
it('delivers an ExtensionsModule event to an owner socket and an admin socket only', () => {
	emitBusEvent(ExtensionsEventType.EXTENSION_UPDATED, { type: 'devices-shelly-ng-plugin', kind: 'plugin', enabled: false });
	// ownerSocket.emit and adminSocket.emit called once; userSocket.emit and displaySocket.emit not called
});
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/backend exec jest src/modules/websocket/gateway/websocket.gateway.spec.ts`.
  Expected: the new test FAILS (the user socket receives it through the exchange room).
- [ ] **Step 3: Implement** the prefix per Q5.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then eslint and prettier.
- [ ] **Step 5: Commit** `feat(backend): deliver extension events to owner and admin sockets only`

### Task 3: Admin store applies the event and re-reads after a reconnect

**Files:**
- Modify: `apps/admin/src/modules/extensions/extensions.constants.ts` (add `export enum EventType { EXTENSION_UPDATED = 'ExtensionsModule.Extension.Updated' }`)
- Modify: `apps/admin/src/modules/extensions/store/extensions.store.ts`, `extensions.store.types.ts` (`applyEnabled`, `isLoaded`, `refresh`;
  `IExtensionsApplyEnabledActionPayload { type: IExtension['type']; enabled: boolean }`)
- Create: `apps/admin/src/modules/extensions/utils/extension-change-event.ts`, `extension-change-event.spec.ts`
- Modify: `apps/admin/src/modules/extensions/extensions.module.ts` (inject `sockets` and `dataRefreshRegistry`, register both per Q8–Q9)
- Test: `apps/admin/src/modules/extensions/store/extensions.store.spec.ts`

**Interfaces:**
- Produces:

```ts
applyEnabled: (payload: IExtensionsApplyEnabledActionPayload) => IExtension | null;   // store action
isLoaded: () => boolean;  refresh: () => Promise<unknown>;                              // IRefreshableStore
export const handleExtensionChangeEvent: (
	data: { event: string; payload: Record<string, unknown> },
	targets: { extensionsStore: { applyEnabled: (payload: { type: string; enabled: boolean }) => unknown };
	           logger: { warn: (message: string, ...args: unknown[]) => void } },
) => void;
```

- [ ] **Step 1: Write the failing tests.** In `extensions.store.spec.ts`:

```ts
it('applyEnabled sets enabled on the entry it holds and keeps every other field', ...);   // set a full entry enabled true → applyEnabled false → findByType(...) equals entry with enabled false
it('applyEnabled inserts nothing and returns null for a type it does not hold', ...);
it('applyEnabled applies while an update of the same type is in flight', ...);            // semaphore.updating includes type → still applied
it('isLoaded is false before any read and true after fetch', ...);
it('refresh re-reads the list', ...);                                                       // refresh() → GET /modules/extensions/extensions called
```

In `extension-change-event.spec.ts`:

```ts
it('applies the enabled state of an ExtensionsModule.Extension.Updated event', ...);    // applyEnabled({ type: 'devices-shelly-ng-plugin', enabled: false })
it('ignores events of other modules', ...);                                             // 'ConfigModule.Configuration.Changed' → applyEnabled not called, no warn
it.each([null, {}, { type: '', enabled: true }, { type: 'x' }, { type: 'x', enabled: 'false' }])(
  'ignores and warns for the malformed payload %p', ...);                               // applyEnabled not called; warn called; warn args do not contain the payload
it('warns about an unknown ExtensionsModule event', ...);
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/extensions/store/extensions.store.spec.ts src/modules/extensions/utils/extension-change-event.spec.ts`.
  Expected: FAIL.
- [ ] **Step 3: Implement** per Q7–Q9. `applyEnabled` validates with `ExtensionSchema.safeParse({ ...existing, enabled })`
  and on failure `logger.error`s and returns `null`. In `extensions.module.ts`, follow `config.module.ts:78-85`:
  `dataRefreshRegistry.register(extensionsAdminModuleKey, (): Promise<void> => refreshLoadedStores([extensionsStore]))` and
  `sockets.on('event', (data) => handleExtensionChangeEvent(data, { extensionsStore, logger }))`.
- [ ] **Step 4: Run** the same command plus `src/modules/extensions`. Expected: PASS. Then `type-check`, eslint, prettier.
- [ ] **Step 5: Commit** `feat(admin): apply extension updated events to the extensions store`

### Task 4: Replace the timed re-read with an event-driven wait

**Files:**
- Create: `apps/admin/src/modules/extensions/utils/settle-enabled.ts`, `settle-enabled.spec.ts`
- Modify: `apps/admin/src/modules/extensions/extensions.constants.ts` (add `EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS = 60_000`
  with a comment per Q11; the old constant and helper stay until Task 5, their last user)
- Modify: `apps/admin/src/modules/extensions/composables/useExtensionActions.ts` (Q12)
- Test: `apps/admin/src/modules/extensions/composables/useExtensionActions.spec.ts`

**Interfaces:**
- Consumes: Task 3 (the store is updated by the event and by `refresh`).
- Produces:

```ts
interface ISettleEnabledStore {
	get: (payload: { type: string }) => Promise<unknown>;
	data: Record<string, { enabled: boolean } | undefined>;
	semaphore: { updating: string[] };
}
export const readExtensionEnabled: (store: ISettleEnabledStore, type: string, enabled: boolean) => Promise<boolean>;
export const waitForExtensionEnabled: (store: ISettleEnabledStore, type: string, enabled: boolean, timeoutMs?: number) => Promise<boolean>;
```

- [ ] **Step 1: Write the failing tests** in `settle-enabled.spec.ts`. The store is
  `reactive({ data: { p: { enabled: true } }, semaphore: { updating: [] as string[] }, get: vi.fn() })`. Fake timers.

```ts
it('readExtensionEnabled resolves true when one read shows the requested state', ...);   // get called once
it('readExtensionEnabled resolves false when the read shows the other state or fails', ...);
it('waitForExtensionEnabled resolves true at once when the store already shows the state', ...);   // get not called
it('waitForExtensionEnabled resolves true when the store changes later, without reading', ...);
  // store.data.p.enabled = false after 20_000 → resolves true; get not called
it('waitForExtensionEnabled resolves false when a newer update of the same extension starts', ...);
  // store.semaphore.updating.push('p') → resolves false; a later data change does not flip it
it('waitForExtensionEnabled reads once when the timeout passes and resolves that read', ...);
  // advance EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS - 1 → pending, get not called; +1 → get called once → resolves per the read
it('waitForExtensionEnabled stops watching and reading once settled', ...);
  // after resolving true, advance 2 × timeout and change data → get not called, no further effect
```

In `useExtensionActions.spec.ts` replace the reconcile cases:

```ts
it('after a timeout reads the extension once and returns without waiting for a delay', ...);
  // update rejects ApiRequestTimeoutError; get leaves enabled unchanged → toggleEnabled resolves false
  // without advancing timers; get called once; flash 'application.messages.requestTimedOut'
it('after a timeout a later event shows the change in the store without another read', ...);
  // after toggleEnabled resolved, extensionsStore.applyEnabled({ type, enabled }) → findByType(type).enabled === enabled; get still called once
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/extensions/utils/settle-enabled.spec.ts src/modules/extensions/composables/useExtensionActions.spec.ts`.
  Expected: FAIL.
- [ ] **Step 3: Implement** `settle-enabled.ts` per Q10–Q11. In `waitForExtensionEnabled`, create
  `const scope = effectScope(true)`, inside it
  `watch(() => [store.data[type]?.enabled, store.semaphore.updating.includes(type)] as const, check, { flush: 'sync', immediate: true })`,
  and one `setTimeout` that stops the scope and resolves `readExtensionEnabled(...)`. A shared `finish(result)` stops the
  scope, clears the timer and resolves once. Then update `useExtensionActions.toggleEnabled` per Q12.
- [ ] **Step 4: Run** the same command plus `src/modules/extensions`. Expected: PASS. Then `type-check`, eslint and
  prettier.
- [ ] **Step 5: Commit** `feat(admin): wait for the extension event instead of re-reading after a delay`

### Task 5: Onboarding runs the late follow-up from the store

**Files:**
- Modify: `apps/admin/src/modules/onboarding/components/step-integrations.vue` (`onToggle`, imports)
- Delete: `apps/admin/src/modules/extensions/utils/reconcile-enabled.ts`, `reconcile-enabled.spec.ts`
- Modify: `apps/admin/src/modules/extensions/extensions.constants.ts` (remove `EXTENSION_TOGGLE_RECONCILE_DELAY_MS`)
- Test: `apps/admin/src/modules/onboarding/components/step-integrations.spec.ts`

**Interfaces:**
- Consumes: Task 4 `readExtensionEnabled`, `waitForExtensionEnabled`, `EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS`.

- [ ] **Step 1: Rewrite the reconcile specs.** Make `mockExtensionsStore` `reactive({...})` (the `vi.fn` members stay as
  they are), drop the `EXTENSION_TOGGLE_RECONCILE_DELAY_MS` import, and simulate the event by setting
  `mockExtensionsStore.data[type].enabled` directly. The mock `update` does not touch `semaphore.updating`, so a
  test of a newer toggle pushes the type there in its `update` implementation, as the real store does. Cases (replacing the current ones at L962–L1036, L1123–L1172 and
  L1278–L1320):

```ts
it('drops the suggestion and starts discovery when the read after the deadline shows the plugin enabled', ...);
it('releases the row after one read that still shows the plugin disabled', ...);           // ElSwitch loading false; get called once
it('drops the suggestion and starts discovery when the enable commits later', ...);
  // after the row is released, data[type].enabled = true → suggestion gone; configPluginsStore.get called (afterToggle)
it('removes the plugin devices when a disable commits after the read', ...);
  // data[type].enabled = false later → devicesStore.fetch({ hidden: all }) called; remove called per device
it('removes the plugin devices when a disable commits after the step is unmounted', ...);
it('does not start discovery when an enable commits after the step is unmounted', ...);
it('removes nothing when the plugin is switched on again before a late disable commits', ...);
  // disable times out; user toggles on (update pending → semaphore.updating includes type) → later data change → devicesStore.fetch not called
it('removes nothing when no event arrives and the final read still shows the plugin enabled', ...);
  // advance EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS → get called twice in total; no cleanup
it('removes the plugin devices when no event arrives but the final read shows the disable applied', ...);
```

  Keep the `isPluginBackOn` cases (re-enabled while the list loads, an enable in flight, re-enabled between deletions)
  unchanged. They must still pass.
- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/onboarding/components/step-integrations.spec.ts`.
  Expected: the rewritten cases FAIL.
- [ ] **Step 3: Implement** Q13 in `onToggle`. Replace `reconcileExtensionEnabled` with `readExtensionEnabled`. When it
  is `false`, call `void waitForExtensionEnabled(extensionsStore, type, enabled).then(…)` with the late follow-up, and
  return. In the follow-up, wrap `afterToggle` in `try/catch` (best effort, as in the `onToggle` body). Update the
  comments that mention "a delayed second read". `commit()` needs no change: its `.then` still drops the suggestion
  when the read already showed the plugin enabled. Then delete the old helper, its spec and the old constant:
  `grep -rn "reconcileExtensionEnabled\|EXTENSION_TOGGLE_RECONCILE_DELAY_MS\|reconcile-enabled" apps/admin/src` must
  print nothing.
- [ ] **Step 4: Run** the same command plus `src/modules/extensions` and `src/modules/onboarding`. Expected: PASS. Then
  `type-check`, eslint and prettier.
- [ ] **Step 5: Commit** `feat(admin): run the onboarding follow-up when a late extension toggle commits`

### Task 6: Whole-repo verification

- [ ] **Step 1: Run** `pnpm --filter ./apps/backend exec jest src/modules/extensions src/modules/config src/modules/websocket`,
  `pnpm --filter ./apps/admin run test:unit`, `pnpm --filter ./apps/admin run type-check` and `pnpm run lint:js`.
  Expected: all green. Then `pnpm run generate:openapi` and `git status --porcelain spec/ apps/admin/src/openapi.ts`.
  Expected: no change (Q15).
- [ ] **Step 2: Manual check** (`pnpm run start:dev` plus the admin dev server, signed in as owner). Open the extensions
  page in two tabs. Disable a plugin in tab A: tab B's switch follows without a reload. In the browser dev tools of a
  USER-role session, confirm that no `ExtensionsModule.` frame arrives. Then enable a plugin with
  `PATCH /api/v1/modules/config/plugin/<type>` (`{ "data": { "type": "<type>", "enabled": true } }`): both tabs follow.
- [ ] **Step 3:** No commit unless a step needed a fix. A fix goes into its own task's area with its own test.

---

## Acceptance → tests

| #1836 acceptance | Tests |
|---|---|
| An event is emitted after the enabled state is stored, for every path that changes it (API, CLI, onboarding) | Task 1: emits on `CONFIG_UPDATED` for plugins and modules, which every path ends in (facts 1–5; the CLI changes no `enabled`). Existing `config.service.spec.ts:413, 665` pin that `set*Config` emits `CONFIG_UPDATED` after saving. Task 6 manual check over the config API |
| The admin extensions store updates the entry from the event; the extensions page and the onboarding step pick it up, including a disable's device cleanup | Task 3: `applyEnabled`, handler. Task 4: `useExtensionActions` late event. Task 5: late enable starts discovery, late disable removes devices, also after unmount |
| The event carries no secrets or configuration values | Task 1: payload `toStrictEqual` `{ type, kind, enabled }`. Task 2: owner/admin sockets only. Task 3: malformed payload warnings do not log the payload |
| Backend and admin unit tests cover the event and the store update | Tasks 1–5 |
| DiffNode `r4814031613`, `r4814031619`, `r4816256474` (late commit after the re-reads) | Task 4: late store change settles the wait without a read. Task 5: late commits drive the follow-up |
| DiffNode `r4816864434` (cleanup racing a later enable) | Task 5: "removes nothing when the plugin is switched on again before a late disable commits", plus the unchanged `isPluginBackOn` cases. The event now also reports enables from other clients (Q14) |

## Self-review notes

- Names used across tasks: backend `EventType.EXTENSION_UPDATED` (`'ExtensionsModule.Extension.Updated'`),
  `ExtensionUpdatedEventPayload`, `ExtensionStateListener.onConfigUpdated`; admin `EventType.EXTENSION_UPDATED`,
  `applyEnabled`, `IExtensionsApplyEnabledActionPayload`, `isLoaded`, `refresh`, `handleExtensionChangeEvent`,
  `readExtensionEnabled`, `waitForExtensionEnabled`, `EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS`, `extensionsAdminModuleKey`.
- Removed: `reconcileExtensionEnabled`, `EXTENSION_TOGGLE_RECONCILE_DELAY_MS`, `reconcile-enabled.ts` and its spec.
- Not in scope: the panel app, config reset/reload events (open question 3), a change-only filter (open question 1),
  and a success flash for a late commit.
