import 'dart:io';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';

import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

abstract interface class DisplayHardwareProvider {
  Future<HardwareCapabilities> probe();
}

/// Providers that acquire listeners while probing can release them on disconnect
/// before their discovery deadline, even when telemetry never starts.
abstract interface class CancellableDisplayProbe
    implements DisplayHardwareProvider {
  void cancelProbe();
}

/// Inspect only routes implemented by DeviceControlService. Local microphone
/// consent and hardware mute policy are not proven by a platform permission.
class PlatformHardwareProvider implements DisplayHardwareProvider {
  static const androidControls = MethodChannel(
    'com.fastybird.smartpanel/device_control',
  );
  final String _platform;
  final Future<ProcessResult> Function(String, List<String>) _run;
  final DeviceControlService? _device;

  PlatformHardwareProvider({
    @visibleForTesting String? platform,
    @visibleForTesting
    Future<ProcessResult> Function(String, List<String>) run = Process.run,
    @visibleForTesting DeviceControlService? device,
  }) : _platform = platform ?? Platform.operatingSystem,
       _run = run,
       _device = device;

  static Future<HardwareCapabilities> probeAndroid() async {
    final routes = await androidControls.invokeMapMethod<String, bool?>(
      'describeControls',
    );
    final music = switch (routes?['music']) {
      true => Evidence.supported,
      false => Evidence.unsupported,
      null => Evidence.unknown,
    };
    return _snapshot(
      brightness: routes?['window'] == true ? BrightnessRoute.window : null,
      speaker: music,
      volume: music,
      microphone: routes?['microphoneDenied'] == true
          ? Evidence.permissionDenied
          : Evidence.unknown,
      gain: Evidence.unsupported,
    );
  }

  @override
  Future<HardwareCapabilities> probe() async {
    if (_platform == 'android') return probeAndroid();
    if (_platform != 'linux') return const HardwareCapabilities.unknown();

    BrightnessRoute? brightness;
    try {
      final backlight = await (_device ?? locator<DeviceControlService>())
          .linuxBacklight();
      if (backlight != null &&
          (await _run('test', [
                '-w',
                '${backlight.path}/brightness',
              ])).exitCode ==
              0) {
        brightness = BrightnessRoute.backlight;
      }
    } catch (_) {
      // Neither a sudo-only path nor a DISPLAY variable proves a usable brightness route.
    }

    var speaker = Evidence.unknown;
    var volume = Evidence.unknown;
    try {
      // Keep only ALSA control metadata. Never pass the command output to the publisher.
      final master = await _run('timeout', [
        '-s',
        'KILL',
        '2',
        'amixer',
        'sget',
        'Master',
      ]);
      if (master.exitCode == 0) {
        final flags = RegExp(
          r'^\s*Capabilities:\s*(.+)$',
          multiLine: true,
        ).firstMatch(master.stdout as String)?[1]?.split(RegExp(r'\s+'));
        if (flags != null) {
          speaker = flags.contains('pswitch')
              ? Evidence.supported
              : Evidence.unsupported;
          volume = flags.contains('pvolume')
              ? Evidence.supported
              : Evidence.unsupported;
        }
      }
    } catch (_) {
      // The mixer can disappear independently of the screen.
    }
    return _snapshot(brightness: brightness, speaker: speaker, volume: volume);
  }

  static HardwareCapabilities _snapshot({
    required BrightnessRoute? brightness,
    required Evidence speaker,
    required Evidence volume,
    Evidence microphone = Evidence.unknown,
    Evidence gain = Evidence.unknown,
  }) => HardwareCapabilities([
    DisplayPeripheral(DisplayChannel.screen, [
      DisplayFunction(
        DisplayProperty.brightness,
        write: brightness == null ? Evidence.unknown : Evidence.supported,
        brightness: brightness,
      ),
      // The panel owns its dismissible inactivity overlay. This is not
      // evidence for physical power or readback.
      const DisplayFunction(
        DisplayProperty.command,
        write: Evidence.supported,
        values: ['wake', 'sleep'],
      ),
    ]),
    DisplayPeripheral(DisplayChannel.speaker, [
      DisplayFunction(DisplayProperty.active, write: speaker),
      DisplayFunction(DisplayProperty.volume, write: volume),
    ]),
    DisplayPeripheral(DisplayChannel.microphone, [
      DisplayFunction(DisplayProperty.active, write: microphone),
      DisplayFunction(DisplayProperty.volume, write: gain),
    ]),
  ], complete: false);
}
