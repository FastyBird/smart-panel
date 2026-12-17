# Camera Person Occupancy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a camera assigned to a room or a zone can make that space occupied while it detects a person, the same way an
`occupancy` sensor does today. Vehicle, animal, package, face and licence-plate detections never count. It works for
any plugin that provides `object_detection` channels, not only UniFi Protect (#1221, UP-21 of epic #1175, design
`docs/superpowers/specs/2026-10-06-unifi-protect-integration-design.md` §14a).

**Architecture:** the space occupancy state machine (#1299) reads its evidence through
`SpaceOccupancyInputsService`. Its candidate list grows by one rule: the `detected` property of an `object_detection`
channel whose `object_type` is `person` is an occupancy input, next to the `detected` property of `motion` and
`occupancy` channels. Everything after that (explicit selection per space, qualified samples, maximum age, device
connectivity, vacancy timeout, mode activation) is the existing path, unchanged. No entity, DTO, model or OpenAPI
change and no migration.

**Tech Stack:** NestJS 11, Jest unit specs with mocked reads (the existing
`space-occupancy-inputs.service.spec.ts` style).

**Spec:** issue #1221 (its acceptance list is the contract), design §14a, UP-1 (#1177) channel spec. Code read:

- `spec/devices/channels.yaml:1255-1303` — `object_detection`: required `detected` (bool, ro) and required
  `object_type` (enum `person`, `vehicle`, `animal`, `package`, `license_plate`, `face`, `unknown`, ro). The channel
  is `multiple: true` on `camera` and `doorbell` (`spec/devices/devices.yaml:709`, `:839`): one channel per object
  type.
- `apps/backend/src/modules/devices/devices.constants.ts:150` (`ChannelCategory.OBJECT_DETECTION`), `:229`
  (`PropertyCategory.OBJECT_TYPE`).
- `apps/backend/src/plugins/devices-unifi-protect/mappings/definitions/properties.yaml:99-112` and
  `__fixtures__/expected/camera.json:150-190` — Protect creates `object_detection.<type>` channels named
  "Person detection", "Vehicle detection", … with `object_type` set once from the channel key, and
  `services/protect-event-tracker.ts:139-149` toggles `detected` true at event start and false at event end.
- `apps/backend/src/plugins/spaces-home-control/services/space-occupancy-inputs.service.ts` (`candidates` :28-48,
  `list` :50-52, `capture` :54-78), its spec, `space-occupancy.service.ts` (`changed` :117-128, `evaluate` :162-247,
  `stateFor` :249-271), `space-occupancy-config.service.ts` (`update` :65-100, sensor validation :71-73),
  `controllers/space-occupancy.controller.ts:91` (`GET …/occupancy/sensors`),
  `occupancy/space-occupancy.types.ts` (`advanceOccupancy`), `models/space-occupancy.model.ts:39-50`
  (`SpacesHomeControlPluginDataOccupancySensor`: `property_id`, `device_id`, `label`).
- `apps/backend/src/plugins/spaces-home-control/services/space-sensor-state.service.ts:152-216`,
  `listeners/space-sensor-state.listener.ts:89-118`, `spaces-home-control.constants.ts:1726-1754`
  (`SENSOR_CHANNEL_CATEGORIES`).
- Clients: `apps/admin/src/plugins/spaces-home-control/components/SpaceOccupancySection.vue:305-388` (sensor picker
  fed by `GET …/occupancy/sensors`), `apps/panel/lib/plugins/spaces-home-control/repositories/occupancy.dart:60-90`
  (room views read `GET …/occupancy/state`).

## How occupancy works today (facts the decisions rely on)

1. There are two places that say "occupied", and they are not the same thing.
   - **The occupancy state machine (#1299)** is the authority. Per room or zone, `SpaceOccupancyEntity` stores an
     explicit list of selected sensor properties (`sensorPropertyIds`), `maximumAgeSeconds` and
     `vacancyTimeoutSeconds`. `SpaceOccupancyService` scans every 5 s and on every accepted or invalidated property
     sample, device connection change and occupancy or activity change. It turns the inputs into
     `occupied` / `vacant` / `unknown`, applies the vacancy timeout, activates the configured activity modes, and
     serves `GET …/occupancy/state`, which the panel room views and the admin occupancy section show.
   - **`SpaceSensorStateService.occupancyDetected`** is a summary flag over channels that have a sensor role. Only
     `SENSOR_CHANNEL_CATEGORIES` can carry a role, and `object_detection` is not one of them. The flag is in the
     sensor-state model, but no panel or admin view renders it (the panel parses it in `sensor_state.dart:210`, the
     admin exposes it from `useSpaceSensorState.ts:211`; nothing reads either).
2. `SpaceOccupancyInputsService.candidates(spaceId)` takes the space's devices from
   `SpaceStateReadService.findDevicesBySpace` (rooms by `roomId`, zones by `DeviceZoneEntity` membership; hidden
   devices are dropped), keeps enabled, non-hidden devices, and returns the `detected` property of every `motion` and
   `occupancy` channel. `list()` serves those to the admin picker and to `update()`'s "sensor still belongs to the
   space" check.
3. `capture(row)` reads each selected property as a **qualified sample** (`readQualifiedSampleSnapshot`, quality
   `good`, not older than `maximumAgeSeconds`, device online). Any `true` → occupied. All `false` → vacant. Anything
   else (missing, stale, degraded, offline, no longer a candidate, structural generation changed) → unknown. Unknown
   never counts as vacancy time.
4. The candidate graph is hydrated with each property's latest value (`DeviceCommandGraphService.hydrateProperty`), so
   `object_type` can be read from `property.value.value` at candidate time.
5. A UniFi Protect camera exposes one `object_detection` channel per smart-detect type. `object_type` is written once
   when the channel is created, `detected` changes only at event start and end.

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| D1 | **Feed the occupancy state machine, through `SpaceOccupancyInputsService.candidates`.** The `detected` property of an `object_detection` channel whose `object_type` is `person` becomes a candidate occupancy input. `capture`, `list`, the config validation and the runtime need no change. | Fact 1: that is where occupancy sensors enter the authoritative path, and its output is what the room views show. One rule in one place gives cameras the same qualification, connectivity and vacancy behaviour as occupancy sensors, and the admin picker and validation pick it up for free. |
| D2 | **`SpaceSensorStateService` is not changed** (deviation from the issue, which names it). | It only counts channels with a sensor role, and `object_detection` cannot have one. Making it count would mean adding `object_detection` to `SENSOR_CHANNEL_CATEGORIES`, which changes sensor-role assignment in the admin, the panel sensors view and the role suggestions: a wider change than this issue. Its `occupancyDetected` flag is not rendered anywhere (fact 1), so the acceptance outcome — the space shows occupied — is met through the state machine. |
| D3 | **Only `object_type === 'person'` counts.** `vehicle`, `animal`, `package`, `face`, `license_plate`, `unknown`, a missing or `null` value, or a non-string value are not candidates. Exact, case-sensitive match on the enum value. | Acceptance 2. `face` implies a person, but the issue excludes it explicitly, and a person detection fires alongside it anyway. `unknown` is not evidence of a person. The enum is lowercase in the spec. |
| D4 | **`object_type` is read from the hydrated display value, not as a qualified sample.** `detected` stays qualified exactly as for other sensors. | `object_type` is a classification written once (fact 5), so its sample is old by design. Qualifying it by age would reject every camera after `maximumAgeSeconds`. If the value is missing (for example right after a restart before the plugin writes it), the channel is not a candidate, a selected camera reads as missing, and `capture` returns unknown, never vacant: fail-safe. |
| D5 | **No camera-specific hold timer.** A person detection ending writes `detected = false`, the input reads false on the next scan, and the space's existing `vacancyTimeoutSeconds` applies as for every input. | Acceptance 3: the camera's own event duration (the plugin's hold) is the only camera timing. The vacancy timeout is the space's user setting for all inputs, not a camera hold, and removing it for cameras would make a room flip to vacant between detections. |
| D6 | **Cameras are opt-in per space, like every other input.** A camera person channel is offered in the admin occupancy picker; it counts once the user selects it. | Fact 1: the state machine only reads selected properties. Auto-including cameras would silently change existing configurations and the "all selected inputs negative" vacancy rule. |
| D7 | **Label fallback names the person channel.** The label stays `<device name> · <channel name>`. When a channel has no name, an object-detection candidate falls back to `object_detection (person)` instead of the bare category. | Several object channels share one device; without a name the picker would show ambiguous rows. Protect sets names ("Person detection"), other plugins may not. |
| D8 | **No API, entity or migration change.** `SpacesHomeControlPluginDataOccupancySensor` already carries `property_id`, `device_id` and `label`. `pnpm run generate:openapi` is not needed. | Preferred by the task. |
| D9 | **No admin or panel change.** The admin picker lists whatever `GET …/occupancy/sensors` returns. The panel reads `GET …/occupancy/state`. | Acceptance 5. |

## Tasks

### Task 1: failing tests

**Files:** `apps/backend/src/plugins/spaces-home-control/services/space-occupancy-inputs.service.spec.ts`

- [ ] A camera with `person`, `vehicle`, `animal`, `package`, `face`, `license_plate` and `unknown` channels: `list()`
  returns only the person `detected` property, labelled with the channel name.
- [ ] Same camera: vehicle, animal, package, face and licence-plate `detected = true` with person `detected = false`
  → the selected person input reads vacant; person `detected = true` → occupied; and selecting a vehicle property id
  that is not a candidate reads unknown, never occupied.
- [ ] Person detected in a zone: the reads mock serves the camera for a zone id; `capture` for a zone row → occupied.
- [ ] A room with an occupancy sensor and a camera, both selected: sensor true + camera false → occupied; sensor false
  + camera true → occupied; both false → vacant; sensor false + camera stale → unknown.
- [ ] Null and stale values: `detected` without a sample, with a stale sample (helper returns `null`), with a
  `degraded` sample or a `null` value → unknown; `object_type` null, missing or non-string → not a candidate.
- [ ] Detection ends: occupied observation becomes not current when `detected` turns false; the next capture is vacant
  (no extra hold).
- [ ] Unnamed channel label falls back to `object_detection (person)`.
- [ ] Run the spec, see the new cases fail.

### Task 2: implementation

**Files:** `apps/backend/src/plugins/spaces-home-control/services/space-occupancy-inputs.service.ts`

- [ ] Add an `isOccupancyChannel(channel)` predicate: `motion` or `occupancy`, or `object_detection` whose
  `object_type` property's `value?.value === 'person'`.
- [ ] Use it in `candidates`; add the D7 label fallback.
- [ ] Run the spec green; eslint, prettier on touched files; `tsc --noEmit` in `apps/backend`; the occupancy
  integration spec (`space-occupancy.integration.spec.ts`) still green.

## Test plan

- Unit: `space-occupancy-inputs.service.spec.ts` (all cases above).
- Regression: `space-occupancy.integration.spec.ts`, `space-occupancy.spec.ts`, `space-sensor-state` related specs.
- No e2e: no HTTP endpoint changes shape.
- Not tested: real UniFi Protect hardware (deferred to the end of the epic), the admin picker and panel room view
  by hand.

## Open questions

1. **Event-only inputs and `maximumAgeSeconds`.** Vacancy needs every selected input to have a good sample younger
   than `maximumAgeSeconds` (30 s – 24 h). A camera writes `detected` only at event start and end, so after a long
   quiet period its last `false` can be older than that, and the space reads unknown instead of vacant. Occupancy
   sensors that report only on change have the same property today. **Default: no change here**; the user picks a
   maximum age that fits the inputs. If the Protect plugin should re-assert `detected = false` on its reconciliation
   polls, that is a plugin follow-up.
2. **Role-based sensor summary.** If `object_detection` should appear among sensor roles (and in
   `SensorState.occupancyDetected`), that is its own issue touching the admin and panel sensor views (D2).
