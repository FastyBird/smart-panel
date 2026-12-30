# Task: Suspend work hidden by overlays, screen sleep or app backgrounding

ID: TECH-PANEL-VISIBILITY-LIFECYCLE
Type: technical
Scope: panel
Size: medium
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: planned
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

- [ ] Gate hidden animations, periodic visual timers, image polling and unnecessary rebuilds. Treat partial banners
      separately from full coverage. Stopping tickers alone cannot stop ordinary timers.
- [ ] After settling, a dark view produces no app-driven animation frames or hidden camera requests during a
      60-second unchanged trace. Keep the saver clock active only while visible.
- [ ] Preserve token recovery, socket state, pending command results, alarms, configured voice and wake inputs. The
      topmost active alert keeps its own required work.
- [ ] Resume with current state once, without replaying missed animations or forwarding the wake tap to a control.
      Restore visibility correctly after stacked overlays or app pause.

## 5. Verification

Use fake time, request counters and widget tests for room → lock → doorbell → alert → room, app
background/foreground, a partial banner and signage. Verify no duplicate timers after repeated cycles.

## 6. Technical constraints

Reuse OverlayManager and InactivityOverlayProvider. Preserve the display design spec and current lock semantics.
Measure frame requests separately from actual backlight power.
