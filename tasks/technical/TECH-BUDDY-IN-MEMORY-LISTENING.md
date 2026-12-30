# Task: Replace continuous voice monitoring files with bounded memory

ID: TECH-BUDDY-IN-MEMORY-LISTENING
Type: technical
Scope: panel
Size: medium
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: planned
Priority: P1
Created: 2026-12-30
GitHub: [#2083](https://github.com/FastyBird/smart-panel/issues/2083)

**DRO-6** · [Display Runtime Optimization](../epics/EPIC-DISPLAY-RUNTIME-OPTIMIZATION.md) · Depends on [DRO-1](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md)

## 1. Business goal

A panel can wait for a voice command overnight without writing room audio to temporary storage.

## 2. Context

VoiceActivationService opens a monitoring WAV and polls amplitude. At 16 kHz mono with 16-bit samples the input is
approximately 115 MB per hour. This is a calculated data rate, not a device measurement.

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

- [ ] With listening enabled and no command, create no monitoring WAV or other audio file. Bound retained audio by
      documented sample rate, channels and duration and discard expired samples.
- [ ] Never upload ambient buffers. Clear pending audio and stop capture promptly on local mute, revoked
      permission, teardown or an unsupported recorder mode. Keep manual push-to-talk usable.
- [ ] Handle stream errors, callback races and restart without parallel recorders or unbounded retry. Use elapsed
      time for limits and keep the existing command duration cap.
- [ ] While a model is unavailable, identify any explicitly enabled sound-threshold mode accurately. Do not enable
      automatic listening by default or silently downgrade keyword activation to noise activation.

## 5. Verification

Use fake PCM for an hour of silence and bursts, assert bounded memory, no file creation and no upload during
silence. Interrupt capture with a local mute, permission loss and disposal. Verify platform support on both runtime
paths.

## 6. Technical constraints

Keep any temporary file strictly necessary for an intentional command short-lived and cleaned on failure.
Coordinate timer fixes with the existing Buddy robustness work.
