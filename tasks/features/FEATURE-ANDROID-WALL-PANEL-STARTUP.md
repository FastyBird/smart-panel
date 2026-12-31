# Task: Support optional home-screen operation and recovery after power loss

ID: FEATURE-ANDROID-WALL-PANEL-STARTUP
Type: feature
Scope: panel
Size: medium
Parent: EPIC-ANDROID-WALL-PANEL-SUPPORT
Status: in-progress
Priority: P1
Created: 2026-12-30
GitHub: [#2075](https://github.com/FastyBird/smart-panel/issues/2075)

**AWP-4** · [Android Wall Panel Support](../epics/EPIC-ANDROID-WALL-PANEL-SUPPORT.md) · Depends on [AWP-2](../technical/TECH-ANDROID-WALL-PANEL-PROBE.md)

## 1. Business goal

A wall panel returns to its assigned room after power loss, and the installer can always return to the original
launcher.

## 2. Context

The ordinary launcher remains available. The [installer and recovery notes](../../docs/android-wall-panel-startup.md)
separate explicit Android Home selection from a vendor's own app-on-start selector.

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

- [x] Keep MAIN/LAUNCHER, add a disabled Home entry with explicit installer opt-in and system selection, and
      document vendor startup separately. Exclude the inventory package from Home.
- [x] Keep pairing across simulated restarts and rotation. Reuse the launcher task and guard the retry loop
      against duplicate launch messages, sockets and navigation.
- [x] Bound startup health requests, retry with the stored registration, expose manual retry and confirmed
      gateway setup, and load current display data when the simulated gateway returns.
- [x] Offer Android Home settings from Maintenance and recovery without changing lock or security priorities.
- [ ] Verify ordinary and Home launch, real activity recreation, one live session, cold boot, network recovery,
      vendor launcher restoration, lock, security, permission and system dialogs on each target firmware.

## 5. Verification

- [x] Build both debug targets and [check the merged manifests](../../apps/panel/test/android/check_home_manifests.py).
- [x] Exercise [startup and retry](../../apps/panel/test/core/services/startup_manager_test.dart), launcher
      messages, storage, authentication failures, compact UI and the separate diagnostic in Flutter tests.
- [x] Verify that an unbound token never reaches the configured host, failed pairing resets can be retried,
      and registration refusals explain the required action without polling the gateway.
- [x] Exercise failed runtime resets, retry after restoring storage and the disabled Home action under a lock.
- [x] Simulate the Home picker taking the top resumed position without pausing the panel on API 29 and 35.
      Verify that focus loss alone still times out and that a later pause cannot complete the request twice.
- [x] [Check the Home settings destination](../../apps/panel/test/android/HomeSettingsHandoffTest.kt) in the
      panel task. Reject unrelated interruptions and cover alias targets and immediate forwarding.
- [x] Simulate immediate forwarding with and without `noHistory`, including another system Home handler,
      a separate protected role controller and their aliases. Require the exact package, class, task and
      lifecycle transition. Reject unrelated pages and ambiguous role handlers.
- [ ] Check the actual Home picker in full screen and supported multi-window modes, including cancellation
      and a silent launch refusal. Confirm the previous launcher remains available.
- [ ] Run the [physical checks](../../docs/android-wall-panel-startup.md#verification) separately on Gen1 A and B
      after identification. Portworld and MOES / Tuya still need identification. No installation, Android
      chooser interaction, firmware, real network or power-cycle result is claimed.

## 6. Technical constraints

Follow the display design spec and Android platform restrictions. Explicitly record cases where a vendor permits
auto-launch but does not support the standard Home role.
