# Cameras Plan 6e — Assign a Space When Adopting UniFi Protect Devices Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** an administrator picks a room per device in the UniFi Protect adoption wizard, and adoption assigns it when the
device is created (and when an existing device is re-adopted with a room chosen); a device with no choice keeps its
current room (#1699, follow-up of #1188 decision Q6).

**Architecture:** the backend adoption DTO gains an optional `space_id`. `ProtectAdoptionService` validates it per item
with the devices module's own room rule, writes it as the device's `room_id` on create, and updates `room_id` in
`reconcileExisting` only when one is given. A bad id fails that item only, with a new `invalid_space` failure code. The
admin wizard adapter adds a per-row `select` option fed from the spaces store, using the per-row options mechanism that
Plan 6c already put in the shell; the shell only gains an optional `filterable` flag on a select option.

**Tech Stack:** NestJS, class-validator, TypeORM (no schema change), Jest; Vue 3, Pinia, Element Plus, zod, Vitest.

**Spec:** issue #1699; [`docs/admin-ui-design-spec.md`](../../admin-ui-design-spec.md) §8 ("Protect adoption wizard":
"space and stream quality per device"); plan 6c
([`2026-12-04-cameras-plan-6c-protect-wizard.md`](2026-12-04-cameras-plan-6c-protect-wizard.md), Q1 per-row options,
Q8 which deferred this); `tasks/epics/EPIC-UNIFI-PROTECT.md` (UP-12 row).
Code contracts: `apps/backend/src/plugins/devices-unifi-protect/dto/protect-adoption.dto.ts`,
`services/protect-adoption.service.ts` (`adoptLocked`, `createPlan`, `reconcileExisting`, `restoreDeviceMetadata`),
`models/protect-adoption.model.ts` (`ProtectAdoptionFailureCode`), `modules/devices/services/devices.service.ts`
(`validateRoomAssignment`), `modules/devices/dto/create-device.dto.ts` / `update-device.dto.ts` (`room_id`).

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| Q1 | **A "space" here is a room.** A device stores one `room_id` (`DeviceEntity.roomId`, column `roomId`, `type = room` only); zone membership is the separate `zone_ids`. The field is named `space_id` as the issue says; the admin lists rooms only (`useSpaces().roomSpaces`). | `DevicesService.validateRoomAssignment` rejects a zone with "Use zone_ids for zone membership". Zones are out of scope. |
| Q2 | **No migration.** `roomId` already exists on the devices table, so nothing in `apps/backend/src/modules/devices/migrations` changes. | Confirmed: `DeviceEntity.roomId` + `CreateDeviceDto.room_id` / `UpdateDeviceDto.room_id`. |
| Q3 | **Validation reuses the devices rule.** `DevicesService.validateRoomAssignment(roomId)` becomes public (drop `private`, behaviour unchanged). The adoption service calls it once per item, before any write, after `prepare` succeeded and `readyToAdopt` is true; `DevicesNotFoundException` or `DevicesValidationException` become `ProtectAdoptionFailureCode.INVALID_SPACE = 'invalid_space'`. Any other error propagates to `adoptOne`'s catch (`persistence_failed`). | One rule for "assignable room" (no second `SpacesService` lookup or module import). Per-item failure keeps the batch contract (`adoptBatch` never fails a whole request for one item). A later-in-time `create`/`update` re-validates the same id, which only matters for a race. |
| Q4 | **DTO shape:** `space_id?: string`, `@IsOptional() @IsUUID('4')` with the field-message style used in the file. A malformed id is a 400 for the whole request like a malformed `device_id`; an unknown or non-room UUID is the per-item failure of Q3. `null` is treated as omitted (`@IsOptional`). | UUID format is a request-shape error; existence is a state error. |
| Q5 | **Existing device:** `space_id` omitted → `room_id` untouched. Given and equal to the current room → no write, result stays `skipped` if nothing else changed. Given and different → `room_id` is updated in the same metadata `update`, journaled and rolled back like name/category, status `updated`. Adoption can never clear a room. | Issue: "unchanged unless one is given". Clearing stays in the device edit form. |
| Q6 | **Admin option:** a per-row `select` (key `spaceId`) on every row that has a preview, first in the options list. Choices: a `keep` sentinel (`PROTECT_SPACE_KEEP_VALUE = 'keep'`), then rooms. The sentinel's label is "No space" for a new device and "Keep current space" (+ the current room's name) for an adopted one. Default is the sentinel, so adoption without touching the select sends no `space_id`. | Element Plus shows a placeholder for an empty-string model value, so an empty choice would not display its label; a non-UUID sentinel is safe. No shell change is needed for the "empty choice". |
| Q7 | **Shell change:** `IWizardSelectOption.filterable?: boolean` (default false), passed to `el-select`; the Protect space select sets it true. | Rooms can be many; the generic select was not searchable. This is the only shell change. |
| Q8 | **Stale room:** the room list is read when the wizard loads (`spacesStore.fetch()` next to `devicesStore.fetch()`). A room deleted afterwards fails its devices with a translated `invalid_space` message; Retry sends the same choice, so the user restarts the wizard (refresh) to repick. | Keeps the adapter simple; backend validation is the authority. |

