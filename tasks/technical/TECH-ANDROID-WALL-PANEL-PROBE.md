# Task: Capture a privacy-safe hardware inventory on stock Android

ID: TECH-ANDROID-WALL-PANEL-PROBE
Type: technical
Scope: panel, docs
Size: small
Parent: EPIC-ANDROID-WALL-PANEL-SUPPORT
Status: in-progress
Priority: P1
Created: 2026-12-30
GitHub: [#2073](https://github.com/FastyBird/smart-panel/issues/2073)

**AWP-2** · [Android Wall Panel Support](../epics/EPIC-ANDROID-WALL-PANEL-SUPPORT.md) · Can start independently

## 1. Business goal

An installer can decide whether a specific wall panel is worth testing without changing its firmware.

## 2. Context

Two NSPanel Pro Gen1 units are available. Confirm each exact variant. Portworld has run an Android build before.
The identity and operating system of the MOES/Tuya unit remain unknown.

[`application.dart`](../../apps/panel/lib/core/utils/application.dart) ·
[`MainActivity.kt`](../../apps/panel/android/app/src/main/kotlin/com/fastybird/panel/untitled/MainActivity.kt) ·
[`visual_density.dart`](../../apps/panel/lib/core/services/visual_density.dart) ·
[`display-ui-design-spec.md`](../../docs/display-ui-design-spec.md)

## 3. Scope

**In scope**

Provide a reusable inventory form and a diagnostic probe for a stock Android application. Identify the OS before
assuming APK support.

**Out of scope**

Rooting, flashing, modifying boot settings, requesting microphone permission at startup or assuming a vendor name
guarantees an API.

## 4. Acceptance criteria

- [x] Provide a [reusable form and candidate register](../../docs/android-wall-panel-inventory.md) and an
      [opt-in diagnostic target](../../apps/panel/lib/main_wall_panel_probe.dart).
- [ ] Record SKU, revision, firmware, OS/API, supported ABIs, RAM class, free space, physical and usable display
      sizes, density, input and supported installation options for each candidate.
- [x] List discoverable sensors and audio, brightness and wake facilities. Distinguish advertised,
      permission-restricted, actually readable and missing features with a sample where safe.
- [x] Use anonymous unit labels and scrub serials, MACs, network names, IPs, tokens and personal data from shared
      evidence.
- [ ] Produce a decision per unit covering Android pilot, blocked by installation policy, different OS or unknown.
      Unknown remains unqualified with the missing evidence recorded.

## 5. Verification

Test formatting and redaction against a fake API 27 device, missing fields and a non-Android record. Inventory
available units without changing their role or erasing their data.

- [x] Run [Flutter fixture and channel tests](../../apps/panel/test/features/wall_panel_probe), including the
      square diagnostic screen, denied and missing readings, invalid inputs, timeouts and privacy checks.
- [x] Compile the diagnostic Flutter bundle and Kotlin activity and probe against Android SDK 36.
- [x] Build the debug APK and check its signature, API 24 minimum, ARM32 and ARM64 libraries and separate
      `com.fastybird.smartpanel.inventory` ID. Confirm the normal debug manifest keeps `com.fastybird.smartpanel`
      and the original launcher label.
- [ ] Confirm the stock OS, approved installation path and physical observations separately for A, B, P and M.
      All four decisions remain **unknown**. No device, install, role change or firmware test was performed.

## 6. Technical constraints

Handle unsupported APIs and denied access gracefully. Keep the probe independent of any vendor companion app. No
physical unit is required for the fixture tests.
