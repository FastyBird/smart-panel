# Task: Simulate two displays and their hardware without a physical panel

ID: TECH-DISPLAY-HARDWARE-SIMULATOR
Type: technical
Scope: backend, panel
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2065](https://github.com/FastyBird/smart-panel/issues/2065)

**DHI-5** · [Display Hardware Integration](../epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) · Depends on [DHI-4](../features/FEATURE-DISPLAY-SENSOR-REPORTING.md)

## 1. Business goal

Developers can reproduce hardware and automation behavior before an Android device is available.

## 2. Context

The simulator provides repeatable scenarios, while display registration and hardware events enter through a
distinct authenticated path.

[`simulator.plugin.ts`](../../apps/backend/src/plugins/simulator/simulator.plugin.ts) ·
[`automations-reference-scenario.e2e-spec.ts`](../../apps/backend/test/automations-reference-scenario.e2e-spec.ts) ·
[`hardware-inputs.md`](../../docs/hardware-inputs.md)

## 3. Scope

**In scope**

Build deterministic simulated display providers and test clients for the actual registration, capability, sensor
and command contracts. Include a runnable fixture and reset instructions.

**Out of scope**

Adding public test-only endpoints, depending on a Sonoff, or claiming the simulator proves native compatibility.

## 4. Acceptance criteria

- [x] Create two independently authenticated simulated panels in different rooms, one with lux and proximity and
      one with audio only. Add configurable battery, LED, button and thermal traces.
- [x] Script reconnect, sensor removal, permission changes, repeated reports and a delayed or rejected hardware
      write. Preserve stable identities on rerun.
- [x] Verify room assignment, freshness and delivery isolation through the same services production uses. A reset
      removes only the fixture's resources.
- [x] Publish a one-command test entry point, with generated sample values and no requirement for Android, ALSA or
      a physical microphone.

## 5. Verification

Run `pnpm run test:display-hardware` from the repository root. The [scenario](../../apps/backend/test/display-hardware.e2e-spec.ts)
pairs each client twice in an isolated installation, compares the full inventory and verifies a clean start.
It drives the DHI-6 Ready, Execute and Result exchange through the real gateway and Devices command path.
The [simulator guide](../../docs/display-hardware-simulator.md) covers the clocks, configurable traces, reset
and limits of the evidence.

## 6. Technical constraints

Keep test producers and time controls out of production registration. Reuse simulator infrastructure without
bypassing the delivery boundary.