## Open questions

1. **Label wording: "Space" or "Room"?** The design spec and issue say "space"; the control lists rooms only. Recommended default: label **"Space"** (matches the device form), choices are rooms. Cost if wrong: six locale strings.
2. **Offer a "clear the room" choice for adopted devices?** Recommended default: **no** (issue says unchanged unless given). Cost if wrong: an `unassign` flag on the DTO plus one more choice.

## Global Constraints

- PR title `feat(cross): assign a space when adopting UniFi Protect devices`, body `Closes #1699`; commits `<type>(<scope>): <lowercase subject>` with scope `backend` / `admin` / `cross`, the epic edit `docs(tasks): …`; trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Header ≤ 100 characters.
- Never edit generated files (`spec/api/v1/openapi.json`, `apps/admin/src/openapi.ts`, `apps/backend/src/spec`, `apps/panel/lib/api`, `apps/panel/lib/spec`). They are gitignored here, so `pnpm run generate:openapi` is run locally for the admin type-check and nothing generated is committed; only the hand-maintained `apps/admin/src/openapi.constants.ts` may be appended.
- No schema change, so no migration. Never modify an existing migration.
- Backend: print width 120, tabs, single quotes; Swagger decorators before Nest decorators; DTO message style `'[{"field":"…","reason":"…"}]'`.
- Admin: print width 150; Vue 3 `<script setup lang="ts">`, Pinia setup stores, zod for every response; design-system rules of `docs/admin-ui-design-spec.md` §3 (no hex, no `gray-*`, no opacity modifiers, `tp:`/`tl:`/`dt:`/`wd:` breakpoints, semantic tokens, Element Plus controls unstyled). The Protect plugin adds no `.vue` file.
- Never offer or send the `generic` category. Error text in the UI is translated from `failure_code`; a backend `message` is never shown. A room id is not a secret but is never logged by this change beyond the existing devices-module log lines.
- Every new string in all six locales (`cs-CZ`, `de-DE`, `en-US`, `es-ES`, `pl-PL`, `sk-SK`); both locale specs stay green. Existing adapter specs (Homey, Home Assistant, Shelly NG, Shelly v1, WLED, Zigbee2MQTT, Modbus) pass unchanged.
- Checks: backend `pnpm --filter ./apps/backend exec jest <specs>`, `pnpm --filter ./apps/backend run type-check`, `pnpm --filter ./apps/backend exec eslint <files>`; admin `pnpm --filter ./apps/admin exec vitest run <specs>`, `pnpm --filter ./apps/admin run type-check`, `exec eslint <files>`, `exec prettier --check <files>`.

## Review Focus

