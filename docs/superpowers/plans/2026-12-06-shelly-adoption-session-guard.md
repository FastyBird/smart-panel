# Shelly Adoption Session Guard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** in the Shelly NG and Shelly v1 device wizards, `adopt()` drops an answer (success, error answer or transport
failure) that arrives after the wizard was closed or rescanned, so it cannot change the current session's results or
form state (#1840, follow-up of the DiffNode review of #1835).

**Architecture:** the same session generation guard that discovery and manual add already use in these composables.
`adopt()` captures `sessionGeneration` at its start, before the pre-adopt refresh, and compares it as soon as the
request resolves or throws, before any success or failure handling, and again after `devicesStore.fetch()` resolves. A stale answer returns `[]` and touches nothing. The
reference is the Zigbee2MQTT wizard's `adopt()` (`apps/admin/src/plugins/devices-zigbee2mqtt/composables/useDevicesWizard.ts`).

**Tech Stack:** Vue 3 composables, `openapi-fetch` client, Vitest (jsdom, fake timers).

**Spec:** issue #1840 (its acceptance list is the contract). Code read on `main` at `3d0a5c678`:
`plugins/devices-shelly-ng/composables/useDevicesWizard.ts` (`sessionGeneration` at :88, `startDiscovery` :254,
`addManualDevice` :361, `adopt` :508, `dispose` :634), the same functions in
`plugins/devices-shelly-v1/composables/useDevicesWizard.ts` (`adopt` :521, `dispose` :647), the Zigbee2MQTT `adopt()`,
the shell's callers in `modules/devices/components/wizard/device-wizard.vue` (`onAdopt`, `onRetry`), and the adopt
paths of the WLED, Homey and Home Assistant wizards (see Open questions).

## What the code does today (facts the decisions rely on)

1. `sessionGeneration` is bumped by `startDiscovery()` (the first start and every "Scan again") and by `dispose()`.
   Polls (`refreshDiscovery`) only read it. So an adoption that spans a poll keeps the same generation.
2. `adopt()` sets `formResult = WORKING`, snapshots `devices`, awaits `refreshDiscovery()` (already guarded), builds the
   payload, then sends one `POST …/devices/adopt` inside a `try` whose body also handles the answer: a non-ok answer is
   thrown as `DevicesShelly{Ng,V1}ApiException`, a success fills `outcomes` and awaits `devicesStore.fetch()`. The
   `catch` turns any throw into a `failed` outcome per payload item, with `error.message` as the reason. After the
   `try`, `adoptionResults.value = outcomes` and `formResult` become `OK` or `ERROR`. `adopt()` never calls
   `flashMessage` and never rejects.
3. `startDiscovery()` clears `adoptionResults` (`resetSessionScopedState`) and leaves `formResult` at `NONE` on success.
   A late answer written after that is what overwrites the new session's state.
4. The shell treats `[]` safely: `onRetry` keeps every previous result (`outcome.find(...) ?? result`), and `onAdopt`
   on a closed wizard runs against an unmounted view.
5. The devices module applies `DevicesModule.Device.Created` websocket events (`modules/devices/devices.module.ts:145`),
   so the devices list does not depend on the wizard's `devicesStore.fetch()` to show adopted devices.

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| Q1 | **Capture `const requestGeneration = sessionGeneration;` at the start of `adopt()`, before `await refreshDiscovery()`.** | A close or rescan during the pre-adopt refresh bumps the generation; capturing after the refresh would let that session's answer pass every check and write into the new session (CodeRabbit, #1841). Polls do not bump it (fact 1), so a refresh alone never invalidates the capture. |
| Q2 | **Three checks, `if (sessionGeneration !== requestGeneration) { return []; }`:** (a) the first statement after the `await backend.client.POST(...)` resolves (inside the existing `try`, before the `response.ok` check); (b) the first statement after `await devicesStore.fetch()` resolves on the success path, before `outcomes` are written to `adoptionResults`/`formResult`; (c) the first statement of the existing `catch`. Nothing else in the `try`/`catch` changes. | (a) and (c) cover success, error answer and transport failure (timeout included) before any of them is handled. (b) covers a close or rescan that starts while the post-adopt `devicesStore.fetch()` is pending (CodeRabbit, #1841). (c) also drops a failure of that fetch after the wizard was left. |
| Q3 | **A stale answer returns `[]` and leaves `adoptionResults`, `formResult`, `devicesStore` and flash messages untouched.** It does not call `devicesStore.fetch()`. | Acceptance 1 and 2. Same return as Zigbee2MQTT. The shell handles `[]` (fact 4), and adopted devices still reach the list through websocket events (fact 5). |
| Q4 | **The adoption request is still sent if the wizard is closed or rescanned during the pre-adopt refresh.** No check before the `POST`; because the generation was captured before the refresh (Q1), the answer of that request is dropped. | The user confirmed the adoption; not sending it would be a behaviour change outside #1840. Only the answer is dropped. |
| Q5 | **The failure reason text stays as it is** (`error.message`, or the plugin's `adoptionNotCreated`). | Mapping a timeout to `application.messages.requestTimedOut` is #1838's scope (see Open question 5). |
| Q6 | **One task per wizard (NG, then v1), each failing-first in its existing `useDevicesWizard.spec.ts`.** The two files are near copies, so Task 2 repeats Task 1 with the v1 names. | A reviewer can accept one wizard and reject the other. |

## Open questions

1. **WLED wizard `adopt()` has the same gap** (`plugins/devices-wled/composables/useDevicesWizard.ts:374`). It has no
   check after the `POST`. A late answer after the wizard was closed sets `adoptionResults`, calls `devicesStore.fetch()`
   and, on failure, flashes an error. The fix is not identical: `dispose()` only sets `disposed = true` (which `start()`
   resets to `false`), and the `generation` ref is bumped only by the rescan path (:262), not by `dispose()`, so it needs
   a new counter bumped by `start()` and `dispose()`. **Recommended default: a follow-up issue, not this PR.**
2. **Home Assistant wizard `adopt()` has the same gap** (`plugins/devices-home-assistant/composables/useDevicesWizard.ts:288`).
   A late failure after close or restart flashes an error (with the transport error's own message) and a late success
   sets `adoptionResults` and refreshes three stores. There is no generation counter: `dispose` sets `disposed`, and
   `restartSession()` ends the session and starts a new one. The fix needs either a counter bumped by
   `startSession`/`endSession` or a captured session id. **Recommended default: a follow-up issue, not this PR.**
3. **Homey is already guarded.** `dispose()` aborts every in-flight adoption's `AbortController`, and `adopt()` returns
   `[]` when its signal was aborted (`plugins/devices-homey/composables/useDevicesWizard.ts:237-244, 319`). No action.
4. **Should the request be skipped when the wizard was closed during the pre-adopt refresh?** Recommended default: no
   (Q4).
5. **Overlap with #1838** (translated timeout messages, planned in parallel). Its acceptance forbids showing
   `error.message` of an `ApiRequestTimeoutError`, and the Shelly NG/v1 `adopt()` `catch` does exactly that for the
   per-device reason, so #1838 will likely edit the same `catch` blocks (and the WLED and Home Assistant adopt paths).
   This plan only inserts the stale check as the first line of that `catch` and keeps the reason line unchanged (Q5),
   so the two diffs stay on separate lines. **Recommended default: whichever PR merges second rebases; no change to the
   reason mapping here.**

## Global Constraints

- Implementation PR title `fix(admin): ignore shelly adoption answers from a closed wizard session`, body `Closes #1840`.
  Commits use `<type>(admin): <lowercase subject>` and end with the trailer
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never use bare `git stash`. Never push to `main`.
- Admin only. No backend change, no new locale keys, no change to the WLED, Homey or Home Assistant wizards.
- Never edit generated files (`apps/admin/src/openapi.ts`, `spec/api/v1/openapi.json`). `openapi.ts` is gitignored:
  run `pnpm run generate:openapi` before `type-check` if it is absent. In a fresh worktree run `pnpm install` first.
- Admin style: tabs, single quotes, semicolons, print width 150, imports external → `../` → `./`.
- Tests never touch the network: `backendClient.POST`/`GET` are the spec files' existing `vi.fn()` mocks, routed by URL
  like the existing `arrangeAdoption`. The spec files already run under `vi.useFakeTimers()`.
- Checks before each commit, from the repo root:
  `pnpm --filter ./apps/admin exec vitest run <spec path>`, `pnpm --filter ./apps/admin run type-check`,
  `pnpm --filter ./apps/admin exec eslint <touched files>`, `pnpm --filter ./apps/admin exec prettier --check <touched files>`.
  Task 2 also runs `pnpm --filter ./apps/admin run test:unit`.

## Review Focus

1. **A check placed after the answer is handled, or the generation captured too late.** If check (a) sits after
   `devicesStore.fetch()` or after the `response.ok` branch, a stale success still refreshes the store and a stale error
   answer is still turned into outcomes. If the capture sits after `refreshDiscovery()`, a close or rescan during the
   pre-adopt refresh is missed. If check (b) is missing, a rescan during the post-adopt fetch writes old outcomes into
   the new session. The tests cover all three windows.
2. **Only the transport path or only the answer path guarded.** A timeout lands in the `catch`, an error answer in the
   `try`. The tests cover both, plus a success.
3. **The rescan case.** Most stale tests only dispose. A rescan clears `adoptionResults` and sets `formResult` to `NONE`,
   and a late answer must leave both that way. The tests run every outcome against both dispose and rescan.
4. **An answer for the current session dropped by mistake.** A poll that runs while the adoption is in flight must not
   change the generation (fact 1). One test advances the poll timer during the request and expects the answer applied.
5. **An unhandled rejection from `adopt()`.** A stale transport failure must resolve `[]`, not reject: the shell's
   `onAdopt` would otherwise stay on the confirm step of a wizard the user already left.

---

### Task 1: Shelly NG adoption ignores a stale answer

**Files:**
- Modify: `apps/admin/src/plugins/devices-shelly-ng/composables/useDevicesWizard.ts:566-600` (`adopt()`: the adoption
  `POST` and its `try`/`catch`)
- Test: `apps/admin/src/plugins/devices-shelly-ng/composables/useDevicesWizard.spec.ts` (next to the existing adoption
  tests after `arrangeAdoption`, ~line 985)

**Interfaces:**
- Consumes: the module-local `sessionGeneration` counter (no new export). `adopt(selection)` keeps its signature
  `(selection: IWizardAdoptSelection[]) => Promise<IWizardResult[]>`.
- Produces: nothing new for Task 2; Task 2 mirrors this task.

- [ ] **Step 1: Write the failing tests.** Add a helper that routes like `arrangeAdoption`, but whose adopt `POST`
  returns a promise the test settles later (`settleAdoption.resolve(value)` / `settleAdoption.reject(reason)`). Then:

```ts
describe.each([
	['closed', (adapter: ReturnType<typeof useDevicesWizard>) => adapter.dispose?.()],
	['rescanned', (adapter: ReturnType<typeof useDevicesWizard>) => adapter.start()],
])('when the wizard is %s while an adoption is in flight', (_name, leave) => {
	it.each([
		['a success', (s) => s.resolve({ data: { data: [{ hostname: '192.168.1.10', name: 'Kitchen relay', status: 'created', error: null }] }, error: undefined, response: { ok: true, status: 200 } })],
		['an error answer', (s) => s.resolve({ data: undefined, error: { detail: 'boom' }, response: { ok: false, status: 500 } })],
		['a timeout', (s) => s.reject(new ApiRequestTimeoutError(DEVICE_OPERATION_REQUEST_TIMEOUT_MS))],
	])('ignores %s from the old session', async (_outcome, settle) => {
		// start(); adopting = adapter.adopt([{ key: '192.168.1.10', name: 'Kitchen relay', category: lighting }]);
		// await vi.advanceTimersByTimeAsync(0) until the adopt POST was called; await leave(adapter);
		// const busyBefore = adapter.busy.value; mockFetch.mockClear(); settle(settleAdoption);
		await expect(adopting).resolves.toEqual([]);
		expect(adapter.results.value).toEqual([]);
		expect(adapter.busy.value).toBe(busyBefore); // rescanned: false
		expect(mockFetch).not.toHaveBeenCalled();
		expect(flashMessage.error).not.toHaveBeenCalled();
	});
});

it.each([
	['closed', (adapter: ReturnType<typeof useDevicesWizard>) => adapter.dispose?.()],
	['rescanned', (adapter: ReturnType<typeof useDevicesWizard>) => adapter.start()],
])('drops the answer when the wizard is %s during the pre-adopt refresh', async (_name, leave) => {
	// defer the pre-adopt discovery GET; adopting = adapter.adopt([...]); await leave(adapter);
	// resolve the GET, then settle the adopt POST with a success
	// → the POST is still sent; resolves []; results [] ; mockFetch not called
});

it('drops a success when the wizard is rescanned while devicesStore.fetch() is pending', async () => {
	// settle the POST with a success; defer mockFetch; await adapter.start(); resolve mockFetch
	// → resolves []; results stay []; busy stays false (formResult NONE)
});

it('applies the adoption answer when only a poll ran while it was in flight', async () => {
	// start(); adopting = adapter.adopt([...]); await vi.advanceTimersByTimeAsync(1_000) (one poll);
	// settle with the success above
	// → resolves [{ key: '192.168.1.10', name: 'Kitchen relay', identifier: '192.168.1.10', status: 'created', error: null }];
	//   adapter.results.value equals it; mockFetch called once
});
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-shelly-ng/composables/useDevicesWizard.spec.ts`.
  Expected: the six `ignores … from the old session` cases, the two pre-adopt refresh cases and the pending-fetch case
  FAIL (results not empty, or `mockFetch` called); the poll test and all existing tests PASS.
- [ ] **Step 3: Implement** Q1–Q3 in `adopt()`: capture `requestGeneration` at the start, before
  `await refreshDiscovery()`, and add `if (sessionGeneration !== requestGeneration) { return []; }` as the first
  statement after the `POST` resolves, after `await devicesStore.fetch()` resolves, and as the first statement of the
  `catch`, each with a one-line comment in the style of the manual-add guard.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `type-check`, and eslint and prettier on the two files.
- [ ] **Step 5: Commit** `fix(admin): ignore a shelly ng adoption answer from a closed wizard session`

### Task 2: Shelly v1 adoption ignores a stale answer

**Files:**
- Modify: `apps/admin/src/plugins/devices-shelly-v1/composables/useDevicesWizard.ts:579-613` (`adopt()`)
- Test: `apps/admin/src/plugins/devices-shelly-v1/composables/useDevicesWizard.spec.ts` (after `arrangeAdoption`,
  ~line 1022)

**Interfaces:**
- Consumes: the same pattern as Task 1, with the v1 counter and names (`DevicesShellyV1ApiException`,
  `devicesShellyV1Plugin.messages.wizard.adoptionNotCreated`).
- Produces: nothing.

- [ ] **Step 1: Write the failing tests:** the same `describe.each` / `it.each` matrix, the pre-adopt refresh cases,
  the pending-fetch case and the poll test as Task 1, against the v1 fixtures in this spec file.
- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-shelly-v1/composables/useDevicesWizard.spec.ts`.
  Expected: the nine stale cases FAIL, everything else PASSES.
- [ ] **Step 3: Implement** the same capture and three checks as Task 1 Step 3 in the v1 `adopt()`.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `type-check`, eslint and prettier on the two files, and
  `pnpm --filter ./apps/admin run test:unit` (whole admin suite).
- [ ] **Step 5: Commit** `fix(admin): ignore a shelly v1 adoption answer from a closed wizard session`

## Acceptance → tests

| #1840 acceptance | Tests |
|---|---|
| A late successful adoption answer from a closed or rescanned session does not change the current session's results or form state | Tasks 1–2: `ignores a success from the old session` × closed / rescanned (results `[]`, `busy` unchanged, no `devicesStore.fetch()`); `drops the answer when the wizard is … during the pre-adopt refresh`; `drops a success when the wizard is rescanned while devicesStore.fetch() is pending` |
| A late failure from such a session shows no error | Tasks 1–2: `ignores an error answer …` and `ignores a timeout …` × closed / rescanned (no flash, no failed rows, resolves `[]`) |
| An answer for the current session is handled as before | Tasks 1–2: `applies the adoption answer when only a poll ran while it was in flight`, plus the unchanged existing adoption tests |
| Specs cover both wizards (NG and v1) | Task 1 (NG), Task 2 (v1) |

## Self-review notes

- Names used: `sessionGeneration`, `requestGeneration` (same local name as manual add and Zigbee2MQTT), `adopt`,
  `dispose`, `start`, `adapter.results`, `adapter.busy`, `mockFetch`, `flashMessage.error`, `ApiRequestTimeoutError`,
  `DEVICE_OPERATION_REQUEST_TIMEOUT_MS`.
- Not in scope: WLED and Home Assistant adopt paths (Open questions 1–2), the timeout reason text (#1838), and any
  backend change.
