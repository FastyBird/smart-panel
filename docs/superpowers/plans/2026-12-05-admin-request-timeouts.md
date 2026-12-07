# Admin Request Timeouts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** every request through the admin's shared `openapi-fetch` client is bounded by a default timeout. The session
middleware stops waiting for a token refresh when its request is aborted, and the refresh itself is bounded. The plugin
enable takes a signal, so onboarding can cancel it and then read the plugin's state again (#1831, follow-up of the
declined review threads on PR #1810).

**Architecture:** a new `openapi-fetch` middleware, registered on the client before any other middleware, replaces
each request with a copy whose signal combines the caller's signal and a timer. The timer is 30 s by default, or a
per-request `requestTimeoutMs`. Everything after it sees the bounded signal: the session middleware's refresh wait,
`fetch`, and the session middleware's 401 replay. A timeout rejects with `ApiRequestTimeoutError`, which carries a fixed
code and no URL. The UI maps it to a translated message.

**Tech Stack:** Vue 3, Pinia, Element Plus, `openapi-fetch` 0.17 middleware, Vitest (jsdom, fake timers) with
`@vue/test-utils`.

**Spec:** issue #1831 (its acceptance list is the contract). The declined threads on PR #1810:
CodeRabbit "Requests with an expired token wait for session refresh and ignore abort" on
`config-plugins.store.ts:208`, and the 15 s enable deadline in `step-integrations.vue` `commit()`, which gives up on a
stalled enable but cannot cancel it. Code read: `apps/admin/src/app.main.ts:163` (`createClient`),
`modules/auth/auth.middleware.ts`, `modules/auth/store/session.store.ts` (`refresh()`, `pendingRefreshPromise`),
`modules/config/store/config-plugins.store.ts:206-227`, `modules/extensions/store/extensions.store.ts:211-261`
(`update`), `modules/onboarding/components/step-integrations.vue` (`onToggle`, `commit`, `onBeforeUnmount`), and
`openapi-fetch@0.17.0` `dist/index.mjs` (`coreFetch`).

## How `openapi-fetch` 0.17 runs a request (facts the decisions rely on)

1. `new Request(url, requestInit)` is built from the call's options, so a caller's `signal` becomes `request.signal`.
2. Every option key that `Request` does not have is copied onto the `Request` instance
   (`for (key in init) if (!(key in request)) request[key] = init[key]`), and the client's type accepts arbitrary keys
   (`InitParam<Init> = Init & { [key: string]: unknown }`). A per-request `requestTimeoutMs` therefore needs no cast and
   arrives as `request.requestTimeoutMs`.
3. Global middlewares run `onRequest` in registration order. A middleware may return a new `Request`, and the next one
   receives that new `Request`. An error thrown in `onRequest` rejects the call. `onError` only wraps `fetch` failures.
4. `fetch(request)` then uses the final `Request`. `onResponse` runs in reverse order. The session middleware's replay
   is `fetch(new Request(replay.request, { headers }))`, where `replay.request = request.clone()`. A clone follows the
   original's signal, and `new Request(input, init)` without `init.signal` keeps the input's signal, so the replay
   inherits the bound if the request that reaches the session middleware is already bounded.