1. **Re-adoption silently moves or clears a room.** No `space_id` on an adopted device in a room → `room_id` unchanged and result `skipped`. Tests in Task 1 (service) and Task 2 (`buildProtectAdoptItem` sends none for the sentinel).
2. **One bad space fails the whole batch.** A batch of three with one unknown id → that item `failed` / `invalid_space`, the other two adopted. Tests in Task 1 (service + e2e).
3. **A zone id is accepted.** A zone UUID → `invalid_space`, no device row written. Test in Task 1.
4. **Failed re-adoption leaves the new room behind.** A later reconcile step throws after the room was updated → rolled back to the previous room (`rollback` path). Test in Task 1.
5. **Failure reaches the user untranslated.** `invalid_space` has its own sentence in all six locales and no backend `message` is shown. Tests in Task 2.

---

### Task 1: Backend — optional `space_id` on adoption

**Files:**
- Modify: `apps/backend/src/modules/devices/services/devices.service.ts` (`validateRoomAssignment` → public), `apps/backend/src/plugins/devices-unifi-protect/dto/protect-adoption.dto.ts`, `models/protect-adoption.model.ts`, `services/protect-adoption.service.ts` (+ `protect-adoption.service.spec.ts`), `controllers/protect-adoption.controller.ts` (Swagger text only), `controllers/protect-error-translation.ts` only if it maps failure codes (check; add the code if so), `apps/backend/test/devices-unifi-protect-adoption.e2e-spec.ts`, `apps/admin/src/openapi.constants.ts` (only if a new alias is needed; the failure-code enum already has `DevicesUnifiProtectPluginAdoptionFailureCode`, which is regenerated from the model).
- Test: `protect-adoption.service.spec.ts`, a new `dto/protect-adoption.dto.spec.ts`, the e2e spec above.

**Interfaces:**
- Consumes: `DevicesService.validateRoomAssignment(roomId: string): Promise<void>` (throws `DevicesNotFoundException` for an unknown id, `DevicesValidationException` for a non-room), `ProtectDeviceEntity.roomId: string | null`.
- Produces:

```ts
// protect-adoption.dto.ts — ProtectAdoptDeviceDto gains
@ApiPropertyOptional({ name: 'space_id', description: 'Room (space) to place the device in; an existing device keeps its room when omitted', type: 'string', format: 'uuid' })
@Expose({ name: 'space_id' }) @Transform(original('space_id')) @IsOptional()
@IsUUID('4', { message: '[{"field":"space_id","reason":"Space id must be a valid UUID (version 4)."}]' })
spaceId?: string;

// protect-adoption.model.ts
export enum ProtectAdoptionFailureCode { /* … */ INVALID_SPACE = 'invalid_space' }   // "The selected space does not exist or is not a room"
// service: new FAILURE_MESSAGES entry; new private method
private async checkSpace(selection: ProtectAdoptDeviceDto): Promise<boolean>;       // true when absent or assignable
```

- [ ] **Step 1: Write the failing tests** (service spec fakes: add `validateRoomAssignment: jest.fn()` to `devicesService`, a mutable `roomId` on fake devices, and let `update` copy `room_id` to `roomId`)

```ts
// dto/protect-adoption.dto.spec.ts (pattern: dto/test-connection.dto.spec.ts)
it('accepts a request without space_id and with a v4 uuid', ...);
it('rejects a space_id that is not a uuid with the space_id field message', ...);

// protect-adoption.service.spec.ts
it('creates the device with room_id when space_id is given', async () => {
	// adoptOne({ deviceId, modelKey: 'sensor', spaceId: ROOM }) → create dto has room_id === ROOM; status created
});
it('creates the device without room_id when space_id is omitted', ...);               // dto has no 'room_id' key
it('fails the item with invalid_space and writes nothing when the room is unknown', async () => {
	devicesService.validateRoomAssignment.mockRejectedValueOnce(new DevicesNotFoundException('x'));
	// result.status failed, failureCode 'invalid_space', message from FAILURE_MESSAGES; create/update not called
});
it('fails with invalid_space for a zone id', ...);                                  // DevicesValidationException
it('lets other errors from the room check surface as persistence_failed', ...);
it('fails only the bad item in a batch', ...);                                       // [ok, bad, ok] → [created, failed, created]
it('leaves the room of an adopted device untouched when space_id is omitted', ...); // status skipped, no update call, roomId unchanged
it('does not write when space_id equals the current room', ...);                     // skipped
it('moves an adopted device to the given room in the metadata update', ...);         // update called with room_id; status updated
it('restores the previous room when a later step fails and rolls back', ...);        // update(…, { room_id: previous }) in the journal
```

