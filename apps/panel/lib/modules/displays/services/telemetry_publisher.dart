import 'dart:async';
import 'dart:collection';

import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/telemetry_provider.dart';

typedef _Slot = (DisplayChannel, String?, DisplayProperty);

/// Like SessionFeed on the gateway, count attempts across grant refreshes on
/// the same socket. Use monotonic time so clock corrections cannot open a burst.
class DisplayTelemetryBudget {
  DisplayTelemetryBudget({Duration Function()? elapsed}) {
    final clock = Stopwatch()..start();
    _elapsed = elapsed ?? () => clock.elapsed;
  }

  late final Duration Function() _elapsed;
  final _attempts = Queue<_Attempt>();
  String? _session;

  Duration _delay(String session) {
    if (_session != session) {
      _session = session;
      _attempts.clear();
    }
    final time = _elapsed();
    while (_attempts.isNotEmpty && _attempts.first.until <= time) {
      _attempts.removeFirst();
    }
    return _attempts.length < 64 ? Duration.zero : _attempts.first.until - time;
  }

  void Function() _reserve() {
    Duration expiry() => _elapsed() + const Duration(seconds: 1);
    final attempt = _Attempt(expiry());
    _attempts.addLast(attempt);
    // At ACK receipt the attempt has definitely reached the gateway. Keep
    // its place during the next second even if the request was slow.
    return () => attempt.until = expiry();
  }
}

class _Attempt {
  _Attempt(this.until);
  Duration until;
}

/// A lost reply can still mean the gateway advanced its ordering boundary.
/// Only a confirmed delivery can suppress a repeat.
class _Delivery {
  _Delivery(this.sample, this.stamp, {required this.confirmed});

  static const _heartbeat = Duration(seconds: 10);
  final DisplayObservation sample;
  final int stamp;
  final bool confirmed;
  late bool canSuppress = confirmed;

  bool _sameState(DisplayObservation next) =>
      next.occurrenceId == null && next.value == sample.value;

  bool shouldSkip(DisplayObservation next) {
    final age = next.observedAt.difference(sample.observedAt);
    return age.isNegative ||
        (canSuppress && _sameState(next) && age < _heartbeat);
  }

  int orderedStamp(DisplayObservation next, int converted) {
    if (converted > stamp) return converted;
    // Distinct gestures and changes can share a millisecond. Only a
    // genuinely later repeat of a state needs a strictly newer stamp.
    final later =
        next.observedAt.millisecondsSinceEpoch >
        sample.observedAt.millisecondsSinceEpoch;
    // After an ambiguous change the gateway may still hold the earlier
    // state at this stamp. A later return to it must also clear that boundary.
    final possibleRepeat =
        _sameState(next) || (!confirmed && next.occurrenceId == null);
    return possibleRepeat && later ? stamp + 1 : stamp;
  }
}

/// One publisher per acknowledged capability revision. No retry or offline
/// buffer. State heartbeats always carry the time of a new measurement.
class DisplayTelemetryPublisher {
  final SocketService socket;
  final DisplayTelemetryProvider provider;
  final String displayId;
  final String sessionId;
  final int capabilitySequence;
  final bool Function() current;
  final void Function() onClockRollback;
  final DateTime Function() now;
  final DisplayTelemetryBudget budget;

