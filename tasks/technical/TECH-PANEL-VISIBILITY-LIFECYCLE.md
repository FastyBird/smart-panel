# Task: Suspend work hidden by overlays, screen sleep or app backgrounding

ID: TECH-PANEL-VISIBILITY-LIFECYCLE
Type: technical
Scope: panel
Size: medium
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: done
Priority: P1
Created: 2026-12-30
GitHub: [#2079](https://github.com/FastyBird/smart-panel/issues/2079)

**DRO-2** · [Display Runtime Optimization](../epics/EPIC-DISPLAY-RUNTIME-OPTIMIZATION.md) · Depends on [DRO-1](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md)

## 1. Business goal

A dark panel does little background work and still wakes immediately for a visitor or critical alert.

## 2. Context

An inactivity overlay covers the deck. CameraSnapshotView already observes route, overlay and app visibility. Other
timers and tickers can continue behind a full-screen overlay.

[`body.dart`](../../apps/panel/lib/app/app/body.dart) ·
[`overlay_manager.dart`](../../apps/panel/lib/features/overlay/services/overlay_manager.dart) ·
[`inactivity_overlay_provider.dart`](../../apps/panel/lib/modules/displays/services/inactivity_overlay_provider.dart) ·
[`camera_snapshot_view.dart`](../../apps/panel/lib/modules/cameras/presentation/widgets/camera_snapshot_view.dart) ·
[`doorbell_overlay_provider.dart`](../../apps/panel/lib/modules/security/services/doorbell_overlay_provider.dart)

## 3. Scope

**In scope**

Provide one shared visibility policy combining active page, overlay coverage, app lifecycle, saver, dimming and
screen power. Apply it to hidden page work.

**Out of scope**

Disconnecting live state, changing safety priorities, dropping alarms or forcing a screen timeout on signage.

## 4. Acceptance criteria

- [x] Gate hidden animations, periodic visual timers, image polling and unnecessary rebuilds. Treat partial banners
      separately from full coverage. Stopping tickers alone cannot stop ordinary timers.
- [x] After settling, a dark view produces no app-driven animation frames or hidden camera requests during a
      60-second unchanged trace.
- [x] Keep the saver clock active only while visible. Verify its timer after integrating [DRO-3](TECH-PANEL-MINUTE-CLOCK.md).
- [x] Preserve token recovery, socket state, pending command results, alarms, configured voice and wake inputs. The
      topmost active alert keeps its own required work.
- [x] Resume with current state once, without replaying missed animations or forwarding the wake tap to a control.
      Restore visibility correctly after stacked overlays or app pause.

## 5. Verification

Use fake time, request counters and widget tests for room → lock → doorbell → alert → room, app
background/foreground, a partial banner and signage. Verify no duplicate timers after repeated cycles.

[Layer tests](../../apps/panel/test/features/overlay/panel_visibility_test.dart) exercise the inactivity, doorbell
and security providers together. With both power-off settings, 60 seconds of fake time after the black lock
settled produced zero frames and zero extra snapshot requests. The first tap woke the panel without activating
the room control. Platform power calls were simulated. Physical backlight state remains unmeasured.

The tests also cover startup while inactive, a pause with no intervening frame, the top alert's camera, a
return to the lock after acknowledgement and three signage cover cycles. The saver receives an enabled
`TickerMode` under a banner and a disabled one under a blocking alert or while backgrounded. With DRO-3,
the clock made zero wall-time reads during 61 seconds behind an alert, read once on return and once at
the next minute boundary. A visible saver keeps time during focus loss while camera polling stays
paused. A hidden app or dark lock still suspends the saver. The [thermostat test](../../apps/panel/test/modules/devices/presentation/native_thermostat_test.dart)
checks that a pending write still completes and periodic reads resume once per wake.

The [sensor history](../../apps/panel/test/modules/devices/presentation/device_details/sensor_device_detail_test.dart),
[virtual diagnostics](../../apps/panel/test/plugins/devices_virtual/measurement_diagnostics_test.dart) and
[grouped cover](../../apps/panel/test/modules/devices/presentation/actuator_group_flow_test.dart) tests keep a
read pending across a visibility change. The panel discards the old response and requests fresh data once
while visible. The room controls stay disabled until a fresh response confirms the available operations.

The [token recovery tests](../../apps/panel/test/modules/displays/repositories/display_token_refresh_test.dart)
and [loopback socket tests](../../apps/panel/test/core/services/socket_test.dart) passed. The visibility policy
leaves the configured voice service outside the widget gates. Microphone and hardware wake tests remain
part of device qualification.

## 6. Technical constraints

Reuse OverlayManager and InactivityOverlayProvider. Preserve the display design spec and current lock semantics.
Measure frame requests separately from actual backlight power.
