# Task: Replace continuous voice monitoring files with bounded memory

ID: TECH-BUDDY-IN-MEMORY-LISTENING
Type: technical
Scope: panel
Size: medium
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: done
Priority: P1
Created: 2026-12-30
GitHub: [#2083](https://github.com/FastyBird/smart-panel/issues/2083)

**DRO-6** · [Display Runtime Optimization](../epics/EPIC-DISPLAY-RUNTIME-OPTIMIZATION.md) · Depends on [DRO-1](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md)

## 1. Business goal

A panel can wait for a voice command overnight without writing room audio to temporary storage.

## 2. Context

At the DRO-1 baseline, VoiceActivationService opened a monitoring WAV and polled amplitude. The calculated input
rate for 16 kHz mono with 16-bit samples is approximately 115 MB per hour.

[`voice_activation_service.dart`](../../apps/panel/lib/modules/buddy/services/voice_activation_service.dart) ·
[`buddy/module.dart`](../../apps/panel/lib/modules/buddy/module.dart) ·
[`audio_recording_service.dart`](../../apps/panel/lib/modules/buddy/services/audio_recording_service.dart) ·
[`TECH-BUDDY-PANEL-ROBUSTNESS.md`](../../tasks/technical/TECH-BUDDY-PANEL-ROBUSTNESS.md)

## 3. Scope

**In scope**

Provide a bounded PCM stream and short rolling buffer for local detection with one recorder owner and explicit
release on cancellation, mute and failure.

**Out of scope**

Changing transcription providers, implementing a keyword model or retaining ambient recordings for diagnostics.

## 4. Acceptance criteria

- [x] With listening enabled and no command, create no monitoring WAV or other audio file. Bound retained audio by
      documented sample rate, channels and duration and discard expired samples.
- [x] Never upload ambient buffers. Clear pending audio and stop capture promptly on local mute, revoked
      permission, teardown or an unsupported recorder mode. Keep manual push-to-talk usable.
- [x] Handle stream errors, callback races and restart without parallel recorders or unbounded retry. Use elapsed
      time for limits and keep the existing command duration cap.
- [x] While a model is unavailable, identify any explicitly enabled sound-threshold mode accurately. Do not enable
      automatic listening by default or silently downgrade keyword activation to noise activation.

## 5. Verification

Use fake PCM for an hour of silence and bursts, assert bounded memory, no file creation and no upload during
silence. Interrupt capture with a local mute, permission loss and disposal. Verify platform support on both runtime
paths.

### Host verification

From `apps/panel` with Flutter 3.41.5, matching generated clients and dependencies already installed, run

```sh
flutter test --no-pub -j 1 -r expanded test/modules/buddy test/features/settings/audio_settings_test.dart test/features/settings/settings_pages_test.dart
```

The [synthetic recorder tests](../../apps/panel/test/modules/buddy/voice_activation_service_test.dart) feed
36,000 silent 100 ms chunks in one hour of simulated time. Of 115,200,000 input bytes, the largest retained
listening buffer is 1,920 bytes. The fake records one stream start, no temporary directory request, no file
start, no wake, no conversation preparation and no capture callback. This measures application PCM storage.
Plugin queues, process RSS and physical storage writes need separate device measurements.

Other cases cover split samples, bursts across chunk boundaries, a trigger and command in the same chunk,
late callbacks, a slow stop, error and EOF, revoked access, manual priority and teardown. Only the explicit
push-to-talk file test writes synthetic bytes to a private temporary directory. It checks cleanup on success,
failed start and stop, cancellation, mute and disposal. The repository tests use a fake HTTP adapter.

### Runtime paths checked in source

- The [locked packages](../../apps/panel/pubspec.lock) include `record` 6.2.0. Its `AudioRecorder.startStream`
  wrapper forwards data but omits upstream errors and completion. [BuddyMicrophone](../../apps/panel/lib/modules/buddy/services/buddy_microphone.dart)
  subscribes directly to the exported `RecordPlatform.startStream` and recorder state events.
- Android `record_android` 1.5.1 declares `RECORD_AUDIO`. The non-legacy recorder routes `pcm16bits` through
  `PcmFormat` and `PCMReader` with signed 16-bit little-endian samples. The panel checks support and permission
  before starting. Manual push-to-talk retains the independent native WAV path.
- On flutter-pi, `flutterpi_tool` 0.11.0 enables the Dart plugin registry. `record_linux` 1.3.0 registers
  `RecordLinux`. Its file encoder query excludes PCM, while `startStream` reads raw `s16le` from `parecord`
  stdout. Both Buddy modes use this stream on Linux. The plugin reports permission as granted and relies
  on the local sound server for actual access. [ALSA input discovery](../../apps/panel/lib/core/utils/application.dart)
  alone cannot establish that `parecord` and a reachable PulseAudio-compatible server exist. Neither the
  [display installer](../../scripts/install-display.sh) nor the [image package list](../../build/raspbian/stage-smart-panel/00-install-deps/00-packages)
  guarantees them. Missing tools or denied access leave listening off. There is no file fallback for monitoring.

**Pending on hardware.** These are code checks and simulated inputs only. The Android and display-only Pi
[`voiceIdle` runs](../../docs/display-runtime-baseline.md) still require authorized fixtures. No microphone,
actual upload, wake phrase recognition, playback isolation or physical endurance result is claimed.

## 6. Technical constraints

Keep any temporary file strictly necessary for an intentional command short-lived and cleaned on failure.
Coordinate timer fixes with the existing Buddy robustness work.

The [local detector](../../apps/panel/lib/modules/buddy/services/voice_pcm.dart) overwrites a 60 ms ring of mono
16 kHz PCM16. Sound activation needs three consecutive 20 ms frames above the selected RMS threshold. It is
off by default. Only an explicit sound-threshold opt-in enables it. A legacy enabled flag or a requested
keyword cannot start it. The detector clears its history at the trigger. Only subsequent samples enter the
command WAV, capped at 320,000 PCM bytes plus a 44-byte header and ten elapsed seconds. Both recording modes
use a monotonic clock. The manual limit stays at 30 seconds.

Local mute invalidates capture before the settings save returns. Permission checks run every 500 ms during
capture and pending delivery, with a one-second timeout and another check after conversation setup. A manual
command takes priority. The next session waits for release of the previous native recorder. A silent PCM
stream carries zero-valued samples at the regular rate. Two seconds without any data counts as a stall. Listening
errors allow at most two retries per opt-in after one and two seconds, without another permission prompt.
Command errors discard the recording. A mute cancels outstanding automatic delivery and retries. Bytes already
transmitted cannot be recalled.
