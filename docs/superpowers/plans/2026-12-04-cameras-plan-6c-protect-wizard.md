# Cameras Plan 6c — UniFi Protect Adoption Wizard (UP-12, part 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** an administrator adopts UniFi Protect cameras, doorbells, sensors and lights from Devices › Add device ›
UniFi Protect, with per-camera stream options (enable streams on the console, quality high / medium / low, defaulting
to the plugin's `default_stream_quality`), per-device mapping warnings and per-device results (#1697; closes #1188).

**Architecture:** the shared device wizard (AR-12, `apps/admin/src/modules/devices/components/wizard/`) gains one
generic, optional per-row options mechanism — declared on `IWizardRow`, held and reset by `useDeviceWizardState` like
names and categories, rendered on the Confirm step in both the table and the card layout, and passed to the adapter in
`IWizardAdoptSelection`. The Protect admin plugin (Plan 6b) then adds an inventory store over the existing backend API,
pure row/result mappers, and an `IDeviceWizardAdapter` registered as its `deviceWizard`. No backend change.

**Tech Stack:** Vue 3, Pinia, Element Plus, zod, openapi-fetch (typed client), Vitest with `@vue/test-utils`.

**Spec:** issue #1697; [`docs/admin-ui-design-spec.md`](../../admin-ui-design-spec.md) §5 template 9 (Wizard: step card
up to 960 px for table steps, one column on phone), §6 (Confirm table becomes one card per device on tablet portrait),
§7 (`deviceWizard` slot: host renders picker tile from `{icon, name, description, order, badge}` and the shell; plugin
renders step content only) and §8 ("Protect adoption wizard"); `tasks/epics/EPIC-UNIFI-PROTECT.md` (UP-12 row).
Backend contract: `apps/backend/src/plugins/devices-unifi-protect/` — `controllers/protect-devices.controller.ts`,
`controllers/protect-adoption.controller.ts`, `controllers/protect-error-translation.ts`, `dto/protect-adoption.dto.ts`,
`dto/protect-mapping-preview.dto.ts`, `models/protect-inventory.model.ts`, `models/protect-mapping-preview.model.ts`,
`models/protect-adoption.model.ts`, `services/protect-adoption.service.ts` (`adoptBatch`, `enableStreams`).

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| Q1 | **Per-row options live in the shell**, as `IWizardRow.options?: IWizardRowOption[]` (kinds `switch` and `select`, a `default`, translated `label`, optional `visibleWhen` on another option of the same row, and a switch's `offHint`). Options stay editable in `selection-only` mode. `IWizardAdoptSelection.options` carries the **visible** options only and is absent for rows without options. | Issue: the per-row options land in the shell once. A hidden option is not applicable, so the adapter never sees a quality for a camera whose streaming is off. Absent `options` keeps every existing adapter and spec unchanged. |
| Q2 | **`confirmationMode: 'selection-only'`**, and the adapter sends **no `name`**. Rows show the console name (new) or the Smart Panel name (adopted) and the mapping's category as read-only. | The adoption request has no category (the mapping decides it), and the backend keeps a Smart Panel rename when `name` is omitted (`reconcileExisting`: `selection.name ?? lockedDevice.name`). Renaming stays in the device edit form. |
| Q3 | **Stream payload:** only camera rows (`model_key = camera`, doorbells included) with a preview `stream` get options and a `stream` block. On → `{ enabled: true, quality }`, quality always sent explicitly; off → `{ enabled: false }`. Sensors and lights never send `stream`. | Omitting the block **enables** streams (`enabled ?? true`), so "off" must be sent as `enabled: false`, which the backend treats as "leave as is" (`NOT_REQUESTED`). Sending the quality the user saw avoids a plugin default changed between preview and adoption. |
| Q4 | **Quality default = `preview.stream.default_quality`**, which the backend fills from the plugin config's `default_stream_quality` (`protect-mapping-preview.service.ts` → `readDefaultStreamQuality`). The adapter does not load the config store. | One source of truth, already per row, no second request. |
| Q5 | **Statuses** (first match wins): preview request failed → `needs_attention` "Preview failed", not adoptable; 422 or `supported = false` → `unsupported`; `ready_to_adopt = false` → `needs_attention` "Mapping incomplete", not adoptable; `adopted` → `already_registered`, adoptable, `willUpdate`; `connected = false` → `needs_attention` "Offline", adoptable, not preselected; else `ready`. Preview warnings never block (spec §8 "non-blocking warnings"). `needs_attention` always carries a `statusLabel` (the devices module has no `needs_attention` string). | Mirrors Homey's `rowStatus`; re-adoption is an explicit opt-in because it reconciles an existing device. |
| Q6 | **Batches** are split into requests of `PROTECT_ADOPT_CHUNK_SIZE = 10` devices (below the backend's `PROTECT_ADOPT_BATCH_MAX = 50`) in selection order. A failed chunk keeps the results already received and marks every unanswered device failed. Each chunk has a client deadline of 75 s per device; a timeout reports "No answer in time" for the unanswered devices, whose Retry is safe because adoption is idempotent. | Backend `@ArrayMaxSize(50)`; one device costs up to two 30 s console calls plus an 8 s stream read, so a chunk of 50 could wait an hour for its deadline; 10 keeps the worst case near 12 minutes and lets earlier chunks' results land first. |
| Q7 | **Error text is always translated from codes**: inventory and preview failures by HTTP status (503 → console not connected) or timeout; adoption failures by `failure_code`; stream failures by `failure_category` (existing `errorCategories.*`). The adapter never shows a backend `message` or reason. | Nothing from the console (stream URLs, aliases, tokens, the API key) can reach the UI or a log. |
| Q8 | **Out of scope:** chimes (not in the backend inventory, `PROTECT_MODEL_KEYS = camera, sensor, light`; design spec §10.5 lists them as later) and space per device (#1699, needs a DTO change). | No backend change in this plan. |

## Global Constraints

- PR title `feat(admin): add the UniFi Protect adoption wizard`, body `Closes #1697` and `Closes #1188`; commits `<type>(admin): <lowercase subject>` (the epic edit is `docs(tasks): …`), trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Admin style: tabs, single quotes, semicolons, print width 150, imports external → `../` → `./`; Vue 3 `<script setup lang="ts">`, Pinia setup stores, zod for every response.
- Never edit generated files (`spec/api/v1/openapi.json`, `apps/admin/src/openapi.ts`, `apps/backend/src/spec`, `apps/panel/lib/api`, `apps/panel/lib/spec`). Regenerate with `pnpm run generate:openapi`; append aliases to the hand-maintained `apps/admin/src/openapi.constants.ts` only.
- No backend change. If one turns out necessary, stop and raise it on #1697.
- Never offer or send the `generic` device category; categories come from the backend mapping only.
- Design system (`docs/admin-ui-design-spec.md` §3, errors in every `.vue` file since #1804): no hex colours, no `gray-*`, no opacity modifiers on theme colours, no `text-primary` on `<p>`, no `md:`/`lg:`/`xl:` (use `tp:`/`tl:`/`dt:`/`wd:`), only semantic tokens (`text-help`, `border-light`, …), Element Plus controls unstyled. §7: the plugin renders no stepper, footer, header or card of its own — the Protect plugin adds no `.vue` file.
- Every new string in all six locales (`cs-CZ`, `de-DE`, `en-US`, `es-ES`, `pl-PL`, `sk-SK`); `modules/devices/locales/locales.spec.ts` and `plugins/devices-unifi-protect/locales/locales.spec.ts` stay green.
- Existing adapter specs (Homey, Home Assistant, Shelly NG, Shelly v1, WLED, Zigbee2MQTT) pass unchanged.
- Checks before each commit: `pnpm --filter ./apps/admin exec vitest run <specs>`, `pnpm --filter ./apps/admin run type-check`, `pnpm --filter ./apps/admin exec eslint <files>`, `pnpm --filter ./apps/admin exec prettier --check <files>`; the last task also runs `pnpm --filter ./apps/admin run test:unit`, `lint:js` and `lint:deps` (at the main baseline).

## Review Focus

1. **Streaming off silently enables streams.** A camera with the switch off must send `stream: { enabled: false }`, never an omitted block, and Confirm must say existing console streams stay as they are. Tests in Task 3 (`buildProtectAdoptItem`) and Task 1 (`offHint` shown only while off).
2. **A hidden quality leaks into the request.** Quality picked, then streaming switched off → no quality in the selection; switched on again → the picked quality returns. Test in Task 1.
3. **More than one chunk with a failing later chunk.** 11 selected, second request fails → the first 10 results stay, the 11th is failed with a translated message, Retry sends only it. Tests in Task 2 and Task 4.
4. **Adoption that outlives the client deadline.** Unanswered devices are reported failed with "No answer in time", not as adopted, and the shell leaves the busy state. Test in Task 4.
5. **Console data in an error.** A failed result whose backend `message` contains `rtsps://…` or a token shows only the translated `failure_code` sentence. Test in Task 3.

---

### Task 1: Per-row options in the device wizard shell

**Files:**
- Modify: `apps/admin/src/modules/devices/components/wizard/device-wizard.types.ts` (types below), `apps/admin/src/modules/devices/composables/useDeviceWizardState.ts` (+ spec), `apps/admin/src/modules/devices/components/wizard/device-wizard.vue` (+ `device-wizard.spec.ts`), `apps/admin/src/modules/devices/components/wizard/device-wizard-confirm-step.vue` (+ spec), `apps/admin/src/modules/devices/components/wizard/components.ts`, `apps/admin/src/modules/devices/locales/*.json` (6), `docs/admin-devices-architecture.md` (the discovery-flow paragraph: "Confirm also edits the adapter's per-row options").
- Create: `apps/admin/src/modules/devices/components/wizard/device-wizard-options.ts` (+ spec), `apps/admin/src/modules/devices/components/wizard/device-wizard-row-options.vue` (+ spec).

**Interfaces:**
- Consumes: nothing new.
- Produces (exported through `modules/devices`):

```ts
export type IWizardOptionValue = string | boolean;

interface IWizardRowOptionBase {
	/** Unique within the row, e.g. 'streamEnabled'. */
	key: string;
	/** Already translated by the adapter. */
	label: string;
	/** Rendered only while the row's option `key` currently equals `equals`. */
	visibleWhen?: { key: string; equals: IWizardOptionValue };
}
export interface IWizardSwitchOption extends IWizardRowOptionBase { kind: 'switch'; default: boolean; /** Shown under the switch while it is off. */ offHint?: string }
export interface IWizardSelectOption extends IWizardRowOptionBase { kind: 'select'; default: string; choices: { value: string; label: string }[] }
export type IWizardRowOption = IWizardSwitchOption | IWizardSelectOption;

// IWizardRow gains:          options?: IWizardRowOption[];
// IWizardAdoptSelection gains: options?: Record<string, IWizardOptionValue>;   // visible options only; absent when the row has none

// device-wizard-options.ts
export const rowOptionValue = (option: IWizardRowOption, values: Record<string, IWizardOptionValue> | undefined): IWizardOptionValue;
export const visibleRowOptions = (row: IWizardRow, values: Record<string, IWizardOptionValue> | undefined): IWizardRowOption[];

// useDeviceWizardState: IUseDeviceWizardState gains
optionsByKey: Reactive<Record<string, Record<string, IWizardOptionValue>>>;

// device-wizard-row-options.vue
props: { row: IWizardRow; values: Record<string, IWizardOptionValue>; layout: 'table' | 'card' }
emits: (e: 'update', optionKey: string, value: IWizardOptionValue): void

// device-wizard-confirm-step.vue: new prop `optionsByKey`, new emit
(e: 'update-option', key: string, optionKey: string, value: IWizardOptionValue): void
```

Rendering: the table gets one extra column `devicesModule.wizard.columns.options` (min-width 260) only when a shown row has options, and the table's min width becomes 960 px then (720 px otherwise); the card layout renders the same component below the category with labels on top. A switch is `el-switch` with its label as visible text and `aria-label`; a select is `el-select` with `aria-label`. `data-test-id`: `wizard-row-option-<key>` on each control's wrapper, `wizard-row-option-hint` on the off hint. `reconcile` fills a missing option value with its `default` (also for options that appear on a later reconcile) and never overwrites an existing value; `reset` clears `optionsByKey`; `buildSelection` adds `options` from `visibleRowOptions`. `device-wizard.vue` passes `optionsByKey`, handles `update-option` with `onUpdateOption(key: string, optionKey: string, value: IWizardOptionValue): void` (marks the flow dirty on a change) and retries with the same options through `buildSelection(reviewedRows)`.

New locale key: `devicesModule.wizard.columns.options` — en-US "Options", cs-CZ "Možnosti", de-DE "Optionen", es-ES "Opciones", pl-PL "Opcje", sk-SK "Možnosti".

- [ ] **Step 1: Write the failing tests**

```ts
// device-wizard-options.spec.ts
it('returns every option without a visibleWhen and hides one whose condition does not match', () => {
	const row = rowWith([switchOpt('streamEnabled', true), selectOpt('streamQuality', 'medium', { key: 'streamEnabled', equals: true })]);
	expect(visibleRowOptions(row, { streamEnabled: false }).map((o) => o.key)).toEqual(['streamEnabled']);
	expect(visibleRowOptions(row, undefined).map((o) => o.key)).toEqual(['streamEnabled', 'streamQuality']); // defaults apply
});

// useDeviceWizardState.spec.ts
it('fills option defaults on reconcile without overwriting a choice', () => {
	state.reconcile([camera]); state.optionsByKey.cam.streamQuality = 'high'; state.reconcile([camera]);
	expect(state.optionsByKey.cam).toEqual({ streamEnabled: true, streamQuality: 'high' });
});
it('fills defaults for options that arrive on a later reconcile', ...);           // row first without options, then with
it('builds the selection with visible option values only', () => {
	state.optionsByKey.cam = { streamEnabled: false, streamQuality: 'high' };
	expect(state.buildSelection()[0].options).toEqual({ streamEnabled: false });
	state.optionsByKey.cam.streamEnabled = true;
	expect(state.buildSelection()[0].options).toEqual({ streamEnabled: true, streamQuality: 'high' });
});
it('omits options for rows that declare none', () => {
	expect(state.buildSelection()[0]).toEqual({ key: 'shelly-1.local', name: 'Living room switch', category: DevicesModuleDeviceCategory.lighting });
});
it('clears option values on reset', ...);                                          // optionsByKey toEqual({})

// device-wizard-confirm-step.spec.ts
it('renders no options column when no selected row has options', ...);              // header text lacks 'devicesModule.wizard.columns.options'
it.each<SizeClass>(['dt', 'tp'])('renders a row switch and its dependent select on %s', ...);   // both data-test-ids present
it('hides the dependent select and shows the off hint while the switch is off', ...);           // select absent, hint text === offHint
it('emits update-option with the row key, option key and value', ...);             // emitted('update-option')[0] toEqual(['cam', 'streamEnabled', false])
it('keeps options editable in selection-only mode', ...);                          // switch not disabled, name input absent

// device-wizard.spec.ts
it('passes the confirmed options to adopt and to a retry', ...);                   // adopt.mock.calls[0][0][0].options and the retry call equal
it('clears option values when the adapter reports a new session', ...);            // after sessionKey change, the switch is back at its default
it('marks the flow dirty when an option changes', ...);
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/modules/devices` → the new tests FAIL (`visibleRowOptions` not defined, no options column).
- [ ] **Step 3: Implement** the types, helpers, `device-wizard-row-options.vue`, the state, confirm-step and shell changes, the locale key ×6 and the architecture paragraph, as specified above.
- [ ] **Step 4: Run** the same command, then all adapter specs `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-homey src/plugins/devices-home-assistant src/plugins/devices-shelly-ng src/plugins/devices-shelly-v1 src/plugins/devices-wled src/plugins/devices-zigbee2mqtt`, type-check, eslint, prettier → PASS, adapter specs untouched.
- [ ] **Step 5: Commit** — `feat(admin): add per-row options to the device wizard confirm step`

### Task 2: Protect inventory store

**Files:**
- Modify: `apps/admin/src/openapi.constants.ts`, `apps/admin/src/plugins/devices-unifi-protect/devices-unifi-protect.constants.ts`, `store/protect.deadline.ts` (+ new `protect.deadline.spec.ts`), `store/protect.schemas.ts`, `store/protect.types.ts`, `store/protect.transformers.ts` (+ spec), `store/keys.ts`, `store/stores.ts`, `devices-unifi-protect.plugin.ts` (register and provide the store like the status store; no data-refresh entry — the inventory is wizard-session data).
- Create: `store/protect-inventory.store.ts` (+ spec).

**Interfaces:**
- Consumes: `startProtectDeadline`, `ProtectApiException`, `ProtectTimeoutException`, `ProtectValidationException`, `getErrorReason`, `useBackend`, `PLUGINS_PREFIX`, `DEVICES_UNIFI_PROTECT_PLUGIN_PREFIX`.
- Produces:

```ts
// constants (mirror backend PROTECT_ADOPT_BATCH_MAX in dto/protect-adoption.dto.ts)
export const PROTECT_ADOPT_BATCH_MAX = 50;
export const PROTECT_ADOPT_CHUNK_SIZE = 10;                // client chunk, must stay <= PROTECT_ADOPT_BATCH_MAX
export const PROTECT_PREVIEW_CONCURRENCY = 4;
export const PROTECT_INVENTORY_DEADLINE_MS = 35_000;   // three console lists in parallel, 30 s request deadline each
export const PROTECT_PREVIEW_DEADLINE_MS = 45_000;     // device read 30 s + stream read 8 s
export const PROTECT_ADOPT_DEADLINE_PER_DEVICE_MS = 75_000;
export const PROTECT_STREAM_ENABLED_OPTION = 'streamEnabled';
export const PROTECT_STREAM_QUALITY_OPTION = 'streamQuality';

// protect.deadline.ts — the deadline also aborts when `parent` aborts; expired() stays false then
export const startProtectDeadline = (ms: number, parent?: AbortSignal): IProtectDeadline;

// openapi.constants.ts — schema/operation aliases + enum re-exports. The generator dedupes enums, so check each
// source name in the regenerated openapi.ts (e.g. adoption status may resolve to DevicesHomeyPluginDataAdoptionResultStatus,
// warning severity to SpacesModuleDataBindingValidationIssueSeverity, model key to DevicesUnifiProtectPluginMappingPreviewModel_key).
DevicesUnifiProtectPluginInventoryDeviceSchema, DevicesUnifiProtectPluginMappingPreviewSchema, DevicesUnifiProtectPluginAdoptionResultSchema,
DevicesUnifiProtectPluginAdoptDeviceSchema;
DevicesUnifiProtectPluginGetDevicesOperation, DevicesUnifiProtectPluginPreviewMappingOperation, DevicesUnifiProtectPluginAdoptBatchOperation;
enums: DevicesUnifiProtectPluginModelKey, DevicesUnifiProtectPluginPreviewWarningCode, DevicesUnifiProtectPluginPreviewWarningSeverity,
DevicesUnifiProtectPluginAdoptionStatus, DevicesUnifiProtectPluginAdoptionFailureCode, DevicesUnifiProtectPluginAdoptionWarning,
DevicesUnifiProtectPluginStreamOutcome, DevicesUnifiProtectPluginRtspsQuality;

// protect.types.ts (zod-inferred, camelCase; schemas decide nullability as in the backend models)
export type IProtectInventoryDevice;   // id, modelKey, name, model|null, mac|null, state, connected, supported, mappingName|null, suggestedCategory|null, identifier, adopted, adoptedDeviceId|null
export type IProtectMappingPreview;    // identifier, category, mappingName, channels: { identifier; properties: { identifier }[] }[], warnings: { code; severity; identifier|null }[], stream: { enabledQualities|null; defaultQuality; packageCamera } | null, readyToAdopt, adopted, adoptedDeviceId|null
export type IProtectAdoptionResult;    // deviceId, modelKey, status, panelDeviceId|null, failureCode|null, message|null, warnings, stream: { status; quality|null; enabledQualities|null; failureCategory|null } | null
export interface IProtectAdoptItem { deviceId: string; modelKey: DevicesUnifiProtectPluginModelKey; stream?: { enabled: false } | { enabled: true; quality: DevicesUnifiProtectPluginStreamQuality } }
export const transformProtectInventoryDevice: (value: DevicesUnifiProtectPluginInventoryDeviceSchema) => IProtectInventoryDevice;
export const transformProtectMappingPreview: (value: DevicesUnifiProtectPluginMappingPreviewSchema) => IProtectMappingPreview;
export const transformProtectAdoptionResult: (value: DevicesUnifiProtectPluginAdoptionResultSchema) => IProtectAdoptionResult;

// protect-inventory.store.ts — defineStore('devices_unifi_protect_plugin-inventory', …)
export const useProtectInventory: () => {
	data: Ref<Record<string, IProtectInventoryDevice>>; previews: Ref<Record<string, IProtectMappingPreview>>;
	adoptionResults: Ref<IProtectAdoptionResult[]>; fetching: Ref<boolean>; adopting: Ref<boolean>;
	findAll(): IProtectInventoryDevice[]; findById(id: string): IProtectInventoryDevice | null;
	fetch(signal?: AbortSignal): Promise<IProtectInventoryDevice[]>;                       // GET …/devices; replaces data, clears previews
	preview(device: Pick<IProtectInventoryDevice, 'id' | 'modelKey'>, signal?: AbortSignal): Promise<IProtectMappingPreview>; // POST …/mapping-preview { data: { device_id, model_key } }
	adoptBatch(items: IProtectAdoptItem[], signal?: AbortSignal): Promise<IProtectAdoptionResult[]>; // POST …/adopt/batch { data: { devices } }, chunks of PROTECT_ADOPT_CHUNK_SIZE
};
export const registerProtectInventoryStore: (pinia: Pinia) => ReturnType<typeof useProtectInventory>;
export const protectInventoryStoreKey: InjectionKey<ReturnType<typeof useProtectInventory>>;
```

Failures throw `ProtectApiException(reason, status)` (the adapter reads only `code`, never the reason; Q7), or `ProtectTimeoutException` when the deadline expired. `adoptBatch` sets `adoptionResults` after each chunk, so a later failure leaves the earlier results in the store; request bodies are snake_case and include `stream` only when the item has one. Nothing published after `signal` aborted.

- [ ] **Step 1: Write the failing tests**

```ts
// protect.deadline.spec.ts
it('aborts when the parent signal aborts without reporting expiry', ...);    // signal.aborted true, expired() false
it('reports expiry when the deadline aborts', ...);                          // vi.advanceTimersByTime(ms) → expired() true

// protect.transformers.spec.ts
it('parses an inventory device, a preview and an adoption result with nulls', ...);
it('rejects an unknown model key', () => expect(() => transformProtectInventoryDevice({ ...device, model_key: 'chime' })).toThrow(ProtectValidationException));

// protect-inventory.store.spec.ts
it('loads the inventory and drops the previews of the previous load', ...);
it('posts device_id and model_key for a mapping preview and keeps it per device', ...);
it('sends the stream block only for items that carry one', () => {
	expect(post.mock.calls[0][1].body).toEqual({ data: { devices: [
		{ device_id: 'cam', model_key: 'camera', stream: { enabled: false } },
		{ device_id: 'sen', model_key: 'sensor' },
	] } });
});
it('splits 21 items into requests of 10, 10 and 1 and keeps the order', ...); // post called three times, devices lengths [10, 10, 1], results ids in order
it('keeps completed chunk results when a later chunk fails', ...);           // 11 items, second chunk rejects ProtectApiException; adoptionResults length 10
it('aborts a stalled request at its deadline with a ProtectTimeoutException', ...);
it('does not publish results after the caller aborted', ...);
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-unifi-protect/store` → FAIL.
- [ ] **Step 3: Implement** after `pnpm run generate:openapi` (template: `plugins/devices-homey/store/homey-inventory.store.ts` and the Protect status store's deadline handling, per-chunk deadline `PROTECT_ADOPT_DEADLINE_PER_DEVICE_MS * chunk.length`).
- [ ] **Step 4: Run** the store specs, the existing Protect specs, type-check, eslint, prettier → PASS.
- [ ] **Step 5: Commit** — `feat(admin): add the unifi protect inventory and adoption store`

### Task 3: Protect wizard mappers and strings

**Files:**
- Create: `apps/admin/src/plugins/devices-unifi-protect/composables/protect-wizard.mappers.ts` (+ spec).
- Modify: `apps/admin/src/plugins/devices-unifi-protect/locales/*.json` (6) — the whole `wizard` block below.

**Interfaces:**
- Consumes: Task 1 types (`IWizardRow`, `IWizardRowOption`, `IWizardAdoptSelection`, `IWizardResult`, `IWizardCell`, `IWizardRowStatus`), Task 2 types and option-key constants, `ProtectApiException`, `ProtectTimeoutException`.
- Produces (pure; `t` is vue-i18n's `ComposerTranslation`):

```ts
export type IProtectPreviewState = { preview: IProtectMappingPreview } | { failed: 'unsupported' | 'error' } | null;  // null = not previewed
export const protectRowStatus = (device: IProtectInventoryDevice, state: IProtectPreviewState): { status: IWizardRowStatus; statusLabelKey?: string; adoptable: boolean };
export const protectStreamOptions = (t, preview: IProtectMappingPreview): IWizardRowOption[];      // [] unless preview.stream !== null
export const buildProtectRow = (t, device: IProtectInventoryDevice, state: IProtectPreviewState, panelName: string | null): IWizardRow;
export const buildProtectAdoptItem = (selection: IWizardAdoptSelection, device: IProtectInventoryDevice): IProtectAdoptItem;
export const buildProtectResult = (t, result: IProtectAdoptionResult, name: string): IWizardResult;
export const protectRequestErrorMessage = (t, error: unknown, fallbackKey: string): string;      // never returns error.message
```

Values pinned by these functions:
- Status order as in Q5; `statusLabel` keys `wizard.statuses.previewFailed | notReady | offline`; no `selectedByDefault`, so only `ready` rows start ticked (shell default).
- Row: `key = id`, `identifier = id`, `label = device.name`, `subLabel = [model, mac].filter(Boolean).join(' · ') || null`, `suggestedName = panelName ?? device.name`, `suggestedCategory = preview.category` (fallback `device.suggestedCategory`), `categoryOptions` = that one category labelled `devicesModule.categories.devices.<category>`, `willUpdate = device.adopted`, `options = protectStreamOptions(...)` for cameras.
- Cells: `kind` text `wizard.kinds.<modelKey>`; `mapping` tag — `wizard.values.warnings` with the warning count, variant `danger` if any `error` severity, `warning` if any `warning`, `info` if only `info`, `success` with none; tooltip = translated `wizard.warnings.<code>` joined by a line break; `streams` (cameras only) text — enabled qualities joined, `wizard.values.streamsNone` for `[]`, `wizard.values.streamsUnknown` for `null` (muted).
- Options: switch `streamEnabled`, label `wizard.options.streamEnabled`, default `true`, `offHint` `wizard.options.streamUnchanged`; select `streamQuality`, label `wizard.options.streamQuality`, default `preview.stream.defaultQuality`, choices high / medium / low labelled `config.defaultStreamQuality.<q>`, `visibleWhen { key: 'streamEnabled', equals: true }`.
- Adopt item: `{ deviceId, modelKey }`, plus for a camera whose selection has options: `{ enabled: false }` or `{ enabled: true, quality }`. Never `name`.
- Result: `status` 1:1; `error` = `wizard.failures.<failureCode>` (or `wizard.failures.unknown`) for `failed`, else `null`; cells `stream` — `enabled` success tag `wizard.streamOutcomes.enabled` with the quality, `already_enabled` info tag, `not_requested` muted text `wizard.streamOutcomes.not_requested`, `failed` warning tag `wizard.streamOutcomes.failed` with tooltip `errorCategories.<failureCategory>`; `notes` — warning tag `wizard.values.incomplete` with tooltip `wizard.adoptionWarnings.<code>` when `warnings` is not empty.
- Request errors: `ProtectTimeoutException` → `wizard.errors.timeout`; `ProtectApiException` with `code === 503` → `wizard.errors.consoleUnavailable`; anything else → `fallbackKey`.

en-US copy (`devicesUnifiProtectPlugin.wizard`; translate the same keys into the other five):
`title` "Adopt from UniFi Protect" · `subtitle` "Add cameras, doorbells, sensors and lights from your UniFi Protect console" · `breadcrumb` "Adopt from UniFi Protect" · `selection.description` "Cameras, doorbells, sensors and lights from a UniFi Protect console" · `columns` identifier "Protect ID", kind "Type", mapping "Mapping", streams "Console streams", stream "Streams", notes "Notes" · `kinds` camera "Camera", sensor "Sensor", light "Light" · `statuses` previewFailed "Preview failed", notReady "Mapping incomplete", offline "Offline" · `values` warnings "No warnings | 1 warning | {count} warnings", streamsNone "Not enabled", streamsUnknown "Unknown", incomplete "Incomplete" · `warnings` stream_not_enabled "Streams are not enabled on the console yet.", hevc_codec "The camera records in HEVC; not every browser can play it.", third_party_camera "Third-party camera: no smart detections.", device_disconnected "The device is offline on the console.", unsupported_detection_type "Some detection types are not supported.", stream_state_unknown "The console's stream state could not be read.", spec_validation_failed "The mapped device does not pass validation." · `options` streamEnabled "Enable streams on the console", streamUnchanged "Off: streams already enabled on the console stay as they are.", streamQuality "Quality" · `streamOutcomes` enabled "Enabled ({quality})", already_enabled "Already enabled", not_requested "Left unchanged", failed "Not enabled" · `adoptionWarnings` values_incomplete "Some values were not written. Adopting the device again completes them.", structure_incomplete "An old channel could not be removed. Adopting the device again removes it." · `failures` unavailable "The console is not connected.", device_not_found "The device is no longer on the console.", unsupported_mapping "The device has no supported mapping.", not_ready "The mapped device does not pass validation.", persistence_failed "The device could not be saved.", rollback_failed "The device could not be saved and the partial change could not be undone.", unknown "The device could not be adopted." · `errors` inventory "The UniFi Protect devices could not be loaded.", consoleUnavailable "The UniFi Protect console is not connected. Check the plugin settings.", timeout "UniFi Protect did not answer in time.", adoption "The selected devices could not be adopted.", adoptionTimeout "No answer in time. The device may have been added; Retry checks it again." · `actions` refresh "Scan again", openConfig "Open settings".

- [ ] **Step 1: Write the failing tests** (`t` mocked as `key` or `key:JSON(params)`)

```ts
it.each([
	['preview request failed', device(), { failed: 'error' }, 'needs_attention', false],
	['unsupported', device({ supported: false }), null, 'unsupported', false],
	['422 from the preview', device(), { failed: 'unsupported' }, 'unsupported', false],
	['mapping not ready', device(), { preview: preview({ readyToAdopt: false }) }, 'needs_attention', false],
	['already adopted', device({ adopted: true }), { preview: preview() }, 'already_registered', true],
	['offline', device({ connected: false }), { preview: preview() }, 'needs_attention', true],
	['ready', device(), { preview: preview() }, 'ready', true],
])('maps %s to its status', (_, d, s, status, adoptable) => expect(protectRowStatus(d, s)).toMatchObject({ status, adoptable }));
it('gives a camera the stream switch on and the quality from the preview default', () => {
	expect(protectStreamOptions(t, preview({ stream: { defaultQuality: 'low', enabledQualities: [], packageCamera: false } })))
		.toMatchObject([{ kind: 'switch', key: 'streamEnabled', default: true, offHint: '…wizard.options.streamUnchanged' }, { kind: 'select', key: 'streamQuality', default: 'low', visibleWhen: { key: 'streamEnabled', equals: true } }]);
});
it('gives sensors, lights and a camera without preview stream no options', ...);
it('never offers a category other than the mapping category', ...);            // categoryOptions.map(v) toEqual([preview.category])
it('sends enabled false for a camera with streaming off, never an omitted block', () => {
	expect(buildProtectAdoptItem(sel({ options: { streamEnabled: false } }), camera)).toEqual({ deviceId: 'cam', modelKey: 'camera', stream: { enabled: false } });
});
it('sends the chosen quality for a camera with streaming on', ...);           // stream: { enabled: true, quality: 'high' }
it('sends no stream and no name for a sensor', ...);                           // toEqual({ deviceId: 'sen', modelKey: 'sensor' })
it('summarises warnings by their highest severity with translated tooltips', ...);
it('shows the translated failure code and never the backend message', () => {
	const r = buildProtectResult(t, result({ status: 'failed', failureCode: 'unavailable', message: 'rtsps://10.0.0.1:7441/abc?token=x' }), 'Door');
	expect(r.error).toBe('devicesUnifiProtectPlugin.wizard.failures.unavailable');
	expect(JSON.stringify(r)).not.toContain('rtsps://');
});
it('maps each stream outcome to its results cell', ...);
it('maps a 503 to the console message, a timeout to the timeout message and anything else to the fallback', ...);
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-unifi-protect/composables src/plugins/devices-unifi-protect/locales` → FAIL.
- [ ] **Step 3: Implement** the mappers and the six locale blocks.
- [ ] **Step 4: Run** the same command, type-check, eslint, prettier → PASS.
- [ ] **Step 5: Commit** — `feat(admin): map unifi protect devices and results to wizard rows`

### Task 4: Protect wizard adapter, registration and epic

**Files:**
- Create: `apps/admin/src/plugins/devices-unifi-protect/composables/useDevicesWizard.ts` (+ spec), `composables/composables.ts`, `apps/admin/src/plugins/devices-unifi-protect/devices-unifi-protect.plugin.spec.ts`.
- Modify: `devices-unifi-protect.plugin.ts` (devices element gains `components.deviceWizard`; remove the "No deviceWizard yet" comment), `tasks/epics/EPIC-UNIFI-PROTECT.md` (UP-12 row → `UP-12 (done)`, "part 1 (settings) and part 2 (wizard, #1697) done"), `tasks/epics/EPIC-ADMIN-UI-REDESIGN.md` (UP-12 status → `done (#<PR>)`).

**Interfaces:**
- Consumes: Task 1 `IDeviceWizardAdapter` with `options`; Task 2 `protectInventoryStoreKey` store and constants; Task 3 mappers; `devicesStoreKey`, `injectStoresManager`, `useFlashMessage`, `ConfigRouteNames.CONFIG_PLUGIN_EDIT`, `DeviceWizard`.
- Produces:

```ts
export const useDevicesWizard = (): IDeviceWizardAdapter;   // capabilities { addMore: true }, restart, dispose, confirmationMode 'selection-only'

// plugin devices element
deviceWizard: {
	selection: { kind: 'integration', icon: 'mdi:cctv', order: 45, description: 'devicesUnifiProtectPlugin.wizard.selection.description' },
	component: DeviceWizard,
	props: { adapterFactory: useDevicesWizard },
	capabilities: { discovery: true, batch: true },
}
```

Adapter behaviour (template: `plugins/devices-homey/composables/useDevicesWizard.ts`): `start = load`: `devicesStore.fetch()`, `inventory.fetch(signal)`, then previews of every `supported` device with at most `PROTECT_PREVIEW_CONCURRENCY` in flight (a 422 marks the device `unsupported`, any other failure `error`, both isolated to that device); rows appear only after the previews settle; `sessionKey` = `protect-session-<n>`, incremented per completed load. `columns`: `kind` (discover, select), `mapping` and `streams` (select), `stream` and `notes` (results). `controls`: action `refresh` ("Scan again", `restart`) and, after a failed load, a warning banner with `protectRequestErrorMessage(t, error, 'devicesUnifiProtectPlugin.wizard.errors.inventory')` linking to the plugin's config page. `adopt(selection)`: items from `buildProtectAdoptItem`, one `inventory.adoptBatch` call; on a rejection keep the results received, mark every unanswered device failed with `wizard.errors.adoptionTimeout` (timeout) or the mapped request message, flash that message once, and resolve with all results; reject only when nothing was received and it was not a timeout (the shell keeps Confirm). `dispose` aborts the load and any adoption. No `flashMessage` or log carries a backend reason.

- [ ] **Step 1: Write the failing tests**

```ts
// useDevicesWizard.spec.ts (stores mocked as in the Homey spec)
it('previews supported devices with at most four in flight and publishes rows after they settle', ...);
it('isolates a failed preview to its device', ...);                    // that row needs_attention, others ready
it('marks a device unsupported when its preview answers 422', ...);
it('shows the console banner with a settings link when the inventory answers 503', ...);   // control.message === '…wizard.errors.consoleUnavailable'
it('declares selection-only confirmation and a new session per scan', ...);
it('sends stream options for cameras only and no names', ...);         // adoptBatch.mock.calls[0][0] toEqual([...])
it('keeps the first chunk results and fails the rest when a later chunk fails', ...);        // 11 selected → 11 results, last failed with mapped message
it('reports unanswered devices as failed after an adoption timeout', ...);                    // error '…wizard.errors.adoptionTimeout', resolves
it('rejects so the shell keeps Confirm when the first request fails outright', ...);
it('aborts the load and the adoption on dispose', ...);

// devices-unifi-protect.plugin.spec.ts (pattern: devices-modbus.plugin.spec.ts)
it('registers the device wizard with its picker tile and adapter', () => {
	expect(element.components.deviceWizard).toMatchObject({ selection: { kind: 'integration', icon: 'mdi:cctv', order: 45 }, props: { adapterFactory: useDevicesWizard }, capabilities: { discovery: true, batch: true } });
});
it('registers the inventory store with the stores manager', ...);
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-unifi-protect` → FAIL.
- [ ] **Step 3: Implement** the adapter, the barrel, the registration and the two epic rows.
- [ ] **Step 4: Run** the full admin suite `pnpm --filter ./apps/admin run test:unit`, `type-check`, `lint:js`, `lint:deps`, prettier → PASS. Manual check with `pnpm run start:dev` + admin dev server against a console (or the Protect spike fixtures): picker tile, one camera with streaming off and one with low quality, the results' stream column, tablet-portrait cards.
- [ ] **Step 5: Commit** — `feat(admin): add the unifi protect adoption wizard` (epic edits may go in a separate `docs(tasks): close the unifi protect admin item` commit).

---

## Rulings on the draft's open questions

- Names are not editable (`selection-only`): the backend keeps a Smart Panel rename when `name` is omitted, and renaming stays in the device edit form. Cost if wrong: an editable-name follow-up with a single-option category select.
- A failed stream enablement on an adopted device stays a warning in the results' stream column, not a failed result: the device exists, and adopting it again retries the streams. Cost if wrong: one mapper line.
- Client chunks of 10 (Q6), so a stalled request waits at most ~12.5 minutes. Cost if wrong: one constant.

## Self-review notes

- #1697 scope: wizard adapter on the shared shell with per-row options landing in the shell once (Task 1, Q1); inventory, mapping preview and batch adoption endpoints (Task 2); per-camera enable + quality with `default_stream_quality` as default (Tasks 1–3, Q3, Q4); "stream off" semantics sent and worded explicitly (Q3, Review Focus 1); per-device preview warnings and per-item batch results (Task 3 cells, Task 4); closes #1188 (Task 4 epic rows, PR body).
- Spec §5/§6: Confirm options render in the table and in the tablet-portrait cards; the table grows to 960 px only with options. §7: picker tile from `{icon, description, order}`, no plugin-owned chrome. §8: warnings non-blocking (Q5); partial success with retry comes from the shell; space per device is #1699 (Q8).
- Type names are consistent across tasks: `IWizardRowOption`, `IWizardOptionValue`, `optionsByKey`, `visibleRowOptions`, `IProtectAdoptItem`, `PROTECT_STREAM_ENABLED_OPTION` / `PROTECT_STREAM_QUALITY_OPTION` (`'streamEnabled'` / `'streamQuality'`).
