# Task: Read wall panel sensors and apply supported Android controls

ID: FEATURE-ANDROID-DISPLAY-PERIPHERALS
Type: feature
Scope: panel
Size: medium
Parent: EPIC-ANDROID-WALL-PANEL-SUPPORT
Status: planned
Priority: P1
Created: 2026-12-30
GitHub: [#2074](https://github.com/FastyBird/smart-panel/issues/2074)

**AWP-3** · [Android Wall Panel Support](../epics/EPIC-ANDROID-WALL-PANEL-SUPPORT.md) · Depends on [AWP-2](../technical/TECH-ANDROID-WALL-PANEL-PROBE.md), [DHI-4](../features/FEATURE-DISPLAY-SENSOR-REPORTING.md), [DHI-7](../features/FEATURE-PANEL-HARDWARE-EXECUTION.md)

## 1. Business goal

A compatible panel can report ambient light and proximity to the backend and respond to supported controls without
vendor firmware changes.

## 2. Context

MainActivity already bridges brightness, audio and screen power. Device feature flags alone cannot establish that a
sensor emits useful measurements or that a command reached the hardware.

[`MainActivity.kt`](../../apps/panel/android/app/src/main/kotlin/com/fastybird/panel/untitled/MainActivity.kt) ·
[`application.dart`](../../apps/panel/lib/core/utils/application.dart) ·
[`device_control.dart`](../../apps/panel/lib/core/services/device_control.dart) ·
[`screen_power.dart`](../../apps/panel/lib/core/services/screen_power.dart) ·
[`displays/module.dart`](../../apps/panel/lib/modules/displays/module.dart)

## 3. Scope

**In scope**

Implement the Android provider for the display hardware contract, including capability refresh, lifecycle-aware
sensor listeners and truthful control results.

**Out of scope**

Vendor-specific root access, direct access to private firmware interfaces, driving the Zigbee radio and adding a
second automation engine.

## 4. Acceptance criteria

- [ ] Probe light and proximity independently. Normalize lux and near/far values, including binary or limited-range
      sensors. Report absent or unusable readings explicitly.
- [ ] Expose battery, accessible temperature, Wi-Fi signal, buttons or indicators only when a reliable supported
      API exists. Keep thermal status distinct from a measured temperature.
- [ ] Reconcile Android audio and window controls with the contract. Do not claim microphone gain, true screen
      power or system-wide brightness when only mute or window dimming is possible.
- [ ] Handle permission revocation, app pause/resume, activity recreation and disconnect without duplicate
      listeners or loss of local touch wake. Bound sensor delivery under noise.

## 5. Verification

Run platform adapter and Flutter channel tests using replayed sensor traces, denied permission, absent hardware and
repeated recreation. Verify one reading and one command end to end on a supported test unit in AWP-6.

## 6. Technical constraints

Keep Android API 24 support, guard version-specific calls, and isolate any verified model quirk behind a tested
capability. Local reactions must work without the server.
