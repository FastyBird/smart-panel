# Task: Verify 48-hour display operation and compare runtime measurements

ID: TECH-DISPLAY-ENDURANCE-ACCEPTANCE
Type: technical
Scope: panel, docs
Size: medium
Parent: EPIC-DISPLAY-RUNTIME-OPTIMIZATION
Status: planned
Priority: P1
Created: 2026-12-30
GitHub: [#2086](https://github.com/FastyBird/smart-panel/issues/2086)

**DRO-9** · [Display Runtime Optimization](../epics/EPIC-DISPLAY-RUNTIME-OPTIMIZATION.md) · Depends on [DDS-9](../technical/TECH-DISPLAY-SCOPE-ACCEPTANCE.md), [AWP-6](../technical/TECH-ANDROID-SONOFF-GEN1-ACCEPTANCE.md), [DRO-3](../technical/TECH-PANEL-MINUTE-CLOCK.md), [DRO-4](../technical/TECH-PANEL-RESOURCE-BUDGETS.md), [DRO-5](../features/FEATURE-DISPLAY-ADAPTIVE-WAKE.md), [DRO-8](../technical/TECH-BUDDY-PLAYBACK-ISOLATION.md)

## 1. Business goal

Operators have evidence that an always-on display stays responsive and recovers after service interruptions.

## 2. Context

Short UI checks cannot reveal slow memory growth, repeated monitoring writes, accumulating timers or overnight
disconnects. DRO-1 defines the comparison procedure.

[`metrics_service.dart`](../../apps/panel/lib/core/services/metrics_service.dart) ·
[`connection_state_manager.dart`](../../apps/panel/lib/core/services/connection_state_manager.dart) ·
[`screen_saver.dart`](../../apps/panel/lib/modules/displays/presentation/screen_saver.dart) ·
[`doorbell_overlay_provider.dart`](../../apps/panel/lib/modules/security/services/doorbell_overlay_provider.dart) ·
[`voice_activation_service.dart`](../../apps/panel/lib/modules/buddy/services/voice_activation_service.dart)

## 3. Scope

**In scope**

Run a proposed 48-hour acceptance workload on the primary qualified Android panel and repeat the applicable cases
on a display-only Raspberry Pi. Use the paired panel for targeted events.

**Out of scope**

Thermal certification, compiling a Linux image for Sonoff, assuming missing sensors passed or enabling unattended
microphones in an occupied home.

## 4. Acceptance criteria

- [ ] Pin hardware, firmware, app and backend revisions, fixture size, enabled features and measurement windows.
      Compare the same baseline states and report raw denominators, counters and missing metrics.
- [ ] Cycle room controls, screensaver, darkness, approach, a camera and voice where supported. Include Wi-Fi loss,
      backend restart, resync, a ring while dimmed and a conflicting command.
- [ ] Count missed or duplicate urgent events, spontaneous restarts, retained listeners, network bytes, failed
      wakes and idle audio files. Require no lost eligible test alerts while connected, no manual recovery after
      restored connectivity and no continuous audio file writes.
- [ ] Compare frame times, memory, available thermal readings and response latency against the predeclared limits.
      Record pass, blocked and failed cases per platform, including any regression, reproduction and owner.
- [ ] Publish sanitized results and reproduction steps. Keep interrupted or missing physical runs open instead of
      extrapolating from simulator results.

## 5. Verification

Automate the repeatable trace and include a short CI smoke run. Separately record the elapsed physical runs, checks
at the start and end and the behavior after each outage.

## 6. Technical constraints

Use consented or synthetic voice inputs in a controlled environment. Do not capture household contents or leave
verbose profiling active after the test.