5. A custom `fetch` passed to `createClient` runs only after all `onRequest` hooks. It would not bound the refresh wait,
   and the session middleware's replay calls global `fetch`, so it would not bound the replay either.

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| Q1 | **The default timeout is an `openapi-fetch` middleware, `createRequestTimeoutMiddleware()`, registered first.** It returns `new Request(request, { signal: combineAbortSignals(request.signal, timer.signal) })`. A new `createBackendClient(options)` in `common/services/backend.ts` creates the client and registers this middleware before returning it, and `app.main.ts` uses it. Modules register their middlewares later (the auth module's session middleware included), so the timeout always runs first. | Facts 3–5. A custom `fetch` would leave the refresh wait and the replay unbounded. A factory makes "first" testable instead of depending on line order in `app.main.ts`. |
| Q2 | **Default `API_REQUEST_TIMEOUT_MS = 30_000`** (`common/common.constants.ts`). | Every existing per-call deadline in the admin for ordinary reads and writes is ≤ 30 s (inventory below). Those callers start their timer before the call, so on a tie theirs fires first and their own error handling still applies. 30 s covers a 10 s refresh wait plus a normal request on a slow Raspberry Pi. Anything longer is a known long-running operation and opts in (Q3). |
| Q3 | **Opt-in per request: `requestTimeoutMs: <ms>` in the call's options. It replaces the default (it does not add to it).** It is valid when it is a finite number with `0 < ms ≤ API_REQUEST_TIMEOUT_MAX_MS` (`900_000`, 15 min). Any other value falls back to the default. There is no way to disable the timeout. Type: `export interface IRequestTimeoutOption { requestTimeoutMs?: number }`, used in the middleware's cast. | Fact 2 makes this type-safe at the call site without a cast. The cap keeps "every request is bounded" true. A shorter value is allowed too (onboarding's refresh and enable use it). |
| Q4 | **Signals are combined by a 15-line helper, `combineAbortSignals(...signals)`, not by `AbortSignal.any`.** It aborts with the reason of whichever input aborts first, returns an already-aborted signal when an input is aborted, and removes its listeners from all inputs once it fires. | `AbortSignal.any` needs Chrome 116, Firefox 124 and Safari 17.4. The admin's Vite build pins no browser target and adds no polyfills, and a missing method would break every request. A helper also avoids cross-realm surprises between jsdom's and Node's `AbortSignal` in Vitest. `startProtectDeadline` already links signals by hand the same way. |
| Q5 | **The timer is not cleared when the response arrives.** It is a `setTimeout` that aborts the middleware's own controller. Firing after the body has been read is a no-op. | `openapi-fetch` reads the body after `onResponse`, so clearing the timer there would leave a stalled body unbounded. There is no hook after the body is parsed. `setTimeout` (not `AbortSignal.timeout`) keeps the timer under Vitest fake timers. |
| Q6 | **Error type: `ApiRequestTimeoutError extends Error`**, with `name = 'ApiRequestTimeoutError'`, `code = API_REQUEST_TIMEOUT_ERROR_CODE` (`'request_timeout'`), `timeoutMs`, and the fixed message `'The request timed out.'`. It carries no URL, path, header or token. It is the abort reason, so `fetch` rejects with this exact instance. `isApiRequestTimeout(error: unknown): error is ApiRequestTimeoutError` checks `instanceof` or `name`. | Callers can tell a timeout from their own abort (whose reason they set) and from a network error. The fixed message makes it safe even if some existing code logs `error.message`. |
| Q7 | **The UI shows a timeout as `t('application.messages.requestTimedOut')`** (new key in `src/locales/*.json` ×6). In scope: `useExtensionActions.toggleEnabled` (plugin enable/disable on the extensions page) shows it for `isApiRequestTimeout(error)`. Onboarding keeps its own translated `enableFailed`. Other stores let the error propagate unchanged. | The issue's UI path is the plugin enable. The ~570 existing `flashMessage.error` sites already show fixed translated text and never the thrown message, so the error type and one shared key are what the rest of the app needs. Rewriting every site is out of scope. |
| Q8 | **Waits on the shared refresh in `onRequest` and `onResponse` go through `waitUnlessAborted(sessionStore.refresh(), request.signal)`.** It rejects with `signal.reason` as soon as the signal aborts (or at once if it already has) and otherwise settles like the promise. The shared `pendingRefreshPromise` is not touched, so other waiters still get its result. | Acceptance 2. Rejecting with `signal.reason` gives the caller the same error a `fetch` abort would (its own `AbortError`, or `ApiRequestTimeoutError`). Nothing downstream runs, so `expireSession()` cannot run for an aborted wait. |
| Q9 | **The refresh POST is bounded by `requestTimeoutMs: SESSION_REFRESH_TIMEOUT_MS` (`10_000`, `auth.constants.ts`).** A timed-out refresh rejects `refresh()` with `ApiRequestTimeoutError`. It is not turned into `false`, so the session is not cleared. `pendingRefreshPromise` and the `updating` semaphore are released as they are today, and the next request starts a new refresh. | Acceptance 3. A timeout is like a network error, which today already rejects without signing the user out. All waiters are behind this one POST, so it gets a shorter bound than the default. The POST passes through the timeout middleware but skips the session middleware (`REFRESH_PATH`), and it has its own signal, so one caller's abort never cancels it. |
| Q10 | **`extensionsStore.update(payload, options?: { signal?: AbortSignal })`** passes `signal` to the `PATCH`. A thrown error (abort, timeout, network) propagates unchanged after the `finally` releases `semaphore.updating`. The store does not re-read on a thrown error: the caller that aborted decides. Its error-response path (`await get(...)`) is unchanged. | Acceptance 5 ("the plugin enable accepts a signal"). The store cannot tell whether a caller-aborted change was applied. Onboarding re-reads explicitly (Q12). Leaving this out of the store keeps other callers' behaviour (buddy wizard, extensions page) unchanged. |
| Q11 | **Onboarding owns one `stepAbort = new AbortController()`, aborted in `onBeforeUnmount`.** Skip unmounts the step (`v-else-if` on `currentStep` in `view-onboarding.vue`), so Skip and leaving the step take the same path. `onToggle(type, enabled, signal = stepAbort.signal)` passes the signal to `update`. In `commit()`, each enable gets a controller that the deadline timer aborts with `new ApiRequestTimeoutError(ONBOARDING_ENABLE_DEADLINE_MS)`, combined with `stepAbort.signal`. The existing `Promise.race` stays as the backstop, so `commit()` still resolves `false` at the deadline even if a request ignored its signal. | Acceptance 5. Manual toggles are also cancelled on leaving. The race keeps the existing deadline tests meaningful and guards against a non-cooperating mock or store. |
| Q12 | **After an aborted enable or disable, `onToggle` re-reads the plugin with `extensionsStore.get({ type })`** (default timeout, not tied to `stepAbort`: the shared store must end up right even after the step is gone). Errors are swallowed. `togglingPlugins` keeps the row loading until the re-read settles, so a second Next cannot race it. If the step is still mounted and the re-read shows the requested `enabled` state, `onToggle` continues as for a success: for an enable, the existing `checkPluginConfig` and `startDiscovery` steps. `commit()`'s existing `.then` then drops the suggestion. | Acceptance 5 ("then reads the plugin state again, because the backend may still have applied the change"). Reusing the success path means a reconciled enable behaves exactly like a late success does today. |
| Q13 | **`ONBOARDING_ENABLE_DEADLINE_MS` stays 15 s** and now aborts the request (comment updated). It is shorter than the 30 s default on purpose, and on a tie it wins because its timer starts first. | Next should not hold the wizard for 30 s. The default is a safety net for every request, and onboarding's deadline is a UX choice for one. |
| Q14 | **`CONFIG_PLUGIN_READ_TIMEOUT_MS` (10 s) in `config-plugins.store.ts` stays as it is.** | It is shorter than the default and produces the store's own `ConfigApiException`, and its specs mock the client, so they would not see a middleware-based limit. Once the session middleware observes the signal (Q8), this existing timeout also ends a read that is stuck behind a refresh, which was the declined #1810 thread. Task 2 pins that with a test through the real client. |

## Long-running calls and their limits (inventory)

Found with `rg -n "client\.(GET|POST|PUT|PATCH|DELETE)" apps/admin/src`, `rg -n "signal:|setTimeout\(\(\) => .*abort" apps/admin/src`
and the backend handlers of the candidates. These calls get `requestTimeoutMs` (Task 3 and Task 4):

| Call (file:line on `main` at plan time) | Bound today | `requestTimeoutMs` |
|---|---|---|
| Protect discovery scan `POST …/scan` (`plugins/devices-unifi-protect/store/protect-discovery.store.ts:269`) | 60 s own deadline (scan about 53 s worst case) | `PROTECT_DISCOVERY_SCAN_DEADLINE_MS` |
| Protect inventory `GET …/devices` (`protect-inventory.store.ts:83`) | 35 s | `PROTECT_INVENTORY_DEADLINE_MS` |
| Protect preview `POST …/{id}/preview` (`protect-inventory.store.ts:~116`) | 45 s | `PROTECT_PREVIEW_DEADLINE_MS` |
| Protect batch adoption `POST …/adopt/batch` (`protect-inventory.store.ts:~162`) | 75 s × chunk | `PROTECT_ADOPT_DEADLINE_PER_DEVICE_MS * chunk.length` (≤ 750 s) |
| Service start, stop and restart (`modules/extensions/store/services.store.ts:~270, ~320, ~370`) | 60 s | `SERVICE_ACTION_TIMEOUT_MS` |
| Tailscale login (`plugins/remote-access-tailscale/store/tailscale-status.store.ts:201`) | 150 s with an auth key, otherwise 45 s | the same expression as its deadline |
| Tailscale connect/disconnect, logout and reset preferences (`tailscale-status.store.ts:256, 286, 314`) | 45 s | `45_000`, extracted as `TAILSCALE_ACTION_TIMEOUT_MS` in `remote-access-tailscale.constants.ts` |
| Cloudflare Tunnel reset (`plugins/remote-access-cloudflare-tunnel/store/cloudflare-tunnel-status.store.ts:180`) | 45 s | `45_000`, extracted as `CLOUDFLARE_TUNNEL_RESET_TIMEOUT_MS` in the plugin's constants file |
| Virtual light group property commands (`plugins/devices-virtual/components/virtual-light-group-detail.vue:560`) | 35 s `AbortSignal.timeout` | `35_000`, extracted as `LIGHT_GROUP_COMMAND_TIMEOUT_MS` next to it |
| Backup create `POST /modules/system/backups` and restore `POST …/{id}/restore` (`modules/system/composables/useBackups.ts:73, 115`) | none. The backend creates and restores inline. | `BACKUP_REQUEST_TIMEOUT_MS = 600_000` (`modules/system/system.constants.ts`) |
| Update check `POST` and install `POST` (`modules/system/composables/useUpdateStatus.ts:283, 424`) | none. The check reaches the release server, and install runs a check first. | `UPDATE_REQUEST_TIMEOUT_MS = 60_000` (`system.constants.ts`) |
| Buddy message `POST …/conversations/{id}/messages` and reply audio `GET …/audio` (`modules/buddy/composables/useBuddyChat.ts:264, 414`) | none. The backend LLM timeout is up to 120 s (`PROVIDER_TIMEOUT_MAX_MS`), plus tool rounds and TTS. | `BUDDY_REPLY_REQUEST_TIMEOUT_MS = 180_000` (`modules/buddy/buddy.constants.ts`) |
| Homey batch adoption `POST …/adopt/batch` (`plugins/devices-homey/store/homey-inventory.store.ts:173`) | none. Up to 100 devices (`ArrayMaxSize(100)`). | `HOMEY_BATCH_ADOPTION_TIMEOUT_MS = 120_000` (`devices-homey.constants.ts`) |
| Homey test connection `POST …/test-connection` (`plugins/devices-homey/store/homey-status.store.ts:49`) | none. The backend connection timeout is configurable up to 60 s. | `MAX_HOMEY_CONNECTION_TIMEOUT_MS + 15_000` |
| Extension-defined action `POST /modules/extensions/extensions/{type}/actions/{actionId}` (`modules/extensions/composables/useActions.ts:145`) | none. Each extension defines its own actions. | `EXTENSION_ACTION_TIMEOUT_MS = 120_000` (`modules/extensions/extensions.constants.ts`) |
| Plugin device discovery and adoption without an own deadline: WLED rescan, probe and adopt (`plugins/devices-wled/composables/useDevicesWizard.ts`, `useDeviceAddForm.ts`); Shelly NG and Shelly v1 discovery start, manual add and adopt (`plugins/devices-shelly-*/composables/useDevicesWizard.ts`); Home Assistant adopt and mapping preview (`plugins/devices-home-assistant/composables/useDeviceAdoption.ts`, `useDevicesWizard.ts`, `useMappingPreview.ts`); Zigbee2MQTT permit-join, adopt and mapping preview (`plugins/devices-zigbee2mqtt/composables/*`); HomeKit bridge candidate mapping (`plugins/devices-homekit/store/homekit-bridge.store.ts`) | none. Their handlers await device or network work (probes, broker round trips, device reads), and none was measured. | `DEVICE_OPERATION_REQUEST_TIMEOUT_MS = 120_000` (`common/common.constants.ts`), shared by these calls (ruling on the plan PR: a regression from a new 30 s cut is worse than a 120 s wait) |
| Session refresh `POST /modules/auth/auth/refresh` (`session.store.ts:372`) | none | `SESSION_REFRESH_TIMEOUT_MS = 10_000` (shorter, Q9) |

These were checked and keep the default:

- Every other caller deadline is ≤ 30 s: config read 10 s, service status 20 s, Protect status 8 s / probe 15 s / test
  20 s / spaces 10 s, cameras 8–15 s, space occupancy and mode schedule 30 s, Tailscale status 10 s / install 15 s,
  Cloudflare status 10 s / install 15 s, devices-virtual 10 s, onboarding 5 s / 15 s.
- Template generation and the simulator's device generation run locally on the backend.
- No SSE or `parseAs: 'stream'` call goes through the client (sockets use socket.io). The `blob` reads are the camera
  snapshot (own 10 s) and the buddy audio (listed above).
- Outside this client, and so out of scope: backup upload and download (raw `fetch` in `useBackups.ts:134, 167`) and
  remote extension bundles (`modules/extensions/loaders/shared-modules.ts:313`).

## Open questions

1. **Settled on the plan PR:** the plugin discovery and adoption endpoints that were not timed (WLED, Shelly NG/v1,
   Home Assistant, Zigbee2MQTT, HomeKit) get `DEVICE_OPERATION_REQUEST_TIMEOUT_MS` (120 s) instead of the 30 s default,
   because nothing shows they stay under 30 s and a new timeout there would be a regression. See the inventory row and Task 4.
2. **`EXTENSION_ACTION_TIMEOUT_MS` (120 s) is a guess.** Extension actions are defined by each plugin. A known slow
   action (for example a firmware flash) would need a per-action value.
3. **A timed-out refresh whose rotation the backend did apply** leaves the old refresh token revoked. The next refresh
   is then rejected and the user must sign in again. That is today's behaviour for a lost response, and fixing it is a
   backend concern (refresh-token reuse grace), so this plan does not address it.

## Global Constraints

- PR title `fix(admin): bound admin api requests with a default timeout and an abort-aware session refresh`, body
  `Closes #1831`. Commits use `<type>(admin): <lowercase subject>` and end with the trailer
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never use bare `git stash`. Never push to `main`.
- No backend change. If one turns out necessary, stop and raise it on #1831.
- Never edit generated files (`apps/admin/src/openapi.ts`, `spec/api/v1/openapi.json`). `openapi.ts` is gitignored:
  run `pnpm run generate:openapi` before `type-check` if it is absent. In a fresh worktree run `pnpm install` first.
- No URL, path, header, token or backend message may reach the UI, a log or store state for a timeout. Only
  `ApiRequestTimeoutError`'s fixed message and code, and the translated `application.messages.requestTimedOut`.
- Admin style: tabs, single quotes, semicolons, print width 150, imports external → `../` → `./`.
- Every new string in all six locales (`cs-CZ`, `de-DE`, `en-US`, `es-ES`, `pl-PL`, `sk-SK`).
- Tests never touch the network. Transports are `vi.fn(async (request: Request) => …)` mocks that honour
  `request.signal` (reject with `request.signal.reason` on abort). Timers are faked with
  `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })`, so `Date.now()` stays real for the JWT expiry
  checks, and are restored in `afterEach` with `vi.useRealTimers()`.
- Checks before each commit, from the repo root:
  `pnpm --filter ./apps/admin exec vitest run <spec paths>`, `pnpm --filter ./apps/admin run type-check`,
  `pnpm --filter ./apps/admin exec eslint <touched files>`, `pnpm --filter ./apps/admin exec prettier --check <touched files>`.
  The last task also runs `pnpm --filter ./apps/admin run test:unit` and `pnpm run lint:js`.

## Review Focus

1. **The middleware order.** If the timeout middleware runs after the session middleware, the refresh wait and the
   replay stay unbounded while every test of the middleware alone passes. Task 1 pins it with a later middleware
   that waits on `request.signal`. Task 2 pins it again with the real session middleware.
2. **A replayed request after a 401 loses the bound.** The replay is built from `request.clone()` and sent with global
   `fetch`, outside the client. Task 2 has a test whose replay hangs and must time out.
3. **One caller's abort cancels the refresh for everyone.** The shared `pendingRefreshPromise` must keep running, and
   other waiters must get the refreshed token. Task 2 has a test with two waiters, one aborted.
4. **A long operation now fails at 30 s.** Each row of the inventory table needs its own assertion, because a missed
   call site fails only in production. Tasks 3 and 4 assert `requestTimeoutMs` for every row.
5. **Onboarding reports an enable as failed although the backend applied it, or re-reads too late.** After an abort,
   the re-read must run even when the step is gone. A reconciled enable must drop the suggestion and start the same
   follow-up as a success. Task 5 has tests for deadline, unmount and both re-read outcomes.

---

### Task 1: Default request timeout middleware and the client factory

**Files:**
- Create: `apps/admin/src/common/services/request-timeout.ts`, `apps/admin/src/common/services/request-timeout.spec.ts`
- Modify: `apps/admin/src/common/common.constants.ts` (`API_REQUEST_TIMEOUT_MS = 30_000`, `API_REQUEST_TIMEOUT_MAX_MS = 900_000`, `API_REQUEST_TIMEOUT_ERROR_CODE = 'request_timeout'`), `apps/admin/src/common/services/backend.ts` (+ `backend.spec.ts`), `apps/admin/src/common/services/services.ts` (export), `apps/admin/src/app.main.ts:163-165`

**Interfaces:**
- Produces (exported from `common`):

```ts
export interface IRequestTimeoutOption { requestTimeoutMs?: number }
export class ApiRequestTimeoutError extends Error { readonly code: typeof API_REQUEST_TIMEOUT_ERROR_CODE; readonly timeoutMs: number; constructor(timeoutMs: number) }
export const isApiRequestTimeout: (error: unknown) => error is ApiRequestTimeoutError;
export const combineAbortSignals: (...signals: AbortSignal[]) => AbortSignal;
export const createRequestTimeoutMiddleware: (defaultTimeoutMs?: number) => Middleware;   // default API_REQUEST_TIMEOUT_MS
export const createBackendClient: (options: ClientOptions) => Client<OpenApiPaths>;          // backend.ts; registers the timeout middleware first
```

- [ ] **Step 1: Write the failing tests** in `request-timeout.spec.ts`. Build the client with `createClient<OpenApiPaths>({ baseUrl: 'http://backend.test', fetch: transport })` plus `client.use(createRequestTimeoutMiddleware())`. The `transport` never answers until its `request.signal` aborts, then rejects with `request.signal.reason`. One variant answers `Response.json({ data: [] })` at once.

```ts
it('rejects a request that has not answered after the default timeout with ApiRequestTimeoutError', ...);
  // advance API_REQUEST_TIMEOUT_MS - 1 → still pending; +1 → rejects; isApiRequestTimeout(e) true; e.code === 'request_timeout';
  // e.timeoutMs === 30_000; e.message === 'The request timed out.' and does not contain 'backend.test'
it('waits for a longer per-request limit instead of the default', ...);      // requestTimeoutMs: 60_000 → pending at 30_000, rejects at 60_000
it('applies a shorter per-request limit', ...);                              // requestTimeoutMs: 10_000 → rejects at 10_000
it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, '60000', API_REQUEST_TIMEOUT_MAX_MS + 1])(
  'falls back to the default for the invalid limit %s', ...);                // rejects at exactly 30_000
it('keeps the caller signal working and reports its reason, not a timeout', ...);   // controller.abort(reason) at 5_000 → rejects with that reason; isApiRequestTimeout false
it('sends method, url, headers and body unchanged', ...);                     // POST with body → transport sees the same url, method, Content-Type and JSON body
it('resolves normally when the answer comes in time', ...);                   // immediate transport → data defined, no rejection after advancing 30_000

// combineAbortSignals
it('aborts with the reason of the first input that aborts', ...);
it('returns an already-aborted signal when an input is already aborted', ...);
it('does not abort when no input aborts', ...);
```

In `backend.spec.ts`:

```ts
it('createBackendClient bounds what later middlewares see', ...);
  // client = createBackendClient({ baseUrl, fetch: transport }); client.use({ onRequest: ({ request }) => new Promise((_, reject) =>
  //   request.signal.addEventListener('abort', () => reject(request.signal.reason))) });
  // GET rejects with ApiRequestTimeoutError at API_REQUEST_TIMEOUT_MS; transport never called
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/common/services/request-timeout.spec.ts src/common/services/backend.spec.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `request-timeout.ts` and the constants per Q1–Q6. In `onRequest`, read `(request as Request & IRequestTimeoutOption).requestTimeoutMs`, validate it per Q3, create an `AbortController`, call `setTimeout(() => controller.abort(new ApiRequestTimeoutError(ms)), ms)` (not cleared, Q5), and return `new Request(request, { signal: combineAbortSignals(request.signal, controller.signal) })`. `isApiRequestTimeout` checks `instanceof ApiRequestTimeoutError || (error instanceof Error && error.name === 'ApiRequestTimeoutError')`. Then add `createBackendClient` to `backend.ts` and replace the `createClient<OpenApiPaths>({ … })` call in `app.main.ts` with `createBackendClient({ baseUrl: buildApiBase(window.location) })` (drop the now-unused `createClient` import).
- [ ] **Step 4: Run** the same command. Expected: PASS. Then run `type-check`, and eslint and prettier on the touched files.
- [ ] **Step 5: Commit** `feat(admin): bound every backend request with a default timeout`

### Task 2: Abort-aware refresh waits and a bounded refresh

**Files:**
- Modify: `apps/admin/src/modules/auth/auth.middleware.ts`, `apps/admin/src/modules/auth/auth.constants.ts` (`SESSION_REFRESH_TIMEOUT_MS = 10_000`), `apps/admin/src/modules/auth/store/session.store.ts:372` (refresh POST options gain `requestTimeoutMs: SESSION_REFRESH_TIMEOUT_MS`)
- Test: `apps/admin/src/modules/auth/auth.middleware.spec.ts`, `apps/admin/src/modules/config/store/config-plugins.store.spec.ts`

**Interfaces:**
- Consumes: Task 1 `createBackendClient`, `ApiRequestTimeoutError`, `isApiRequestTimeout`, `API_REQUEST_TIMEOUT_MS`.
- Produces: `const waitUnlessAborted: <T>(promise: Promise<T>, signal: AbortSignal) => Promise<T>` (module-private in `auth.middleware.ts`). Both `await sessionStore.refresh()` sites (in `onRequest` and in `onResponse`) become `await waitUnlessAborted(sessionStore.refresh(), request.signal)`.

- [ ] **Step 1: Write the failing tests.** Add a `describe('with the request timeout middleware')` in `auth.middleware.spec.ts`. It reuses the file's `beforeEach` fixtures, but its client is `createBackendClient({ baseUrl: BASE_URL, fetch: fetchMock })` with `client.use(createSessionMiddleware(session, onSessionExpired))` after it, and the session is bound to that client. Change `fetchMock` so that its waits on `refreshBarrier` and `deviceBarrier` also reject with `request.signal.reason` when the signal aborts (existing tests never abort, so they are unaffected). Use fake timers per Global Constraints, installed after `beforeEach`.

```ts
it('stops waiting for a refresh when the caller aborts, while the refresh finishes for the other requests', ...);
  // expireSession(); refreshBarrier pending; a = GET with controller A, b = GET without signal; abort A
  // → a rejects with A's reason at once; release refresh → b resolves with Authorization `Bearer ${refreshedAccessToken}`;
  // refreshRequests() length 1; onSessionExpired not called; session.isSignedIn() true
it('rejects with ApiRequestTimeoutError when the default timeout passes while waiting for a refresh', ...);
  // expireSession(); GET with requestTimeoutMs: 5_000 (shorter than the 10 s refresh bound); refresh pending
  // → advance 5_000 → rejects isApiRequestTimeout; deviceRequests() empty; the refresh is still pending and later completes
it('bounds a hung refresh, keeps the session and refreshes again on the next request', ...);
  // expireSession(); refreshBarrier never resolves; GET → advance SESSION_REFRESH_TIMEOUT_MS → rejects isApiRequestTimeout;
  // session.tokenPair not null; onSessionExpired not called; refreshBarrier = undefined; next GET → refreshRequests() length 2, resolves
it('stops waiting for a 401-triggered refresh when the caller aborts', ...);
  // rejectedAccessToken = accessToken; refreshBarrier pending; GET with controller; wait until refreshRequests() length 1; abort
  // → rejects with the caller's reason; deviceRequests() length 1 (no replay)
it('bounds the replay of a request whose token was rejected', ...);
  // rejectedAccessToken = accessToken; deviceBarrier makes only the X-Retried request hang
  // → advance API_REQUEST_TIMEOUT_MS → rejects isApiRequestTimeout; deviceRequests() length 2
```

In `config-plugins.store.spec.ts`, add a real-client test, following the existing real-client test in `services.store.spec.ts:290-340`: `backendClient.GET` delegates to a `createBackendClient` client with the session middleware, and the session's `refresh` never resolves:

```ts
it('ends a plugin config read stuck behind a hung session refresh at its own timeout', ...);
  // advance CONFIG_PLUGIN_READ_TIMEOUT_MS → get() rejects ConfigApiException('Plugin config read timed out.'); transport not called;
  // a forced get() queued behind it makes its own request after isExpired() is switched to false
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/auth/auth.middleware.spec.ts src/modules/config/store/config-plugins.store.spec.ts`. Expected: the new tests FAIL. The existing ones pass.
- [ ] **Step 3: Implement** `waitUnlessAborted` per Q8 (add the abort listener with `{ once: true }` and remove it when the promise settles), use it at both refresh waits, add `SESSION_REFRESH_TIMEOUT_MS`, and pass it on the refresh POST per Q9. `refresh()` needs no other change: a rejection already releases `pendingRefreshPromise` and the semaphore in its `finally` blocks.
- [ ] **Step 4: Run** the same command plus `src/modules/auth` and `src/modules/extensions/store/services.store.spec.ts`. Expected: PASS. Then run `type-check`, eslint and prettier.
- [ ] **Step 5: Commit** `fix(admin): stop waiting for a session refresh when the request is aborted`

### Task 3: Keep the existing long deadlines working under the default

**Files:**
- Modify (one option added per call, plus extracted constants named in the inventory table): `plugins/devices-unifi-protect/store/protect-discovery.store.ts`, `plugins/devices-unifi-protect/store/protect-inventory.store.ts`, `modules/extensions/store/services.store.ts`, `plugins/remote-access-tailscale/store/tailscale-status.store.ts` (+ `remote-access-tailscale.constants.ts`), `plugins/remote-access-cloudflare-tunnel/store/cloudflare-tunnel-status.store.ts` (+ its constants file), `plugins/devices-virtual/components/virtual-light-group-detail.vue`
- Test: the `*.spec.ts` next to each file (all exist)

**Interfaces:**
- Consumes: Task 1 `IRequestTimeoutOption` (the key `requestTimeoutMs`).
- Produces: `TAILSCALE_ACTION_TIMEOUT_MS = 45_000`, `CLOUDFLARE_TUNNEL_RESET_TIMEOUT_MS = 45_000`, `LIGHT_GROUP_COMMAND_TIMEOUT_MS = 35_000`. Each replaces the literal it names, and the call's existing deadline uses the same constant.

- [ ] **Step 1: Write the failing tests.** For each row of the inventory table that belongs to this task, add one assertion to the spec that already exercises that call:

```ts
expect(backendClient.POST).toHaveBeenCalledWith(<path>, expect.objectContaining({ requestTimeoutMs: PROTECT_DISCOVERY_SCAN_DEADLINE_MS }));
// likewise: PROTECT_INVENTORY_DEADLINE_MS (GET devices), PROTECT_PREVIEW_DEADLINE_MS, PROTECT_ADOPT_DEADLINE_PER_DEVICE_MS * <chunk length in the test>,
// SERVICE_ACTION_TIMEOUT_MS (start, stop, restart), tailscale login 150_000 with auth key and 45_000 without,
// TAILSCALE_ACTION_TIMEOUT_MS (connect, disconnect, logout, reset preferences), CLOUDFLARE_TUNNEL_RESET_TIMEOUT_MS, LIGHT_GROUP_COMMAND_TIMEOUT_MS
```

Where a spec asserts the options object exactly (`toHaveBeenCalledWith(path, { signal: … })`), switch it to `expect.objectContaining` or add the new key. Do not weaken any other expectation.
- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-unifi-protect/store src/modules/extensions/store/services.store.spec.ts src/plugins/remote-access-tailscale src/plugins/remote-access-cloudflare-tunnel src/plugins/devices-virtual/components/virtual-light-group-detail.spec.ts`. Expected: the new assertions FAIL.
- [ ] **Step 3: Implement.** Add `requestTimeoutMs` to each listed call, with the same value as the call's own deadline.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then run `type-check`, eslint and prettier.
- [ ] **Step 5: Commit** `fix(admin): let calls with long deadlines outlast the default request timeout`

### Task 4: Limits for the unbounded long operations and the translated timeout message

**Files:**
- Modify: `modules/system/system.constants.ts` (`BACKUP_REQUEST_TIMEOUT_MS = 600_000`, `UPDATE_REQUEST_TIMEOUT_MS = 60_000`), `modules/system/composables/useBackups.ts`, `modules/system/composables/useUpdateStatus.ts`, `modules/buddy/buddy.constants.ts` (`BUDDY_REPLY_REQUEST_TIMEOUT_MS = 180_000`), `modules/buddy/composables/useBuddyChat.ts`, `plugins/devices-homey/devices-homey.constants.ts` (`HOMEY_BATCH_ADOPTION_TIMEOUT_MS = 120_000`), `plugins/devices-homey/store/homey-inventory.store.ts`, `plugins/devices-homey/store/homey-status.store.ts`, `modules/extensions/extensions.constants.ts` (`EXTENSION_ACTION_TIMEOUT_MS = 120_000`), `modules/extensions/composables/useActions.ts`, `modules/extensions/composables/useExtensionActions.ts`, `src/locales/*.json` ×6 (`application.messages.requestTimedOut`), `common/common.constants.ts` (`DEVICE_OPERATION_REQUEST_TIMEOUT_MS = 120_000`) and every plugin call in the inventory row "Plugin device discovery and adoption"
- Create: `modules/system/composables/useBackups.spec.ts`, `modules/extensions/composables/useActions.spec.ts` (neither exists). Each holds only the assertions below. Mock `useBackend` the way `useUpdateStatus.spec.ts` does.
- Test: `useUpdateStatus.spec.ts`, `useBuddyChat.spec.ts`, `homey-inventory.store.spec.ts`, `homey-status.store.spec.ts`, `useExtensionActions.spec.ts`

**Interfaces:**
- Consumes: Task 1 `isApiRequestTimeout`, `ApiRequestTimeoutError`.
- Produces: locale key `application.messages.requestTimedOut`. en-US: "The server did not answer in time. Please try again." Translate it into the other five.

- [ ] **Step 1: Write the failing tests**

```ts
// useBackups.spec.ts
it('gives a backup create and a restore up to BACKUP_REQUEST_TIMEOUT_MS', ...);    // POST called with objectContaining({ requestTimeoutMs: 600_000 }) for both
// useUpdateStatus.spec.ts
it('gives the update check and install up to UPDATE_REQUEST_TIMEOUT_MS', ...);
// useBuddyChat.spec.ts
it('gives a message reply and its audio up to BUDDY_REPLY_REQUEST_TIMEOUT_MS', ...);
// homey-inventory.store.spec.ts / homey-status.store.spec.ts
it('gives a batch adoption up to HOMEY_BATCH_ADOPTION_TIMEOUT_MS', ...);
it('gives a connection test up to the longest Homey connection timeout plus 15 s', ...);   // MAX_HOMEY_CONNECTION_TIMEOUT_MS + 15_000
// useActions.spec.ts
it('gives an extension action up to EXTENSION_ACTION_TIMEOUT_MS', ...);
// useExtensionActions.spec.ts
it('shows the translated timeout message when enabling a plugin times out', ...);
  // extensionsStore.update rejects new ApiRequestTimeoutError(30_000) → flashMessage.error('application.messages.requestTimedOut'), returns false
it('keeps the generic update error for other failures', ...);
// one assertion per plugin call in the inventory row, in the existing spec of each composable or store (create the spec only when none exists)
it('gives <plugin> <operation> up to DEVICE_OPERATION_REQUEST_TIMEOUT_MS', ...);      // POST called with objectContaining({ requestTimeoutMs: 120_000 })                         // plain Error → 'extensionsModule.messages.updateError'
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/system/composables src/modules/buddy/composables/useBuddyChat.spec.ts src/plugins/devices-homey/store src/modules/extensions/composables src/plugins/devices-wled src/plugins/devices-shelly-ng src/plugins/devices-shelly-v1 src/plugins/devices-home-assistant src/plugins/devices-zigbee2mqtt src/plugins/devices-homekit`. Expected: FAIL.
- [ ] **Step 3: Implement.** Add the constants and the `requestTimeoutMs` options. In `toggleEnabled`, check `isApiRequestTimeout(error)` first in the `catch`. Add the locale key ×6. The buddy audio call's existing `as never` cast stays. Put the new key inside its options object.
- [ ] **Step 4: Run** the same command. Expected: PASS. There is no locale-parity spec for `src/locales`, so check by hand that the key exists in all six files and that the JSON is valid (`type-check` fails on invalid JSON). Then run `type-check`, eslint and prettier.
- [ ] **Step 5: Commit** `fix(admin): give long-running operations their own request time limits`

### Task 5: Cancellable plugin enable and onboarding reconciliation

**Files:**
- Modify: `apps/admin/src/modules/extensions/store/extensions.store.ts:211-261`, `apps/admin/src/modules/extensions/store/extensions.store.types.ts:86` (signature), `apps/admin/src/modules/onboarding/components/step-integrations.vue` (`onToggle`, `commit`, `onBeforeUnmount`), `apps/admin/src/modules/onboarding/onboarding.constants.ts` (comment on `ONBOARDING_ENABLE_DEADLINE_MS` only)
- Test: `apps/admin/src/modules/extensions/store/extensions.store.spec.ts`, `apps/admin/src/modules/onboarding/components/step-integrations.spec.ts`

**Interfaces:**
- Consumes: Task 1 `combineAbortSignals`, `ApiRequestTimeoutError`.
- Produces:

```ts
// extensions.store.types.ts
export interface IExtensionsUpdateActionOptions { signal?: AbortSignal }
update: (payload: IExtensionsUpdateActionPayload, options?: IExtensionsUpdateActionOptions) => Promise<IExtension>;
// step-integrations.vue (internal)
const onToggle = async (type: string, enabled: boolean, signal: AbortSignal = stepAbort.signal): Promise<void>;
```

- [ ] **Step 1: Write the failing tests**

```ts
// extensions.store.spec.ts
it('passes the caller signal to the update request', ...);                  // PATCH options objectContaining({ signal })
it('rethrows an aborted update unchanged, releases the updating flag and does not re-read', ...);
  // PATCH rejects with the signal's reason → update rejects with that reason; a second update for the type is not refused
  // as "already being updated"; GET not called

// step-integrations.spec.ts. The update mock honours its signal:
//   mockExtensionsStore.update.mockImplementation((_p, o) => new Promise((_, reject) => o?.signal?.addEventListener('abort', () => reject(o.signal.reason))))
it('passes a signal to every enable', ...);                                   // update called with (payload, objectContaining({ signal: expect.any(AbortSignal) }))
describe('enable deadline')
  it('aborts the enable at the deadline with ApiRequestTimeoutError and re-reads the plugin', ...);
    // advance ONBOARDING_ENABLE_DEADLINE_MS → commit() false, enableFailed flash once; the update signal is aborted and
    // isApiRequestTimeout(signal.reason); extensionsStore.get called once with { type }
  it('drops the suggestion and starts discovery when the re-read shows the plugin enabled', ...);
    // get sets data[type].enabled = true → suggestion reason gone, switch on and not loading; config read happens as after a success
  it('keeps the row ticked, and no longer loading, when the re-read shows it still disabled', ...);
    // get leaves enabled false → switch modelValue true, loading false; a second commit() sends a second update
  it('keeps the row loading until the re-read settles', ...);                // get deferred → loading true; second commit() sends no update; resolve → loading false
it('aborts a running enable when the step is unmounted and re-reads the plugin without starting anything', ...);
  // commit(); unmount → update signal aborted; get called with { type }; no flash; no config read; get resolving enabled starts no discovery
it('aborts a manual toggle when the step is unmounted', ...);                // switch on by hand; unmount → signal aborted; get called
```

Existing step tests that assert `update` with one argument (for example `toHaveBeenLastCalledWith({ type, data: { enabled: false } })` and the `toHaveBeenCalledWith({ type, data: { enabled: true } })` in "commit enables the pending plugin") must allow the second argument: use `expect(update.mock.lastCall?.[0]).toEqual(…)`. The existing deadline tests, whose mock ignores the signal, must stay green unchanged in their assertions.
- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/extensions/store/extensions.store.spec.ts src/modules/onboarding`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** per Q10–Q13:
  - Store: pass `signal: options?.signal` to `PATCH`.
  - Step: add `const stepAbort = new AbortController()` and call `stepAbort.abort()` first in `onBeforeUnmount`.
  - `onToggle`: send `update(payload, { signal })`. In `catch`, when `signal.aborted`, `await extensionsStore.get({ type }).catch(() => undefined)`. Then, if `mounted` and `extensionsStore.data[type]?.enabled === enabled`, run the same post-update branch as a success. Extract that branch into `const afterToggle = async (type: string, enabled: boolean): Promise<void>` so it is written once. Every path still ends in the existing `finally` that releases `togglingPlugins`.
  - `commit()`: per enable, `const deadline = new AbortController()`. The existing timer callback also calls `deadline.abort(new ApiRequestTimeoutError(ONBOARDING_ENABLE_DEADLINE_MS))`, and `onToggle(type, true, combineAbortSignals(stepAbort.signal, deadline.signal))`. Keep the `Promise.race`.
  - Update the constant's comment to: the request is aborted at the deadline and the plugin's state is read again.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then run `pnpm --filter ./apps/admin exec vitest run src/modules/buddy src/modules/extensions` (other `update` callers), `type-check`, eslint and prettier.
- [ ] **Step 5: Commit** `fix(admin): cancel a stalled onboarding enable and read the plugin state again`

### Task 6: Whole-app verification

- [ ] **Step 1: Run** `pnpm --filter ./apps/admin run test:unit`, `pnpm --filter ./apps/admin run type-check` and `pnpm run lint:js`. Expected: all green. A failure in a spec that builds its own client with `createClient` is not caused by this plan unless it calls `createBackendClient`. Investigate before changing it.
- [ ] **Step 2: Manual check** (dev server, `pnpm run start:dev` plus the admin dev server). In the browser dev tools, throttle to "Offline" after load and trigger any list refresh. After 30 s the request fails and the page shows its usual translated error, with no URL. Then expire the access cookie and start a Protect discovery scan. The scan runs past 30 s and finishes.
- [ ] **Step 3:** No commit unless a step needed a fix. A fix goes into its own task's area with its own test.

---

## Acceptance → tests

| #1831 acceptance | Tests |
|---|---|
| Every request has a default timeout; a caller's signal still works combined with it; long callers can set a longer limit, and the plan lists them | Task 1: default, longer, shorter, invalid fallback, caller signal, `createBackendClient` order. Tasks 3–4: one `requestTimeoutMs` assertion per inventory row |
| The session middleware stops waiting for a refresh when the request's signal aborts; the shared refresh keeps running for the other requests | Task 2: "stops waiting … while the refresh finishes for the other requests", "… 401-triggered refresh when the caller aborts", default-timeout-during-refresh |
| The refresh request itself is bounded | Task 2: "bounds a hung refresh, keeps the session and refreshes again" |
| A timeout reaches the UI as a translated error code, with no raw messages, URLs or tokens | Task 1: error code, fixed message, no URL. Task 4: `useExtensionActions` shows `application.messages.requestTimedOut`. Task 5: onboarding shows `enableFailed` |
| The plugin enable accepts a signal; onboarding aborts it on its deadline and on Skip/unmount, then reads the plugin state again | Task 5: store signal tests; deadline abort and re-read; re-read enabled and re-read disabled; unmount during commit and during a manual toggle (Skip unmounts the step) |
| Unit tests cover the default timeout, a caller abort during a refresh, a hung refresh, and the onboarding abort and reconciliation | All of the above use fake timers and mocked transports, with no network |

## Self-review notes

- Names used across tasks: `API_REQUEST_TIMEOUT_MS`, `API_REQUEST_TIMEOUT_MAX_MS`, `API_REQUEST_TIMEOUT_ERROR_CODE`,
  `IRequestTimeoutOption.requestTimeoutMs`, `ApiRequestTimeoutError`, `isApiRequestTimeout`, `combineAbortSignals`,
  `createRequestTimeoutMiddleware`, `createBackendClient`, `waitUnlessAborted`, `SESSION_REFRESH_TIMEOUT_MS`,
  `IExtensionsUpdateActionOptions`, `stepAbort`, `afterToggle`, locale key `application.messages.requestTimedOut`.
- Not in scope: rewriting the existing `flashMessage.error` call sites (Q7), the raw `fetch` calls outside the client,
  and any backend change.
