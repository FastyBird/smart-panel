# Display hardware execution

The [DHI-6 wire protocol](../tasks/features/FEATURE-DISPLAY-DEVICE-COMMANDS.md#7-dhi-7-socket-interface-version-1)
defines Ready, Execute and Result. The [display contract](display-device-contract.md) lists the permitted
operations, value ranges and ownership rules.

## Session and settings

The panel waits for negotiation before applying a registration snapshot. A gateway that explicitly reports
the capability or Ready event as unsupported keeps the legacy Displays path. Timeout, malformed ACK and
denial cannot establish legacy support. In command mode the settings pages retain their optimistic choices,
debounce and rollback. A PATCH saves the preference. Display.Updated refreshes the model. Execute
applies negotiated writes. A local microphone mute also enters the input queue immediately, even offline.

After a missing or rejected capability report, the panel probes again on the same connection after
1, 2 and 4 seconds. If discovery or negotiation still fails, one timer schedules another attempt
after a minute. Two unsuccessful Ready attempts use the same schedule, including timeouts and
missing acknowledgements. Each new report uses a higher sequence number. A refusal keeps legacy
writes disabled. Disconnect, refresh and removal cancel pending retries. A new pairing starts
negotiation again.

On the first socket connection and every reconnect the panel requests current preferences from Displays.
Registration can precede the first connection by several edits. A missed read shares the same
three short retries. After those retries, an accepted command session can still receive permitted
writes. An explicitly unsupported gateway resumes live legacy updates without applying a stale snapshot.
The next refresh retries the read on the same socket. A newer socket snapshot takes priority
over an in-flight read. Both paths update the grid dimensions and unit size. The panel drops responses
from an earlier pairing or refresh and never buffers transient actions or resends a Result.

[DisplayCommandSession](../apps/panel/lib/modules/displays/services/command_session.dart) snapshots the
write grants sent by the capability publisher. It installs the handler before Ready, since initial Execute
can arrive before its ACK. The first send starts a monotonic epoch. A retry shares that epoch. Each command
has two strict limits, the deadline from the epoch and the timeout from receipt. Both must still hold when
the hardware queue drains, after permission checks and immediately before the write. A timeout ends
reporting for that request even if the native call is still completing. Disconnect or refresh invalidates
the handler and all pending guards. Ordering survives a refresh on the same socket. Each device queue
waits for the actual adapter call to finish, even after its caller times out. A hung adapter can delay
further writes to that control. Other controls keep their own queues.

The panel reserves the last of 64 pending command slots for microphone mute. The display contract
allows one microphone per panel. All writes to it share the local mute queue, even when an adapter
supplies an input identifier. A local mute can therefore follow a slow enable that has already started.

The panel reports applied, rejected, superseded or timed_out. A lost session leaves confirmation to the
gateway. An applied write is evidence only of successful execution. Unavailable readback stays unknown.
Only independent fresh observations supported by [DHI-4](display-telemetry.md) belong on its stream.
Version 1 accepts sensor and input reports. It does not report brightness, mixer levels or LED state.

## Sleep and brightness

The overlay keeps its original rollback state until sleep or wake succeeds. A failed wake preserves
the last confirmed sleep. If a later wake times out and eventually lights the screen, the power queue
restores sleep unless a newer request has taken over. A brightness write that finishes after sleep
also triggers a check on the power queue, even when its command has already timed out.

During physical sleep the panel rejects brightness edits. If a touch dismisses the lock but fails to
wake the hardware, the next touch or remote wake tries again. Brightness stays blocked until success.
After wake, a confirmed rejection allows the same connection to repeat Ready for the latest edit.
The [gateway](../apps/backend/src/plugins/devices-display/services/display-command.platform.ts)
clears the cached synchronization when that preference fails and can send its latest saved value.
If the Result acknowledgement was lost, the panel requests a fresh capability revision instead.
Neither path replays the rejected value. A session change discards the request.

## Platform integration for AWP-3

Pass one hardwareProvider to DisplaysModuleService. Implement
[DisplayCommandProvider](../apps/panel/lib/modules/displays/services/command_provider.dart) alongside
[DisplayTelemetryProvider](../apps/panel/lib/modules/displays/services/telemetry_provider.dart) when the
adapter supplies both control and sensing. Its probe reports only verified operations. Call
DisplaysModuleService.refreshCapabilities() on permission, hardware or lifecycle changes.

- Implement `Future<bool> execute(DisplayHardwareWrite write)` for advertised brightness, audio and indicator
  writes. The request carries channel, property, optional peripheral identifier, optional brightness route
  and a validated value. Return true only when the operation succeeded. Never log or return native data.
- The [executor](../apps/panel/lib/modules/displays/services/command_executor.dart) serializes these calls
  through DeviceControlService. Use the native API directly inside the adapter. Check `write.mayApply()`
  immediately before each call and again after any asynchronous preparation. Stop on false. Do not enqueue
  again on the same lane. Without a command adapter the built-in routes handle Android window brightness,
  Linux direct backlight and supported speaker controls. A negotiated Linux brightness command checks
  write access again immediately before invoking `tee`. If access was lost, it fails without a sudo
  or xrandr retry and without signaling physical completion.
- Keep active and volume independent. Invert active only for a native mute setter. If Android reports
  a muted stream, a negotiated volume change must wait for an explicit enable. This includes a mute
  at zero because another app can mute the stream without changing either observation.
  Android has no generic microphone gain control.
- A microphone route additionally implements `DisplayMicrophoneProvider.allowsMicrophone(write)` to check
  current OS permission, local consent, physical switches and gain policy without prompting or recording.
  Recheck access at the native boundary. The built-in provider grants no microphone writes. On a
  negotiated input route a mute remains possible after recording permission is revoked. Enabling or
  adjusting gain requires permission. A local mute blocks capture synchronously, then uses the input
  adapter or the platform mute control independently of PATCH success. It follows any pending enable
  on the same queue and expires on a pairing change or confirmed local enable. A failed hardware
  write leaves the local block in place.
  Every cold start and pairing reset blocks capture and queues a mute on the dedicated input adapter
  without waiting for a connection. With no such adapter, the block stays local to the app. A reset
  alone must never change a system-wide microphone switch. Only a local enable confirmed by a
  successful PATCH can grant access, including on legacy gateways. If the stored preference is already
  on, the panel's single-field enable still requests a write with a current grant. Resaving a full
  form or an unchanged admin preference cannot do this. Consent lasts across a reconnect
  to the same display. The app never restores an old grant from storage because a later mute may have
  failed to reach disk.
  The settings pages expose the pending `SettingChoices.microphone` and `SettingChoices.speaker` keys.
  [DRO-8](../tasks/technical/TECH-BUDDY-PLAYBACK-ISOLATION.md) consumes those choices and the effective
  `hasMicrophoneEnabled` getter to interrupt active Buddy recordings. Include that work when testing capture.
- Screen commands always use InactivityOverlayProvider and ScreenPowerService. Sleep uses the local saver
  and lock configuration. Touch, doorbell and signage wake take priority. Advertise screen.on only for
  genuine power hardware handled by ScreenPowerService. Android window dimming cannot establish that grant.
  A failed sleep restores the previous overlay and power request. If the screen goes dark after the
  request expires, wake it locally unless a newer valid request owns the screen. If a late wake
  undoes an acknowledged sleep, restore that sleep unless a newer request has taken priority.
- Control write success never creates a sensor subscription or sample. See the [telemetry envelope](display-telemetry.md#telemetry-envelope)
  for the independent observation allowlist.

The [Flutter session tests](../apps/panel/test/modules/displays/services/command_session_test.dart) exercise
these boundaries using delayed adapters and a fake clock. Physical verification belongs to AWP-6 and DHI-10.

To check input consent on a panel, start with the backend microphone preference enabled and verify
that capture stays blocked. Enable it locally and reconnect the socket without restarting the app.
Verify that the grant survives. Restart the app and confirm that capture remains blocked until another
local enable. Repeat with a rejected mute PATCH, a stale settings update and a pairing reset.
