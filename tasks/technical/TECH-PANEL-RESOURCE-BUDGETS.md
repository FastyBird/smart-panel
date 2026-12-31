# Task: Bound image memory and expensive work under sustained load

ID: TECH-PANEL-RESOURCE-BUDGETS
Type: technical
Scope: panel
Size: medium
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: done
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

- [x] Identify the largest retained allocations and recurring work after repeated route changes. Document the limit
      and rationale for each affected cache, subscription and pending image job.
- [x] Bound concurrent image work, request only needed resolution and discard results that arrive for disposed or
      replaced views. Keep existing snapshot visibility and rate limiting.
- [x] Release nonessential caches under memory pressure. Defer decorative work before sacrificing touch feedback,
      legibility, alarm response or the active camera.
- [x] Repeat a fixed 100-cycle route and overlay trace after warm-up. Verify bounded retained entries, stable
      subscriptions and memory within the recorded limit, with before/after figures.

## 5. Verification

### Reproduce the host comparison

Use the [DRO-1 prerequisites](../../docs/display-runtime-baseline.md) in `apps/panel`. Run the same
[resource fixture](../../apps/panel/tool/benchmarks/display_resources_test.dart) in a fresh process
for each repetition and revision. For the before run copy only that file onto the combined DRO-2 and DRO-3 base
`10341d38f181f29fc04f620e5ca0def231608d17`.

```sh
flutter test --no-pub -j 1 -r expanded tool/benchmarks/display_resources_test.dart
```

Ten warm-up cycles precede 100 measured cycles. The real Flutter binding drives a navigator with
zero-duration routes, the panel layers and a synthetic snapshot service. The fixture generates a
1200 × 1600 portrait PNG (11,255 bytes), copies the bytes for each image and uses real codecs.
Each cycle does the following.

1. From a room light card push and pop the rainy sky and weather card.
2. Open eight 160 × 90 logical px snapshot views. Four return current pictures, one is two minutes
   old, one is six minutes old, one fails and one waits past cancellation. Normal replies take 8 ms.
   Wait for five rendered pictures, an age label and two failures.
3. Show the doorbell layout over the grid. Require its picture before releasing the slow reply.
   Send a binding memory pressure notification, check Dismiss and count pictures after two frames.
   Pop the covered grid and hide the ring.
4. Replace a second unresponsive source in place with a 480 × 240 logical px high-quality detail.
   Release the late reply and pop back to the room. Sample RSS and check for retained work.

### Limits and observations

The largest measured image costs were the full source decoded into a height-limited detail and the
covered grid retained behind the ring. The weather scene paints shapes and text. Neither it nor the
room card uses a raster image cache in this workload. No extra deck or metrics cache was introduced.

- [Snapshot queues](../../apps/panel/lib/modules/cameras/services/snapshot_queue.dart) admit two ordinary
  fetches per camera service so one slow camera leaves room for another, and serialize ordinary decodes to
  limit simultaneous pixel buffers. Each stage reserves one more slot for an active overlay and serves
  it first. There are at most 32 ordinary waiters and one extra overlay waiter per stage, enough for
  the visible grid on the supported canvases. When full, each stage accepts one cancellable capacity
  notification per interested view. Waiting for space preserves valid bytes and camera backoff.
  Cancellation removes a waiter or its notification. A started job retains its slot through actual completion.
- A view has one current poll, one age timer at most and one current decode target. Replacements
  invalidate old work. The poll interval starts at dispatch, excluding queue delay. Hidden views have
  no polling or ageing timers. Each mounted snapshot listens to its poller and the overlay manager
  and observes the binding. Disposal removes these subscriptions. Existing visibility gates defer
  off-page visual work.
- The [decoder](../../apps/panel/lib/modules/cameras/services/snapshot_decoder.dart) uses both dimensions
  and the source aspect ratio. A 16 px step absorbs small layout changes. The largest supported display
  motivates a ceiling of 2,073,600 output pixels (7.91 MiB at four bytes per pixel) with a 4096 px side
  limit for extreme crops. A mounted view owns one still and can briefly overlap its replacement.
  Pressure reclaims hidden stills and compressed bytes, keeping the visible alert. When rendering is
  paused the view releases both its image handle and the renderer's clone before resume. The camera service,
  quality selection, expiry and retry contract stay unchanged.
- At every room return require zero mounted pictures, active fetches and codecs, zero pending, live
  and retained Flutter image-cache entries and the original overlay listener count. Allow the last
  ten room samples' median RSS to exceed the first ten by at most the larger of 15% or 16 MiB,
  using the DRO-1 host tolerance to accommodate allocator and JIT variation.

### Results on 2026-12-30

M1 Max, macOS 27.3.1, Flutter 3.41.5 / Dart 3.11.3, debug JIT, 2400 × 1800 at DPR 3.
The first candidate shared queues globally. Tests exposed a stalled fake service consuming capacity
after replacement. The final candidate scopes both queues to the camera service. A cancelled Dio
request normally settles. The tests also hold old requests open across a service replacement.

Each run had 1,100 requests, 700 first-frame decodes and 100 ring pictures. All returned to the
same single provider listener on every cycle (peak ten with eight tiles and the ring, zero on
teardown). All room checks above passed. Peaks include warm-up. Frame times use engine
`FrameTiming.totalSpan` and the DRO-1 histogram. Ring time measures from showing the overlay to
finding its picture widget, including the fixture's 5 ms polling granularity.

