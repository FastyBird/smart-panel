# Admin Timeout Messages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** every admin screen that shows a caught request error's own text shows the translated
`application.messages.requestTimedOut` when that error is a request timeout. The English `'The request timed out.'`
from `ApiRequestTimeoutError` no longer appears in the UI (#1838, follow-up of #1831 / PR #1835).

**Architecture:** two small pure helpers next to `getErrorReason` in `common/utils/api-error.utils.ts` turn a caught
error into display text, with the timeout checked first. Each affected catch site replaces its
`error instanceof Error ? error.message : fallback` (or `String(cause)`) with one helper call. No backend change, no new
locale key, and sites that already show fixed translated text stay as they are.

**Tech Stack:** Vue 3, vue-i18n (composition, `legacy: false`), Pinia, Vitest (jsdom) with `@vue/test-utils`.

**Spec:** issue #1838 (its acceptance list is the contract). Code read on `main` at `3d0a5c678`:
`common/services/request-timeout.ts` (`ApiRequestTimeoutError`, `isApiRequestTimeout`), `common/utils/api-error.utils.ts`
(`getErrorReason`, `getErrorCode`), `src/locales/*.json` (`application.messages.requestTimedOut` ×6), and every file
listed in the inventory below. The plan for #1831 is `docs/superpowers/plans/2026-12-05-admin-request-timeouts.md`.

## How the inventory was built (and how a timeout reaches a screen)

A timeout is never an HTTP error response. `fetch` rejects with the `ApiRequestTimeoutError` instance, so
`backend.client.GET/POST/…` **throws** it. `getErrorReason(error, …)` only ever sees the `{ error }` body of a response,
so it is not a timeout path. Stores let the thrown error propagate unchanged (or, in a few, wrap it; see Q3). The thrown
error therefore reaches the first `catch` above the call, and what that `catch` shows decides what the user sees.

Commands (from `apps/admin/src`, spec files excluded):

1. `grep -rnE "\b(err|error|e|exception|ex|reason|cause)\.message\b"`: 150 hits in 95 files.
2. `grep -rnE "instanceof (Error|DOMException)|\.message\b"` with the hits of 1 removed, which finds other variable
   names (`caught`, `failure`, `value`, `transportError`).
3. `grep -rnE "String\((cause|err|error|e|reason)\)"`, for sites that show `String(error)` (`"ApiRequestTimeoutError: The request timed out."`).
4. `grep -rn "flashMessage.error"`: 452 calls in 154 files, to size class B.
5. `grep -rnE "setTimeout\(.*\.abort\(\)"` and `AbortSignal.timeout`, for callers whose own deadline aborts without a reason.
6. `grep -rn "isApiRequestTimeout"`, for sites #1835 already fixed.

Each hit was read and put in one class:

- **Class A, in scope:** a `catch` around a backend call (direct or through a store) that shows the error's own text:
  `flashMessage.error(err.message)`, an `error`/`loadError`/`createError` ref rendered in a template or flashed by
  `useVirtualWizardError`, a returned `{ message }` that a component renders, or an exception rethrown with that text.
- **Class B, out of scope:** the `catch` shows fixed translated text (`t('…notCreated')`) for anything that is not its
  own exception type. Typical: `if (error instanceof DevicesApiException && error.code === 422) flashMessage.error(error.message); else flashMessage.error(t(…))`.
  A timeout already gets a translated message specific to the operation, which #1838's acceptance allows. Most of the
  452 `flashMessage.error` calls are class B. So are the own-deadline callers of command 5 except `useGroupCatalog`
  (they all show fixed keys such as `loadFailed`, `previewError`, `saveUnconfirmed`).
- **Already handled by #1835:** `useModbusProbe`, `useModbusLiveValues`, `probe-messages.ts`, Homey `useDevicesWizard`,
  Shelly NG/v1 discovery and manual add, `shelly-cover-recovery.vue`, `thermostat-member-installation.vue`, Zigbee2MQTT
  `useDevicesWizard`, `useBuddyChat.sendMessage`, `useExtensionActions`, `useUpdateStatus`, `update-status.vue`,
  `step-integrations.vue`, auth session store and hook.
- **Not a request error:** response-body reads (`scenes.actions.store.ts`, `home-assistant-discovered-helpers.store.ts`,
  `zigbee2mqtt-discovered-devices.store.ts`, `useSpaceMedia.ts` `errBody?.message`, `useGroupCatalog.ts:41`), backend
  form-validation rows (`homey-config-form.vue`, `protect-config-form.vue`, `home-assistant-config-form.vue`,
  `zigbee2mqtt-config-form.vue`, `integration-config-dialog.vue`), address parsing (`modbus-point-editor.vue`,
  `modbus-wizard-points-step.vue`, `modbus-wizard-probe-panel.vue:184`), logger fields (WLED `useDevicesWizard.ts:413`,
  `useDeviceAddForm.ts:131`; the fixed timeout text in a log is allowed), `view-error.vue` (route errors), and
  `remote-extensions.loader.ts` (raw `fetch` outside the client).

## Class A inventory (file:line on `main` at plan time)

| Task | File | Sites | Spec |
|---|---|---|---|
| 1 | `common/components/test-connection.vue` | 103 `run()` rejection | exists |
| 2 | `modules/buddy/composables/useBuddyChat.ts` | 124 load conversations, 163 create, 212 load messages, 317 send (non-timeout branch, after the existing timeout branch), 349 delete | exists |
| 2 | `modules/buddy/components/buddy-setup-wizard.vue` | 635 save | exists |
| 2 | `modules/extensions/composables/useActions.ts` | 162 returned `message` (rendered by `extension-actions.vue:171`) | exists |
| 2 | `plugins/simulator/composables/useSimulatorGenerationWizard.ts` | 54-60 `errorMessage()` | exists |
| 2 | `plugins/buddy-openai-codex/components/openai-codex-config-form.vue` | 327 authorize, 402 exchange | exists |
| 3 | `plugins/devices-modbus/composables/useModbusDeviceWizard.ts` | 459, 491, 556, 599 `createError`, 737 `loadError` | exists |
| 3 | `plugins/devices-modbus/composables/useModbusEndpointForm.ts` | 140 `formAlert` | exists |
| 3 | `plugins/devices-modbus/components/modbus-templates-catalog.vue` | 149 `errorMessage()` | **create** |
| 3 | `plugins/devices-modbus/components/wizard/modbus-wizard-template-step.vue` | 183 apply, 206 load | exists |
| 3 | `plugins/devices-modbus/components/wizard/modbus-wizard-endpoint-step.vue` | 150 load endpoints | **create** |
| 3 | `plugins/devices-modbus/views/view-modbus-endpoints.vue` | 142 `errorText()`, 220 save, 244 remove | exists |
| 4 | `plugins/devices-wled/composables/useDevicesWizard.ts` | 239 discovery, 255 rescan, 301 probe, 395 adopt | exists |
| 4 | `plugins/devices-shelly-ng/composables/useDevicesWizard.ts` | 594 adopt (see #1840) | exists |
| 4 | `plugins/devices-shelly-v1/composables/useDevicesWizard.ts` | 607 adopt (see #1840) | exists |
| 4 | `plugins/devices-shelly-ng/components/shelly-ng-device-add-form.vue` | 129 test connection | exists |
| 4 | `plugins/devices-shelly-v1/components/shelly-v1-device-add-form.vue` | 129 test connection | **create** |
| 5 | `plugins/devices-home-assistant/composables/useDiscoveredInstances.ts` | 76 fetch, 101 refresh | exists |
| 5 | `plugins/devices-home-assistant/composables/useDevicesWizard.ts` | 223, 304 `transportError.message` rethrown in `DevicesHomeAssistantApiException` | exists |
| 5 | `plugins/devices-home-assistant/composables/useMappingPreview.ts` | ~165 else branch: `error.value = errorObj` (rendered as `previewError.message` by `steps/mapping-preview-step.vue:19`) | exists |
| 5 | `plugins/devices-zigbee2mqtt/composables/useMappingPreview.ts` | ~102 the same | exists |
| 6 | `plugins/devices-virtual/composables/use-thermostat-comfort.ts` | 42 `readError`, 75 `actionError` (`String(cause)`) | exists |
| 6 | `plugins/devices-virtual/composables/use-thermostat-member-context.ts` | 33 `String(cause)` | exists |
| 6 | `plugins/devices-virtual/components/thermostat-member-recovery.vue` | 86 `String(cause)` | `virtual-thermostat-members.spec.ts` |
| 6 | `plugins/devices-virtual/components/virtual-thermostat-editor.vue` | 1213 `String(error)` | `virtual-thermostat-members.spec.ts` |
| 7 | `plugins/devices-virtual/composables/useGroupCatalog.ts` | 48, and its own 10 s deadline at 31 aborts without a reason (Q4) | exists |
| 7 | `plugins/devices-virtual/composables/useLightGroupAuthoring.ts` | 24-28 `describeError()` (used at 49, 70, 96) | exists |
| 7 | `plugins/devices-virtual/composables/use-measurement-authoring.ts` | 301 `failure.message` (Q5) | exists |
| 7 | `plugins/devices-virtual/components/virtual-numeric-measurement-editor.vue` | 1359 `message()` (Q5) | via `use-measurement-authoring.spec.ts` |
| 7 | `plugins/devices-virtual/components/virtual-light-group-detail.vue` | 432 `describe()` (used at 448, 463, 523, 543) | exists |
| 7 | `plugins/devices-virtual/components/virtual-device-remap-dialog.vue` | 473 confirm | exists |
| 7 | `plugins/devices-virtual/components/wizard/virtual-wizard-review-step.vue` | 485 hide | exists |
| 8 | `plugins/spaces-home-control/composables/useSpacesWizard.ts` | 236, 421, 456, 540, 914, 939, 963 | exists |
| 8 | `plugins/spaces-home-control/composables/useSpaceMedia.ts` | 426, 451, 499, 549, 578, 603, 629, 714, 752 | exists |
| 8 | `plugins/spaces-home-control/composables/useSpaceLightingState.ts` | 216 | exists |
| 8 | `plugins/spaces-home-control/composables/useSpaceCoversState.ts` | 130 | **create** |
| 8 | `plugins/spaces-home-control/composables/useSpaceSuggestion.ts` | 155, 210 | exists |
| 8 | `plugins/spaces-home-control/composables/useSpaceClimateState.ts` | 166 | exists |
| 8 | `plugins/spaces-home-control/composables/useSpaceIntents.ts` | 242, 322 | exists |
| 8 | `plugins/spaces-home-control/composables/useSpaceSensorState.ts` | 244 | **create** |
| 8 | `plugins/spaces-home-control/composables/useSpaceUndo.ts` | 216, 267 | exists |
| 8 | `plugins/spaces-home-control/components/space-media-activities-summary.vue` | 457 | exists |
| 8 | `plugins/spaces-home-control/components/space-media-activities-dialog.vue` | 681 | exists |

The issue names Home Assistant `useDiscoveredInstances` (Task 5), `useGroupCatalog` (Task 7), the thermostat context
composables (`use-thermostat-member-context`, `use-thermostat-comfort`, Task 6), `test-connection.vue` (Task 1) and the
Modbus wizard paths (Task 3). Everything else in the table was found by the commands above.

**Size.** 45 source files (including the helper and the constants file), 37 existing specs and 5 new specs: 87 files
(Task 1: 5; Task 2: 10; Task 3: 12; Task 4: 10; Task 5: 8; Task 6: 7; Task 7: 13; Task 8: 22). That is under
CodeRabbit's 100-file limit with little margin, so the plan ships **one PR** and has a fixed split point (Q7): if the
branch reaches 95 changed files, Tasks 1-5 (45 files) go out as PR 1 and Tasks 6-9 (42 files) as PR 2.

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| Q1 | **Two helpers in `common/utils/api-error.utils.ts`**, exported through `common/utils/utils.ts` (already `export * from './api-error.utils'`): `getRequestTimeoutMessage(error, t): string \| null` returns `t('application.messages.requestTimedOut')` for a timeout, otherwise `null`. `getRequestErrorMessage(error, fallback, t): string` returns the timeout message first, then `error.message` when `error instanceof Error` and the message is not empty, then `fallback`. `t` is a parameter: `export type TranslateFn = (key: string) => string`. No helper exists today: the six sites #1835 fixed each inline `isApiRequestTimeout(…) ? t('application.messages.requestTimedOut') : …`. | One place for the rule, matching `getErrorReason`'s location. `getRequestErrorMessage` keeps every site's non-timeout behaviour exactly (most sites are `error instanceof Error ? error.message : fallback`). `getRequestTimeoutMessage(…) ?? String(cause)` serves the `String(cause)` sites without changing their non-timeout text. A `t` parameter keeps the helper pure: importing the app's `i18n` singleton from `common` would break the 332 specs that mock `vue-i18n`. |
| Q2 | **A timeout is `isApiRequestTimeout(error)` or `isApiRequestTimeout(error.cause)`** (one level, only when `error instanceof Error`). | Stores and composables that wrap a transport error keep it as `cause`: Shelly and Home Assistant wizards throw `new …ApiException(reason, null, transportError)`. One level covers them without walking arbitrary chains. |
| Q3 | **Stores are not changed.** The weather store's `extractErrorMessage` wraps a timeout into `WeatherApiException('The request timed out.')`, but every weather screen shows fixed text for that path (class B). | Out of the issue's scope, and changing store error types ripples into many specs. |
| Q4 | **`useGroupCatalog`'s own 10 s deadline aborts with `new ApiRequestTimeoutError(10_000)`** (`controller.abort(reason)`), so the helper reports it as a timeout. Extract `GROUP_CATALOG_TIMEOUT_MS = 10_000` next to it. | Today it aborts without a reason, and the screen shows the DOMException's English text ("signal is aborted without reason"). The issue names this screen. The other own-deadline callers show fixed keys (class B) and stay unchanged. |
| Q5 | **Composables that store an i18n key instead of text** (`use-measurement-authoring.ts`: `'measurementFailed'`, rendered by the editor's `message()`, which translates only keys starting with `measurement`) store the full key `API_REQUEST_TIMEOUT_MESSAGE_KEY` (`'application.messages.requestTimedOut'`, new constant in `common/common.constants.ts`) for a timeout. The editor's `message()` translates that exact key too. | No new locale key and no `useI18n` in the composable, and the editor keeps translating at render time, so a locale switch updates it. |
| Q6 | **Composables without `useI18n` get `const { t } = useI18n()` at the top of the composable function** (`useActions`, `useSimulatorGenerationWizard`, `useModbusDeviceWizard`, `useModbusEndpointForm`, `use-thermostat-comfort`, `use-thermostat-member-context`, the spaces-home-control composables). Before adding it, grep the composable's callers: each must call it synchronously in a component's `setup` (or in another composable called there). If one does not, stop and report instead of adding it. Their specs add `vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))` (plus `createI18n` as in `useDiscoveredInstances.spec.ts:10-13` when the import chain needs it). | `useI18n()` throws outside `setup`. All callers checked at plan time are `setup` calls, but the check is cheap and catches a store or `await`-ed caller. |
| Q7 | **One PR, `fix(admin): show the translated timeout message on the remaining screens`, body `Closes #1838`.** Split point if needed: at Task 5 Step 6, when `git diff --stat origin/main` plus the 42 files of Tasks 6-8 would reach 95, open PR 1 (Tasks 1-5, title `fix(admin): show the translated timeout message on more screens`, body `Refs #1838`) and continue Tasks 6-9 on a new branch from `main` after PR 1 merges (PR 2, body `Closes #1838`). | 87 files fit under CodeRabbit's limit. Review fixes rarely add files, but a split must not need re-planning, and PR 2 depends only on Task 1's helper, which PR 1 ships. |
| Q8 | **Only class A sites change.** A class B site that already shows fixed translated text keeps it. | The issue's acceptance accepts "a translated message specific to the operation". Rewriting ~450 calls would blow the file limit for no user-visible gain in language. |
| Q9 | **Non-timeout behaviour is unchanged at every site.** English fallbacks such as `'Unknown error'` (spaces-home-control) and `'Failed to create the Modbus device.'` stay. | Translating them is a separate i18n concern. Mixing it in makes each site's diff harder to review. See open question 2. |
| Q10 | **The issue's grep is a verification step, not a spec** (Task 5 Step 6 and Task 9 Step 2, with an allow-list). | A source-scanning spec is brittle (formatting, variable names). The PR body records the command and its output. |

## Open questions (each has a recommended default the plan already follows)

1. **Should class B sites show the timeout message too?** Default: no (Q8). They are translated, and #1838's acceptance
   accepts an operation-specific translated message. If wanted, it is a follow-up issue sized per module.
2. **Should the English fallbacks in the class A sites be translated?** (`'Unknown error'` 27 times in
   spaces-home-control, the Modbus composables' `'Failed to …'`.) Default: not in this change (Q9); open a follow-up
   issue listing them.
3. **One PR or two?** Default: one PR of about 87 files, split at the Task 5/6 boundary only if it reaches 95 (Q7).
   Smaller reviews would argue for two PRs from the start; that needs no plan change, only opening PR 1 at Task 5 Step 7.
4. **Overlap with #1840** (Shelly NG/v1 `adopt()` session guard, planned in parallel). Task 4 changes only one line in
   each `adopt()` `catch` (`const reason = …`). Default: whichever PR merges second rebases. The conflict is that one
   line, and the result keeps #1840's generation check before it and this plan's helper call.
5. **Should `getRequestTimeoutMessage` also treat a DOMException `TimeoutError` (from `AbortSignal.timeout`) as a
   timeout?** Default: no. The only `AbortSignal.timeout` caller (`virtual-light-group-detail.vue:562`) shows a fixed
   key in its `catch`. Q4 converts the one own deadline whose text reaches the screen.

## Global Constraints

- One PR (Q7; split rule there). The branch is cut from `origin/main`. Commits use `fix(admin): <lowercase subject>` (or `test(admin)`)
  and end with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push to `main`. Never use
  bare `git stash`.
- No backend change. No new locale key: the only message is the existing `application.messages.requestTimedOut`.
- Never edit generated files (`apps/admin/src/openapi.ts`, `spec/api/v1/openapi.json`). `openapi.ts` is gitignored:
  run `pnpm run generate:openapi` before `type-check` if it is absent. In a fresh worktree run `pnpm install` first.
- No URL, path, header, token or backend message may reach the UI or a log for a timeout. Only the translated key, or
  `ApiRequestTimeoutError`'s fixed message in a log.
- Non-timeout text at each site stays exactly as it is today (Q9). Existing specs for those paths must stay green
  without changing their expectations.
- Keep each site's existing guards (generation, ticket, `disposed`, superseded-request checks) in front of the new call.
  A timeout from a superseded request stays silent.
- Admin style: tabs, single quotes, semicolons, print width 150, imports external → `../` → `./`.
- Tests: the timeout is `new ApiRequestTimeoutError(30_000)` (from `'../../../common'`, relative depth as needed)
  rejected by the mocked backend call or store method. With `t: (key) => key` mocks the expected text is the key
  `'application.messages.requestTimedOut'`. Where a spec mounts with the real i18n plugin, expect the en-US text
  `'The server did not answer in time. Please try again.'`. No network, no real timers unless the spec already uses them.
- Checks before each commit, from the repo root: `pnpm --filter ./apps/admin exec vitest run <spec paths>`,
  `pnpm --filter ./apps/admin run type-check`, `pnpm --filter ./apps/admin exec eslint <touched files>`,
  `pnpm --filter ./apps/admin exec prettier --check <touched files>`.

## Review Focus

1. **A timeout wrapped in a plugin exception still shows English.** Home Assistant and Shelly rethrow
   `…ApiException(reason, null, transportError)`. Task 1 tests the `cause` rule. Task 5 tests the Home Assistant
   wizard through the exception a caller receives.
2. **`useI18n()` added to a composable that is called outside `setup`** throws at runtime, while specs that mock
   `vue-i18n` pass. Q6's caller check is a step in each task that adds it (Tasks 2, 3, 6, 8).
3. **A non-timeout error changes its text.** `getRequestErrorMessage` drops `String(error)`'s `"Error: "` prefix, so
   it is used only where the site already showed `error.message`. The `String(cause)` sites use
   `getRequestTimeoutMessage(…) ?? String(cause)`. Each task keeps one existing non-timeout assertion per changed file,
   or adds one where none exists.
4. **A stale request's timeout shows an error** on a screen the user has moved on from. Tasks 6 and 7 each have one
   test where the generation or ticket changed before the timeout lands.
5. **An own deadline that aborts without a reason** still shows the DOMException's English text. Task 7 tests
   `useGroupCatalog` at its 10 s deadline.

---

## Part 1: helper, modules and device plugins (PR 1 if split)

### Task 1: The shared helpers and the connection test

**Files:**
- Modify: `apps/admin/src/common/utils/api-error.utils.ts`, `apps/admin/src/common/common.constants.ts`
  (`API_REQUEST_TIMEOUT_MESSAGE_KEY = 'application.messages.requestTimedOut'`), `apps/admin/src/common/components/test-connection.vue:103`
- Test: `apps/admin/src/common/utils/api-error.utils.spec.ts`, `apps/admin/src/common/components/test-connection.spec.ts`

**Interfaces:**
- Consumes: `isApiRequestTimeout` (`common/services/request-timeout.ts`).
- Produces (exported from `common`):

```ts
export const API_REQUEST_TIMEOUT_MESSAGE_KEY = 'application.messages.requestTimedOut';
export type TranslateFn = (key: string) => string;
export const getRequestTimeoutMessage: (error: unknown, t: TranslateFn) => string | null;
export const getRequestErrorMessage: (error: unknown, fallback: string, t: TranslateFn) => string;
```

- [ ] **Step 1: Write the failing tests** in `api-error.utils.spec.ts` with `const t = (key: string) => \`t:${key}\``:

```ts
describe('getRequestTimeoutMessage')
  it('returns the translated timeout message for ApiRequestTimeoutError', ...);          // → 't:application.messages.requestTimedOut'
  it('returns it for an error whose cause is a timeout', ...);                             // new Error('x', { cause: new ApiRequestTimeoutError(30_000) })
  it.each([new Error('boom'), new DOMException('aborted', 'AbortError'), 'text', null, undefined, { message: 'x' }])(
    'returns null for %s', ...);
describe('getRequestErrorMessage')
  it('prefers the timeout message over the error message', ...);
  it('returns the error message for another error', ...);                                  // new Error('boom') → 'boom'
  it('returns the fallback for an empty message or a non-Error', ...);                     // new Error(''), 'text', null → 'fallback'
```

In `test-connection.spec.ts`:

```ts
it('shows the translated timeout message when the test times out', ...);   // run rejects ApiRequestTimeoutError → rendered result text is the timeout message, not 'The request timed out.'
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/common/utils/api-error.utils.spec.ts src/common/components/test-connection.spec.ts`. Expected: FAIL (helpers not exported; component shows the English text).
- [ ] **Step 3: Implement** both helpers per Q1-Q2 (the `cause` check reads `(error as Error).cause` only when `error instanceof Error`), the constant, and in `test-connection.vue` replace line 103 with `getRequestErrorMessage(error, t('application.testConnection.failed'), t)`. Keep the existing empty-message rule (the helper already falls back on `''`).
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `type-check`, eslint and prettier on the touched files. If `t` from `useI18n()` is not assignable to `TranslateFn`, pass `(key) => t(key)`; do not widen `TranslateFn`.
- [ ] **Step 5: Commit** `fix(admin): add request error message helpers that translate a timeout`

### Task 2: Buddy, extension actions, simulator and OpenAI Codex

**Files:**
- Modify: `modules/buddy/composables/useBuddyChat.ts` (124, 163, 212, 317, 349), `modules/buddy/components/buddy-setup-wizard.vue` (635), `modules/extensions/composables/useActions.ts` (162), `plugins/simulator/composables/useSimulatorGenerationWizard.ts` (`errorMessage()`), `plugins/buddy-openai-codex/components/openai-codex-config-form.vue` (327, 402)
- Test: the `.spec.ts` next to each

**Interfaces:**
- Consumes: Task 1 `getRequestErrorMessage`.

- [ ] **Step 1: Write the failing tests.** One per site group, each rejecting the backend mock with `new ApiRequestTimeoutError(30_000)`:

```ts
// useBuddyChat.spec.ts
it.each(['fetchConversations', 'createConversation', 'fetchMessages', 'deleteConversation'])(
  'shows the translated timeout message when %s times out', ...);       // flashMessage.error('application.messages.requestTimedOut')
// sendMessage: the existing timeout test stays; no new test (its timeout branch returns before line 317)
// buddy-setup-wizard.spec.ts
it('shows the translated timeout message when saving times out', ...);
// useActions.spec.ts
it('returns the translated timeout message when an action times out', ...);   // { success: false, message: 'application.messages.requestTimedOut' }
// useSimulatorGenerationWizard.spec.ts
it('reports a generation timeout with the translated message', ...);          // generationError === 'application.messages.requestTimedOut'
// openai-codex-config-form.spec.ts
it('shows the translated timeout message when the authorize request times out', ...);
it('shows the translated timeout message when the code exchange times out', ...);
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/buddy src/modules/extensions/composables/useActions.spec.ts src/plugins/simulator/composables src/plugins/buddy-openai-codex`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Replace each `err instanceof Error ? err.message : <fallback>` with `getRequestErrorMessage(err, <fallback>, t)`. `useActions` and `useSimulatorGenerationWizard` have no `useI18n`: apply Q6 (caller check first, then `const { t } = useI18n()`, and the `vue-i18n` mock in their specs). `useActions` keeps `'Action execution failed'` as its fallback.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `type-check`, eslint and prettier.
- [ ] **Step 5: Commit** `fix(admin): show the translated timeout message in buddy, extension actions and plugin setup`

### Task 3: Modbus wizard, endpoints and templates

**Files:**
- Modify: `plugins/devices-modbus/composables/useModbusDeviceWizard.ts` (459, 491, 556, 599, 737), `plugins/devices-modbus/composables/useModbusEndpointForm.ts` (140), `plugins/devices-modbus/components/modbus-templates-catalog.vue` (149), `plugins/devices-modbus/components/wizard/modbus-wizard-template-step.vue` (183, 206), `plugins/devices-modbus/components/wizard/modbus-wizard-endpoint-step.vue` (150), `plugins/devices-modbus/views/view-modbus-endpoints.vue` (142, 220, 244)
- Create: `plugins/devices-modbus/components/modbus-templates-catalog.spec.ts`, `plugins/devices-modbus/components/wizard/modbus-wizard-endpoint-step.spec.ts` (only the tests below; follow `modbus-wizard-template-step.spec.ts` for mounting and store mocks)
- Test: the existing specs next to the other files

**Interfaces:**
- Consumes: Task 1 `getRequestErrorMessage`.

- [ ] **Step 1: Write the failing tests**

```ts
// useModbusDeviceWizard.spec.ts
it('sets createError to the translated timeout message when creating the device times out', ...);
it('sets createError to the translated timeout message when updating the structure times out', ...);
it('sets loadError to the translated timeout message when loading the device for edit times out', ...);
// useModbusEndpointForm.spec.ts
it('shows the translated timeout message in the form alert when saving times out', ...);
it('keeps showing an unmapped validation error as before', ...);                     // existing behaviour: plain Error('x') → formAlert 'x'
// modbus-templates-catalog.spec.ts (new)
it('shows the translated timeout message when the catalog fails to load on a timeout', ...);
// modbus-wizard-template-step.spec.ts
it('shows the translated timeout message when loading templates times out', ...);
it('flashes the translated timeout message when applying a template times out', ...);
// modbus-wizard-endpoint-step.spec.ts (new)
it('flashes the translated timeout message when loading endpoints times out', ...);
// view-modbus-endpoints.spec.ts
it('flashes the translated timeout message when saving an endpoint times out', ...);
it('flashes the translated timeout message when removing an endpoint times out', ...);
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-modbus`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Replace each site with `getRequestErrorMessage(error, <its fallback>, t)`. `errorText()` in `view-modbus-endpoints.vue` becomes `getRequestTimeoutMessage(error, t) ?? (error instanceof Error ? error.message : String(error))` so its non-timeout text is unchanged; do the same at `useModbusEndpointForm.ts:140`. The two composables have no `useI18n`: apply Q6.
- [ ] **Step 4: Run** the same command. Expected: PASS (the whole Modbus folder, which also covers the existing probe and live-value timeout tests). Then `type-check`, eslint and prettier.
- [ ] **Step 5: Commit** `fix(admin): show the translated timeout message in the modbus wizard and endpoints`

### Task 4: WLED and Shelly wizards and connection tests

**Files:**
- Modify: `plugins/devices-wled/composables/useDevicesWizard.ts` (239, 255, 301, 395), `plugins/devices-shelly-ng/composables/useDevicesWizard.ts` (594), `plugins/devices-shelly-v1/composables/useDevicesWizard.ts` (607), `plugins/devices-shelly-ng/components/shelly-ng-device-add-form.vue` (129), `plugins/devices-shelly-v1/components/shelly-v1-device-add-form.vue` (129)
- Create: `plugins/devices-shelly-v1/components/shelly-v1-device-add-form.spec.ts` (copy the setup of `shelly-ng-device-add-form.spec.ts`; only the tests below)
- Test: the existing specs next to the other files

**Interfaces:**
- Consumes: Task 1 `getRequestErrorMessage`.

**Overlap with #1840:** in both `useDevicesWizard.ts` files change only the `const reason = …` line in `adopt()`'s
`catch`. Do not move code or add guards there; #1840 owns that function's session handling (open question 4).

- [ ] **Step 1: Write the failing tests**

```ts
// devices-wled/composables/useDevicesWizard.spec.ts
it.each(['discovery', 'rescan', 'probe', 'adopt'])('shows the translated timeout message when the WLED %s request times out', ...);
// devices-shelly-ng/composables/useDevicesWizard.spec.ts and devices-shelly-v1/…
it('reports an adoption timeout with the translated message', ...);   // the adoption result's error text === 'application.messages.requestTimedOut'
// shelly-ng-device-add-form.spec.ts and shelly-v1-device-add-form.spec.ts
it('returns the translated timeout message when the connection test times out', ...);   // onTestConnection → { ok: false, message: <timeout message> }
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-wled src/plugins/devices-shelly-ng src/plugins/devices-shelly-v1`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Replace each site with `getRequestErrorMessage(error, <its fallback>, t)`. All five files already have `t`.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `type-check`, eslint and prettier.
- [ ] **Step 5: Commit** `fix(admin): show the translated timeout message in the wled and shelly wizards`

### Task 5: Home Assistant and Zigbee2MQTT, then PR 1

**Files:**
- Modify: `plugins/devices-home-assistant/composables/useDiscoveredInstances.ts` (76, 101), `plugins/devices-home-assistant/composables/useDevicesWizard.ts` (223, 304), `plugins/devices-home-assistant/composables/useMappingPreview.ts` (else branch), `plugins/devices-zigbee2mqtt/composables/useMappingPreview.ts` (else branch)
- Test: the `.spec.ts` next to each

**Interfaces:**
- Consumes: Task 1 `getRequestErrorMessage`, `getRequestTimeoutMessage`.

- [ ] **Step 1: Write the failing tests**

```ts
// useDiscoveredInstances.spec.ts
it('sets the error to the translated timeout message when fetching instances times out', ...);
it('sets the error to the translated timeout message when refreshing times out', ...);
// devices-home-assistant/composables/useDevicesWizard.spec.ts (both rethrow sites)
it('rethrows a timeout as DevicesHomeAssistantApiException with the translated message and the timeout as its cause', ...);
// useMappingPreview.spec.ts (HA and Z2M)
it('flashes and stores the translated timeout message when the preview times out', ...);
  // flashMessage.error('application.messages.requestTimedOut'); error.value.message === that text;
  // isApiRequestTimeout(error.value.cause) true; the call still rejects
it('keeps the generic preview error for other failures', ...);   // existing behaviour: plain Error → '…mapping.previewError'
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-home-assistant src/plugins/devices-zigbee2mqtt`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - `useDiscoveredInstances`: `getRequestErrorMessage(err, <fallback>, t)`.
  - HA `useDevicesWizard` 223 and 304: `const reason = getRequestErrorMessage(transportError, fallback, t)`.
  - Both `useMappingPreview` else branches: when `getRequestTimeoutMessage(errorObj, t)` is a string, set `error.value = new Error(message, { cause: errorObj })` and flash that message. Otherwise keep the current code. The superseded-request check before it stays first. The steps' `previewError.message` then shows translated text with no component change.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `type-check`, eslint and prettier.
- [ ] **Step 5: Commit** `fix(admin): show the translated timeout message in home assistant and zigbee2mqtt`
- [ ] **Step 6: Checkpoint.** Run `pnpm --filter ./apps/admin run test:unit`, `pnpm --filter ./apps/admin run type-check`, `pnpm run lint:js`. Expected: all green. Then run the Task 9 Step 2 grep restricted to the Part 1 folders (`common`, `modules`, `plugins/devices-{modbus,wled,shelly-ng,shelly-v1,home-assistant,zigbee2mqtt}`, `plugins/simulator`, `plugins/buddy-openai-codex`); expected only the allow-listed lines. Read `git diff --stat origin/main | tail -1`: expected about 45 files.
- [ ] **Step 7: Split only if needed (Q7).** If that count plus 42 reaches 95, push and open PR 1 titled `fix(admin): show the translated timeout message on more screens`, body `Refs #1838` with the grep output, and do Part 2 on a new branch from `main` after PR 1 merges. Otherwise continue on the same branch.

## Part 2: virtual devices and spaces (PR 2 if split)

### Task 6: Virtual thermostat screens

**Files:**
- Modify: `plugins/devices-virtual/composables/use-thermostat-comfort.ts` (42, 75), `plugins/devices-virtual/composables/use-thermostat-member-context.ts` (33), `plugins/devices-virtual/components/thermostat-member-recovery.vue` (86), `plugins/devices-virtual/components/virtual-thermostat-editor.vue` (1213)
- Test: `use-thermostat-comfort.spec.ts`, `use-thermostat-member-context.spec.ts`, `components/virtual-thermostat-members.spec.ts` (it mounts both components)

**Interfaces:**
- Consumes: Task 1 `getRequestTimeoutMessage`.

- [ ] **Step 1: Write the failing tests**

```ts
// use-thermostat-comfort.spec.ts
it('sets the read error to the translated timeout message when the read times out', ...);   // transport.read rejects ApiRequestTimeoutError
it('sets the action error to the translated timeout message when a write times out', ...);
it('ignores a timeout from a superseded read', ...);   // reload before the first read rejects → error stays null
// use-thermostat-member-context.spec.ts
it('sets the error to the translated timeout message when the context read times out', ...);
// virtual-thermostat-members.spec.ts
it('shows the translated timeout message when a member recovery request times out', ...);
it('reports the translated timeout message when the thermostat configuration read times out', ...);   // the flash from useVirtualWizardError
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-virtual/composables/use-thermostat-comfort.spec.ts src/plugins/devices-virtual/composables/use-thermostat-member-context.spec.ts src/plugins/devices-virtual/components/virtual-thermostat-members.spec.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Each `String(cause)` becomes `getRequestTimeoutMessage(cause, t) ?? String(cause)`, after the site's existing ticket/`disposed` guard. Both composables have no `useI18n`: apply Q6.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `type-check`, eslint and prettier.
- [ ] **Step 5: Commit** `fix(admin): show the translated timeout message on the virtual thermostat screens`

### Task 7: Virtual light groups, wizard and measurements

**Files:**
- Modify: `plugins/devices-virtual/composables/useGroupCatalog.ts` (31, 48; `GROUP_CATALOG_TIMEOUT_MS`), `plugins/devices-virtual/composables/useLightGroupAuthoring.ts` (`describeError`), `plugins/devices-virtual/composables/use-measurement-authoring.ts` (301), `plugins/devices-virtual/components/virtual-numeric-measurement-editor.vue` (1359 `message()`), `plugins/devices-virtual/components/virtual-light-group-detail.vue` (432 `describe()`), `plugins/devices-virtual/components/virtual-device-remap-dialog.vue` (473), `plugins/devices-virtual/components/wizard/virtual-wizard-review-step.vue` (485)
- Test: the `.spec.ts` next to each file except the editor, which is covered through `use-measurement-authoring.spec.ts` plus one check of `message()` in an existing spec that mounts the editor (if none mounts it, add the assertion to `use-measurement-authoring.spec.ts` only and note it in the PR)

**Interfaces:**
- Consumes: Task 1 `getRequestErrorMessage`, `getRequestTimeoutMessage`, `API_REQUEST_TIMEOUT_MESSAGE_KEY`; `ApiRequestTimeoutError`.

- [ ] **Step 1: Write the failing tests**

```ts
// useGroupCatalog.spec.ts (fake timers)
it('reports its own 10 s deadline as the translated timeout message', ...);   // POST never answers; advance GROUP_CATALOG_TIMEOUT_MS → error === timeout message; the POST signal's reason isApiRequestTimeout
it('reports a client timeout as the translated timeout message', ...);        // POST rejects ApiRequestTimeoutError
it('ignores a timeout from a superseded load', ...);                          // second load() before the first rejects → error null
// useLightGroupAuthoring.spec.ts
it('sets the error to the translated timeout message when a preview or save times out', ...);
// use-measurement-authoring.spec.ts
it('stores the timeout message key when a request times out', ...);           // error.value === API_REQUEST_TIMEOUT_MESSAGE_KEY; conflict false
// virtual-light-group-detail.spec.ts
it('shows the translated timeout message when loading the group times out', ...);
// virtual-device-remap-dialog.spec.ts
it('shows the translated timeout message when confirming the remap times out', ...);
// virtual-wizard-review-step.spec.ts
it('shows the translated timeout message when hiding the source devices times out', ...);
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-virtual`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - `useGroupCatalog`: `setTimeout(() => controller.abort(new ApiRequestTimeoutError(GROUP_CATALOG_TIMEOUT_MS)), GROUP_CATALOG_TIMEOUT_MS)`; the catch uses `getRequestErrorMessage(cause, t('devicesVirtualPlugin.lightGroup.readinessUnavailable'), t)`.
  - `describeError` and `describe()`: return `getRequestTimeoutMessage(value, t)` first, then the existing logic.
  - `use-measurement-authoring` `run()`: `const message = isApiRequestTimeout(failure) ? API_REQUEST_TIMEOUT_MESSAGE_KEY : <existing expression>` (Q5). The `conflict` check is unchanged.
  - Editor `message()`: translate `API_REQUEST_TIMEOUT_MESSAGE_KEY` too: `key === API_REQUEST_TIMEOUT_MESSAGE_KEY ? t(key) : <existing expression>`.
  - Remap dialog and review step: `getRequestErrorMessage(err, <fallback>, t)`.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `type-check`, eslint and prettier.
- [ ] **Step 5: Commit** `fix(admin): show the translated timeout message on the virtual light group and measurement screens`

### Task 8: Spaces home control

**Files:**
- Modify: `plugins/spaces-home-control/composables/useSpacesWizard.ts`, `useSpaceMedia.ts`, `useSpaceLightingState.ts`, `useSpaceCoversState.ts`, `useSpaceSuggestion.ts`, `useSpaceClimateState.ts`, `useSpaceIntents.ts`, `useSpaceSensorState.ts`, `useSpaceUndo.ts`, `components/space-media-activities-summary.vue`, `components/space-media-activities-dialog.vue` (lines in the inventory)
- Create: `plugins/spaces-home-control/composables/useSpaceCoversState.spec.ts`, `useSpaceSensorState.spec.ts` (only the tests below; follow `useSpaceClimateState.spec.ts`)
- Test: the existing specs next to the other files

**Interfaces:**
- Consumes: Task 1 `getRequestErrorMessage`.

- [ ] **Step 1: Write the failing tests.** One per catch site that the composable exposes through a distinct action. Use `it.each` over the action names where one spec has several:

```ts
// useSpacesWizard.spec.ts
it.each([<the 7 actions whose catch is listed>])('sets state.error to the translated timeout message when %s times out', ...);
// useSpaceMedia.spec.ts
it.each([<the 9 actions>])('sets the matching error ref to the translated timeout message when %s times out', ...);
// useSpaceLightingState, useSpaceCoversState (new), useSpaceSuggestion (×2), useSpaceClimateState, useSpaceIntents (×2),
// useSpaceSensorState (new), useSpaceUndo (×2), space-media-activities-summary, space-media-activities-dialog:
it('sets the error to the translated timeout message when <action> times out', ...);
// one per spec file:
it('keeps the error text of other failures', ...);   // plain Error('boom') → 'boom' (unchanged behaviour)
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/spaces-home-control`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Replace each `e instanceof Error ? e.message : '<fallback>'` with `getRequestErrorMessage(e, '<fallback>', t)`. The fallbacks stay as they are (Q9). The nine composables have no `useI18n`: apply Q6 to each.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `type-check`, eslint and prettier.
- [ ] **Step 5: Commit** `fix(admin): show the translated timeout message on the spaces screens`

### Task 9: Whole-app verification and the PR

- [ ] **Step 1: Run** `pnpm --filter ./apps/admin run test:unit`, `pnpm --filter ./apps/admin run type-check` and `pnpm run lint:js`. Expected: all green.
- [ ] **Step 2: Run the issue's grep** from `apps/admin/src`:

```bash
grep -rnE "instanceof Error( && [a-zA-Z.]+ !== '')? \? [a-zA-Z]+\.message|String\((cause|err|error|e|failure)\)|return (value|error|err|e)\.message;" . \
  | grep -v '\.spec\.'
```

  Expected: every remaining line is in one of these groups. (a) The expression sits behind a timeout check on the same
  or the previous line (`getRequestTimeoutMessage(…) ??`, or an `isApiRequestTimeout` branch): `useModbusLiveValues.ts`,
  `useModbusProbe.ts`, Homey `useDevicesWizard.ts`, `thermostat-member-installation.vue`, `view-modbus-endpoints.vue`,
  `useModbusEndpointForm.ts`, `use-thermostat-comfort.ts`, `use-thermostat-member-context.ts`,
  `thermostat-member-recovery.vue`, `virtual-thermostat-editor.vue`, `useLightGroupAuthoring.ts`,
  `virtual-light-group-detail.vue`. (b) Not a request error shown to the user: the WLED logger fields
  (`useDevicesWizard.ts`, `useDeviceAddForm.ts`), `zigbee2mqtt-discovered-devices.store.ts` (response bodies) and
  `remote-extensions.loader.ts`. Any other line is a missed site: fix it in the task that owns its folder.
- [ ] **Step 3: Manual check** (dev server, `pnpm run start:dev` plus the admin dev server, UI language Czech). In the
  browser dev tools, block the request URL of one screen per task (for example the Home Assistant discovered instances,
  the Modbus endpoints save, a space's lighting state) and wait 30 s. Each shows "Server neodpověděl včas. Zkuste to
  prosím znovu." and no English text. Skip if no dev environment is available, and say so in the PR.
- [ ] **Step 4: Open the PR** titled `fix(admin): show the translated timeout message on the remaining screens` (or, after a split, PR 2 titled `fix(admin): show the translated timeout message on the virtual devices and spaces screens`), body `Closes #1838` with the grep command and its output. `git diff --stat origin/main | tail -1` must report fewer than 100 files.

---

## Acceptance → tests

| #1838 acceptance | Tests |
|---|---|
| The listed screens (Home Assistant `useDiscoveredInstances`, `useGroupCatalog`, thermostat context composables, `test-connection.vue`, Modbus wizard paths) show `application.messages.requestTimedOut` or an operation-specific translated message for a timeout | Task 5 `useDiscoveredInstances` ×2; Task 7 `useGroupCatalog` ×3; Task 6 `use-thermostat-member-context`, `use-thermostat-comfort` ×3; Task 1 `test-connection`; Task 3 Modbus wizard ×3 and template/endpoint steps |
| No screen shows `error.message` from an `ApiRequestTimeoutError`; a grep for this pattern is part of the change | Every class A site in the inventory has a timeout test in Tasks 1-8. Task 5 Step 6 and Task 9 Step 2 run the grep with an allow-list, and the PR body carries its output |
| Unit tests cover each changed screen's timeout path | One timeout test per changed file (Tasks 1-8), plus the helper's own tests (Task 1) |

## Self-review notes

- Names used across tasks: `getRequestTimeoutMessage`, `getRequestErrorMessage`, `TranslateFn`,
  `API_REQUEST_TIMEOUT_MESSAGE_KEY`, `GROUP_CATALOG_TIMEOUT_MS`, the existing `ApiRequestTimeoutError`,
  `isApiRequestTimeout`, and the locale key `application.messages.requestTimedOut`.
- Not in scope: class B sites (Q8), store error wrapping (Q3), translating English fallbacks (Q9), the raw `fetch` in
  `remote-extensions.loader.ts`, and any backend change.
