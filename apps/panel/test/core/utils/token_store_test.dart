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
    await store.save('new');

    expect(store.value, 'new');
    expect(stored, 'new');
  });

  test('a reset during the write of a new token wins', () async {
    writeGate = Completer<void>();

    final refresh = store.save('new');
    await pumpEventQueue();
    final clear = store.clear();
    expect(store.value, isNull);
    await pumpEventQueue();
    writeGate!.complete();
    await Future.wait([refresh, clear]);

    expect(store.value, isNull);
    expect(stored, isNull);
  });

  test('a new pairing during the write of a new token wins', () async {
    writeGate = Completer<void>();

    final refresh = store.save('new');
    await pumpEventQueue();
    final clear = store.clear();
    final save = store.save('paired');
    writeGate!.complete();
    await Future.wait([refresh, clear, save]);

    expect(store.value, 'paired');
    expect(stored, 'paired');
  });

  test('a token that can not be written is used, and stored later', () async {
    failWrite = true;
    await store.save('new');
    await store.load();
    expect(store.value, 'new');
    expect(stored, 'old');

    failWrite = false;
    await store.storeUnsaved();
    expect(stored, 'new');
  });

  test('a token that could not be written is not stored after a reset',
      () async {
    failWrite = true;
    await store.save('new');
    failWrite = false;

    await store.clear();
    await store.storeUnsaved();

    expect(stored, isNull);
  });
}
