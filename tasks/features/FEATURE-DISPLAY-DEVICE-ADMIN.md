# Task: Show linked hardware, availability and controls in the admin

ID: FEATURE-DISPLAY-DEVICE-ADMIN
Type: feature
Scope: admin, backend
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: planned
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

- [ ] Provide navigation in both directions. Keep managed identity, assignment and removal under the registered
      display, and prevent conflicting edits in Devices.
- [ ] Distinguish unsupported, missing permission, offline, stale and unavailable. Separate reported values,
      pending requests and failures without presenting zero as a missing reading.
- [ ] Show available version, connectivity, signal, last report and hardware diagnostics. Mark SoC temperature as
      diagnostic, and use units and localization consistently.
- [ ] Use current authorization and live settings flows. Provide a retry or recovery explanation on rejected
      writes, without revealing tokens or raw device identifiers in diagnostics.

## 5. Verification

Vitest and admin interaction tests cover two simulated panels, unsupported controls, a lost permission, an offline
device, a failed slider save and recovery after refresh.

## 6. Technical constraints

Read the admin design specification before UI work. Reuse shared details and settings components. Generate any API
fields through backend models.