e2e (`devices-unifi-protect-adoption.e2e-spec.ts`): create a room and a zone through the app's `SpacesService` (`app.get(SpacesService).create(...)`; confirm the `CreateSpaceDto` fields in `modules/spaces/dto/` and how the spec file builds `app`), then `adoptBatch` with `[{ …SENSOR, space_id: ROOM }, { …FLOODLIGHT, space_id: ZONE }, { …GARAGE, space_id: randomUuid }]` and assert results `[created, failed/invalid_space, failed/invalid_space]`, `GET` of the sensor shows `room_id === ROOM`, and a re-adoption of the sensor without `space_id` keeps it.

- [ ] **Step 2: Run** `pnpm --filter ./apps/backend exec jest src/plugins/devices-unifi-protect/services/protect-adoption.service.spec.ts src/plugins/devices-unifi-protect/dto` → the new tests FAIL (no `spaceId`, no `INVALID_SPACE`).
- [ ] **Step 3: Implement.** Make `validateRoomAssignment` public. Add the DTO field and the enum member and message. In `adoptLocked`, call `checkSpace(selection)` after the `readyToAdopt` check and return `this.failure(selection, ProtectAdoptionFailureCode.INVALID_SPACE)` when it is false; `checkSpace` returns true without a lookup when `selection.spaceId` is undefined and maps only the two devices exceptions to false. In `createPlan` add `room_id` to the dto object only when `selection.spaceId` is set. In `reconcileExisting`, compute `desiredRoom = selection.spaceId ?? lockedDevice.roomId`; treat a differing `roomId` like a name/category change (include `room_id` in `previous` and `desired` only when it changes, so an unchanged room is never sent), and extend `restoreDeviceMetadata`'s "still ours" guard to compare `current.roomId` with `expected.room_id` when `expected.room_id !== undefined`. Update the controller `@ApiOperation` descriptions for `adopt` and `adopt/batch` to mention `space_id`, and add `invalid_space` to the failure-code description if one lists the codes.
- [ ] **Step 4: Run** the same jest command, then the e2e `pnpm --filter ./apps/backend exec jest --config ./test/jest-e2e.json devices-unifi-protect-adoption`, `pnpm --filter ./apps/backend run type-check`, `pnpm --filter ./apps/backend exec eslint` on the changed files, and the devices module specs `jest src/modules/devices/services/devices.service.spec.ts` (the visibility change must not alter them) → PASS.
- [ ] **Step 5: Regenerate and check** — run `pnpm run generate:openapi` locally; confirm `DevicesUnifiProtectPluginAdoptDevice` has an optional `space_id` (uuid) and the failure-code enum has `invalid_space`. Nothing generated is committed. Append an alias to `apps/admin/src/openapi.constants.ts` only if Task 2 needs one that does not exist.
- [ ] **Step 6: Commit** — `feat(backend): assign a space when adopting UniFi Protect devices`

### Task 2: Admin — space selector per row in the adoption wizard

**Files:**
- Modify: `apps/admin/src/modules/devices/components/wizard/device-wizard.types.ts` (`filterable?: boolean` on `IWizardSelectOption`), `device-wizard-row-options.vue` (+ `device-wizard-row-options.spec.ts`), `apps/admin/src/plugins/devices-unifi-protect/devices-unifi-protect.constants.ts`, `store/protect.types.ts` (`IProtectAdoptItem.spaceId?: string`), `store/protect-inventory.store.ts` (`toRequestDevice` + spec), `composables/protect-wizard.mappers.ts` (+ spec), `composables/useDevicesWizard.ts` (+ spec), the six `locales/*.json` of the plugin.
- Test: the specs above.

