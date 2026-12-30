import 'dart:async';
import 'dart:collection';

import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/telemetry_provider.dart';

typedef _Slot = (DisplayChannel, String?, DisplayProperty);

/// One publisher per acknowledged capability revision. No retry or offline
/// buffer. State heartbeats always carry the time of a new measurement.
class DisplayTelemetryPublisher {
  final SocketService socket;
  final DisplayTelemetryProvider provider;
  final String displayId;
  final String sessionId;
  final int capabilitySequence;
  final bool Function() current;
  final DateTime Function() now;

  DisplayTelemetryPublisher({
    required this.socket,
    required this.provider,
    required this.displayId,
    required this.sessionId,
    required this.capabilitySequence,
    required this.current,
    required this.now,
    required HardwareCapabilities capabilities,
  }) {
    // Capture only the validated choices sent to the server. Provider lists may
    // change during an asynchronous ACK, even before the next probe.
    for (final channel in capabilities.channels) {
      for (final property in channel.properties) {
        if (property.read != Evidence.supported &&
            property.event != Evidence.supported) {
          continue;
        }
        _grants[(
          channel.category,
          channel.identifier,
          property.category,
        )] = DisplayFunction(
          property.category,
          read: property.read,
          event: property.event,
          values: List.unmodifiable(property.values),
        );
      }
    }
  }

  static const _maxAge = Duration(seconds: 5);
  static const _heartbeat = Duration(seconds: 10);
  static const _capacity = 64;
  final _grants = <_Slot, DisplayFunction>{};
  final _latest = <_Slot, DisplayObservation>{};
  final _lastSent = <_Slot, DisplayObservation>{};
  final _queuedAt = <_Slot, DateTime>{};
  final _timers = <_Slot, Timer>{};
  final _queue = Queue<DisplayObservation>();
  StreamSubscription<DisplayObservation>? _subscription;
  late final DateTime _started;
  late final int _acceptedAt;
  bool _closed = false;
  bool _sending = false;
  int _sequence = 0;

  void start(DateTime localAck, int serverAck) {
    _started = localAck;
    _acceptedAt = serverAck;
    if (_grants.isEmpty) return;
    _subscription = provider.observe().listen(
      _receive,
      // Never forward native error details. Missing observations expire.
      onError: (Object _) {},
    );
  }

  void dispose() {
    _closed = true;
    for (final timer in _timers.values) {
      timer.cancel();
    }
    _timers.clear();
    _queue.clear();
    unawaited(_subscription?.cancel().catchError((Object _) {}));
  }

  bool _fresh(DisplayObservation sample) {
    final time = now();
    return !_closed &&
        current() &&
        !sample.observedAt.isBefore(_started) &&
        !sample.observedAt.isAfter(time) &&
        time.difference(sample.observedAt) < _maxAge;
  }

  void _receive(DisplayObservation sample) {
    final slot = (sample.channel, sample.identifier, sample.property);
    final grant = _grants[slot];
    if (grant == null || !sample.allowedBy(grant) || !_fresh(sample)) return;
    final previous = _latest[slot];
    if (previous != null && sample.observedAt.isBefore(previous.observedAt)) {
      return;
    }
    if (sample.occurrenceId != null) {
      _enqueue(sample);
      return;
    }
    if (previous != null &&
        sample.observedAt == previous.observedAt &&
        sample.value == previous.value) {
      return;
    }
    _latest[slot] = sample;
    if (_timers.containsKey(slot)) return;
    final queuedAt = _queuedAt[slot];
    if (queuedAt != null) {
      final interval = switch (sample.channel) {
        DisplayChannel.illuminance => const Duration(milliseconds: 500),
        DisplayChannel.diagnosticTemperature => const Duration(seconds: 2),
        DisplayChannel.deviceInformation
            when sample.property == DisplayProperty.linkQuality =>
          const Duration(seconds: 2),
        _ => Duration.zero,
      };
      final remaining = interval - now().difference(queuedAt);
      if (remaining > Duration.zero) {
        _timers[slot] = Timer(remaining, () {
          _timers.remove(slot);
          _publishState(slot, _latest[slot]!);
        });
        return;
      }
    }
    _publishState(slot, sample);
  }

  void _publishState(_Slot slot, DisplayObservation sample) {
    final sent = _lastSent[slot];
    if (sent != null &&
        sent.value == sample.value &&
        sample.observedAt.difference(sent.observedAt) < _heartbeat) {
      return;
    }
    if (_enqueue(sample)) {
      _lastSent[slot] = sample;
      _queuedAt[slot] = now();
    }
  }

  bool _enqueue(DisplayObservation sample) {
    if (!_fresh(sample) || _queue.length >= _capacity) return false;
    _queue.addLast(sample);
    if (!_sending) unawaited(_drain());
    return true;
  }

  Future<void> _drain() async {
    _sending = true;
    try {
      while (_queue.isNotEmpty && !_closed && current()) {
        final sample = _queue.removeFirst();
        if (!_fresh(sample)) continue;
        final payload = {
          'version': 1,
          'display_id': displayId,
          'session_id': sessionId,
          'capability_sequence': capabilitySequence,
          'sequence': ++_sequence,
          'channel': sample.channelKey,
          'property': sample.property.json,
          // Translate the measurement time once against this grant's ACK.
          // The ACK's transit time ages a sample conservatively.
          'observed_at':
              _acceptedAt +
              sample.observedAt.difference(_started).inMilliseconds,
          'quality': 'good',
          'value': sample.value,
          'unit': sample.unit,
          if (sample.occurrenceId != null) 'occurrence_id': sample.occurrenceId,
        };
        try {
          await socket
              .sendCommand(
                'DisplaysModule.DisplayTelemetry.Report',
                payload,
                'devices-display',
              )
              .timeout(_maxAge);
        } catch (_) {
          // A lost ACK is ambiguous. Never replay an occurrence.
        }
      }
    } finally {
      _sending = false;
    }
  }
}
