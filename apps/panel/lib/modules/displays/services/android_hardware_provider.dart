import 'dart:async';

import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/command_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/hardware_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/telemetry_provider.dart';
import 'package:flutter/services.dart';

/// One owner per display module. Discovery and observation never share a
/// listener, a sample or a token, including when a pairing is replaced.
final class AndroidHardwareProvider
    implements
        DisplayTelemetryProvider,
        DisplayCommandProvider,
        CancellableDisplayProbe {
  AndroidHardwareProvider({required this.refresh}) {
    _sensors.setMethodCallHandler(_receive);
  }

  final Future<bool> Function() refresh;
  static const _sensors = MethodChannel(
    'com.fastybird.smartpanel/display_sensors',
  );
  static const _sources = ['light', 'proximity', 'battery'];
  static const _statuses = ['ok', 'low', 'charging'];
  static int _next = 0;
  bool _active = true;
  int? _probe;
  int? _subscription;
  StreamController<DisplayObservation>? _stream;
  Map<String, Evidence> _evidence = {};
  Map<String, Evidence>? _withdrawal;

  static Evidence _decode(Object? state) => switch (state) {
    'supported' => Evidence.supported,
    'unsupported' => Evidence.unsupported,
    'unavailable' => Evidence.unavailable,
    'permission_denied' => Evidence.permissionDenied,
    _ => Evidence.unknown,
  };

  Future<Map<String, Evidence>> _discover(int id) async {
    try {
      final result = await _sensors
          .invokeMapMethod<String, dynamic>('probe', {'id': id})
          .timeout(const Duration(seconds: 3));
      return {for (final key in _sources) key: _decode(result?[key])};
    } catch (_) {
      unawaited(_stop(id));
      return {};
    }
  }

  @override
  Future<HardwareCapabilities> probe() async {
    cancelProbe();
    if (!_active) return const HardwareCapabilities.unknown();
    final id = _probe = ++_next;
    final withdrawal = _withdrawal;
    _withdrawal = null;
    final (controls, readings) = await (
      PlatformHardwareProvider.probeAndroid()
          .timeout(const Duration(seconds: 3))
          .catchError((Object _) => const HardwareCapabilities.unknown()),
      withdrawal == null ? _discover(id) : Future.value(withdrawal),
    ).wait;
    if (id != _probe) return const HardwareCapabilities.unknown();
    _probe = null;
    _evidence = readings;
    final battery = readings['battery'] ?? Evidence.unknown;
    return HardwareCapabilities([
      ...controls.channels,
      DisplayPeripheral(DisplayChannel.illuminance, [
        DisplayFunction(
          DisplayProperty.illuminance,
          read: readings['light'] ?? Evidence.unknown,
        ),
      ]),
      DisplayPeripheral(DisplayChannel.proximity, [
        DisplayFunction(
          DisplayProperty.detected,
          read: readings['proximity'] ?? Evidence.unknown,
        ),
      ]),
      DisplayPeripheral(DisplayChannel.battery, [
        DisplayFunction(DisplayProperty.percentage, read: battery),
        DisplayFunction(
          DisplayProperty.status,
          read: battery,
          values: battery == Evidence.supported ? _statuses : const [],
        ),
      ]),
    ], complete: false);
  }

  @override
  void cancelProbe() {
    final id = _probe;
    _probe = null;
    if (id != null) unawaited(_stop(id));
  }

  Future<void> _stop(int id) async {
    try {
      await _sensors.invokeMethod<void>('stop', {'id': id});
    } catch (_) {
      // The activity may have detached and released its listeners already.
    }
  }

  @override
  Stream<DisplayObservation> observe() {
    final id = ++_next;
    late final StreamController<DisplayObservation> stream;
    stream = StreamController(
      onListen: () async {
        if (!_active) return;
        _stream = stream;
        _subscription = id;
        final sources = _sources
            .where((key) => _evidence[key] == Evidence.supported)
            .toList();
        try {
          await _sensors.invokeMethod<void>('observe', {
            'id': id,
            'sources': sources,
          });
        } catch (_) {
          if (_subscription == id) {
            _withdraw({for (final key in sources) key: 'unavailable'});
          }
        }
      },
      onCancel: () async {
        if (_subscription != id) return;
        _subscription = null;
        _stream = null;
        await _stop(id);
      },
    );
    return stream.stream;
  }

  // Withdraw failed sources immediately. Do not enter a probe / subscribe /
  // fail loop. The next lifecycle, reconnect or requested refresh probes anew.
  void _withdraw(Map lost) {
    final next = {..._evidence};
    for (final key in _sources) {
      if (lost.containsKey(key) && _decode(lost[key]) != Evidence.supported) {
        next[key] = _decode(lost[key]);
      }
    }
    _withdrawal = next;
    unawaited(refresh());
    _withdrawal = null;
  }

  Future<void> _receive(MethodCall call) async {
    final event = call.arguments;
    if (call.method == 'active' && event is bool) {
      _active = event;
      unawaited(refresh());
      return;
    }
    if (!_active ||
        _subscription == null ||
        event is! Map ||
        event['id'] != _subscription) {
      return;
    }
    if (call.method == 'lost' && event['sources'] is Map) {
      _withdraw(event['sources']);
      return;
    }
    final at = event['at'];
    final key = event['source'];
    if (call.method != 'sample' ||
        at is! int ||
        at <= 0 ||
        at > 8640000000000000 ||
        _evidence[key] != Evidence.supported) {
      return;
    }
    final captured = DateTime.fromMillisecondsSinceEpoch(at);
    void emit(
      DisplayChannel channel,
      DisplayProperty property,
      Object value,
      String? unit,
    ) {
      _stream?.add(
        DisplayObservation(
          channel: channel,
          property: property,
          observedAt: captured,
          value: value,
          unit: unit,
        ),
      );
    }

    switch ((key, event['value'])) {
      case ('light', num lux) when lux >= 0 && lux <= 100000:
        emit(
          DisplayChannel.illuminance,
          DisplayProperty.illuminance,
          lux,
          'lx',
        );
      case ('proximity', bool near):
        emit(DisplayChannel.proximity, DisplayProperty.detected, near, null);
      case ('battery', [int percent, String status])
          when percent >= 0 && percent <= 100 && _statuses.contains(status):
        emit(DisplayChannel.battery, DisplayProperty.percentage, percent, '%');
        emit(DisplayChannel.battery, DisplayProperty.status, status, null);
    }
  }

  @override
  Future<bool> execute(DisplayHardwareWrite write) async {
    if (write.identifier != null || !_active) return false;
    final route = switch ((
      write.channel,
      write.property,
      write.brightness,
      write.value,
    )) {
      (
        DisplayChannel.screen,
        DisplayProperty.brightness,
        BrightnessRoute.window,
        int n,
      )
          when n >= 0 && n <= 100 =>
        ('setBrightness', {'percent': n}),
      (DisplayChannel.speaker, DisplayProperty.active, null, bool active) => (
        'setSpeakerMute',
        {'mute': !active},
      ),
      (DisplayChannel.speaker, DisplayProperty.volume, null, int n)
          when n >= 0 && n <= 100 =>
        ('setSpeakerVolume', {'percent': n, 'requireActive': true}),
      _ => null,
    };
    if (route == null || !write.mayApply()) return false;
    try {
      return await PlatformHardwareProvider.androidControls.invokeMethod<bool>(
            route.$1,
            {...route.$2, 'negotiated': true},
          ) ==
          true;
    } catch (_) {
      return false;
    }
  }

  void dispose() {
    _active = false;
    cancelProbe();
    _sensors.setMethodCallHandler(null);
    unawaited(_stream?.close());
  }
}
