# Task: Qualify two Sonoff NSPanel Pro Gen1 units on stock firmware

ID: TECH-ANDROID-SONOFF-GEN1-ACCEPTANCE
Type: technical
Scope: panel, backend, docs
Size: medium
Parent: EPIC-ANDROID-WALL-PANEL-SUPPORT
Status: planned
Priority: P1
Created: 2026-12-30
GitHub: [#2077](https://github.com/FastyBird/smart-panel/issues/2077)

**AWP-6** · [Android Wall Panel Support](../epics/EPIC-ANDROID-WALL-PANEL-SUPPORT.md) · Depends on [AWP-3](../features/FEATURE-ANDROID-DISPLAY-PERIPHERALS.md), [AWP-4](../features/FEATURE-ANDROID-WALL-PANEL-STARTUP.md), [AWP-5](../technical/TECH-ANDROID-PANEL-INSTALLATION.md), [DHI-10](../technical/TECH-DISPLAY-HARDWARE-ACCEPTANCE.md), [DRO-1](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md)

## 1. Business goal

An installer can tell exactly which Sonoff configuration was exercised and which features remain unavailable.

## 2. Context

One unit can remain a reference while the other exercises the candidate. A Gen1 label alone does not establish
screen format, firmware, sensor access or launch options.

[`display-platforms/page.mdx`](../../apps/website/app/docs/get-started/installation/display-platforms/page.mdx) ·
[`visual_density.dart`](../../apps/panel/lib/core/services/visual_density.dart) ·
[`token_store.dart`](../../apps/panel/lib/core/utils/token_store.dart) ·
[`startup_manager.dart`](../../apps/panel/lib/core/services/startup_manager.dart) ·
[`doorbell_overlay_provider.dart`](../../apps/panel/lib/modules/security/services/doorbell_overlay_provider.dart)

## 3. Scope

**In scope**

Document and run the physical pilot with an external Smart Panel backend. Record hardware, candidate version,
install path, pairing, peripherals, layout and reboot outcomes for each unit.

**Out of scope**

Flashing PanelOS or another image, replacing the vendor bootloader, testing non-Pro ESP32 models or promising
support for every Gen1 variant.

## 4. Acceptance criteria

- [ ] Record the baseline on both units before changing either. Pilot on A first. Preserve B as the reference until
      A can launch, reconnect and return to its original launcher. Document recovery for any blocked step.
- [ ] Confirm actual usable canvas, touch edges, keyboard, dialogs, room controls, lighting, scene execution,
      camera snapshot and critical overlays on the supported variant, including a 480 × 480 square where available.
- [ ] Install a newer build with a matching authorized signer and verify the same app data, display identity,
      linked device, room, settings and valid registration. Check cold boot, a late backend and a Wi-Fi
      interruption.
- [ ] With A and B paired in different rooms, verify concurrent operation, isolated lux/proximity and audio
      reports, targeted wake and volume, shared content and absence of unrelated updates. Record unavailable
      features separately.
- [ ] Record pass, fail or blocked with model, firmware, app build, backend revision, observed limitations and
      sanitized evidence. Both units require evidence for the two-panel claim.

## 5. Verification

Run the scripted pair scenarios with real hardware, including a doorbell while dimmed and a rejected command. Keep
emulated evidence separate. A missing second unit leaves the pair test open.

## 6. Technical constraints

Use stock OS facilities and a recoverable installation. Do not sacrifice existing app data or modify the reference
device merely to complete the matrix.
