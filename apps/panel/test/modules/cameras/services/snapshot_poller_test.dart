import 'dart:async';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_poller.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_queue.dart';
import 'package:flutter_test/flutter_test.dart';

const _second = Duration(seconds: 1);

/// A poller whose requests the test answers.
class _Harness {
  _Harness(
    this.async, {
    Duration interval = const Duration(seconds: 2),
    SnapshotQueue? downloads,
  }) {
    poller = SnapshotPoller(
      fetch: (token) {
        final request = _Request(elapsed, token);
        requests.add(request);

        return request.answer.future;
      },
      interval: interval,
      downloads: downloads,
      clock: () => _start.add(elapsed),
    )..addListener(() => told++);
  }

  static final DateTime _start = DateTime(2026, 12, 18, 12);

  final FakeAsync async;
  late final SnapshotPoller poller;
  final List<_Request> requests = [];
  int told = 0;

  Duration get elapsed => async.elapsed;
  DateTime get now => _start.add(elapsed);

  /// When each request started, in ms.
  List<int> get starts => [for (final r in requests) r.at.inMilliseconds];

  void image([int byte = 1, Duration age = Duration.zero]) => _answer(
    SnapshotImage(
      bytes: Uint8List.fromList([byte]),
      takenAt: now.subtract(age),
    ),
  );

  void fail({bool supported = true}) =>
      _answer(SnapshotFailure(supported: supported));

  void _answer(SnapshotResult result) {
    requests.last.answer.complete(result);
    async.flushMicrotasks();
  }
}

class _Request {
  _Request(this.at, this.token);

  final Duration at;
  final CancelToken token;
  final Completer<SnapshotResult> answer = Completer();
}

void _run(void Function(_Harness h) body) =>
    fakeAsync((async) => body(_Harness(async)));

