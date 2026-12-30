# Task: Support optional home-screen operation and recovery after power loss

ID: FEATURE-ANDROID-WALL-PANEL-STARTUP
Type: feature
Scope: panel
Size: medium
Parent: EPIC-ANDROID-WALL-PANEL-SUPPORT
Status: planned
Priority: P1
Created: 2026-12-30
GitHub: [#2075](https://github.com/FastyBird/smart-panel/issues/2075)

**AWP-4** · [Android Wall Panel Support](../epics/EPIC-ANDROID-WALL-PANEL-SUPPORT.md) · Depends on [AWP-2](../technical/TECH-ANDROID-WALL-PANEL-PROBE.md)

## 1. Business goal

A wall panel returns to its assigned room after power loss, and the installer can always return to the original
launcher.

## 2. Context

The manifest currently advertises MAIN and LAUNCHER. The installation guide describes selecting a Home app. Some
vendors also offer their own app-on-start selector.

[`AndroidManifest.xml`](../../apps/panel/android/app/src/main/AndroidManifest.xml) ·
[`MainActivity.kt`](../../apps/panel/android/app/src/main/kotlin/com/fastybird/panel/untitled/MainActivity.kt) ·
[`startup_manager.dart`](../../apps/panel/lib/core/services/startup_manager.dart) ·
[`connection_state_manager.dart`](../../apps/panel/lib/core/services/connection_state_manager.dart) ·
[`display-platforms/page.mdx`](../../apps/website/app/docs/get-started/installation/display-platforms/page.mdx)

## 3. Scope

**In scope**

Support an opt-in Android Home role where available, ordinary launch, a documented vendor startup path, immersive
display behavior and recovery when the network is late.

**Out of scope**

Taking over the launcher automatically, disabling system recovery, bypassing device policies or requiring
device-owner provisioning.

## 4. Acceptance criteria

- [ ] Keep the ordinary app launcher working. Implement and verify the standard Home intent path with explicit user
      selection. Document vendor startup as a separate outcome.
- [ ] Retain authorized registration across app restarts and rotation. Handle repeated launches without duplicate
      connections, handlers or navigation stacks.
- [ ] Start with a missing network or backend, expose retry and configuration recovery, and return to current data
      once connectivity is restored. Avoid a permanent boot spinner.
- [ ] Provide a reachable installer exit and restoration path to the vendor launcher. Preserve lock, security,
      permission and system dialog behavior on small screens.

## 5. Verification

Inspect the merged manifest and test normal and Home launch, activity recreation, network recovery and exit on a
test environment. Confirm cold boot separately on both Gen1 units.

## 6. Technical constraints

Follow the display design spec and Android platform restrictions. Explicitly record cases where a vendor permits
auto-launch but does not support the standard Home role.
