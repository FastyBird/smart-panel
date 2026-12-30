# Task: Detect an actual wake phrase on the panel before sending speech

ID: FEATURE-BUDDY-LOCAL-WAKE-WORD
Type: feature
Scope: panel, docs
Size: large
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: in-progress
Priority: P1
Created: 2026-12-30
GitHub: [#2084](https://github.com/FastyBird/smart-panel/issues/2084)

**DRO-7** · [Display Runtime Optimization](../epics/EPIC-DISPLAY-RUNTIME-OPTIMIZATION.md) · Depends on [DRO-6](../technical/TECH-BUDDY-IN-MEMORY-LISTENING.md)

## 1. Business goal

A resident can use hands-free Buddy without ordinary conversation or a loud noise being treated as an instruction.

## 2. Context

The earlier wake-word task was marked done despite using signal level. DRO-6 made that mode explicit.
DRO-7 removes it. Only a qualified local detector may enable hands-free operation.

[`FEATURE-BUDDY-VOICE-WAKE-WORD.md`](../../tasks/features/FEATURE-BUDDY-VOICE-WAKE-WORD.md) ·
[`voice_activation_service.dart`](../../apps/panel/lib/modules/buddy/services/voice_activation_service.dart) ·
[`buddy/module.dart`](../../apps/panel/lib/modules/buddy/module.dart) ·
[`display-ui-design-spec.md`](../../docs/display-ui-design-spec.md)

## 3. Scope

**In scope**

Evaluate and integrate an on-device keyword engine with a redistributable model for supported Android ARM and
flutter-pi targets. Expose actual supported choices and readiness in settings.

**Out of scope**

Cloud wake detection, arbitrary custom model training, transferring continuous audio or requiring a network service
to listen.

## 4. Acceptance criteria

- [ ] Record engine and model licenses, supported ABIs, install size, CPU and memory measurements. Ship only tested
      model/target combinations and explain unsupported states.
- [x] Keep the feature off by default. Existing configurations must not silently enable a different listening mode.
      A chosen phrase must correspond to a loaded model.
- [ ] Only a positive local detection starts hands-free command capture. Discard ambient history and keep the
      beginning of the command. Send one bounded utterance to the existing STT flow.
- [ ] Test positive speech, louder unrelated phrases, quiet, television and repeated triggers. Record misses and
      false activations over stated sample counts, including the earlier quiet-room target of fewer than one false
      activation per hour.
- [x] Disabled, muted, permission-denied and model-load-failed states send no hands-free audio. Offer manual
      activation, clear status and localized controls.

## 5. Verification

Use licensed or consented test inputs with an offline test double for the backend. Assert call counts, the capture
boundary, timeout and cooldown. Report measured idle CPU with its denominator and compare against the earlier
target.

### Host evidence and open work

See the [engine decision, licenses, builds and reproducible qualification](../../docs/buddy-local-wake-word.md).
On macOS ARM64, the real Okay Nabu v2 detector recognized 12 of 15 isolated synthetic phrases. There were
no triggers on 15 louder distractors, a synthetic spoken-news sequence, ten bursts or one accelerated
hour of digital silence. The command starts exactly after the positive frame. With no added gap the
detector missed 9 of 15 phrases and cut into the command on the other six. With 300 ms of added silence
the test received 12 complete commands and missed three. Keep continuous speech open.

The Android ARM and Linux AArch64 libraries cross-compile. No hardware combination is enabled.
Installed footprint, target CPU and memory, a quiet room, real TV and physical playback remain unverified.
The checked safety and controls criteria cover the panel service with simulated input and offline callbacks.

## 6. Technical constraints

Evaluate microWakeWord as one candidate. Do not copy third-party model assets without checking distribution terms.
Preserve manual voice operation on platforms without a supported engine.
