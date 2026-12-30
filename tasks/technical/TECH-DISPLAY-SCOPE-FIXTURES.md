# Task: Capture what two displays need from the same home

ID: TECH-DISPLAY-SCOPE-FIXTURES
Type: technical
Scope: backend, panel
Size: small
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: planned
Priority: P0
Created: 2026-12-30
GitHub: [#2052](https://github.com/FastyBird/smart-panel/issues/2052)

**DDS-1** · [Display Data Scoping](../epics/EPIC-DISPLAY-DATA-SCOPING.md) · Can start independently

## 1. Business goal

A maintainer can tell whether an optimization saves work or silently removes a control.

## 2. Context

DevicesService.initialize and DevicesModuleService.refresh read devices, then controls for each device and channel
in sequence, then validation. PeriodicRefreshService runs by default every five minutes and after reconnect.

[`devices/service.dart`](../../apps/panel/lib/modules/devices/service.dart) ·
[`devices/module.dart`](../../apps/panel/lib/modules/devices/module.dart) ·
[`periodic_refresh.dart`](../../apps/panel/lib/core/services/periodic_refresh.dart) ·
[`startup_manager.dart`](../../apps/panel/lib/core/services/startup_manager.dart)

## 3. Scope

**In scope**

Create a deterministic home fixture, a per-display expectation list and counters at the HTTP and socket boundaries.

**Out of scope**

Changing production data selection or installing physical panels.

## 4. Acceptance criteria

- [ ] Include kitchen and hall panels, a shared outdoor sensor, an unrelated room, a hidden source replaced by a
      virtual device, a cross-room scene, a shared page, a private page and a doorbell.
- [ ] Record expected visible items and expected absences separately for each panel. Record the current requests,
      payload bytes and events for cold start, one refresh and one reconnect.
- [ ] Provide a scale case with 50 visible devices and 150 channels. Explain differences from the calculated 202
      Devices calls for an uninterrupted pass. Keep measured and calculated figures separate.
- [ ] Provide a repeatable command and assertions that detect missing dependencies and count unrelated payloads.

## 5. Verification

Run the same trace twice with a fixed seed. Move the private page between panels and verify that the expected sets
change in opposite directions.

## 6. Technical constraints

Use synthetic, stable identifiers and sanitized counts. Do not retain tokens or household payloads.