Columns follow execution order. The second pair repeated the same trace back to back under lower
host load because the first final run had a higher ring p95.

| Metric | Before 1 | First candidate | Final 1 | Before 2 | Final 2 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Measured seconds | 55.91 | 53.73 | 60.82 | 53.40 | 51.28 |
| Simultaneous fetches / decodes, peak | 8 / 5 | 2 / 1 | 2 / 1 | 8 / 5 | 2 / 1 |
| Rendered frames | 2,009 | 2,136 | 2,164 | 2,005 | 2,132 |
| Frame p50 / p95 (ms) | 9.9 / 53.1 | 6.4 / 49.8 | 7.1 / 59.8 | 9.4 / 49.2 | 5.9 / 47.1 |
| Ring p50 / p95 (ms) | 93 / 114 | 78 / 100 | 78 / 155 | 60 / 104 | 77 / 96 |
| Grid pictures (MiB) | 6.66 | 5.86 | 5.86 | 6.66 | 5.86 |
| Pictures after pressure, including ring (MiB) | 13.98 | 7.32 | 7.32 | 13.98 | 7.32 |
| Detail picture (MiB) | 7.32 | 1.48 | 1.48 | 7.32 | 1.48 |
| Room RSS p50 / p95 / max (MiB) | 352.75 / 367.89 / 372.11 | 322.53 / 331.09 / 353.12 | 328.16 / 337.25 / 346.89 | 363.81 / 371.36 / 379.61 | 336.98 / 345.48 / 374.86 |
| First ten → last ten room RSS p50 (MiB) | 351.33 → 306.52 | 314.61 → 191.84 | 334.20 → 315.89 | 356.33 → 364.84 | 331.56 → 304.09 |
| Process CPU (% of one core) | 63.75 | 60.26 | 54.15 | 63.57 | 61.33 |

Picture sizes are the sum of mounted `RawImage` dimensions × four bytes (p50 = p95 = maximum at
each checkpoint). The ring retained its 1200 × 1600 image. The detail fell to 540 × 720. RSS
includes shared pages, allocator effects and JIT, and can fall under external memory pressure.
With staggered tile completions the final version rendered 7.7% and 6.3% more frames. Frame and
ring p95 rose in the first pair and fell in the second. The second ring median rose by 17 ms.
The host load varied. CPU and latency improvements remain unproven.
RSS does not isolate native codec intermediates. The fixture measures no transport buffering, real
camera traffic, hardware thermals or physical input. Device qualification and
[endurance](TECH-DISPLAY-ENDURANCE-ACCEPTANCE.md) remain separate.

### Functional checks

The serial Flutter run passed 480 tests, including the camera, device detail, security, overlay,
weather, sky and saver suites. Static analysis of the changed Dart files and the panel design
system check were clean.

After adding capacity notifications and paused-frame release, 331 camera, security and overlay tests
passed. The updated host trace completed another 100 measured cycles after 10 warm-ups. It recorded
1,100 fetches and 700 decodes with peaks of two and one respectively. Mounted pictures under pressure
still occupied 7,680,000 bytes. The separate paused-app test checks both image handles before any new frame.

- [Queue tests](../../apps/panel/test/modules/cameras/services/snapshot_queue_test.dart) cover
  saturation, coalesced retries, cancellation, failure, FIFO ordering and reserved alert capacity.
- [Poller tests](../../apps/panel/test/modules/cameras/services/snapshot_poller_test.dart) verify
  the post-queue interval and pressure recovery deadline with fake time.
- [View tests](../../apps/panel/test/modules/cameras/presentation/widgets/camera_snapshot_view_test.dart)
  check disposal without a frame, valid bytes waiting for a decode slot, invalid bytes and late answers.
  The trace waits for both failure labels as well as the five images and the slow request before measuring.
  With two unresponsive downloads, a ring
  starts as the third request and renders before either settles. The
  [layer tests](../../apps/panel/test/features/overlay/panel_visibility_test.dart) model Dio completing
  on cancellation and cover the lock, ring, higher-priority alert, app pause and signage.

### Integrated minute clock control

Three fresh processes also ran the unchanged [DRO-1 fixture](../../docs/display-runtime-baseline.md)
with the combined visibility and minute clock changes. The eight-second saver windows stayed within
one minute. The [DRO-3 before runs](TECH-PANEL-MINUTE-CLOCK.md) had eight frames apiece.
Each new steady-room window had zero frames. All three interactions produced six taps, six local
feedback samples, six confirmations and 96 TX / 48 RX loopback payload bytes. No temporary file
changes or monitor files were observed.

| Run | Saver frames | Saver CPU (% of one core) | Card usable (ms) | Cold / interaction frame p95 (ms) | Feedback / confirmation p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 0.060 | 553.6 | 10.7 / 17.2 | 73.9 / 88 |
| 2 | 0 | 0.102 | 512.9 | 9.8 / 12.6 | 46.3 / 55 |
| 3 | 0 | 0.061 | 779.2 | 12.8 / 15.7 | 37.2 / 46 |

The unchanged-minute frame reduction repeated. The wide timing spread and changing shared host
load still prevent a controlled CPU or latency comparison.

## 6. Technical constraints

Preserve the camera service contract. Prefer measured limits and reusable Flutter mechanisms over a dependency or a
special UI fork for a single vendor.
