# Task: Synchronize the idle clock to minute boundaries

ID: TECH-PANEL-MINUTE-CLOCK
Type: technical
Scope: panel
Size: small
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: done
Priority: P1
Created: 2026-12-30
GitHub: [#2080](https://github.com/FastyBird/smart-panel/issues/2080)

**DRO-3** · [Display Runtime Optimization](../epics/EPIC-DISPLAY-RUNTIME-OPTIMIZATION.md) · Depends on [DRO-1](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md)

## 1. Business goal

A wall clock that only shows hours and minutes stays accurate without waking twice every second.

## 2. Context

On the DRO-1 baseline the saver subscribed to a one-second stream. FlipClock advanced an internal time value once
a second. Only four digits were displayed, and BurnInDrift had its own movement schedule.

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

- [x] Remove duplicate per-second clock work for the saver. Render the correct time immediately on entry and
      schedule the next actual minute boundary.
- [x] Resynchronize after sleep, app resume, clock adjustment or time-zone change. Crossing midnight updates the
      localized date and hour together.
- [x] Animate only changed digits, preserve burn-in movement and release all subscriptions when hidden or disposed.
- [x] An unchanged 59-second span within one minute schedules no digit updates. Rebuilding the parent does not
      accumulate subscriptions.

## 5. Verification

The saver reads local wall time on entry and schedules one timer from the seconds and milliseconds already
elapsed in the minute. Each callback reads the clock again. A clock or time-zone change without a lifecycle
notification takes effect on the next callback, within one scheduled minute. Returning from app pause or
`TickerMode` coverage samples immediately and discards any unfinished flip. The same sample drives the
date, accessibility label and four digits. A changed minute also advances the shared burn-in path.

The [widget tests](../../apps/panel/test/modules/displays/presentation/screen_saver_test.dart) vary local wall
time independently of Flutter's elapsed time. They cover 12:34:59 to 12:35, Czech midnight, a locale change,
skipped minutes, a repeated hour, a clock correction within the minute, coverage, resume and disposal.
The clock keeps ticking while the panel is visible but unfocused. A connection banner leaves it running.
Escalating that banner to a full-screen overlay stops wall-clock reads for 61 seconds in the renderer
test. Dismissing it samples the current time once without replaying missed flips.
They check the eight drift positions at 240 × 240 and 960 × 540 and the unchanged one-second stream.

### Host comparison on 2026-12-30

The unmodified [DRO-1 fixture](../../docs/display-runtime-baseline.md) ran in three fresh processes on
`967ae3233b9fd4e5fb285ada7a07912266cd1174`, then three with the minute clock. Each saver window lasted
eight seconds within one minute on the same M1 Max, macOS 27.3.1, Flutter 3.41.5 / Dart 3.11.3,
debug JIT, 2400 × 1800 at DPR 3. A separate real-binding smoke test verified the displayed local time
and date. The final change to detach the lifecycle observer while covered was verified by widget tests.

| Saver | Frames per run | CPU per run (% of one core) |
| --- | --- | --- |
| DRO-1 | 8, 8, 8 | 1.253, 1.419, 1.550 |
| Minute clock | 0, 0, 0 | 0.068, 0.099, 0.090 |

All six steady-room windows had zero frames. Each interaction had six taps, six feedback samples, six
acknowledgements and 96 TX / 48 RX loopback bytes. No temporary file changes were recorded.

**CPU and latency are inconclusive under variable host load.** Before the saver mounted, median time to
usable controls rose from 628 to 1236 ms, median cold and interaction frame p95 rose from 9.1 to 17.3 ms
and 14.0 to 25.3 ms, and median feedback p95 rose from 45.0 to 57.2 ms. These crossed the DRO-1 review
thresholds. Repeat under controlled load after integration. Physical display performance remains unmeasured.

## 6. Technical constraints

Inspect other FlipClock and DatetimeUtils callers before changing their contracts. Keep explicit second-level
consumers intact.
