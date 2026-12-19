import 'dart:async';

import 'package:fastybird_smart_panel/core/utils/token_store.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late String? stored;
  late Completer<void>? writeGate;
  late bool failWrite;
  late TokenStore store;

  setUp(() async {
    stored = 'old';
    writeGate = null;
    failWrite = false;
    store = TokenStore(
      read: () async => stored,
      write: (token) async {
        await writeGate?.future;
        if (failWrite) {
          throw StateError('storage is full');
        }
        stored = token;
      },
      delete: () async => stored = null,
    );
    await store.load();
  });

  test('replaces the token in memory and in the storage', () async {
    await store.replace('new');

    expect(store.value, 'new');
    expect(stored, 'new');
  });

  test('a reset during the write of a new token wins', () async {
    writeGate = Completer<void>();

    final replace = store.replace('new');
    await pumpEventQueue();
    final clear = store.clear();
    expect(store.value, isNull);
    await pumpEventQueue();
    writeGate!.complete();
    await Future.wait([replace, clear]);

    expect(store.value, isNull);
    expect(stored, isNull);
  });

  test('a new pairing during the write of a new token wins', () async {
    writeGate = Completer<void>();

    final replace = store.replace('new');
    await pumpEventQueue();
    final clear = store.clear();
    final save = store.save('paired');
    writeGate!.complete();
    await Future.wait([replace, clear, save]);

    expect(store.value, 'paired');
    expect(stored, 'paired');
  });

  test('does not store a successor after a reset', () async {
    await store.clear();
    await store.replace('new');

    expect(store.value, isNull);
    expect(stored, isNull);
  });

  test('keeps the token when its successor can not be written', () async {
    failWrite = true;
    await expectLater(store.replace('new'), throwsStateError);
    expect(store.value, 'old');

    failWrite = false;
    await store.replace('new');
    expect(store.value, 'new');
  });
}
