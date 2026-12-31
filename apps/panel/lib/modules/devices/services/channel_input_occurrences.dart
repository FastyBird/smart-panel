import 'dart:async';

import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:flutter/foundation.dart';

/// One input event of a channel: a press of a button or of a doorbell.
@immutable
class ChannelInputOccurrence {
  const ChannelInputOccurrence({
    required this.id,
    required this.deviceId,
    required this.channelId,
    required this.channelCategory,
    required this.event,
    required this.receivedAt,
    this.happenedAt,
    this.bufferedAt,
  });

  final String id;
  final String deviceId;
  final String channelId;
  final DevicesModuleChannelCategory channelCategory;

  /// What was done, such as `single_press`.
  final String event;

  /// When the backend got it, by the backend's clock.
  final DateTime receivedAt;

  /// When it happened, by the clock of the device or of its console, which
  /// may be wrong. Null when the source did not say.
  final DateTime? happenedAt;

  /// The panel's monotonic clock when queued for the first overlay.
  final Duration? bufferedAt;

  /// Reads the payload of the backend's event; null when a required field is
  /// unusable.
  static ChannelInputOccurrence? tryParse(
    Map<String, dynamic> payload, {
    Duration? bufferedAt,
  }) {
    final id = _text(payload['id']);
    final deviceId = _text(payload['deviceId']);
    final channelId = _text(payload['channelId']);
    final category = DevicesModuleChannelCategory.fromJson(
      _text(payload['channelCategory']) ?? '',
    );
    final event = _text(payload['event']);
    final receivedAt = _time(payload['timestamp']);

    if (id == null ||
        deviceId == null ||
        channelId == null ||
        category == DevicesModuleChannelCategory.$unknown ||
        event == null ||
        receivedAt == null) {
      return null;
    }

    return ChannelInputOccurrence(
      id: id,
      deviceId: deviceId,
      channelId: channelId,
      channelCategory: category,
      event: event,
      receivedAt: receivedAt,
      happenedAt: _time(payload['sourceTimestamp']),
      bufferedAt: bufferedAt,
    );
  }

  static String? _text(Object? value) =>
      value is String && value.isNotEmpty ? value : null;

  static DateTime? _time(Object? value) =>
      value is String ? DateTime.tryParse(value) : null;
}

/// Live input events. Ordinary subscribers never receive earlier inputs.
class ChannelInputOccurrencesService {
  static const ringLifetime = Duration(seconds: 60);
  static final _uptime = Stopwatch()..start();
  final Duration Function() _elapsed;

  ChannelInputOccurrencesService({Duration Function()? elapsed})
    : _elapsed = elapsed ?? (() => _uptime.elapsed);

  final StreamController<ChannelInputOccurrence> _controller =
      StreamController.broadcast();

  Stream<ChannelInputOccurrence> get stream => _controller.stream;

  // Private rings can arrive on the first socket before the deck and its
  // overlay mount. Only the most recent one can be visible on this display.
  ChannelInputOccurrence? _startupRing;
  Timer? _expiry;

  void addPrivateRing(Map<String, dynamic> payload) {
    final ring = ChannelInputOccurrence.tryParse(
      payload,
      bufferedAt: _controller.hasListener ? null : _elapsed(),
    );
    if (_controller.isClosed ||
        ring == null ||
        ring.channelCategory != DevicesModuleChannelCategory.doorbell) {
      return;
    }
    if (_controller.hasListener) {
      _controller.add(ring);
    } else {
      _startupRing = ring;
      _expiry?.cancel();
      _expiry = Timer(ringLifetime, _clearStartupRing);
    }
  }

  Duration bufferedFor(ChannelInputOccurrence ring) {
    final start = ring.bufferedAt;
    return start == null ? Duration.zero : _elapsed() - start;
  }

  ChannelInputOccurrence? takeStartupRing() {
    final ring = _startupRing;
    _clearStartupRing();
    // The timer may still be queued after a long pause of the event loop.
    if (ring == null || bufferedFor(ring) >= ringLifetime) return null;
    return ring;
  }

  void _clearStartupRing() {
    _expiry?.cancel();
    _expiry = null;
    _startupRing = null;
  }

  /// Passes on the [payload] of the backend's event, if it is usable.
  void add(Map<String, dynamic> payload) {
    final occurrence = ChannelInputOccurrence.tryParse(payload);
    if (occurrence == null) {
      if (kDebugMode) {
        debugPrint('[DEVICES MODULE] Ignoring an unusable input event');
      }
    } else if (!_controller.isClosed) {
      _controller.add(occurrence);
    }
  }

  void dispose() {
    _clearStartupRing();
    unawaited(_controller.close());
  }
}