void main() {
  test('asks nothing until it is active, then at once and every interval', () {
    _run((h) {
      h.async.elapse(const Duration(minutes: 1));
      expect(h.requests, isEmpty);
      expect(h.poller.status, SnapshotStatus.loading);

      h.poller.setActive(true);
      expect(h.starts, [60000]);

      // Half a second for the answer: counted from the start all the same.
      h.async.elapse(const Duration(milliseconds: 500));
      h.image();
      expect(h.poller.status, SnapshotStatus.ready);
      expect(h.poller.bytes, [1]);
      expect(h.poller.takenAt, h.now);

      h.async.elapse(const Duration(milliseconds: 1499));
      expect(h.requests, hasLength(1));
      h.async.elapse(const Duration(milliseconds: 1));
      expect(h.starts, [60000, 62000]);
    });
  });

  test('a slow camera gets a pause, and one request at a time', () {
    _run((h) {
      h.poller.setActive(true);
      h.async.elapse(const Duration(seconds: 5));
      expect(h.requests, hasLength(1));

      h.image();
      h.async.elapse(const Duration(milliseconds: 499));
      expect(h.requests, hasLength(1));
      h.async.elapse(const Duration(milliseconds: 1));
      expect(h.starts, [0, 5500]);
    });
  });

  test('waits longer after every failure, up to 30 s, until one works', () {
    _run((h) {
      h.poller.setActive(true);
      for (final wait in [4, 8, 16, 30, 30]) {
        h.fail();
        final asked = h.requests.length;
        h.async.elapse(
          Duration(seconds: wait) - const Duration(milliseconds: 1),
        );
        expect(h.requests, hasLength(asked), reason: '$wait');
        h.async.elapse(const Duration(milliseconds: 1));
        expect(h.requests, hasLength(asked + 1), reason: '$wait');
      }
      expect(h.poller.status, SnapshotStatus.failed);

      h.image();
      final asked = h.requests.length;
      h.async.elapse(const Duration(seconds: 2));
      expect(h.requests, hasLength(asked + 1));
      h.fail();
      h.async.elapse(const Duration(seconds: 4));
      expect(h.requests, hasLength(asked + 2));
    });
  });

  test('a camera without pictures is asked again after 30 s', () {
    _run((h) {
      h.poller.setActive(true);
      h.fail(supported: false);
      expect(h.poller.status, SnapshotStatus.unsupported);

      h.async.elapse(const Duration(milliseconds: 29999));
      expect(h.requests, hasLength(1));
      h.async.elapse(const Duration(milliseconds: 1));
      expect(h.requests, hasLength(2));

      h.image();
      expect(h.poller.status, SnapshotStatus.ready);
      h.async.elapse(const Duration(seconds: 2));
      expect(h.requests, hasLength(3));
    });
  });

  test('a failed refresh keeps the picture and tells how old it is', () {
    _run((h) {
      h.poller.setActive(true);
      h.image();
      h.async.elapse(const Duration(seconds: 2));
      h.fail();
      expect(h.poller.status, SnapshotStatus.ready);
      expect(h.poller.bytes, [1]);

      // The next request gets no answer: only the age changes.
      h.async.elapse(const Duration(seconds: 7));
      expect(h.requests, hasLength(3));
      expect(h.poller.shownAge, isNull);

      var told = h.told;
      h.async.elapse(_second);
      expect(h.poller.shownAge, const Duration(seconds: 10));
      expect(h.told, told + 1);

      told = h.told;
      h.async.elapse(const Duration(seconds: 29));
      expect(h.told, told);
      h.async.elapse(_second);
      expect(h.poller.shownAge, const Duration(seconds: 40));
      expect(h.told, told + 1);
    });
  });

  test('a stale answer is as old as it says', () {
    _run((h) {
      h.poller.setActive(true);
      h.image(1, const Duration(seconds: 12));

      expect(h.poller.status, SnapshotStatus.ready);
      expect(h.poller.shownAge, const Duration(seconds: 12));
    });
  });

  test('a picture five minutes old is dropped', () {
    _run((h) {
      h.poller.setActive(true);
      h.image();
      h.async.elapse(const Duration(seconds: 2));
      // Nothing more is answered.
      h.async.elapse(const Duration(seconds: 297));
      expect(h.poller.bytes, isNotNull);

      final told = h.told;
      h.async.elapse(_second);
      expect(h.poller.bytes, isNull);
      expect(h.poller.takenAt, isNull);
      expect(h.poller.shownAge, isNull);
      expect(h.poller.status, SnapshotStatus.failed);
      expect(h.told, greaterThan(told));
    });
  });

  test('an answer that is already too old is no picture', () {
    _run((h) {
      h.poller.setActive(true);
      h.image(1, const Duration(minutes: 6));

      expect(h.poller.bytes, isNull);
      expect(h.poller.status, SnapshotStatus.failed);
    });
  });

  test('a pause cancels the request and the timer; a late answer is lost', () {
    _run((h) {
      h.poller.setActive(true);
      h.image();
      h.async.elapse(const Duration(seconds: 2));
      final late = h.requests.last;
      h.poller.setActive(false);
      expect(late.token.isCancelled, isTrue);

      final told = h.told;
      late.answer.complete(
        SnapshotImage(bytes: Uint8List.fromList([9]), takenAt: h.now),
      );
      h.async.elapse(const Duration(seconds: 7));
      expect(h.poller.bytes, [1]);
      expect(h.told, told);

      h.async.elapse(const Duration(minutes: 10));
      expect(h.requests, hasLength(2));
      expect(h.async.pendingTimers, isEmpty);
    });
  });

  test('a late answer does not end the request that came after the pause', () {
    _run((h) {
      h.poller.setActive(true);
      final late = h.requests.single;
      h.poller
        ..setActive(false)
        ..setActive(true);
      expect(h.requests, hasLength(2));

      late.answer.complete(
        SnapshotImage(bytes: Uint8List.fromList([9]), takenAt: h.now),
      );
      h.async.flushMicrotasks();
      expect(h.poller.bytes, isNull);

      h.image(2);
      expect(h.poller.bytes, [2]);
    });
  });

  test('queue time does not consume the interval between fetch starts', () {
    fakeAsync((async) {
      final queue = SnapshotQueue(parallel: 1);
      final first = _Harness(async, downloads: queue);
      final second = _Harness(async, downloads: queue);
      first.poller.setActive(true);
      second.poller.setActive(true);
      async.elapse(const Duration(seconds: 3));
      expect(second.requests, isEmpty);
      first.image();
      first.poller.dispose();
      second.image();
      async.elapse(const Duration(milliseconds: 1999));
      expect(second.starts, [3000]);
      async.elapse(const Duration(milliseconds: 1));
      expect(second.starts, [3000, 5000]);
      second.poller.dispose();
    });
  });

  test(
    'download overflow waits for capacity without failing or backing off',
    () {
      fakeAsync((async) {
        final queue = SnapshotQueue(parallel: 2);
        final release = Completer<int>();
        for (var i = 0; i < queue.parallel + SnapshotQueue.maxWaiting; i++) {
          expect(
            queue.run(CancelToken(), () => release.future, alert: false),
            isNotNull,
          );
        }
        final paused = _Harness(async, downloads: queue);
        final removed = _Harness(async, downloads: queue);
        final visible = _Harness(async, downloads: queue);
        paused.poller.setActive(true);
        removed.poller.setActive(true);
        visible.poller.setActive(true);
        async.elapse(const Duration(seconds: 31));
        expect(visible.poller.status, SnapshotStatus.loading);
        expect(visible.told, 0);
        expect(visible.requests, isEmpty);
        expect(async.pendingTimers, isEmpty);

        paused.poller.setActive(false);
        removed.poller.dispose();
        release.complete(0);
        async.flushMicrotasks();
        expect(paused.requests, isEmpty);
        expect(removed.requests, isEmpty);
        expect(visible.starts, [31000]);

        // Only a real failure counts towards the exponential delay.
        visible.fail();
        expect(visible.poller.status, SnapshotStatus.failed);
        async.elapse(const Duration(milliseconds: 3999));
        expect(visible.starts, [31000]);
        async.elapse(const Duration(milliseconds: 1));
        expect(visible.starts, [31000, 35000]);
        paused.poller.dispose();
        visible.poller.dispose();
      });
    },
  );

  test('pressure releases hidden bytes and keeps the resume deadline', () {
    _run((h) {
      h.poller.setActive(true);
      h.image();
      h.poller.releaseHiddenPicture();
      expect(h.poller.bytes, isNotNull);
      h.poller
        ..setActive(true, visible: false)
        ..releaseHiddenPicture();
      expect(h.poller.bytes, isNull);
      expect(h.async.pendingTimers, isEmpty);
      h.async.elapse(_second);
      h.poller.setActive(true);
      expect(h.poller.status, SnapshotStatus.loading);
      expect(h.starts, [0]);
      h.async.elapse(_second);
      expect(h.starts, [0, 2000]);
    });
  });

  test('after an hour away the old picture is gone before the new one', () {
    _run((h) {
      h.poller.setActive(true);
      h.image();
      h.poller.setActive(false);
      h.async.elapse(const Duration(hours: 1));

      final told = h.told;
      h.poller.setActive(true);
      expect(h.poller.bytes, isNull);
      expect(h.poller.status, SnapshotStatus.loading);
      expect(h.told, greaterThan(told));
      expect(h.requests, hasLength(2));

      h.image(2);
      expect(h.poller.bytes, [2]);
    });
  });

  test('a picture still in view in a pause goes on growing old', () {
    _run((h) {
      h.poller.setActive(true);
      h.image();
      h.poller.setActive(false);
      final told = h.told;
      h.async.elapse(const Duration(seconds: 10));
      expect(h.poller.shownAge, const Duration(seconds: 10));
      expect(h.told, told + 1);

      h.async.elapse(const Duration(minutes: 5));
      expect(h.poller.bytes, isNull);
      expect(h.poller.shownAge, isNull);
      expect(h.poller.status, SnapshotStatus.failed);
    });
  });

  test('a hidden picture ages without any callbacks, including offline', () {
    _run((h) {
      h.poller.setActive(true);
      h.image();
      h.poller.setActive(true, visible: false);
      final told = h.told;
      expect(h.async.pendingTimers, isEmpty);
      h.async.elapse(const Duration(minutes: 1));
      expect(h.told, told);
      h.poller.setActive(false);
      expect(h.poller.shownAge, const Duration(minutes: 1));
      expect(h.told, told + 1);
      h.poller.setActive(false, visible: false);
      expect(h.async.pendingTimers, isEmpty);
      h.async.elapse(const Duration(minutes: 5));
      h.poller.setActive(false);
      expect(h.poller.bytes, isNull);
      expect(h.requests, hasLength(1));
      expect(h.async.pendingTimers, isEmpty);
    });
  });

  test('a short pause does not ask sooner than the interval', () {
    _run((h) {
      h.poller.setActive(true);
      h.image();
      h.async.elapse(_second);
      h.poller
        ..setActive(false)
        ..setActive(true);
      expect(h.requests, hasLength(1));

      h.async.elapse(const Duration(milliseconds: 999));
      expect(h.requests, hasLength(1));
      h.async.elapse(const Duration(milliseconds: 1));
      expect(h.requests, hasLength(2));
    });
  });

  test('asks at once after a pause that followed a failure', () {
    _run((h) {
      h.poller.setActive(true);
      h.fail();
      h.poller
        ..setActive(false)
        ..setActive(true);
      // But never right after an answer.
      expect(h.requests, hasLength(1));
      h.async.elapse(SnapshotPoller.minGap);
      expect(h.requests, hasLength(2));
      h.fail();

      h.poller.setActive(false);
      h.async.elapse(_second);
      h.poller.setActive(true);
      expect(h.requests, hasLength(3));
      expect(h.poller.status, SnapshotStatus.loading);
    });
  });

  test('a picture that cannot be decoded is a failure', () {
    _run((h) {
      h.poller.setActive(true);
      h.image();
      h.poller.reportUndecodable();
      expect(h.poller.bytes, isNull);
      expect(h.poller.status, SnapshotStatus.failed);

      h.async.elapse(const Duration(milliseconds: 3999));
      expect(h.requests, hasLength(1));
      h.async.elapse(const Duration(milliseconds: 1));
      expect(h.requests, hasLength(2));

      // Told once only, though it may be reported again: the waits go on.
      h.image(2);
      h.poller.reportUndecodable();
      h.poller.reportUndecodable();
      h.async.elapse(const Duration(seconds: 8));
      expect(h.requests, hasLength(3));

      h.image(3);
      expect(h.poller.status, SnapshotStatus.ready);
      expect(h.poller.bytes, [3]);
    });
  });

  test('an answer after it was disposed of is dropped', () {
    _run((h) {
      h.poller.setActive(true);
      final request = h.requests.single;
      h.poller.dispose();
      expect(request.token.isCancelled, isTrue);

      h.image();
      h.async.elapse(const Duration(minutes: 1));
      expect(h.told, 0);
      expect(h.requests, hasLength(1));
      expect(h.async.pendingTimers, isEmpty);
    });
  });
}
