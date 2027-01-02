# Task: Display Runtime Optimization

ID: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Type: epic
Scope: panel, backend, admin, docs
Size: large
Parent: (none)
Status: planned
Priority: P1
Created: 2026-12-30
GitHub: [#2051](https://github.com/FastyBird/smart-panel/issues/2051) · [Display Runtime Optimization](https://github.com/FastyBird/smart-panel/milestone/26) milestone

Reduce idle work and storage writes while keeping wake, alerts and voice responsive.

## 1. Business goal

Leave the display on a wall all day. It should show the correct time, wake for important events, react promptly
to touch and avoid writing room audio to storage while waiting for a command.

## 2. Context

The [screen saver](../../apps/panel/lib/modules/displays/presentation/screen_saver.dart) and
[flip clock](../../apps/panel/lib/core/widgets/flip_clock.dart) both schedule work every second for an hour/minute
display. The [camera widget](../../apps/panel/lib/modules/cameras/presentation/widgets/camera_snapshot_view.dart)
already suppresses invisible polls. The [voice service](../../apps/panel/lib/modules/buddy/services/voice_activation_service.dart)
monitors amplitude using a temporary WAV. The previous [wake-word task](../features/FEATURE-BUDDY-VOICE-WAKE-WORD.md)
describes the intended behavior. Verify that behavior independently of the older completion status.

## 3. Scope

Measure first. Apply the results to the shared Flutter display, including Android and display-only Raspberry Pi
installations. Keep platform-specific power and audio behavior behind the existing services.

| State | Work that must continue | Work to limit |
| --- | --- | --- |
| Interactive | Input, current controls, command feedback, visible images | Off-page animation and large background decodes |
| Covered | Top overlay and the inputs it needs | Hidden camera polling, timers and underlying animation |
| Clock | Minute boundary, date, drift and wake input | Repeated work for unchanged digits |
| Dark or dimmed | Required alerts, connection recovery, touch and enabled wake sources | Visual updates once settled, hidden images and ambient file writes |
| Signage | Active board and eligible alerts | Off-board work and irrelevant polling |
| Listening or playing | Explicitly enabled local detection and intended audio | Persistent monitor files, self-activation and duplicate capture |

Add optional ambient brightness and approach wake using declared capabilities. Keep manual control usable
when sensors fail. Separate local keyword spotting from speech transcription. Manual voice operation remains
available on hardware without a validated model.

Leave firmware, CPU governors, release signing and general device catalog delivery to their respective owners.
No change to the security, doorbell or microphone permission policies is implied.

## 4. Acceptance criteria

- [ ] Document reproducible before/after measurements for an unchanged fixture, including frame times, memory, CPU,
      bytes, writes and available thermal evidence.
- [ ] Settled hidden and dark views do no unnecessary visual work. The clock stays accurate after sleep. Alerts,
      commands, signage and wake gestures retain their semantics.
- [ ] Measured resource limits hold during repeated navigation. Optional sensor-driven brightness and wake work
      offline with local inputs and fall back safely.
- [ ] Listening creates no ambient audio files. A supported local model gates hands-free capture. Mute, permission
      loss and playback prevent unintended uploads.
- [ ] Document the physical endurance run and any blocked platform or feature separately from short automated runs.

## 5. Tasks

| ID | Issue | Task | Scope | Size | Depends on | Status |
| --- | --- | --- | --- | --- | --- | --- |
| DRO-1 | [#2071](https://github.com/FastyBird/smart-panel/issues/2071) | [Measure display responsiveness and idle work by operating state](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md) | panel, docs | medium | — | planned |
| DRO-2 | [#2079](https://github.com/FastyBird/smart-panel/issues/2079) | [Suspend work hidden by overlays, screen sleep or app backgrounding](../technical/TECH-PANEL-VISIBILITY-LIFECYCLE.md) | panel | medium | [DRO-1](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md) | planned |
| DRO-3 | [#2080](https://github.com/FastyBird/smart-panel/issues/2080) | [Synchronize the idle clock to minute boundaries](../technical/TECH-PANEL-MINUTE-CLOCK.md) | panel | small | [DRO-1](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md) | planned |
| DRO-4 | [#2081](https://github.com/FastyBird/smart-panel/issues/2081) | [Bound image memory and expensive work under sustained load](../technical/TECH-PANEL-RESOURCE-BUDGETS.md) | panel | medium | [DRO-2](../technical/TECH-PANEL-VISIBILITY-LIFECYCLE.md) | planned |
| DRO-5 | [#2082](https://github.com/FastyBird/smart-panel/issues/2082) | [Adjust brightness to room light and wake on approach](../features/FEATURE-DISPLAY-ADAPTIVE-WAKE.md) | panel, backend, admin | medium | [DRO-2](../technical/TECH-PANEL-VISIBILITY-LIFECYCLE.md), [DHI-4](../features/FEATURE-DISPLAY-SENSOR-REPORTING.md), [DHI-7](../features/FEATURE-PANEL-HARDWARE-EXECUTION.md), [DDS-3](../technical/TECH-DISPLAY-CONTENT-SCOPE.md) | planned |
| DRO-6 | [#2083](https://github.com/FastyBird/smart-panel/issues/2083) | [Replace continuous voice monitoring files with bounded memory](../technical/TECH-BUDDY-IN-MEMORY-LISTENING.md) | panel | medium | [DRO-1](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md) | planned |
| DRO-7 | [#2084](https://github.com/FastyBird/smart-panel/issues/2084) | [Detect an actual wake phrase on the panel before sending speech](../features/FEATURE-BUDDY-LOCAL-WAKE-WORD.md) | panel, docs | large | [DRO-6](../technical/TECH-BUDDY-IN-MEMORY-LISTENING.md) | in-progress |
| DRO-8 | [#2085](https://github.com/FastyBird/smart-panel/issues/2085) | [Prevent Buddy and panel sounds from activating the microphone](../technical/TECH-BUDDY-PLAYBACK-ISOLATION.md) | panel | medium | [DRO-7](../features/FEATURE-BUDDY-LOCAL-WAKE-WORD.md) | planned |
| DRO-9 | [#2086](https://github.com/FastyBird/smart-panel/issues/2086) | [Verify 48-hour display operation and compare runtime measurements](../technical/TECH-DISPLAY-ENDURANCE-ACCEPTANCE.md) | panel, docs | medium | [DDS-9](../technical/TECH-DISPLAY-SCOPE-ACCEPTANCE.md), [AWP-6](../technical/TECH-ANDROID-SONOFF-GEN1-ACCEPTANCE.md), [DRO-3](../technical/TECH-PANEL-MINUTE-CLOCK.md), [DRO-4](../technical/TECH-PANEL-RESOURCE-BUDGETS.md), [DRO-5](../features/FEATURE-DISPLAY-ADAPTIVE-WAKE.md), [DRO-8](../technical/TECH-BUDDY-PLAYBACK-ISOLATION.md) | planned |

## 6. Delivery and verification

DRO-1 can run alongside the data and hardware work. Use it before changing the clock, visibility policy or
voice recorder. DRO-5 consumes [display hardware](EPIC-DISPLAY-HARDWARE-INTEGRATION.md) and explicitly
selected external sensor dependencies. Verify both scoped delivery and the
[Android pilot](EPIC-ANDROID-WALL-PANEL-SUPPORT.md) before the proposed 48-hour run in DRO-9.

Use the [display UI specification](../../docs/display-ui-design-spec.md), the
[admin design specification](../../docs/admin-ui-design-spec.md) and the existing
[Buddy robustness task](../technical/TECH-BUDDY-PANEL-ROBUSTNESS.md) for related behavior. Record the measured
CPU denominator and test conditions. Never substitute figures from another runtime for measurements of this app.
