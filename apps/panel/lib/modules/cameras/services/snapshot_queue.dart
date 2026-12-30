import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';

/// All views of the same panel share the budgets. Replacing the service
/// during setup starts a fresh session even if old requests are draining.
class SnapshotQueues {
  SnapshotQueues._();

  static final _byService = Expando<SnapshotQueues>();

  static SnapshotQueues of(CameraSnapshotService service) =>
      _byService[service] ??= SnapshotQueues._();

  // An outstanding download cannot block a frame already on the panel.
  final downloads = SnapshotQueue(parallel: 2);
  final decodes = SnapshotQueue(parallel: 1);
}

/// Bounds work across views. A ring or security picture can start even
/// while all ordinary slots are waiting for cancelled work to settle.
class SnapshotQueue {
  SnapshotQueue({required this.parallel}) : assert(parallel > 0);

  final int parallel;

  // Room for a screenful of tiles, even on a 1920 × 1080 display. Never
  // accumulate work for a whole catalogue. An overflow can retry next poll.
  static const maxWaiting = 32;
  final _waiting = <_Waiter>[];
  int _running = 0;

  bool _available(bool alert) => _running < parallel + (alert ? 1 : 0);

  /// Returns null if cancelled before starting or the queue is full.
  /// A started task owns the slot until its future actually completes.
  Future<T?> run<T>(
    CancelToken token,
    Future<T> Function() task, {
    required bool alert,
  }) async {
    if (token.isCancelled) return null;
    if (_available(alert)) {
      _running++;
    } else {
      if (_waiting.length >= maxWaiting + (alert ? 1 : 0)) return null;
      final waiter = _Waiter(alert);
      _waiting.add(waiter);
      unawaited(
        token.whenCancel.then((_) {
          if (_waiting.remove(waiter)) waiter.ready.complete(false);
        }),
      );
      if (!await waiter.ready.future) return null;
    }
    try {
      if (token.isCancelled) return null;
      return await task();
    } finally {
      _running--;
      final next =
          _waiting.where((job) => job.alert).firstOrNull ??
          _waiting.firstOrNull;
      if (next != null && _available(next.alert)) {
        _waiting.remove(next);
        _running++;
        next.ready.complete(true);
      }
    }
  }
}

class _Waiter {
  _Waiter(this.alert);

  final bool alert;
  final ready = Completer<bool>();
}
