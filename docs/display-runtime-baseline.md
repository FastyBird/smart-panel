# Display runtime baseline (DRO-1)

[Task #2071](../tasks/technical/TECH-DISPLAY-RUNTIME-BASELINE.md) measures the cost of a **known operating
state**. Keep the fixture, workload, build mode, device and measurement procedure fixed between revisions.
This is a short local diagnostic. The [48-hour run](../tasks/technical/TECH-DISPLAY-ENDURANCE-ACCEPTANCE.md)
is separate.

## Run the host control

Use Flutter 3.41.5 and Dart 3.11.3. Start from the regular panel build prerequisites (matching generated
OpenAPI input from `pnpm run generate:openapi` and `melos rebuild-all` at the repository root). Run from
`apps/panel` in a quiet session.

```sh
flutter test --no-pub -r expanded test/core/services/runtime_benchmark_test.dart
flutter test --no-pub -r expanded --dart-define=FB_RUNTIME_CASE=fixture test/core/services/runtime_benchmark_test.dart
set -e
for repeat in 1 2 3; do
  echo "Run $repeat"
  flutter test --no-pub -r expanded --dart-define=FB_RUNTIME_CASE=fixture tool/benchmarks/display_runtime_test.dart
done
```

The [fixture](../apps/panel/tool/benchmarks/display_runtime_test.dart) uses a fresh `flutter_tester` process
per run, the regular widgets binding, real frame timings, one 240 × 160 logical px `RoomDomainCard` with
two enabled light actions, English, blue accent, light theme and a private empty scratch directory.
There is no full deck, paired backend, camera or microphone. Capture only `DRO1_FIXTURE` JSON lines.
Keep the four cases in this order.

1. Mount the light card in a new Material app, with no warm-up. Measure the first five seconds.
   `coldStart` here means a first widget mount in a newly launched harness. It excludes process startup,
   discovery, authentication and room fetch.
2. Keep the card off and untouched for 1.5 s, then measure eight seconds of `steadyRoom` idle.
   No test pumps or periodic input drive this window.
3. After 1.5 s, measure eight seconds of `interaction`. Inject six taps alternating On and Off, one second
   apart, starting at +1 s. The real control repaints optimistically. Each action sends 16 zero bytes
   over local UDP. A second loopback socket waits 25 ms and returns eight zero bytes. Feed the elapsed
   round trip to `MetricsService.trackIntent`. Count payload at the client, excluding packet headers.
   This isolates a repeatable acknowledgement from HTTP and Socket.IO delivery benchmarks.
4. Switch to the actual `ScreenSaverScreen`, allow 1.5 s to settle and measure eight seconds of
   `saver` away from minute changes. A delayed or failed case requires a fresh run.

## Reproduce on a wall display

Build the **full app** from the same commit, once for each case below. Replace `steadyRoom` with the exact
case name. Use release builds for a matched pair, or keep a separate profile series. Do not mix modes.
The normal build omits both defines. The instrumentation is guarded by a compile-time constant and installs
no callbacks, timers, file watches or counter reads by default.

```sh
# Android, from apps/panel
flutter build apk --release --dart-define=FB_RUNTIME_CASE=steadyRoom --dart-define=FB_RUNTIME_INTERFACE=wlan0

# Display-only Pi, arm64, wired example
dart run flutterpi_tool build --arch=arm64 --release --dart-define=FB_RUNTIME_CASE=steadyRoom --dart-define=FB_RUNTIME_INTERFACE=eth0
```

- **Sonoff NSPanel Pro Gen1 A and B.** Record the stock OS, firmware, variant, actual canvas, brightness
  and app identity of both before changes. Follow the [Gen1 pilot](../tasks/technical/TECH-ANDROID-SONOFF-GEN1-ACCEPTANCE.md)
  and [installer checks](../tasks/technical/TECH-ANDROID-PANEL-INSTALLATION.md). Use only an authorized,
  compatible signer and package `com.fastybird.smartpanel`, preserve registration and data. A local
  release-mode build alone gives no signer guarantee. Run A first. Keep B unchanged until A's launch,
  reconnect and launcher recovery are verified, then repeat independently on B. Use the approved launcher
  for a fresh process and read just the current launch's DRO1 markers from the Flutter log.
- **Display-only Raspberry Pi.** Record board, RAM, OS, kernel, display, flutter-pi engine and bundle ABI.
  Use an external backend, a separate bundle and the same panel account and settings for both revisions.
  Give the process a private empty `TMPDIR` on the same filesystem for each run. Run the bundle's own
  `/path/to/bundle/flutter-pi --release /path/to/bundle`. Capture just the DRO1 lines on standard output.
  Verify the selected interface is active. The supported names are `wlan0` (default) and `eth0`.
- **For every row** record device alias, versions above, app and backend Git revisions, Flutter version,
  mode, resolution/DPR, theme, density, power source, brightness, ambient temperature if available, link
  type, feature flags, fixture size, repetition, actual warm-up and elapsed time, summary and functional
  outcome. No serial numbers, addresses, tokens, packet captures, app logs, photos or audio. Restore the
  ordinary build and settings afterwards.

Use one isolated lab backend with two identical rooms, one simulated dimmable main light per room, a
single test doorbell with an online synthetic 640 × 360 JPEG source, and one static signage board.
Assign one room per Gen1 panel and reuse A's fixture for the Pi with A disconnected. Pin the JPEG revision
and byte length, poll cadence and backend data. Disable unrelated automations, audio and idle timeout except
where exercised. Fix the brightness (for example 50%), select the room as the initial view and leave room
lighting on. Document any necessary differences. Do three separate launches per case per target and revision.
Let the device return to its original thermal conditions between runs.

The [probe](../apps/panel/lib/core/services/runtime_benchmark.dart) starts automatically for a case name
in the table. The operator sets and verifies the state. Discard mixed or interrupted windows with the
reason recorded. Allow 60 s from launch to prepare the case (0 s for cold start), including at least
10 s settled before `DRO1_BEGIN`. Times below are relative to that marker. Sample for 120 s. Collect one
`DRO1_RESULT` after the timing batch drains. A missing result or unavailable capability stays **blocked**.

| Case | Workload and checks |
| --- | --- |
| `coldStart` | Launch from a stopped process with pairing intact. Confirm the room and enabled light action are visible, with no overlay. Verify a tap works after the window. |
| `steadyRoom` | Hold the room overview unchanged. No gestures, no external updates. This is the on-device idle control. |
| `interaction` | Tap the room card's Off action at +10, 25, 40, 55, 70 and 85 s. Reset the light from the fixture 5 s after each tap. Check six local changes, six successful replies and the reported device state. Off is available on wide and compact cards. |
| `covered` | Open the camera page before the warm-up ends. Cover it with the inactivity lock at 30 s idle, saver and power-off disabled. Verify full coverage and check hidden snapshot traffic independently. |
| `saver` | From room, use 30 s inactivity with saver enabled. Confirm the minute flips, drift and wake after sampling. |
| `dark` | Same timeout with saver disabled and screen power-off enabled. Verify actual backlight state separately, then test wake after the window. Record dim-only hardware separately. |
| `signage` | Select the same static board before launch. Keep it visible throughout and check that it stays awake. |
| `camera` | Hold one visible camera device page with the same synthetic snapshot every two seconds. Check refresh and compare with covered. |
| `ring` | From steady room send a targeted test ring at +20 s, dismiss at +30 s. Repeat at +80 and +90 s. Verify exactly two eligible alerts and return to the room. |
| `voiceIdle` | Only in an authorized isolated lab with synthetic silence and supported local listening. Confirm listening, no command and no upload. Stop via the normal control after the run and verify monitor cleanup. No occupied room, speech, recordings or permission changes for the benchmark. |
| `reconnect` | From steady room interrupt only the fixture backend link at +20 s, change the simulated light at +30 s, restore at +40 s. Verify automatic recovery and current state. Record missed or duplicate events. |

## Read the aggregate

The [counter reader](../apps/panel/lib/core/services/runtime_counters.dart) samples endpoints. Bracketed
values are start and end. Times use a monotonic stopwatch. `null` means missing, unsupported, outside range
or inapplicable. A decrease invalidates a cumulative delta, including a detectable wrap. Zero means an
observed zero. No estimates are filled in from other platforms.

| Field | Source, units and interpretation |
| --- | --- |
| `warmup_us`, `elapsed_us` | Actual pre-window delay including scratch preparation, then observed sample duration, in µs. Discard suspended runs or a materially delayed timer. |
| `usable_us` | From start of cold window just after Flutter binding initialization to the first post-frame callback with an enabled room light action. A proxy for usable controls. Check the visible page and successful interaction separately. |
| `taps`, `feedback` | Enabled room On/Off handler entries and delay to the next framework post-frame callback. This is local frame submission, excluding physical input transit and display scanout. At most one sample pending per frame. Missing feedback must be investigated. |
| `confirmed`, `unconfirmed` | Existing lighting intent stopwatch to successful dispatch response, and count of failed or partial responses. The stopwatch starts at dispatch, independently of the tap. A dispatch response does not prove physical actuation. Keep other local lighting commands out of this window. Require counts to match the script. |
| `frames` | Engine `FrameTiming.totalSpan` from vsync to raster finish, filtered by engine frame numbers across delayed batches. Wait 300 ms in debug or 2 s otherwise. Actual rendered frames only. Verify timing support with interaction before interpreting idle zero. |
| `count`, `p50_ms`, `p95_ms`, `overflow` | Whole-window counts and nearest ranks rounded up to 0.1 ms for frames and feedback, 1 ms for confirmations. Three fixed 10,001-bin histograms (~117 KiB total). Beyond 1 s or 10 s respectively, count overflow. Empty or overflowing ranks return null. No per-frame log. |
| `cpu_us`, `cpu_pct_one_core` | POSIX `clock()` process user + system CPU across threads in µs. Percentage = 100 × CPU µs / elapsed µs, so two fully busy cores give 200%. Includes harness work. |
| `rss_bytes` | Dart `ProcessInfo.currentRss` in bytes including shared pages. Optional Android `dumpsys meminfo` TOTAL PSS in KiB apportions shared pages. Record it separately, never combine it with RSS. |
| `rx_bytes`, `tx_bytes` | Linux/Android interface deltas from sysfs, including other traffic. Use a quiet interface. Host `loopback_*_bytes` are fixture payload totals only. |
| `process_write_bytes` | Linux/Android `/proc/self/io` write_bytes delta, storage-layer writes across the process. Delayed writeback and caching can separate this from app writes. |
| `temp_modify_events`, `temp_bytes` | Direct file content-change notifications and regular-file bytes at the temp root. Notifications can coalesce. Net growth misses deletions and overwrites. Check directory isolation and report all sources separately. No symlink traversal, recursion or file contents. Over 128 entries or inaccessible metadata invalidates a snapshot. Cold app launch skips the temp probe. |
| `monitor_files`, `monitor_bytes` | Count and size of `ww_monitor_` files in the temp snapshots, including a monitor already active at window start. No names exported. Verify file creation and cleanup separately for DRO-6. |
| `zone0_mC` | Raw thermal zone 0 endpoints in millidegrees Celsius where available. Record the zone type and confirm units before comparing. Keep battery temperature and SoC readings separate. |

## Baseline and comparison

**Host diagnostic, 2026-12-30.** Smart Panel 1.1.0-alpha+74 on
`25f7e1460d3a4b176d78a96565fd0b7aeb34a0c1` with the DRO-1 probe, before runtime changes.
Apple M1 Max (10 logical cores), macOS 27.3.1 arm64, Flutter 3.41.5 / Dart 3.11.3,
debug JIT, 2400 × 1800 physical px at DPR 3. The host was shared and under variable load. These
numbers are diagnostic and especially sensitive to compilation and scheduling. Repeat both revisions
on the same idle host before judging changes. An initial shorter pilot missed a scheduled tap under
load. It was rejected, the stimulus was spaced out and the full series restarted.

| Run | Case | Prep / elapsed (ms) | Frames | p50 / p95 (ms) | CPU (µs) | One core (%) | RSS start → end (MiB) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | coldStart | 22.3 / 5000.6 | 2 | 6.2 / 12.5 | 809703 | 16.192 | 279.67 → 303.16 |
| 1 | steadyRoom | 1502.4 / 8002.4 | 0 | — | 2984 | 0.037 | 303.20 → 278.16 |
| 1 | interaction | 1504.3 / 8001.3 | 232 | 10.7 / 15.8 | 2128613 | 26.603 | 278.39 → 251.02 |
| 1 | saver | 1505.6 / 8009.1 | 8 | 21.4 / 37.3 | 231918 | 2.896 | 289.70 → 287.41 |
| 2 | coldStart | 54.5 / 5006.2 | 2 | 11 / 45.7 | 786917 | 15.719 | 246.14 → 296.81 |
| 2 | steadyRoom | 1503.1 / 8000.9 | 0 | — | 3141 | 0.039 | 297.27 → 297.23 |
| 2 | interaction | 1503.8 / 8023.5 | 140 | 16.2 / 123.7 | 1484954 | 18.508 | 297.42 → 245.00 |
| 2 | saver | 1503.9 / 8000.5 | 8 | 16.1 / 21 | 124507 | 1.556 | 286.98 → 275.27 |
| 3 | coldStart | 8.9 / 5002.6 | 2 | 7.9 / 36.8 | 800107 | 15.994 | 279.58 → 295.48 |
| 3 | steadyRoom | 1503.3 / 8001.3 | 0 | — | 3093 | 0.039 | 296.50 → 295.42 |
| 3 | interaction | 1505.1 / 8002.5 | 232 | 10.1 / 15.7 | 2182677 | 27.275 | 294.97 → 276.86 |
| 3 | saver | 1502.4 / 8000.7 | 8 | 16.2 / 22.7 | 127620 | 1.595 | 170.03 → 96.00 |

| Run | Card usable (ms) | Local feedback p50 / p95 (ms) | Loopback acknowledgement p50 / p95 (ms) |
| --- | ---: | ---: | ---: |
| 1 | 1146.8 | 19.7 / 38.6 | 35 / 51 |
| 2 | 1353.7 | 28.4 / 53.7 | 38 / 63 |
| 3 | 1308.5 | 8.9 / 55 | 31 / 81 |

Each interaction window produced six taps, six feedback samples, six successful replies and
96 TX / 48 RX payload bytes. The other windows had no taps, replies or payload traffic. All
windows reported zero temp modification events, zero temporary and monitor bytes at both endpoints,
zero monitor files and no histogram overflow. Interface traffic, storage-layer writes, PSS and
temperature were unavailable on this host. A dash denotes an empty percentile.

### Proposed regression checks

Keep each repetition. Compare medians of the three per-run values for a case on the same target, including
the median of per-window p95s. Repeat a flagged series once with matched background load. Treat these
as review triggers, with all thresholds set before optimization.

| Target and metric | Review trigger |
| --- | --- |
| Host card mount and interaction | Usable time up by more than max(25%, 100 ms), or frame, feedback or acknowledgement p95 up by more than max(25%, 5 ms). Require all six local changes and successful replies, 96 TX and 48 RX payload bytes. |
| Host unchanged idle and saver | Any idle frame, more than nine saver frames in eight seconds away from a minute change, new loopback traffic, scratch growth or content changes. Check the clock is still displayed and correct if frames decrease. |
| Host resources, each case | CPU up by more than max(25% relative, 1 percentage point) or endpoint RSS by more than max(15%, 16 MiB). JIT results alone cannot qualify a release. |
| Android A, Android B and Pi individually, once measured | Flag usable time or p95 latency up by more than max(15%, 2 ms), CPU up by max(15%, 1 point), RSS up by max(10%, 8 MiB), network or process write bytes up by max(10%, 4 KiB) and matched zone end temperature up by 3 °C at equal ambient and start temperature. Check unchanged-state frame counts for increases over 10% or any new work from a zero baseline. Investigate every new temp write or monitor file. |
| All functional cases | Fail missing or duplicate eligible alerts, missed taps, wrong final state, stalled recovery or failed wake. Retain the failed evidence. Keep unavailable metrics unqualified. |

**Physical results pending.** Neither Gen1 unit nor flutter-pi has been measured here. Record their first
unchanged profile or release results separately before comparing a candidate. The host trace cannot
certify dark-screen power, memory pressure over time, network delivery, thermal behavior or voice storage.