**Interfaces:**
- Consumes: Task 1's `space_id` request field and `invalid_space` failure code (regenerated types); `useSpaces()` from `apps/admin/src/modules/spaces/composables/useSpaces.ts` (`roomSpaces: ComputedRef<ISpace[]>`, `fetchSpaces()`), or `injectStoresManager().getStore(spacesStoreKey)` as in the adapter's other stores; `devicesStore.findById(id)?.roomId`.
- Produces:

```ts
// constants
export const PROTECT_SPACE_OPTION = 'spaceId';
export const PROTECT_SPACE_KEEP_VALUE = 'keep';          // never a uuid

// mappers
export interface IProtectRoom { id: string; name: string }
export const protectSpaceOption = (t: ComposerTranslation, rooms: IProtectRoom[], adopted: boolean, currentRoom: IProtectRoom | null): IWizardSelectOption;
// buildProtectRow gains two trailing params: rooms: IProtectRoom[], currentRoom: IProtectRoom | null
// buildProtectAdoptItem: item.spaceId set only when selection.options?.[PROTECT_SPACE_OPTION] is a string other than the sentinel
// store: toRequestDevice adds `space_id` when item.spaceId is set
```

Decisions for the option: `kind: 'select'`, `key: PROTECT_SPACE_OPTION`, `filterable: true`, `default: PROTECT_SPACE_KEEP_VALUE`, choices `[keep, ...rooms]`. Keep label: not adopted → `devicesUnifiProtectPlugin.wizard.options.spaceNone`; adopted → `…spaceKeep` with `{ space }` when `currentRoom !== null`, else `…spaceKeepNone`. Option `label` = `…wizard.options.space`. The option is present on every row with a preview (cameras: before the stream options), absent otherwise.

New locale keys (plugin namespace `devicesUnifiProtectPlugin.`): `wizard.options.space` ("Space"), `wizard.options.spaceNone` ("No space"), `wizard.options.spaceKeep` ("Keep current space ({space})"), `wizard.options.spaceKeepNone` ("Keep current space (none)"), `wizard.failures.invalid_space` ("The selected space no longer exists or is not a room."), each in all six locales.

- [ ] **Step 1: Write the failing tests**

