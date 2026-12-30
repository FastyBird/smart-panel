# Task: Apply display device commands and report actual outcomes

ID: FEATURE-PANEL-HARDWARE-EXECUTION
Type: feature
Scope: panel
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: planned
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

- [ ] Local changes, initial sync and incoming requests use a single execution path. Distinguish application
      success, hardware readback and unavailable readback.
- [ ] Coalesce superseded slider values while preserving mute and power ordering. A late screen-off completion
      cannot leave the display dark after a ring or touch.
- [ ] Enforce local microphone mute and permission denial even when reconnecting. Never substitute global audio
      gain for an unsupported microphone control.
- [ ] Clean up handlers on session change and stop duplicate commands on reconnect. Keep the display usable after a
      failed platform call.

## 5. Verification

Flutter tests with delayed platform fakes cover off/on races, volume while muted, revoked microphone access, an
unsupported LED, conflicting slider changes and reconnection with new settings.

## 6. Technical constraints

Preserve optimistic UI feedback and existing timeout behavior. A physical state with no readback must remain
explicitly unverified.
