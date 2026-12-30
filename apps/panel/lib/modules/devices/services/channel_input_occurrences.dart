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

  /// Reads the payload of the backend's event; null when a required field is
  /// unusable.
  static ChannelInputOccurrence? tryParse(Map<String, dynamic> payload) {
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
    );
  }

  static String? _text(Object? value) =>
      value is String && value.isNotEmpty ? value : null;

  static DateTime? _time(Object? value) =>
      value is String ? DateTime.tryParse(value) : null;
}

/// Live input events. Ordinary subscribers never receive earlier inputs.
class ChannelInputOccurrencesService {
  final StreamController<ChannelInputOccurrence> _controller =
      StreamController.broadcast();

  Stream<ChannelInputOccurrence> get stream => _controller.stream;

  // Private rings can arrive on the first socket before the deck and its
  // overlay mount. Only the most recent one can be visible on this display.
  ChannelInputOccurrence? _startupRing;
  void addPrivateRing(Map<String, dynamic> payload) {
    final ring = ChannelInputOccurrence.tryParse(payload);
    if (_controller.isClosed ||
        ring == null ||
        ring.channelCategory != DevicesModuleChannelCategory.doorbell) {
      return;
    }
    if (_controller.hasListener) {
      _controller.add(ring);
    } else {
      _startupRing = ring;
    }
  }

  ChannelInputOccurrence? takeStartupRing() {
    final ring = _startupRing;
    _startupRing = null;
    return ring;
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
    _startupRing = null;
    unawaited(_controller.close());
  }
}
