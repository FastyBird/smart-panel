import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';

typedef ScopedEvent = ({String name, Map<String, dynamic> payload});

/// A single-use socket ticket. Nothing here outlives the read that acquired it
/// except the active sequence and its consumer.
class DisplayStream {
  final SocketService socket;
  final void Function() onLost;
  final CancelToken cancel = CancelToken();
  final _started = Completer<String?>();
  final _ready = Completer<String?>();
  final _pending = <ScopedEvent>[];
  static final _uuid = RegExp(
    r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
  );

  String? _id;
  int _sequence = -1;
  int _bytes = 0;
  bool _closed = false;
  Timer? _deadline;
  Completer<bool>? _checking;
  void Function(ScopedEvent)? _consumer;

  DisplayStream(this.socket, this.onLost);

  Future<String?> start() {
    _deadline = Timer(const Duration(seconds: 30), _lose);
    socket.requestDisplayScope('display-scope-start', (ack) {
      if (_closed || _started.isCompleted) return;
      final id = ack is Map && ack['protocol'] == '1' ? ack['stream_id'] : null;
      if (id is! String || !_uuid.hasMatch(id)) {
        _lose();
        return;
      }
      _id = id;
      _started.complete(id);
    });
    return _started.future;
  }

  Future<String?> get ready => _ready.future;

  Future<bool> checkStatus() {
    final checked = _checking = Completer<bool>();
    socket.requestDisplayScope('display-scope-status', (ack) {
      if (checked.isCompleted) return;
      checked.complete(
        !_closed &&
            ack is Map &&
            ack['stream_id'] == _id &&
            ack['sequence'] is int &&
            ack['sequence'] == _sequence,
      );
    });
    return checked.future;
  }

  void receive(Object? frame) {
    if (_closed || _id == null) return;
    try {
      if (frame is! Map || frame['stream_id'] is! String) {
        throw const FormatException('Missing stream ID');
      }
      if (frame['stream_id'] != _id) return;
      final seq = frame['sequence'];
      if (seq is! int || seq < 0 || seq > 9007199254740991) {
        throw const FormatException('Invalid sequence');
      }
      if (seq <= _sequence) return;
      if (frame['kind'] == 'invalidated' && _consumer == null) {
        // A terminal frame can precede a meaningful HTTP 401, 422 or 503.
        // Keep that response, but never let a 200 publish this generation.
        _invalidated = true;
        if (!_ready.isCompleted) _ready.complete(null);
        _pending.clear();
        return;
      }
      if (_invalidated) return;
      requireSnapshot(seq == _sequence + 1, 'stream gap');
      _sequence = seq;
      if (seq == 0) {
        requireSnapshot(frame['kind'] == 'ready', 'first frame');
        _ready.complete(frame['revision'] as String);
        return;
      }
      requireSnapshot(frame['kind'] == 'event', 'terminal frame');
      final event = (
        name: frame['event'] as String,
        payload: frame['payload'] as Map<String, dynamic>,
      );
      final consume = _consumer;
      if (consume != null) {
        consume(event);
        return;
      }
      _bytes += utf8.encode(jsonEncode(frame)).length;
      requireSnapshot(
        _pending.length < 128 && _bytes <= 256 * 1024,
        'overflow',
      );
      _pending.add(event);
    } catch (_) {
      _lose();
    }
  }

  bool _invalidated = false;
  bool get isValid => !_closed && !_invalidated;

  /// Called synchronously after both halves agree. Validation of the full
  /// buffer must finish before the first repository swap.
  List<ScopedEvent> activate(void Function(ScopedEvent) consume) {
    requireSnapshot(isValid && _sequence >= 0, 'retired stream');
    _deadline?.cancel();
    _consumer = consume;
    final events = _pending.toList();
    _pending.clear();
    return events;
  }

  void _lose() {
    if (_closed) return;
    close();
    onLost();
  }

  void close() {
    _closed = true;
    final checking = _checking;
    if (checking != null && !checking.isCompleted) checking.complete(false);
    _consumer = null;
    _deadline?.cancel();
    _pending.clear();
    cancel.cancel();
    if (!_started.isCompleted) _started.complete(null);
    if (!_ready.isCompleted) _ready.complete(null);
  }
}
