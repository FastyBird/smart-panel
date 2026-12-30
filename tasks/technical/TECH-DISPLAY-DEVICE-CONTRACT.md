# Task: Define how registered displays expose device channels

ID: TECH-DISPLAY-DEVICE-CONTRACT
Type: technical
Scope: spec, backend, admin, panel, docs
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2061](https://github.com/FastyBird/smart-panel/issues/2061)

**DHI-1** · [Display Hardware Integration](../epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) · Can start independently

## 1. Business goal

Two identical displays in different rooms can appear as distinct devices alongside the machine running the backend.

## 2. Context

The terminal category describes a single local host. The reTerminal plugin reads local peripherals. Remote displays
already have a stable registration, room assignment and audio settings.

[`devices.yaml`](../../spec/devices/devices.yaml) ·
[`channels.yaml`](../../spec/devices/channels.yaml) ·
[`devices-reterminal.plugin.ts`](../../apps/backend/src/plugins/devices-reterminal/devices-reterminal.plugin.ts) ·
[`displays.entity.ts`](../../apps/backend/src/modules/displays/entities/displays.entity.ts) ·
[`hardware-inputs.md`](../../docs/hardware-inputs.md)

## 3. Scope

**In scope**

Record device identity, capability and property ownership rules. Extend the declarative specs and generated
mappings for remote display hardware where required.

**Out of scope**

Replacing the local reTerminal plugin, exposing a companion knob twice or collecting sound samples.

## 4. Acceptance criteria

- [x] Document a one-to-one link to the registered display. Prefer a separate display category if extending
      terminal would break the one-host rule. Include a co-located host/display example with one owner per
      peripheral.
- [x] Map device information, screen state, brightness, speaker, microphone, lux, proximity, diagnostic
      temperature, battery, buttons and indicators. Reuse channel types where semantics match and state units,
      bounds, permissions and event versus state behavior.
- [x] Distinguish supported, unavailable, permission-denied and unknown capabilities. Screen dimming, logical sleep
      and physical backlight power must be distinguishable. Proximity does not imply room occupancy.
- [x] Define the single owner of persistent preferences, transient wake requests and reported state. Document which
      values can appear in automation, scene and Buddy pickers, including microphone restrictions.
- [x] Validate specs and regenerate affected outputs from source. Add fixtures for an audio-only display, a
      sensor-equipped display and a co-located reTerminal.

## 5. Verification

The [device contract](../../docs/display-device-contract.md) records ownership, compatibility and picker rules.
The [shared fixtures](../../spec/devices/fixtures/registered-displays.json) cover an older flags-only registration,
an audio-only display with write-only mute, a sensor-equipped panel and both devices in a co-located CM4 setup.

Local verification on 2026-12-30 against main `25f7e1460` passed.

- `node spec/devices/validate.mjs`, `pnpm run generate:spec` and `pnpm run generate:openapi`.
  Generated backend and admin device and channel maps matched byte for byte. All 33 previous device definitions
  and 57 channel definitions matched the base YAML after parsing.
- Flutter 3.41.5 with `flutter pub get --offline --enforce-lockfile`, `dart run swagger_parser`,
  `dart run build_runner build` and the device, channel, payload and display grid generators under `apps/panel/tools`.
  Generated outputs are ignored by Git.
- Backend Jest passed 44 tests across the display contract, schema utilities, permission matching and reTerminal
  mapper suites. The contract test also loads both CM4 and DM descriptors.
- Admin Vitest passed 25 tests across the display contract, device mappings and device and channel icon suites.
- Flutter passed 45 tests across the display contract, room domain classifier and channel view specification suites.
  The display mapping uses the generic view fallback. No dedicated display screen was added.
- Backend and admin `pnpm run type-check`, targeted ESLint, targeted `dart analyze` and `git diff --check` passed.

[Migration 71](../../apps/backend/src/migrations/1000000000071-AddDisplayDeviceCategories.ts) extends the SQLite
category checks for `display`, `screen`, `proximity` and `diagnostic_temperature`. The
[migration tests](../../apps/backend/src/migrations/__tests__/1000000000071-AddDisplayDeviceCategories.spec.ts)
upgrade a database built from all earlier migrations, verify existing rows, indexes and triggers, and exercise
rollback and retry. A downgrade stops if any new category is in use, preserving the original data.

DHI-2 owns the unique link and lifecycle, DHI-3 the authenticated capability report, and subsequent tasks own
telemetry, command execution and picker enforcement. Hardware operation, real-client compatibility and
end-to-end provisioning remain untested here.

## 6. Technical constraints

Keep diagnostic chip temperature separate from room climate readings. Avoid made-up hardware values, especially
when an API can set mute but cannot read or set gain.
