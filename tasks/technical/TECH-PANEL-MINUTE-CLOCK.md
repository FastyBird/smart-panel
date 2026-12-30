# Task: Synchronize the idle clock to minute boundaries

ID: TECH-PANEL-MINUTE-CLOCK
Type: technical
Scope: panel
Size: small
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: planned
Priority: P1
Created: 2026-12-30
GitHub: [#2080](https://github.com/FastyBird/smart-panel/issues/2080)

**DRO-3** · [Display Runtime Optimization](../epics/EPIC-DISPLAY-RUNTIME-OPTIMIZATION.md) · Depends on [DRO-1](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md)

## 1. Business goal

A wall clock that only shows hours and minutes stays accurate without waking twice every second.

## 2. Context

The saver subscribes to a one-second stream. FlipClock also advances an internal time value once a second. Only
four digits are displayed, and BurnInDrift has its own movement schedule.

[`screen_saver.dart`](../../apps/panel/lib/modules/displays/presentation/screen_saver.dart) ·
[`flip_clock.dart`](../../apps/panel/lib/core/widgets/flip_clock.dart) ·
[`burn_in_drift.dart`](../../apps/panel/lib/core/widgets/burn_in_drift.dart) ·
[`display-ui-design-spec.md`](../../docs/display-ui-design-spec.md)

## 3. Scope

**In scope**

Give the hour/minute clock a single time source aligned to real minute changes. Retain the intended flip transition
and burn-in protection.

**Out of scope**

Reducing the resolution of countdowns, stopwatches, animated indicators or widgets that intentionally display
seconds.

## 4. Acceptance criteria

- [ ] Remove duplicate per-second clock work for the saver. Render the correct time immediately on entry and
      schedule the next actual minute boundary.
- [ ] Resynchronize after sleep, app resume, clock adjustment or time-zone change. Crossing midnight updates the
      localized date and hour together.
- [ ] Animate only changed digits, preserve burn-in movement and release all subscriptions when hidden or disposed.
- [ ] An unchanged 59-second span within one minute schedules no digit updates. Rebuilding the parent does not
      accumulate subscriptions.

## 5. Verification

Flutter fake-clock tests cover 12:34:59 to 12:35, 23:59 to midnight, a backwards time change, skipped minutes and
disposal. Test compact square and larger layouts.

## 6. Technical constraints

Inspect other FlipClock and DatetimeUtils callers before changing their contracts. Keep explicit second-level
consumers intact.
