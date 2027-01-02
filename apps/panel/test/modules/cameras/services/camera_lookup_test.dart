import 'dart:async';

import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_lookup.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('asks again ever more slowly, and stops at an answer', () {
    fakeAsync((async) {
      final asked = <int>[];
      var answered = false;
      final lookup = CameraLookup()
        ..start(() async {
          asked.add(async.elapsed.inSeconds);

          return answered;
        });
      async.elapse(const Duration(seconds: 200));
      expect(asked, [0, 5, 15, 35, 75, 135, 195]);

      answered = true;
      async.elapse(const Duration(minutes: 10));
      expect(asked, hasLength(8));
      expect(async.pendingTimers, isEmpty);
      lookup.cancel();
    });
  });

  test(
    'covering a lookup stops retries and never duplicates an in-flight read',
    () {
      fakeAsync((async) {
        var reads = 0;
        final first = Completer<bool>();
        final lookup = CameraLookup(active: false)
          ..start(() async {
            reads++;
            return reads == 1 ? first.future : false;
          });
        async.elapse(const Duration(minutes: 1));
        expect(reads, 0);
        lookup
          ..active = true
          ..active = false
          ..active = true;
        expect(reads, 1);
        first.complete(false);
        async.flushMicrotasks();
        lookup.active = false;
        expect(async.pendingTimers, isEmpty);
        async.elapse(const Duration(minutes: 1));
        expect(reads, 1);
        lookup
          ..active = true
          ..active = true;
        expect(reads, 2);
        async.elapse(CameraLookup.firstDelay);
        expect(reads, 3);
        lookup.cancel();
        expect(async.pendingTimers, isEmpty);
      });
    },
  );

  test('a new request replaces the one before it', () {
    fakeAsync((async) {
      final first = Completer<bool>();
      var firsts = 0;
      var seconds = 0;
      final lookup = CameraLookup()
        ..start(() {
          firsts++;

          return first.future;
        })
        ..start(() async {
          seconds++;

          return false;
        });

      // The first one fails late: it is not asked again.
      async.elapse(const Duration(seconds: 1));
      first.complete(false);
      async.elapse(const Duration(seconds: 20));
      expect((firsts, seconds), (1, 3));

      lookup.cancel();
      async.elapse(const Duration(minutes: 10));
      expect(seconds, 3);
    });
  });

  test('a failure after it was cancelled starts nothing', () {
    fakeAsync((async) {
      final answer = Completer<bool>();
      CameraLookup()
        ..start(() => answer.future)
        ..cancel();
      answer.complete(false);
      async.flushMicrotasks();
      expect(async.pendingTimers, isEmpty);
    });
  });
}
