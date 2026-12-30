# Task: Adjust brightness to room light and wake on approach

ID: FEATURE-DISPLAY-ADAPTIVE-WAKE
Type: feature
Scope: panel, backend, admin
Size: medium
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: planned
Priority: P1
Created: 2026-12-30
GitHub: [#2082](https://github.com/FastyBird/smart-panel/issues/2082)

**DRO-5** · [Display Runtime Optimization](../epics/EPIC-DISPLAY-RUNTIME-OPTIMIZATION.md) · Depends on [DRO-2](../technical/TECH-PANEL-VISIBILITY-LIFECYCLE.md), [DHI-4](../features/FEATURE-DISPLAY-SENSOR-REPORTING.md), [DHI-7](../features/FEATURE-PANEL-HARDWARE-EXECUTION.md), [DDS-3](../technical/TECH-DISPLAY-CONTENT-SCOPE.md)

## 1. Business goal

A hallway screen brightens when approached at night, stays comfortable in darkness and remains usable without a
network.

## 2. Context

Manual brightness, the local screen power preference and the inactivity overlay already interact. DHI supplies
supported hardware, confirmed control paths and fresh observations.

[`screen_power.dart`](../../apps/panel/lib/core/services/screen_power.dart) ·
[`device_control.dart`](../../apps/panel/lib/core/services/device_control.dart) ·
[`inactivity_overlay_provider.dart`](../../apps/panel/lib/modules/displays/services/inactivity_overlay_provider.dart) ·
[`display.dart`](../../apps/panel/lib/modules/displays/repositories/display.dart) ·
[`useDisplayLiveSettings.ts`](../../apps/admin/src/modules/displays/composables/useDisplayLiveSettings.ts) ·
[`display-ui-design-spec.md`](../../docs/display-ui-design-spec.md) ·
[`admin-ui-design-spec.md`](../../docs/admin-ui-design-spec.md)

## 3. Scope

**In scope**

Add opt-in automatic brightness and approach wake using supported local inputs, with an optional explicitly
selected room illuminance sensor and traceable manual override.

**Out of scope**

Inferring occupancy, forcing sensors on unsupported panels or changing alarm and lock policy.

## 4. Acceptance criteria

- [ ] Offer only applicable controls. Define source selection, manual override duration and return to automatic
      mode. Preserve the previous manual value and avoid storing each automatic adjustment as a preference.
- [ ] Use smoothing, hysteresis, minimum dwell and bounded fades. A noisy trace around a threshold causes no rapid
      toggling. Clamp output to a usable range and handle binary proximity separately.
- [ ] Fresh local measurements can wake and adjust the panel offline. On stale external input, lost access or
      sensor failure, restore predictable manual behavior. A sensor cannot create a self-reinforcing brightness
      loop.
- [ ] Coordinate touch, approach, lock, night use, manual sleep, signage, ring and critical alert priorities. Wake
      without unlocking or activating a hidden control. Keep the effective state visible in admin.

## 5. Verification

Replay daylight transitions, an oscillating lux trace, a stationary hand, sensor loss and a doorbell while dimmed.
Use Flutter fake timers, admin form tests and backend validation of invalid source assignments.

## 6. Technical constraints

Follow both UI specifications. If the selected room sensor is outside the normal display scope, register it as an
explicit dependency. Never require continuous network round trips for local wake.
