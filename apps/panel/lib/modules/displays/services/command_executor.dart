import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:fastybird_smart_panel/modules/displays/services/command_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/inactivity_overlay_provider.dart';

/// The physical write path for commands and local privacy requests.
/// No measurements or display settings are derived from execution.
class DisplayCommandExecutor {
  DisplayCommandExecutor({
    required this.display,
    required this.device,
    required this.inactivity,
    this.provider,
  });

  final DisplayRepository display;
  final DeviceControlService device;
  final InactivityOverlayProvider? Function() inactivity;
  final DisplayCommandProvider? provider;

  // A mute is a barrier even if the corresponding Display.Updated is late.
  // Never treat this execution fence as physical readback.
  bool _speakerMuted = false;
  bool _microphoneMuted = false;

  /// Always allow a local mute, even if the socket or recording permission
  /// has gone away. A later gain change still requires an explicit enable.
  Future<bool> muteLocally(bool Function() current, {required bool explicit}) {
    _microphoneMuted = true;
    final adapter = provider;
    if (adapter is! DisplayMicrophoneProvider) {
      // Only a deliberate user action can touch a system-wide mixer. A
      // consent reset must never mute unrelated apps on a shared device.
      return explicit
          ? device.muteLocalMicrophone(current)
          : Future.value(false);
    }
    return device.muteLocalMicrophone(
      current,
      apply: () => adapter.execute(
        DisplayHardwareWrite(
          channel: DisplayChannel.microphone,
          property: DisplayProperty.active,
          identifier: null,
          brightness: null,
          value: false,
          mayApply: current,
        ),
      ),
    );
  }

  bool _allowed(
    DisplayChannel channel,
    DisplayProperty property,
    Object value,
  ) {
    final level = property == DisplayProperty.volume;
    final choices = display.choices;
    switch (channel) {
      case DisplayChannel.speaker:
        if (value == false) return true;
        return choices.shown(SettingChoices.speaker, true) &&
            (!level || (!_speakerMuted && display.hasSpeakerEnabled));
      case DisplayChannel.microphone:
        if (value == false) return true;
        return display.audioInputSupported &&
            display.hasMicrophoneEnabled &&
            choices.shown(SettingChoices.microphone, true) &&
            (!level || !_microphoneMuted);
      case DisplayChannel.screen:
        // Changing a backlight or window while sleeping can wake it.
        return property != DisplayProperty.brightness ||
            !(inactivity()?.blocksBrightness ?? false);
      default:
        return true;
    }
  }

  Future<bool> apply({
    required DisplayChannel channel,
    required String? identifier,
    required DisplayFunction grant,
    required Object value,
    required bool Function() current,
  }) async {
    final property = grant.category;
    bool mayApply() => current() && _allowed(channel, property, value);
    if (!current()) return false;
    if (channel == DisplayChannel.screen &&
        property != DisplayProperty.brightness) {
      final owner = inactivity();
      if (owner == null) return false;
      return owner.requestPower(
        wake: value == true || value == 'wake',
        physical: property == DisplayProperty.valueOn,
        mayApply: mayApply,
      );
    }
    final adapter = provider;
    final write = DisplayHardwareWrite(
      channel: channel,
      identifier: identifier,
      property: property,
      value: value,
      brightness: grant.brightness,
      mayApply: mayApply,
    );
    if (channel == DisplayChannel.screen &&
        property == DisplayProperty.brightness) {
      // Reject during sleep even if an earlier write still owns the queue.
      if (!mayApply()) return false;
      return device.writeBrightness(
        value as int,
        window: grant.brightness == BrightnessRoute.window,
        mayApply: mayApply,
        apply: adapter == null ? null : () => adapter.execute(write),
        onWritten: () => inactivity()?.brightnessWritten(),
      );
    }
    final muting = property == DisplayProperty.active && value == false;
    // Block a later level even if a mute fails, until an explicit enable.
    if (muting && channel == DisplayChannel.speaker) _speakerMuted = true;
    if (muting && channel == DisplayChannel.microphone) _microphoneMuted = true;
    void onApplied() {
      if (property != DisplayProperty.active || value != true) return;
      if (channel == DisplayChannel.speaker) _speakerMuted = false;
      if (channel == DisplayChannel.microphone) _microphoneMuted = false;
    }

    if (adapter != null) {
      // Local privacy controls cover the entire input device. A provider
      // identifier must never let an in-flight enable outlast a local mute.
      final part = identifier == null || channel == DisplayChannel.microphone
          ? channel.json!
          : '${channel.json}:$identifier';
      final enabling = channel == DisplayChannel.microphone && value == true
          ? display.enablingMicrophone
          : null;
      return device.runGuarded(
        part,
        current,
        () async {
          if (enabling != null && !await enabling) return false;
          if (!mayApply()) return false;
          if (channel == DisplayChannel.microphone &&
              (adapter is! DisplayMicrophoneProvider ||
                  (!muting && !await adapter.allowsMicrophone(write)))) {
            return false;
          }
          if (!mayApply()) return false;
          return adapter.execute(write);
        },
        onApplied: onApplied,
        level:
            property == DisplayProperty.brightness ||
            property == DisplayProperty.volume,
      );
    }
    return switch ((channel, property)) {
      (DisplayChannel.speaker, DisplayProperty.active) =>
        device.writeSpeakerMute(!(value as bool), mayApply, onApplied),
      (DisplayChannel.speaker, DisplayProperty.volume) =>
        device.writeSpeakerVolume(value as int, mayApply),
      // No generic input permission, gain, or indicator interface.
      _ => Future.value(false),
    };
  }
}
