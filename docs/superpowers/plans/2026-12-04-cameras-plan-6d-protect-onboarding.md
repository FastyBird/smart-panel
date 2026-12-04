# Cameras Plan 6d — Pre-tick UniFi Protect in Onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** when the backend's cached discovery has found a console that reports UniFi Protect and the plugin is neither
configured nor enabled, the onboarding integrations step shows the Protect row pre-ticked with the reason ("A UniFi
Protect console was found at …"); the administrator can untick it, and nothing is enabled until they press Next (#1698,
follow-up of #1188, Plan 6b decision Q4).

**Architecture:** the onboarding step gains one generic, optional per-plugin hook, `IPluginElement.onboarding.suggest`,
which the Protect plugin implements over a new read-only `peek()` of its discovery store. A suggested plugin is held in
the step as a pending selection (switch shown on, nothing sent to the backend) and the step exposes `commit()`, which
the onboarding view calls when Next is pressed on the integrations step. No backend change.

**Tech Stack:** Vue 3, Pinia, Element Plus, zod, openapi-fetch (typed client), Vitest with `@vue/test-utils`.

**Spec:** issue #1698; [`docs/admin-ui-design-spec.md`](../../admin-ui-design-spec.md) §8 ("Protect pre-ticked in
onboarding when discovered"); Plan 6b (`2026-11-20-cameras-plan-6b-protect-admin.md`) decision Q4 and its discovery
store; `tasks/epics/EPIC-UNIFI-PROTECT.md` (UP-12 row). Backend contract (read, unchanged):
`apps/backend/src/plugins/devices-unifi-protect/controllers/protect-discovery.controller.ts` (`GET` returns
`ProtectDiscoveryService.getLastScan()` only; a scan starts only through `POST …/discovery/scan`),
`models/protect-discovery.model.ts` (`consoles[].probe.protect` is `present | absent | unknown`).

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| Q1 | **A generic hook, not Protect code in the onboarding module.** `IPluginElement` (`common/services/types.ts`) gains `onboarding?: IPluginOnboarding` with `suggest(): Promise<IPluginOnboardingSuggestion \| null>`; the step reads it from the plugin's config element (the one it already reads `pluginConfigEditForm` from). A suggestion is `{ reasonKey: string; reasonParams?: Record<string, string> }`; the step translates it. | No pre-select hook exists today (Homey and Protect are hard-coded in the step's `pluginsRequiringConfig` / `checkPluginConfig`; those stay as they are). The plugin owns its text and its test; the step owns the selection. |
| Q2 | **Pre-tick is a pending selection, applied on Next.** The row's switch shows on while `extensionsStore.update` is not called. Unticking drops the suggestion without any request. The onboarding view calls the step's exposed `commit()` on Next; Skip applies nothing. `commit()` enables each still-ticked suggestion through the step's existing `onToggle(type, true)` and resolves `true` only when every one is enabled; otherwise the wizard stays on the step and the step shows the translated flash `onboardingModule.integrations.enableFailed` (never the backend message). | Today every switch in the step enables the plugin at once, which would break "nothing is enabled without their confirmation". The step has no other confirm point, and Next is one. |
| Q3 | **Only the cached discovery is read, once, with a 3 s deadline** (`PROTECT_ONBOARDING_DISCOVERY_DEADLINE_MS`). New store method `peek()` does a single `GET` and returns the parsed result without touching the store's state, without following a scan in progress and without `POST`. A result whose `status` is not `completed` (idle, scanning, failed) suggests nothing. | The existing `fetch()` follows a scan reported in progress for up to 60 s and `scan()` starts one; onboarding must do neither. Not applying the result keeps the store's scan bookkeeping (`generation`, `settled`) out of onboarding. |
| Q4 | **Qualifying console:** the first entry of `consoles` with `probe.protect === 'present'`. The reason shows its address only: `probe.preferredHost ?? host` (what the plugin form's "Use" fills), rendered as text. Name, model, MAC, firmware and the direct-connect domain are never shown. With several qualifying consoles the first is named. | An address is what the config form already shows and the issue asks for. `unknown` and `absent` do not "report Protect". The administrator picks the actual console in the plugin form, so one named console is enough. |
| Q5 | **Suggested only when not configured and not enabled.** The step asks the hook only for an extension that is not enabled, and skips it when the plugin requires configuration and `checkPluginConfig` found it configured (Protect: non-empty `host` and `apiKeyConfigured`). A failing, slow or empty hook shows no suggestion and no error. A suggestion that resolves after the administrator touched that row's switch is discarded, so a late result never re-ticks a row they switched off. The hook runs after the plugin list has rendered and never blocks it. | A configured or enabled plugin means the administrator already decided. Discovery is a hint, not a prerequisite for onboarding. |
| Q6 | **A pending row keeps the Configure button** (opens the existing config dialog) and shows the reason plus the hint "It is turned on when you press Next. Switch it off to skip it." After Next the plugin is enabled even if still unconfigured, as when an administrator ticks any unconfigured plugin today. | The config form already offers the discovered console ("Use"), so the administrator can finish setup from the same row. Auto-opening a dialog or blocking Next would be new behaviour not asked for. |

## Open questions

1. **Pre-tick applies on Next (Q2), or enables the plugin immediately when the step opens?** Default: on Next, because "nothing is enabled without their confirmation". Cost if wrong: remove the pending state and call `onToggle(type, true)` from the suggestion result.
2. **Going Back to the step after unticking re-suggests** (the step remounts and asks again). Default: accept; remembering a dismissal would need state kept in `useAppOnboarding`. Cost if wrong: one dismissed set in that composable.

## Global Constraints

- PR title `feat(admin): pre-tick UniFi Protect in onboarding when a console is found`, body `Closes #1698`; commits `<type>(admin): <lowercase subject>` (the epic edit is `docs(tasks): …`), trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- No backend change. If one turns out necessary, stop and raise it on #1698.
- Never edit generated files (`spec/api/v1/openapi.json`, `apps/admin/src/openapi.ts`, `apps/backend/src/spec`, `apps/panel/lib/api`, `apps/panel/lib/spec`). `apps/admin/src/openapi.ts` is gitignored; run `pnpm run generate:openapi` locally before type-check if it is absent.
- Nothing from the console except its address reaches the UI; the address is text, never `v-html`. A failed suggestion read shows nothing (Q5); a failed enable on Next shows only the generic translated `enableFailed` flash (Q2). No backend message is surfaced or logged.
- Admin style: tabs, single quotes, semicolons, print width 150, imports external → `../` → `./`; Vue 3 `<script setup lang="ts">`; zod for every response (the existing `transformProtectDiscovery`).
- Design system (`docs/admin-ui-design-spec.md` §3, lint errors in every `.vue` file): no hex colours, no `gray-*`, no opacity modifiers on theme colours, no `md:`/`lg:`/`xl:`, semantic tokens only (`text-secondary`, `text-help`, `bg-primary-soft`, …), Element Plus controls unstyled.
- Every new string in all six locales (`cs-CZ`, `de-DE`, `en-US`, `es-ES`, `pl-PL`, `sk-SK`); `plugins/devices-unifi-protect/locales/locales.spec.ts` stays green.
- Checks before each commit: `pnpm --filter ./apps/admin exec vitest run <specs>`, `pnpm --filter ./apps/admin run type-check`, `pnpm --filter ./apps/admin exec eslint <files>`, `pnpm --filter ./apps/admin exec prettier --check <files>`; the last code task also runs `pnpm --filter ./apps/admin run test:unit` and `lint:js`.

## Review Focus

1. **Pre-tick enables something on its own.** Opening the step with a suggestion must make no `extensionsStore.update` call; unticking must make none either. Tests in Task 1.
2. **Discovery starts a scan or hangs the step.** `peek()` issues only `GET`, gives up at its deadline, and the step renders and works while it is pending or failing. Tests in Task 2 (store) and Task 1 (step with a never-resolving `suggest`).
3. **A scan in progress, a failed scan or an idle result pre-ticks.** Only `completed` with a console whose `probe.protect` is `present`; `unknown`, `absent`, `not_console` and an empty list do not. Test in Task 2.
4. **A configured or already enabled plugin is pre-ticked or re-suggested.** The hook is not even called for them. Tests in Task 1.
5. **Next with a failed enable moves on.** `commit()` resolves `false` when the plugin is still disabled afterwards and the view stays on the step; Skip never calls it; the generic `enableFailed` flash is shown so Next does not appear to do nothing. Tests in Task 1.
6. **A late suggestion re-ticks a row the administrator switched off.** Switch on then off (or just touch) while `suggest()` is pending → the result is discarded and `commit()` enables nothing; an untouched row still takes the result. Tests in Task 1.

---

### Task 1: Generic onboarding hook, pending selection and commit on Next

**Files:**
- Modify: `apps/admin/src/common/services/types.ts` (types below), `apps/admin/src/modules/onboarding/components/step-integrations.vue` (+ `step-integrations.spec.ts`), `apps/admin/src/modules/onboarding/views/view-onboarding.vue` (+ `view-onboarding.spec.ts`), `apps/admin/src/modules/onboarding/locales/*.json` (6; keys `integrations.suggestedHint`, `integrations.enableFailed`).

**Interfaces:**
- Consumes: `usePlugins().getByName`, `CONFIG_MODULE_PLUGIN_TYPE`, the step's existing `devicePlugins`, `checkPluginConfig`, `requiresConfiguration`, `isConfigured`, `onToggle`, `openConfigDialog`.
- Produces:

```ts
// common/services/types.ts
export interface IPluginOnboardingSuggestion { reasonKey: string; reasonParams?: Record<string, string> }
export interface IPluginOnboarding { suggest: () => Promise<IPluginOnboardingSuggestion | null> }
// IPluginElement gains:  onboarding?: IPluginOnboarding;   (read from the CONFIG_MODULE_PLUGIN_TYPE element)

// step-integrations.vue, via defineExpose
commit: () => Promise<boolean>;   // enables every still-ticked suggestion; true when all are enabled (or none pending)
```

Step behaviour: after `extensionsStore.fetch()` and `initializeEnabledPlugins()` start, `loadSuggestions()` runs unawaited. For every `devicePlugins` entry with `!enabled`, an `onboarding.suggest` on its config element, and not (`requiresConfiguration(type)` and configured after `checkPluginConfig(type)`), it records the row's interaction counter (`interactions[type]`, incremented by every user change of that row's switch), awaits `suggest()` (errors swallowed) and, only if the plugin is still not enabled, the step is still mounted and `interactions[type]` is unchanged since the request started, stores the suggestion in a reactive `suggestions: Record<string, IPluginOnboardingSuggestion>`. The row's switch `model-value` is `integration.enabled || type in suggestions`; its change handler deletes the suggestion when switched off while pending (no request) and otherwise calls `onToggle` as today. A pending row shows, in the expanded section, the translated reason (`t(reasonKey, reasonParams)`, `data-test-id="integration-suggestion-reason"`), the hint `onboardingModule.integrations.suggestedHint`, and the existing Configure button; the row's border and summary count treat it as selected (`enabledCount` includes pending). `commit()` runs `onToggle(type, true)` for each pending type, deletes the suggestion once the extension is enabled, and returns whether none remain; when some remain it shows `flashMessage.error(t('onboardingModule.integrations.enableFailed'))` once (the step's `onToggle` swallows store errors, so this is the only feedback). The view calls `stepIntegrationsEl.value?.commit()` in `onNext` for the integrations step and calls `nextStep()` only on `true`; `@skip` is unchanged. `busy` includes a local `committing` ref.

New locale key `onboardingModule.integrations.suggestedHint` — en-US "It is turned on when you press Next. Switch it off to skip it."; translate into the other five.
New locale key `onboardingModule.integrations.enableFailed` — en-US "The integration could not be turned on. Try again, or switch it off to skip it."; translate into the other five.

- [ ] **Step 1: Write the failing tests**

```ts
// step-integrations.spec.ts — a describe('suggestions') with a disabled Protect extension whose registry element
// (mock of usePlugins().getByName) carries onboarding: { suggest } returning { reasonKey: 'k.found', reasonParams: { host: '192.168.1.10' } }
it('pre-ticks a suggested plugin with its reason and enables nothing', ...);      // switch modelValue true; text contains 'k.found({"host":"192.168.1.10"})'; extensionsStore.update not called
it('drops the suggestion without a request when the switch is turned off', ...);   // update not called; switch false; reason gone
it('shows no suggestion when the hook returns null or rejects', ...);             // switch false, no error text
it('does not call the hook for a plugin that is already enabled', ...);           // suggest not called
it('does not call the hook for a configured plugin', ...);                        // configPluginsStore.get → { host: 'h', apiKeyConfigured: true }; suggest not called
it('renders the list while the hook is still pending', ...);                      // suggest never resolves; row and its switch present
it('commit enables the pending plugin and resolves true', ...);                   // update called once with { type, data: { enabled: true } }
it('commit resolves false and shows the generic enableFailed flash while the plugin stays disabled', ...);   // update rejects → flashMessage.error('onboardingModule.integrations.enableFailed'), no backend text
it('discards a suggestion that resolves after the row was switched on and off', ...);   // deferred suggest; toggle row on, off; resolve → switch off, commit() sends nothing
it('keeps a suggestion that resolves for an untouched row', ...);                 // deferred suggest; touch another row; resolve → pre-ticked
it('commit resolves true and sends nothing when nothing is pending', ...);

// view-onboarding.spec.ts (StepIntegrations stub gains methods.commit)
it('enables the pending integrations on Next and moves on only when they were enabled', ...);   // commit true → next step; false → stays
it('does not apply the pending integrations on Skip', ...);                       // commit not called
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/onboarding` → the new tests FAIL.
- [ ] **Step 3: Implement** the types, the step changes and the view wiring as specified above; the hook is read with `getByName(type)?.elements?.find((el) => el.type === CONFIG_MODULE_PLUGIN_TYPE)?.onboarding` (extend the element type used in `hasConfigForm`'s cast), and the locale key ×6.
- [ ] **Step 4: Run** the same command, then `type-check`, eslint and prettier on the touched files → PASS; the existing step specs (Homey, Protect listing, cleanup) pass unchanged.
- [ ] **Step 5: Commit** — `feat(admin): let a plugin suggest itself in the onboarding integrations step`

### Task 2: Protect discovery peek and the onboarding hook

**Files:**
- Modify: `apps/admin/src/plugins/devices-unifi-protect/devices-unifi-protect.constants.ts` (`PROTECT_ONBOARDING_DISCOVERY_DEADLINE_MS = 3_000`), `store/protect-discovery.store.ts` (+ `protect-discovery.store.spec.ts`), `devices-unifi-protect.plugin.ts` (+ `devices-unifi-protect.plugin.spec.ts`), `locales/*.json` (6; key `onboarding.consoleFound`).
- Create: `apps/admin/src/plugins/devices-unifi-protect/composables/protect-onboarding.ts` (+ `protect-onboarding.spec.ts`).

**Interfaces:**
- Consumes: Task 1 `IPluginOnboardingSuggestion`; `IProtectDiscovery` / `IProtectDiscoveredConsole` (`probe.protect`, `probe.preferredHost`, `host`), `DevicesUnifiProtectPluginDiscoveryStatus.completed`, `DevicesUnifiProtectPluginProbeProtect.present`.
- Produces:

```ts
// protect-discovery.store.ts — the GET inside `read` is extracted into a private helper shared with `peek`
peek: (deadlineMs?: number) => Promise<IProtectDiscovery>;   // one GET of the cached discovery, default PROTECT_ONBOARDING_DISCOVERY_DEADLINE_MS;
                                                              // throws ProtectApiException / ProtectTimeoutException; leaves `discovery`, `scanning`, generation untouched
// added to the store's return object

// protect-onboarding.ts
export const findProtectOnboardingConsole = (discovery: IProtectDiscovery): IProtectDiscoveredConsole | null;
export const suggestProtectInOnboarding = (peek: () => Promise<IProtectDiscovery>) => Promise<IPluginOnboardingSuggestion | null>;
// → { reasonKey: 'devicesUnifiProtectPlugin.onboarding.consoleFound', reasonParams: { host } }, null for none or on any error

// plugin element of CONFIG_MODULE_PLUGIN_TYPE gains
onboarding: { suggest: () => suggestProtectInOnboarding(() => discoveryStore.peek()) }
```

`findProtectOnboardingConsole` returns the first console with `probe.protect === present` when `discovery.status === completed`, else null; the host is `probe.preferredHost ?? host`. en-US `onboarding.consoleFound`: "A UniFi Protect console was found at {host}."; translate into the other five.

- [ ] **Step 1: Write the failing tests**

```ts
// protect-onboarding.spec.ts
it('suggests the console that reports protect, with its preferred host', ...);          // { reasonKey, reasonParams: { host: 'preferred.example' } }, falls back to host
it('suggests nothing for absent, unknown or not_console probes and for an empty list', ...);   // it.each
it('suggests nothing unless the discovery completed', ...);                             // it.each(['idle', 'scanning', 'failed']) with a present console
it('names only the first qualifying console', ...);
it('suggests nothing when the read fails or times out', ...);                           // peek rejects ProtectApiException / ProtectTimeoutException → null
it('exposes no name, model, mac or firmware', ...);                                     // JSON.stringify(result) lacks them

// protect-discovery.store.spec.ts
it('peek reads the cached discovery with a single GET and never starts a scan', ...);   // client.GET once, client.POST never
it('peek does not touch the shown discovery or the scanning flag', ...);                // store.discovery stays null, scanning false
it('peek does not follow a scan reported in progress', ...);                            // returns the scanning result, GET called once
it('peek reports a timeout at its deadline', ...);                                      // vi.advanceTimersByTime(3_000) → ProtectTimeoutException

// devices-unifi-protect.plugin.spec.ts
it('registers the onboarding hook on the config element', ...);                         // typeof element.onboarding.suggest === 'function'
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-unifi-protect` → FAIL.
- [ ] **Step 3: Implement** `peek` (extract the request/transform/exception block of `read` into one helper so both share the status handling), `protect-onboarding.ts`, the plugin element hook and the locale key ×6.
- [ ] **Step 4: Run** the same command (the existing discovery and plugin specs pass unchanged), `type-check`, eslint, prettier → PASS.
- [ ] **Step 5: Commit** — `feat(admin): suggest unifi protect in onboarding from the cached discovery`

### Task 3: End-to-end spec of the three cases and the epic

**Files:**
- Modify: `apps/admin/src/modules/onboarding/components/step-integrations.spec.ts` (Protect cases), `tasks/epics/EPIC-UNIFI-PROTECT.md` (UP-12 row: append "onboarding pre-tick (#1698) done").

**Interfaces:**
- Consumes: Task 1 step and Task 2 `findProtectOnboardingConsole` / `suggestProtectInOnboarding` (real, not mocked); the step spec's existing `DEVICES_UNIFI_PROTECT_PLUGIN_NAME` fixtures.
- Produces: the issue's three acceptance cases, using the real Protect suggestion function with a mocked `peek`.

- [ ] **Step 1: Write the failing tests** (in `describe('UniFi Protect onboarding suggestion')`)

```ts
it('found: pre-ticks Protect with the console address and enables nothing', ...);          // peek → completed + present console; switch on; text has the address; update not called
it('not found: leaves Protect unticked', ...);                                             // peek → completed, no console (and: absent probe)
it('already configured: does not suggest', ...);                                           // config get → host + apiKeyConfigured; peek not called; switch off
it('already enabled: does not suggest', ...);                                              // peek not called
it('can be unticked, and Next then enables nothing', ...);                                 // untick; commit() true; update not called
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/onboarding/components/step-integrations.spec.ts` → the cases fail only if Tasks 1–2 are incomplete; fix there, not here.
- [ ] **Step 3: Edit the epic row** (a `docs(tasks): …` commit of its own, after the code is green).
- [ ] **Step 4: Run** `pnpm --filter ./apps/admin run test:unit`, `type-check`, `lint:js`, prettier on the touched files → PASS. Manual check: `pnpm run start:dev` plus the admin dev server with the cache seeded by a Protect scan (Plugin settings › Scan) before a fresh onboarding; confirm the pre-tick, the reason, unticking, Next enabling it, and that the network tab shows no `POST …/discovery/scan` from onboarding.
- [ ] **Step 5: Commit** — `test(admin): cover the unifi protect onboarding suggestion cases`, then `docs(tasks): close the unifi protect onboarding pre-tick item`.

---

## Self-review notes

- #1698 acceptance: pre-select only for a Protect-reporting console and an unconfigured plugin (Q4, Q5; Task 2 and 3 tests); untickable and nothing enabled without confirmation (Q2; Task 1 tests); no scan, cached read with a short deadline (Q3; `peek` tests); found / not found / already configured tests (Task 3, plus unit-level in Task 2).
- The reason shows the address only (Q4); the config form already shows the console host, and neither the issue nor Plan 6b treats it as secret.
- Names are consistent across tasks: `IPluginOnboarding`, `IPluginOnboardingSuggestion`, `peek`, `findProtectOnboardingConsole`, `suggestProtectInOnboarding`, `commit`, `PROTECT_ONBOARDING_DISCOVERY_DEADLINE_MS`, key `devicesUnifiProtectPlugin.onboarding.consoleFound`.
