# Task: Verify multi-display hardware lifecycle and document device support

ID: TECH-DISPLAY-HARDWARE-ACCEPTANCE
Type: technical
Scope: backend, admin, panel, docs
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: planned
Priority: P0
Created: 2026-12-30
GitHub: [#2070](https://github.com/FastyBird/smart-panel/issues/2070)

**DHI-10** · [Display Hardware Integration](../epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) · Depends on [DHI-8](../features/FEATURE-DISPLAY-DEVICE-ADMIN.md), [DHI-9](../features/FEATURE-DISPLAY-DEVICE-AUTOMATIONS.md), [DDS-8](../technical/TECH-PANEL-SCOPE-RECONCILIATION.md)

## 1. Business goal

An installation with multiple panels behaves predictably after a restart, a reassignment and a lost sensor.

## 2. Context

The hardware integration and display data selection meet at the device and event boundaries. A simulated test can
cover these without depending on Android hardware.

[`automations-reference-scenario.e2e-spec.ts`](../../apps/backend/test/automations-reference-scenario.e2e-spec.ts) ·
[`devices-reterminal.plugin.ts`](../../apps/backend/src/plugins/devices-reterminal/devices-reterminal.plugin.ts) ·
[`websocket-exchange.listener.ts`](../../apps/backend/src/modules/displays/listeners/websocket-exchange.listener.ts) ·
[`application.dart`](../../apps/panel/lib/core/utils/application.dart) ·
[`hardware-inputs.md`](../../docs/hardware-inputs.md)

## 3. Scope

**In scope**

Exercise the shared simulated home, local host coexistence and display-specific delivery. Document supported
semantics, troubleshooting and a reproducible verification procedure.

**Out of scope**

Claiming production hardware compatibility from a simulator or installing firmware.

## 4. Acceptance criteria

- [ ] Run the scenario with scoped delivery enabled. Each panel receives its own device, explicit shared references
      and allowed events without receiving the other's private telemetry or commands.
- [ ] Repeat with a room move, token rotation, dropped connection, server restart and an unavailable sensor. Assert
      stable device identities, no spurious triggers and no stale controls.
- [ ] Demonstrate the local reTerminal and a display-only installation without duplicate physical functions. Cover
      older audio-only registration and deletion of a referenced display.
- [ ] Publish the per-channel support and privacy matrix, examples for automations and scenes, diagnostic steps,
      and the distinction between simulated and physical evidence.

## 5. Verification

Run backend integration, admin picker and panel fake-provider tests with the fixture. Record evidence for each
scenario and link hardware-specific verification to the Android epic.

## 6. Technical constraints

Do not condition generic Devices support on one manufacturer's sensor API. Keep published fixtures free of real
network and household data.
