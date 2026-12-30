# Display hardware execution

The [DHI-6 wire protocol](../tasks/features/FEATURE-DISPLAY-DEVICE-COMMANDS.md#7-dhi-7-socket-interface-version-1)
defines Ready, Execute and Result. The [display contract](display-device-contract.md) lists the permitted
operations, value ranges and ownership rules.

## Session and settings

The panel waits for negotiation before applying a registration snapshot. A gateway that explicitly reports
the capability or Ready event as unsupported keeps the legacy Displays path. Timeout, malformed ACK and
denial cannot establish legacy support. In command mode the settings pages retain their optimistic choices,
debounce and rollback. A PATCH saves the preference. Display.Updated refreshes the model. Only Execute
writes hardware, including on initial synchronization and after a local edit.

After a reconnect the panel requests current preferences from Displays. It drops a late response if another
update, pairing or refresh has overtaken it. The server independently reconciles the latest permitted
preferences. The panel never buffers transient actions or resends a Result.

[DisplayCommandSession](../apps/panel/lib/modules/displays/services/command_session.dart) snapshots the
write grants sent by the capability publisher. It installs the handler before Ready, since initial Execute
can arrive before its ACK. The first send starts a monotonic epoch. A retry shares that epoch. Each command
has two strict limits, the deadline from the epoch and the timeout from receipt. Both must still hold when
the hardware queue drains, after permission checks and immediately before the write. A timeout ends
reporting for that request even if the native call is still completing. Disconnect or refresh invalidates
the handler and all pending guards. Ordering survives a refresh on the same socket.

The panel reports applied, rejected, superseded or timed_out. A lost session leaves confirmation to the
gateway. An applied write is evidence only of successful execution. Unavailable readback stays unknown.
Only independent fresh observations supported by [DHI-4](display-telemetry.md) belong on its stream.
Version 1 accepts sensor and input reports. It does not report brightness, mixer levels or LED state.

## Platform integration for AWP-3

The [Android peripheral adapter](android-display-peripherals.md) implements these interfaces in the
normal panel application. The diagnostic inventory remains a separate target.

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
  Linux direct backlight and supported speaker controls.
- Keep active and volume independent. A level must never unmute. Refuse a level that would enable a muted
  stream. Invert active only for a native mute setter. Android has no generic microphone gain control.
- A microphone route additionally implements `DisplayMicrophoneProvider.allowsMicrophone(write)` to check
  current OS permission, local consent, physical switches and gain policy without prompting or recording.
  Recheck access at the native boundary. The built-in provider grants no microphone writes. A local mute
  immediately blocks control requests that would enable input or change gain. It survives a rejected PATCH,
  socket replacement and gateway reset. Only an explicit local enable with a successful save can clear it.
  The settings pages expose the pending `SettingChoices.microphone` and `SettingChoices.speaker` keys.
  [DRO-8](../tasks/technical/TECH-BUDDY-PLAYBACK-ISOLATION.md) consumes those choices and the effective
  `hasMicrophoneEnabled` getter to interrupt active Buddy recordings. Include that work when testing capture.
- Screen commands always use InactivityOverlayProvider and ScreenPowerService. Sleep uses the local saver
  and lock configuration. Touch, doorbell and signage wake take priority. Advertise screen.on only for
  genuine power hardware handled by ScreenPowerService. Android window dimming cannot establish that grant.
- Control write success never creates a sensor subscription or sample. See the [telemetry envelope](display-telemetry.md#telemetry-envelope)
  for the independent observation allowlist.

The [Flutter session tests](../apps/panel/test/modules/displays/services/command_session_test.dart) exercise
these boundaries using delayed adapters and a fake clock. Physical verification belongs to AWP-6 and DHI-10.
