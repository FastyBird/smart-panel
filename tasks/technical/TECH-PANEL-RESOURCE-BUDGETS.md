# Task: Bound image memory and expensive work under sustained load

ID: TECH-PANEL-RESOURCE-BUDGETS
Type: technical
Scope: panel
Size: medium
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: planned
Priority: P1
Created: 2026-12-30
GitHub: [#2081](https://github.com/FastyBird/smart-panel/issues/2081)

**DRO-4** · [Display Runtime Optimization](../epics/EPIC-DISPLAY-RUNTIME-OPTIMIZATION.md) · Depends on [DRO-2](../technical/TECH-PANEL-VISIBILITY-LIFECYCLE.md)

## 1. Business goal

A small panel can alternate between camera, weather and room views for hours without steadily consuming more
memory.

## 2. Context

Camera snapshots already decode to target width and evict old images. Large images, hidden listeners and repeated
page creation need measurements under the same workload.

[`camera_snapshot_view.dart`](../../apps/panel/lib/modules/cameras/presentation/widgets/camera_snapshot_view.dart) ·
[`metrics_service.dart`](../../apps/panel/lib/core/services/metrics_service.dart) ·
[`deck_builder.dart`](../../apps/panel/lib/modules/deck/services/deck_builder.dart) ·
[`overlay_manager.dart`](../../apps/panel/lib/features/overlay/services/overlay_manager.dart) ·
[`cameras-architecture.md`](../../docs/cameras-architecture.md)

## 3. Scope

**In scope**

Profile the heaviest views, set measurable resource limits and implement targeted cache, decode and lifecycle fixes
for the costs demonstrated by the baseline.

**Out of scope**

Disabling safety views, globally reducing text or touch target sizes, restricting CPU clocks or adding unverified
model-specific tuning.

## 4. Acceptance criteria

- [ ] Identify the largest retained allocations and recurring work after repeated route changes. Document the limit
      and rationale for each affected cache, subscription and pending image job.
- [ ] Bound concurrent image work, request only needed resolution and discard results that arrive for disposed or
      replaced views. Keep existing snapshot visibility and rate limiting.
- [ ] Release nonessential caches under memory pressure. Defer decorative work before sacrificing touch feedback,
      legibility, alarm response or the active camera.
- [ ] Repeat a fixed 100-cycle route and overlay trace after warm-up. Verify bounded retained entries, stable
      subscriptions and memory within the recorded limit, with before/after figures.

## 5. Verification

Exercise slow and failed images, a memory pressure callback, rapid swaps, a hidden camera and a ring during
recovery. Report frame and retained memory distributions on the same build mode.

## 6. Technical constraints

Preserve the camera service contract. Prefer measured limits and reusable Flutter mechanisms over a dependency or a
special UI fork for a single vendor.
