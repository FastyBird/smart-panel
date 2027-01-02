# Task: Prevent Buddy and panel sounds from activating the microphone

ID: TECH-BUDDY-PLAYBACK-ISOLATION
Type: technical
Scope: panel
Size: medium
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: in-progress
Priority: P1
Created: 2026-12-30
GitHub: [#2085](https://github.com/FastyBird/smart-panel/issues/2085)

**DRO-8** · [Display Runtime Optimization](../epics/EPIC-DISPLAY-RUNTIME-OPTIMIZATION.md) · Depends on [DRO-7](../features/FEATURE-BUDDY-LOCAL-WAKE-WORD.md)

## 1. Business goal

A spoken response, music or doorbell chime cannot start another Buddy conversation by itself.

## 2. Context

The speaker sits close to the microphone on a wall panel. The previous amplitude-based trigger offers no reliable
separation of playback from speech.

[`audio_playback_service.dart`](../../apps/panel/lib/modules/buddy/services/audio_playback_service.dart) ·
[`voice_activation_service.dart`](../../apps/panel/lib/modules/buddy/services/voice_activation_service.dart) ·
[`buddy/module.dart`](../../apps/panel/lib/modules/buddy/module.dart) ·
[`doorbell_overlay_provider.dart`](../../apps/panel/lib/modules/security/services/doorbell_overlay_provider.dart)

## 3. Scope

**In scope**

Coordinate playback, wake detection and capture. Use available echo cancellation when verified and a bounded pause
of automatic activation during playback on other devices.

**Out of scope**

Replacing the TTS service, suppressing critical announcements or promising simultaneous speaking and listening on
every device.

## 4. Acceptance criteria

- [x] Define states for idle, listening, recording, response playback, interruption, mute and recovery. Provide a
      deterministic fallback when there is no usable playback reference.
- [x] Buddy speaking its own wake phrase, a chime and repeated playback produce no self-triggered upload in the
      acceptance trace. User speech is accepted again after the documented recovery interval.
- [x] Cancel stale callbacks and buffers after playback errors, disconnection, alert interruption or mute. Avoid
      overlap with push-to-talk. Priority announcements still sound under the existing policy.
- [x] Measure the CPU cost of echo handling and keep it inactive when unnecessary. Document which devices support
      interruption by voice and which pause listening.

## 5. Verification

Use paired synthetic playback and microphone streams for tests of echo-only audio, speech after playback, rapid
mute, interruptions and disposal. Verify the fallback on a physical speaker and microphone pair.

### Host evidence and open verification

See the [state transitions, repeatable trace and CPU measurements](../../docs/buddy-playback-isolation.md).
The checked criteria cover the offline panel implementation. The actual Okay Nabu v2 model produced
zero wakes or handoffs during three synthetic replies, a chime, overlapping priority output and recovery.
The same input at 2,000 ms produced one command from the exact detection boundary. The panel currently
presents priority overlays without generating local alert audio. Their delivery and ordering are unchanged.
Regression tests also cover failed and timed-out player shutdown, a replacement after reopening chat,
late confirmation of silence and changes to microphone access while the chat stays open.
Manual send tests cover a pending retry, a slow message refresh and reply playback after a successful
upload. The voice overlay reports success even when playback starts before the refresh finishes.

- [ ] Verify echo decay, wake recovery, audible priority output and CPU on an authorized physical
      speaker and microphone pair. No device has qualified echo cancellation or hands-free activation.

## 6. Technical constraints

Use existing audio lifecycle services. Never assume that audio output or an OS echo-cancellation flag means
cancellation actually works.
