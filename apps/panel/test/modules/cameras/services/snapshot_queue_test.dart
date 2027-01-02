import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_queue.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test(
    'a cancelled job keeps its slot until settled, alerts bypass it',
    () async {
      final queue = SnapshotQueue(parallel: 1);
      final slow = Completer<int>();
      final first = CancelToken();
      final pending = CancelToken();
      final order = <int>[];
      Future<int> start(int id) async {
        order.add(id);
        return id;
      }

      final active = queue.run(first, () => slow.future, alert: false);
      final cancelled = queue.run(pending, () => start(2), alert: false);
      final next = queue.run(CancelToken(), () => start(3), alert: false);
      first.cancel();
      pending.cancel();
      expect(await cancelled, isNull);
      expect(order, isEmpty);
      expect(await queue.run(CancelToken(), () => start(4), alert: true), 4);
      expect(order, [4]);
      slow.complete(1);
      expect(await active, 1);
      expect(await next, 3);
      expect(order, [4, 3]);
    },
  );

  test(
    'a saturated queue stays bounded and admits the next alert first',
    () async {
      final queue = SnapshotQueue(parallel: 1);
      final normal = Completer<int>();
      final alert = Completer<int>();
      final running = [
        queue.run(CancelToken(), () => normal.future, alert: false)!,
        queue.run(CancelToken(), () => alert.future, alert: true)!,
      ];
      final started = <int>[];
      Future<int?>? add(int id, {bool urgent = false}) =>
          queue.run(CancelToken(), () async {
            started.add(id);
            return id;
          }, alert: urgent);
      final tiles = List.generate(SnapshotQueue.maxWaiting, (i) => add(i)!);
      expect(add(100), isNull);
      final ring = add(101, urgent: true);
      expect(add(102, urgent: true), isNull);
      expect(started, isEmpty);
      normal.complete(3);
      expect(await ring, 101);
      expect(started, [101]);
      alert.complete(4);
      expect(await Future.wait(running), [3, 4]);
      expect(await Future.wait(tiles), List.generate(tiles.length, (i) => i));
      expect(started, [101, ...List.generate(tiles.length, (i) => i)]);
    },
  );

  test(
    'capacity notifications coalesce and refill cancelled slots in order',
    () async {
      final queue = SnapshotQueue(parallel: 1);
      final release = Completer<int>();
      final active = queue.run(
        CancelToken(),
        () => release.future,
        alert: false,
      );
      final tokens = List.generate(
        SnapshotQueue.maxWaiting,
        (_) => CancelToken(),
      );
      final waiting = [
        for (final token in tokens)
          queue.run(token, () async => 0, alert: false)!,
      ];
      final notified = <int>[];
      void Function() owner(int id) {
        void submit() {
          notified.add(id);
          expect(
            queue.run(CancelToken(), () async => id, alert: false),
            isNotNull,
          );
        }

        return submit;
      }

      final withdrawn = owner(0);
      final first = owner(1);
      final second = owner(2);
      for (final retry in [withdrawn, first, first, second]) {
        expect(
          queue.run(CancelToken(), () async => -1, alert: false, retry: retry),
          isNull,
        );
      }
      queue.cancelRetry(withdrawn);
      expect(notified, isEmpty);
      tokens.first.cancel();
      expect(await waiting.first, isNull);
      expect(notified, [1]);
      tokens.last.cancel();
      expect(await waiting.last, isNull);
      expect(notified, [1, 2]);
      release.complete(1);
      await active;
      await Future.wait(waiting);
      expect(notified, [1, 2]);
    },
  );

  test('throwing releases a slot and cancelled waiters never run', () async {
    final queue = SnapshotQueue(parallel: 1);
    final bad = Completer<int>();
    final failure = queue.run(CancelToken(), () => bad.future, alert: false);
    final token = CancelToken();
    final cancelled = queue.run(
      token,
      () => throw StateError('stale'),
      alert: false,
    );
    final next = queue.run(CancelToken(), () async => 42, alert: false);
    bad.completeError(StateError('bad frame'));
    token.cancel();
    await expectLater(failure, throwsStateError);
    expect(await cancelled, isNull);
    expect(await next, 42);
  });
}
