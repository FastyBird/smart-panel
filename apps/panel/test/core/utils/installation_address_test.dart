import 'dart:io';

import 'package:fastybird_smart_panel/core/utils/application.dart';
import 'package:fastybird_smart_panel/core/utils/secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late Directory directory;
  SecureStorageFallback reopen() =>
      SecureStorageFallback(directory: directory.path);
  const ethernet = 'aa:bb:cc:dd:ee:01';

  setUp(() async => directory = await Directory.systemTemp.createTemp());
  tearDown(() async => directory.delete(recursive: true));

  test('keeps a valid Ethernet address and existing token', () async {
    final storage = reopen();
    await storage.write(key: 'token', value: 'existing');
    expect(
      await AppInfo.installationAddress(
        storage,
        () async => 'AA:BB:CC:DD:EE:01\n',
      ),
      ethernet,
    );
    expect(await reopen().read(key: 'token'), 'existing');
    expect(
      await AppInfo.installationAddress(reopen(), () async => null),
      ethernet,
    );
  });

  test(
    'never adopts a placeholder and keeps one identity across token writes, retries and restart',
    () async {
      final identities = <String>{};
      for (final invalid in [
        null,
        '',
        'malformed',
        '00:00:00:00:00:00',
        'FF:FF:FF:FF:FF:FF',
        '02:00:00:00:00:00',
      ]) {
        final storage = reopen();
        final addresses = await Future.wait(
          List.generate(
            2,
            (_) => AppInfo.installationAddress(storage, () async => invalid),
          ),
        );
        expect(addresses.toSet(), hasLength(1));
        final identity = addresses.first;
        expect(identity, matches(RegExp(r'^[0-9a-f][26ae](:[0-9a-f]{2}){5}$')));
        expect(identity, isNot('02:00:00:00:00:00'));
        expect(identities.add(identity), isTrue);
        await storage.write(key: 'token', value: 'replacement');
        expect(
          await AppInfo.installationAddress(reopen(), () async => ethernet),
          identity,
        );
        await storage.clear();
      }
    },
  );

  test('a failed write cannot leave a usable ephemeral identity', () async {
    final storage = reopen();
    Future<String> read() => AppInfo.installationAddress(
      storage,
      () async => throw const FileSystemException(),
    );
    final blocker = await Directory(
      '${directory.path}/storage.json.tmp',
    ).create();
    await expectLater(read(), throwsA(isA<FileSystemException>()));
    await expectLater(read(), throwsA(isA<FileSystemException>()));
    await blocker.delete();
    final address = await read();
    expect(
      await AppInfo.installationAddress(reopen(), () async => null),
      address,
    );
  });

  test(
    'a pairing reset preserves the installation identity across restart',
    () async {
      final storage = reopen();
      await storage.write(key: 'api_secret', value: 'paired');
      final identity = AppInfo.installationAddress(storage, () async => null);
      await storage.delete(key: 'api_secret', throwOnFailure: true);
      final original = await identity;
      final restarted = reopen();
      expect(await restarted.read(key: 'api_secret'), isNull);
      expect(
        await AppInfo.installationAddress(restarted, () async => ethernet),
        original,
      );
    },
  );

  test('refuses a corrupted stored identity', () async {
    final storage = reopen();
    await storage.write(
      key: 'display_installation_address',
      value: '00:00:00:00:00:00',
    );
    await expectLater(
      AppInfo.installationAddress(storage, () async => null),
      throwsStateError,
    );
  });
}
