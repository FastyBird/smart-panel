import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/features/wall_panel_probe/inventory.dart';
import 'package:fastybird_smart_panel/features/wall_panel_probe/probe.dart';
import 'package:fastybird_smart_panel/main_wall_panel_probe.dart' as diagnostic;
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('com.fastybird.smartpanel/inventory');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;

  tearDown(() {
    messenger.setMockMethodCallHandler(channel, null);
  });

  testWidgets(
    'standalone square display waits for a tap, then allows a fresh check',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(480, 480);
      tester.view.viewPadding = const FakeViewPadding(top: 20, bottom: 28);
      addTearDown(tester.view.reset);
      addTearDown(locator.reset);
      final first = Completer<Object?>();
      final requests = <MethodCall>[];
      messenger.setMockMethodCallHandler(channel, (call) {
        requests.add(call);
        if (requests.length == 1) return first.future;
        return Future.value({'lightLux': 'denied'});
      });

      const home = MethodChannel('com.fastybird.smartpanel/home');
      final homeCalls = <String>[];
      messenger.setMockMethodCallHandler(home, (call) async {
        homeCalls.add(call.method);
        return true;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(home, null));

      diagnostic.main();
      await tester.pumpAndSettle();
      expect(requests, isEmpty);
      await tester.tap(find.text('Show details'));
      await tester.pump();
      expect(requests.single.method, 'capture');
      expect(requests.single.arguments, isNull);
      await tester.tap(find.text('Show details'));
      expect(requests, hasLength(1));
      first.complete({
        'api': 27,
        'lightLux': 42.0,
        'usablePx': [999, 999],
        'token': 'private',
      });
      await tester.pumpAndSettle();
      expect(
        find.textContaining('usablePx = readable [480, 432]'),
        findsOneWidget,
      );
      expect(find.textContaining('lightLux = readable 42.0'), findsOneWidget);
      expect(find.textContaining('private'), findsNothing);
      await tester.tap(find.text('Check again'));
      await tester.pumpAndSettle();
      expect(requests, hasLength(2));
      expect(find.textContaining('lightLux = denied'), findsOneWidget);
      expect(find.textContaining('42.0'), findsNothing);
      expect(find.text('Android Home'), findsNothing);
      expect(homeCalls, isEmpty);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'other platforms never call the Android probe',
    (tester) async {
      var called = false;
      messenger.setMockMethodCallHandler(channel, (_) async {
        called = true;
        return null;
      });
      final report = await WallPanelProbe.capture(tester.view);
      expect(report.os, PanelOs.other);
      expect(called, isFalse);
    },
    variant: const TargetPlatformVariant({
      TargetPlatform.linux,
      TargetPlatform.iOS,
    }),
  );

  testWidgets(
    'absent plugin, platform errors and invalid payloads stay unknown',
    (tester) async {
      for (final handler in <Future<Object?> Function(MethodCall)>[
        (_) async => throw MissingPluginException('private'),
        (_) async =>
            throw PlatformException(code: 'private', message: '10.0.0.5'),
        (_) async => 'private',
      ]) {
        messenger.setMockMethodCallHandler(channel, handler);
        final report = await WallPanelProbe.capture(tester.view);
        expect(report.os, PanelOs.android);
        expect(
          report.readings[InventoryField.lightLux]?.state,
          InventoryState.unknown,
        );
        expect(report.format(), isNot(contains('private')));
        expect(report.format(), isNot(contains('10.0.0.5')));
      }
    },
  );

  testWidgets('a stalled channel is bounded', (tester) async {
    final delayed = Completer<Object?>();
    messenger.setMockMethodCallHandler(channel, (_) => delayed.future);
    final reading = WallPanelProbe.capture(tester.view);
    await tester.pump(const Duration(seconds: 4));
    expect(
      (await reading).readings[InventoryField.api]?.state,
      InventoryState.unknown,
    );
    delayed.complete({'api': 27});
    await tester.pump();
  });
}
