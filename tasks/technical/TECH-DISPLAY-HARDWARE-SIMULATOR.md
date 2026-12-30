# Task: Simulate two displays and their hardware without a physical panel

ID: TECH-DISPLAY-HARDWARE-SIMULATOR
Type: technical
Scope: backend, panel
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: planned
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

- [ ] Create two independently authenticated simulated panels in different rooms, one with lux and proximity and
      one with audio only. Add configurable battery, LED, button and thermal traces.
- [ ] Script reconnect, sensor removal, permission changes, repeated reports and a delayed or rejected hardware
      write. Preserve stable identities on rerun.
- [ ] Verify room assignment, freshness and delivery isolation through the same services production uses. A reset
      removes only the fixture's resources.
- [ ] Publish a one-command test entry point, with generated sample values and no requirement for Android, ALSA or
      a physical microphone.

## 5. Verification

Run the fixture twice in isolation with controllable time. Check that the second run begins with the same IDs and
no leftover queued events. Use stub acknowledgements until command routing lands.

## 6. Technical constraints

Keep test producers and time controls out of production registration. Reuse simulator infrastructure without
bypassing the delivery boundary.
