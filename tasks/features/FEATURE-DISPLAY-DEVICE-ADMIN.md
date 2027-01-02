# Task: Show linked hardware, availability and controls in the admin

ID: FEATURE-DISPLAY-DEVICE-ADMIN
Type: feature
Scope: admin, backend
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2068](https://github.com/FastyBird/smart-panel/issues/2068)

**DHI-8** · [Display Hardware Integration](../epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) · Depends on [DHI-4](../features/FEATURE-DISPLAY-SENSOR-REPORTING.md), [DHI-6](../features/FEATURE-DISPLAY-DEVICE-COMMANDS.md)

## 1. Business goal

An installer can tell which panel has a sensor and whether a brightness change actually reached it.

## 2. Context

Displays already provides live settings. Devices provides channel details, history and property controls. The two
records need navigation and clear ownership.

[`useDisplayLiveSettings.ts`](../../apps/admin/src/modules/displays/composables/useDisplayLiveSettings.ts) ·
[`displays.entity.ts`](../../apps/backend/src/modules/displays/entities/displays.entity.ts) ·
[`websocket-exchange.listener.ts`](../../apps/backend/src/modules/displays/listeners/websocket-exchange.listener.ts) ·
[`admin-ui-design-spec.md`](../../docs/admin-ui-design-spec.md)

## 3. Scope

**In scope**

Cross-link display and device details, show capabilities and fresh readings, expose supported controls and
diagnostic summaries, and identify managed fields.

**Out of scope**

Mirroring the live screen, adding a separate generic device wizard or creating display-specific admin styling.

## 4. Acceptance criteria

- [x] Provide navigation in both directions. Keep managed identity, assignment and removal under the registered
      display, and prevent conflicting edits in Devices.
- [x] Distinguish unsupported, missing permission, offline, stale and unavailable. Separate reported values,
      pending requests and failures without presenting zero as a missing reading.
- [x] Show available version, connectivity, signal, last report and hardware diagnostics. Mark SoC temperature as
      diagnostic, and use units and localization consistently.
- [x] Use current authorization and live settings flows. Provide a retry or recovery explanation on rejected
      writes, without revealing tokens or raw device identifiers in diagnostics.

## 5. Verification

[Admin interaction tests](../../apps/admin/src/modules/displays/components/display-hardware.spec.ts) mount two
simulated registrations with the same name and different permissions. They cover independent navigation and
controls, zero and false readings, expiration, offline and revoked sessions, grant loss during a drag, a failed
slider save, recovery after refresh and a rejected command. Queued settings tests cover mixed permissions and
switching registrations during a save. The device editor tests cover read-only, write-only and read/write
descriptors, blocked direct routes, ordinary light defaults and display categories owned by other integrations.

The SQLite integration suites exercise [telemetry and the serialized response](../../apps/backend/src/plugins/devices-display/services/display-telemetry.integration.spec.ts)
and [command isolation and disconnects](../../apps/backend/src/plugins/devices-display/services/display-command.integration.spec.ts),
including retained outcomes while offline and their reset when a new command session starts.
The fixtures use simulated clients. Physical execution and the end-to-end hardware matrix remain with DHI-7 and DHI-10.

## 6. Technical constraints

Read the admin design specification before UI work. Reuse shared details and settings components. Generate any API
fields through backend models.
