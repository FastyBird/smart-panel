# Task: Measure display responsiveness and idle work by operating state

ID: TECH-DISPLAY-RUNTIME-BASELINE
Type: technical
Scope: panel, docs
Size: medium
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: done
Priority: P1
Created: 2026-12-30
GitHub: [#2071](https://github.com/FastyBird/smart-panel/issues/2071)

**DRO-1** · [Display Runtime Optimization](../epics/EPIC-DISPLAY-RUNTIME-OPTIMIZATION.md) · Can start independently

## 1. Business goal

Maintainers can tell whether a change makes a real display faster, cooler or less write-intensive without
sacrificing reliability.

## 2. Context

Current metrics track API, socket, intent and state events. They do not establish frame, memory or storage costs
for a wall panel left running overnight.

[`metrics_service.dart`](../../apps/panel/lib/core/services/metrics_service.dart) ·
[`startup_manager.dart`](../../apps/panel/lib/core/services/startup_manager.dart) ·
[`connection_state_manager.dart`](../../apps/panel/lib/core/services/connection_state_manager.dart) ·
[`camera_snapshot_view.dart`](../../apps/panel/lib/modules/cameras/presentation/widgets/camera_snapshot_view.dart) ·
[`voice_activation_service.dart`](../../apps/panel/lib/modules/buddy/services/voice_activation_service.dart)

## 3. Scope

**In scope**

Add an opt-in benchmark procedure and bounded instrumentation for Android and flutter-pi. Capture a baseline before
changing rendering or voice behavior.

**Out of scope**

Enabling continuous remote profiling, collecting user content or using another project's numbers as Smart Panel
targets.

## 4. Acceptance criteria

- [x] Define repeatable cases for cold start, a steady room, interaction, a covered view, saver, dark screen,
      signage, camera, ring, voice idle and reconnect. Record fixture scale, OS, build, warm-up, sample duration
      and repetitions.
- [x] Report time to usable controls, local tap feedback versus command confirmation, frame count and p50/p95 frame
      times, CPU, memory, network traffic, temporary writes and temperature where available.
- [x] Define metric units and CPU denominator, platform differences such as PSS versus RSS and how missing counters
      are represented. Separate debug diagnostics from comparable profile or release runs.
- [x] Store a reproducible baseline and proposed regression limits for each measured target before optimization. A
      reproducible fixture run can land independently of physical certification.

## 5. Verification

Run the harness with a fixed input and an idle control. Test empty frame windows, counter reset, unavailable
sensors, aggregation bounds and disabled instrumentation. Document how to repeat on the two Gen1 units and a Pi.

The [procedure, measurements and proposed limits](../../docs/display-runtime-baseline.md) cover the
[controlled host fixture](../../apps/panel/tool/benchmarks/display_runtime_test.dart) and all eleven physical
cases. The [probe](../../apps/panel/lib/core/services/runtime_benchmark.dart) uses a single opt-in window.
[Tests](../../apps/panel/test/core/services/runtime_benchmark_test.dart) exercise both build settings, missing
counters, reset, timing batches, bounded aggregation, temporary file metadata and cleanup.

**Measured** on macOS with Flutter 3.41.5 in debug mode, before optimization. Three fresh processes produced
12 windows. Each run recorded a first light-card mount, zero frames in eight seconds of untouched idle, six
local responses and six synthetic loopback acknowledgements, then eight saver frames in eight seconds.

**Pending** on both stock Android Gen1 panels and display-only flutter-pi. No device performance, thermal,
audio, full-app startup or endurance result is inferred from host measurements.

## 6. Technical constraints

Use monotonic timing for durations. Aggregate in memory with bounded retention. Do not retain IP addresses, speech,
camera frames or per-frame logs on flash.