```ts
// device-wizard-row-options.spec.ts
it('passes filterable to the select option control', ...);                           // el-select has filterable true; default false

// protect-wizard.mappers.spec.ts
it('puts the space select first on a camera and alone on a sensor', () => {
	expect(buildProtectRow(t, camera, ready, null, rooms, null).options?.map((o) => o.key)).toEqual(['spaceId', 'streamEnabled', 'streamQuality']);
	expect(buildProtectRow(t, sensor, ready, null, rooms, null).options?.map((o) => o.key)).toEqual(['spaceId']);
});
it('labels the keep choice "No space" for a new device and keeps the current room name for an adopted one', ...);
it('lists the given rooms after the keep choice and defaults to the keep choice', ...);
it('has no options for a row without a preview', ...);
it('sends no space_id for the keep choice and the chosen room id otherwise', () => {
	expect(buildProtectAdoptItem({ key: 'a', name: 'n', category, options: { spaceId: 'keep' } }, sensor)).toEqual({ deviceId: 'a', modelKey: 'sensor' });
	expect(buildProtectAdoptItem({ key: 'a', name: 'n', category, options: { spaceId: ROOM } }, sensor)).toEqual({ deviceId: 'a', modelKey: 'sensor', spaceId: ROOM });
});
it('keeps the stream block for a camera together with the space', ...);                // {…, spaceId, stream: { enabled: false }}
it('shows the translated invalid_space sentence and never the backend message', ...);

// protect-inventory.store.spec.ts
it('sends space_id in the batch request only for items that carry one', ...);

// useDevicesWizard.spec.ts
it('loads the spaces with the devices and offers rooms only', ...);                  // zones in the store are not choices
it('gives an adopted row its current room name in the keep label', ...);
it('passes the chosen space to the store in the adopt call', ...);

// locales.spec.ts (existing) must stay green: all six locales carry the five new keys.
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/admin exec vitest run src/plugins/devices-unifi-protect src/modules/devices/components/wizard/device-wizard-row-options.spec.ts` → the new tests FAIL.
- [ ] **Step 3: Implement.** Add `filterable` to the type and bind `:filterable="option.filterable === true"` on the shell's `el-select`. Add the constants, `IProtectAdoptItem.spaceId`, the `space_id` line in `toRequestDevice` (typed by the regenerated `DevicesUnifiProtectPluginAdoptDeviceSchema`), `protectSpaceOption`, the extended `buildProtectRow` / `buildProtectAdoptItem`, and the locale keys. In `useDevicesWizard`: fetch spaces in `load()` right after `devicesStore.fetch()` (same abort handling), derive `rooms` from `roomSpaces` mapped to `IProtectRoom` (store order), and pass `rooms` and `currentRoom` (from `devicesStore.findById(device.adoptedDeviceId)?.roomId` looked up in the spaces store) into `buildProtectRow` inside the `rows` computed.
- [ ] **Step 4: Run** the same vitest command, then `run type-check` (needs the local `generate:openapi` of Task 1), `exec eslint` and `exec prettier --check` on the changed files, and the other adapters' specs (`src/plugins/devices-homey src/plugins/devices-home-assistant src/plugins/devices-shelly-ng src/plugins/devices-shelly-v1 src/plugins/devices-wled src/plugins/devices-zigbee2mqtt src/plugins/devices-modbus src/modules/devices`) → PASS. Manual check against the fake console or a real one: adopt a new sensor into a room and see it in the device list; re-adopt an adopted device with the keep choice and see the room unchanged.
- [ ] **Step 5: Commit** — `feat(admin): add a space selector to the UniFi Protect adoption wizard`

### Task 3: Close the epic note

**Files:**
- Modify: `tasks/epics/EPIC-UNIFI-PROTECT.md` (UP-12 row: append "space per device (#1699) done"); `tasks/epics/EPIC-ADMIN-UI-REDESIGN.md` only if it lists #1699 (it did not at planning time; grep first).

- [ ] **Step 1:** `grep -n "1699" tasks/epics/*.md`, then edit the UP-12 row.
- [ ] **Step 2: Commit** — `docs(tasks): record the UniFi Protect adoption space follow-up`
- [ ] **Step 3:** Run the full gate once: `pnpm --filter ./apps/backend run type-check`, backend `jest` for the Protect plugin and devices module, `pnpm --filter ./apps/admin run test:unit`, `lint:js`, `lint:deps`; open the PR as `feat(cross): assign a space when adopting UniFi Protect devices` with `Closes #1699`.

## Self-review notes

- #1699 scope: optional `space_id` on single and batch DTOs (both use `ProtectAdoptDeviceDto`), validated against existing spaces per item, applied on create, existing device unchanged unless given (Q3–Q5, Task 1); OpenAPI by regeneration with tests; admin per-row selector in the wizard (Q6–Q7, Task 2).
- Names are consistent across tasks: `spaceId` (DTO, `IProtectAdoptItem`), `space_id` (wire), `PROTECT_SPACE_OPTION` = `'spaceId'`, `PROTECT_SPACE_KEEP_VALUE` = `'keep'`, `INVALID_SPACE` = `'invalid_space'`, `validateRoomAssignment`.
- Proportion: two real tasks plus the epic note; no shell mechanism is added beyond `filterable`.
- Unverified at planning time, to confirm while implementing: whether `protect-error-translation.ts` maps adoption failure codes; the e2e way to create a room and a zone; the exact `update` fake in the service spec.