  DisplayTelemetryPublisher({
    required this.socket,
    required this.provider,
    required this.displayId,
    required this.sessionId,
    required this.capabilitySequence,
    required this.current,
    required this.onClockRollback,
    required this.now,
    required this.budget,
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
  static const _capacity = 64;
  final _grants = <_Slot, DisplayFunction>{};
  final _latest = <_Slot, DisplayObservation>{};
  final _deliveries = <_Slot, _Delivery>{};
  final _queuedAt = <_Slot, DateTime>{};
  final _timers = <_Slot, Timer>{};
  final _queue = Queue<DisplayObservation>();
  StreamSubscription<DisplayObservation>? _subscription;
  Timer? _resume;
  late final DateTime _started;
  late final Duration _elapsedAtStart;
  late DateTime _lastWallTime;
  late final int _acceptedAt;
  late int _offsetMs;
  late int _gatewayTime;
  late Duration _gatewayReceipt;
  int? _bestTransitMs;
  DateTime? _lastSync;
  bool _closed = false;
  bool _sending = false;
  int _sequence = 0;

  void start(
    DateTime localAck,
    int serverAck, {
    required DateTime sent,
    required Map<String, dynamic>? timing,
  }) {
    _started = localAck;
    _lastWallTime = localAck;
    _elapsedAtStart = budget._elapsed();
    _acceptedAt = serverAck;
    _gatewayTime = serverAck;
    _gatewayReceipt = _elapsedAtStart;
    _offsetMs = serverAck - localAck.millisecondsSinceEpoch;
    _synchronize(sent, localAck, timing);
    if (_grants.isEmpty) return;
    _subscription = provider.observe().listen(
      _receive,
      // Never forward native error details. Missing observations expire.
      onError: (Object _) {},
    );
  }

  // Start at server send time on local receipt. Neither network leg can
  // make the server earlier. Allow 500 ppm of relative clock drift until
  // another ACK tightens the bound. Limit the adjustment to one second
  // so even a long idle period cannot consume the whole freshness window.
  int _gatewayFloor(Duration elapsed) {
    final age = (elapsed - _gatewayReceipt).inMilliseconds;
    final drift = (age ~/ 2000).clamp(0, 1000);
    return _gatewayTime + age - drift;
  }

  // Compare a report's ingress with the lower bound at dispatch. Comparing
  // against the clock at ACK receipt would count server work and return delay
  // as a rollback. Allow a millisecond for timestamp truncation.
  bool _gatewayRolledBack(Map<String, dynamic>? data, int dispatchFloor) {
    final ingress = data?['received_at'];
    final egress = data?['sent_at'];
    if (ingress is! int || ingress <= 0 || egress is! int || egress <= 0) {
      return false;
    }
    return ingress < _acceptedAt ||
        egress < ingress ||
        ingress + 1 < dispatchFloor;
  }

  // The true clock offset lies between server send minus local receipt
  // and server receipt minus local send. Processing time cancels out.
  void _synchronize(
    DateTime sent,
    DateTime received,
    Map<String, dynamic>? data,
  ) {
    final ingress = data?['received_at'];
    final egress = data?['sent_at'];
    if (ingress is! int ||
        egress is! int ||
        ingress <= 0 ||
        egress < ingress ||
        egress < _acceptedAt ||
        received.isBefore(sent)) {
      return;
    }
    final low = egress - received.millisecondsSinceEpoch;
    final high = ingress - sent.millisecondsSinceEpoch;
    final transit = high - low;
    if (transit < 0 || transit >= _maxAge.inMilliseconds) return;
    // A reply with a long return path must not move the bound backwards.
    final elapsed = budget._elapsed();
    if (egress >= _gatewayFloor(elapsed)) {
      _gatewayTime = egress;
      _gatewayReceipt = elapsed;
    }
    // Prefer a tight estimate. Replace it on drift or after one freshness
    // window, even if a slower route has become the new normal.
    if (_lastSync != null &&
        received.difference(_lastSync!) < const Duration(seconds: 30) &&
        _offsetMs >= low &&
        _offsetMs <= high &&
        transit >= _bestTransitMs!) {
      return;
    }
    _offsetMs = low + transit ~/ 2;
    _lastSync = received;
    _bestTransitMs = transit;
  }

  void dispose() {
    _closed = true;
    _resume?.cancel();
    for (final timer in _timers.values) {
      timer.cancel();
    }
    _timers.clear();
    _queue.clear();
    unawaited(_subscription?.cancel().catchError((Object _) {}));
  }

  bool _fresh(DisplayObservation sample) {
    if (_closed || !current()) return false;
    final time = now();
    // A correction during a quiet interval can leave wall time ahead of
    // the previous reading but behind the clock used to date this grant.
    // A delayed sensor timestamp alone cannot invalidate a grant.
    final elapsed = budget._elapsed() - _elapsedAtStart;
    if (time.isBefore(_lastWallTime) ||
        elapsed - time.difference(_started) > const Duration(seconds: 1)) {
      onClockRollback();
      return false;
    }
    _lastWallTime = time;
    return !sample.observedAt.isBefore(_started) &&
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
    if (_enqueue(sample)) {
      _queuedAt[slot] = now();
    }
  }

  bool _enqueue(DisplayObservation sample) {
    if (!_fresh(sample)) return false;
    if (_queue.isNotEmpty && sample.occurrenceId == null) {
      final tail = _queue.last;
      if (tail.channel == sample.channel &&
          tail.identifier == sample.identifier &&
          tail.property == sample.property &&
          tail.value == sample.value &&
          tail.occurrenceId == null) {
        // Keep the newest real measurement while preserving transitions and gestures.
        _queue.removeLast();
      }
    }
    if (_queue.length >= _capacity) return false;
    _queue.addLast(sample);
    if (!_sending && _resume == null) unawaited(_drain());
    return true;
  }

  Future<void> _drain() async {
    _sending = true;
    try {
      while (_queue.isNotEmpty && !_closed && current()) {
        final sample = _queue.first;
        final slot = (sample.channel, sample.identifier, sample.property);
        // Check at the head of the queue. An intervening change may still
        // succeed or fail while the next observation is waiting.
        final previous = _deliveries[slot];
        if (!_fresh(sample) || (previous?.shouldSkip(sample) ?? false)) {
          // A clock rollback starts a new negotiation and clears this queue.
          if (_closed) return;
          _queue.removeFirst();
          continue;
        }
        final estimate = sample.observedAt.millisecondsSinceEpoch + _offsetMs;
        if (estimate < _acceptedAt) {
          _queue.removeFirst();
          continue;
        }
        // A slow outbound handshake can put the midpoint ahead of the
        // gateway. The next report may arrive with no transport delay.
        final gatewayNow = _gatewayFloor(budget._elapsed());
        final converted = estimate > gatewayNow ? gatewayNow : estimate;
        final observed = previous?.orderedStamp(sample, converted) ?? converted;
        var delay = budget._delay(sessionId);
        // A strictly newer repeat may need one more server tick.
        if (observed > gatewayNow) {
          final wait = Duration(milliseconds: observed - gatewayNow);
          if (wait > delay) delay = wait;
        }
        if (delay > Duration.zero) {
          _resume = Timer(delay, () {
            _resume = null;
            unawaited(_drain());
          });
          return;
        }
        _queue.removeFirst();
        final payload = {
          'version': 1,
          'display_id': displayId,
          'session_id': sessionId,
          'capability_sequence': capabilitySequence,
          'sequence': ++_sequence,
          'channel': sample.channelKey,
          'property': sample.property.json,
          'observed_at': observed,
          'quality': 'good',
          'value': sample.value,
          'unit': sample.unit,
          if (sample.occurrenceId != null) 'occurrence_id': sample.occurrenceId,
        };
        final finish = budget._reserve();
        final sent = now();
        SocketCommandResponseModel? ack;
        DateTime? received;
        try {
          await socket
              .sendCommand(
                'DisplaysModule.DisplayTelemetry.Report',
                payload,
                'devices-display',
                onAck: (reply) {
                  ack = reply;
                  received = now();
                },
              )
              .timeout(_maxAge);
          if (_closed || !current()) return;
          if (ack?.data?['renew_session'] == true) {
            // The final gesture may already have fired. Never retry this
            // observation or carry queued input into the new grant.
            socket.renewSession(sessionId);
            return;
          }
          if (_gatewayRolledBack(ack?.data, gatewayNow)) {
            // A new grant resets both ends' ordering boundaries. Keep the
            // socket so its gesture replay protection and rate limit survive.
            onClockRollback();
            return;
          }
          if (received != null) _synchronize(sent, received!, ack?.data);
        } catch (_) {
          // A lost ACK is ambiguous. Never replay an occurrence.
        } finally {
          finish();
        }
        if (_closed || !current()) return;
        // A refusal is definitive. On timeout, transport failure or missing
        // reply, retain the possible wire time but release state suppression.
        if (ack?.status == false) {
          previous?.canSuppress = false;
        } else {
          _deliveries[slot] = _Delivery(
            sample,
            observed,
            confirmed: ack?.status == true,
          );
        }
      }
    } finally {
      _sending = false;
    }
  }
}
