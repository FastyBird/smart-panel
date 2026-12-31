# Task: Apply display device commands and report actual outcomes

ID: FEATURE-PANEL-HARDWARE-EXECUTION
Type: feature
Scope: panel
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2067](https://github.com/FastyBird/smart-panel/issues/2067)

**DHI-7** · [Display Hardware Integration](../epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) · Depends on [DHI-6](../features/FEATURE-DISPLAY-DEVICE-COMMANDS.md)

## 1. Business goal

The screen and speaker follow the newest valid request without an unexpected wake, unmute or change on another wall
panel.

## 2. Context

The panel applies initial hardware state and incremental updates. DeviceControlService serializes platform calls
and ScreenPowerService coordinates conflicting power requests.

[`device_control.dart`](../../apps/panel/lib/core/services/device_control.dart) ·
[`screen_power.dart`](../../apps/panel/lib/core/services/screen_power.dart) ·
[`displays/module.dart`](../../apps/panel/lib/modules/displays/module.dart) ·
[`display.dart`](../../apps/panel/lib/modules/displays/repositories/display.dart) ·
[`inactivity_overlay_provider.dart`](../../apps/panel/lib/modules/displays/services/inactivity_overlay_provider.dart)

## 3. Scope

**In scope**

Apply the targeted command contract through existing panel services and reconcile panel settings, local overrides
and server acknowledgements.

**Out of scope**

Creating a second preference store, remote recording or treating an unsupported OS feature as successful.

## 4. Acceptance criteria

- [x] Local changes, initial sync and incoming requests use a single execution path. Distinguish application
      success, hardware readback and unavailable readback.
- [x] Coalesce superseded slider values while preserving mute and power ordering. A late screen-off completion
      cannot leave the display dark after a ring or touch.
- [x] Enforce local microphone mute and permission denial even when reconnecting. Never substitute global audio
      gain for an unsupported microphone control.
- [x] Clean up handlers on session change and stop duplicate commands on reconnect. Keep the display usable after a
      failed platform call.

## 5. Verification

The [session suite](../../apps/panel/test/modules/displays/services/command_session_test.dart) exercises
execution before the Ready ACK, retry timing, both expiry limits in the platform queue, stale sessions,
a 100-value slider burst, mute barriers, revoked access, unsupported indicators, offline local mute,
reconnect read retries, grid changes and independent telemetry. It also exercises delayed recovery after
lost Ready acknowledgements, reserved mute capacity, input ordering and a lost brightness Result.
The [power tests](../../apps/panel/test/core/services/screen_power_test.dart) cover late wake and sleep
writes, including brightness completion during or after a failed wake.
The [speaker tests](../../apps/panel/test/android/SpeakerVolumeTest.kt) cover an external mute at zero.
The [repository tests](../../apps/panel/test/modules/displays/repositories/display_test.dart)
cover a refused mute save, read-only storage, a factory reset during a save and the distinction between
a reconnect and a cold start. A cold start requires a fresh local microphone enable. The
[settings tests](../../apps/panel/test/features/settings) check optimistic controls and defer legacy
microphone enable until confirmation. The [Socket.IO test](../../apps/panel/test/core/services/socket_test.dart)
checks that exact and wildcard subscriptions each receive one event.

See [panel execution and AWP-3 integration](../../docs/display-hardware-execution.md). Platform tests use
fakes. Physical qualification remains with AWP-6 and DHI-10.

## 6. Technical constraints

Preserve optimistic UI feedback and existing timeout behavior. A physical state with no readback must remain
explicitly unverified.
