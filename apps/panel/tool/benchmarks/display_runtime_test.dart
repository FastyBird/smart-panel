import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/metrics_service.dart';
import 'package:fastybird_smart_panel/core/services/runtime_benchmark.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/modules/displays/presentation/screen_saver.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/room_domain_card.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/room_overview_model_builder.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// Real engine frames. No fake clock, test binding, idle pumps or device.
void main() {
  test(
    'DRO-1 controlled light card, idle control and saver',
    () async {
      expect(
        runtimeBenchmarkEnabled,
        isTrue,
        reason: 'Pass --dart-define=FB_RUNTIME_CASE=fixture',
      );
      final scratch = await Directory.systemTemp.createTemp('dro1-');
      addTearDown(() => scratch.delete(recursive: true));
      await IOOverrides.runZoned(_run, getSystemTempDirectory: () => scratch);
    },
    timeout: const Timeout(Duration(minutes: 2)),
  );
}

Future<void> _run() async {
  final binding = WidgetsFlutterBinding.ensureInitialized();
  final view = binding.platformDispatcher.views.single;
  final screen = ScreenService(
    screenWidth: view.physicalSize.width,
    screenHeight: view.physicalSize.height,
    pixelRatio: view.devicePixelRatio,
  );
  locator.registerSingleton(screen);
  locator.registerSingleton(
    VisualDensityService(pixelRatio: view.devicePixelRatio),
  );
  addTearDown(screen.dispose);
  addTearDown(() => locator.reset());

  final client = await RawDatagramSocket.bind(InternetAddress.loopbackIPv4, 0);
  addTearDown(client.close);
  final peer = await RawDatagramSocket.bind(InternetAddress.loopbackIPv4, 0);
  addTearDown(peer.close);
  var tx = 0;
  var rx = 0;
  final pending = Stopwatch();
  peer.listen((event) async {
    if (event != RawSocketEvent.read) return;
    final packet = peer.receive();
    if (packet == null || packet.port != client.port) return;
    await Future<void>.delayed(const Duration(milliseconds: 25));
    peer.send(Uint8List(8), client.address, client.port);
  });
  client.listen((event) {
    if (event != RawSocketEvent.read) return;
    final packet = client.receive();
    if (packet == null || packet.port != peer.port) return;
    rx += packet.data.length;
    pending.stop();
    MetricsService.instance.trackIntent(
      'lighting_fixture',
      MetricStatus.success,
      pending.elapsed,
    );
  });

  final light = ValueNotifier(false);
  addTearDown(light.dispose);
  final room = ValueListenableBuilder<bool>(
    valueListenable: light,
    builder: (context, on, _) => Center(
      child: SizedBox(
        width: 240,
        height: 160,
        child: RoomDomainCard(
          card: DomainCardInfo(
            domain: DomainType.lights,
            title: 'Light',
            icon: DomainType.lights.icon,
            primaryValue: on ? '1' : '0',
            subtitle: 'Fixture',
            isActive: on,
            actions: [
              QuickActionInfo(
                type: QuickActionType.lightsOff,
                icon: Icons.lightbulb_outline,
                label: 'Off',
                selected: !on,
              ),
              QuickActionInfo(
                type: QuickActionType.lightsOn,
                icon: Icons.lightbulb,
                label: 'On',
                selected: on,
              ),
            ],
          ),
          onOpen: () {},
          onAction: (action) {
            light.value = action == QuickActionType.lightsOn;
            expect(pending.isRunning, isFalse);
            pending
              ..reset()
              ..start();
            tx += client.send(Uint8List(16), peer.address, peer.port);
          },
        ),
      ),
    ),
  );

  void show(Widget home) => runApp(
    MaterialApp(
      theme: AppTheme.lightThemeFor(AppAccent.blue),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      locale: const Locale('en'),
      home: home,
    ),
  );

  var pointer = 0;
  void tap() {
    final label = find.text(light.value ? 'Off' : 'On').evaluate().single;
    final box = label.findRenderObject()! as RenderBox;
    final position = box.localToGlobal(box.size.center(Offset.zero));
    pointer++;
    binding.handlePointerEvent(
      PointerDownEvent(pointer: pointer, position: position),
    );
    binding.handlePointerEvent(
      PointerUpEvent(pointer: pointer, position: position),
    );
  }

  for (final state in [
    RuntimeCase.coldStart,
    RuntimeCase.steadyRoom,
    RuntimeCase.interaction,
    RuntimeCase.saver,
  ]) {
    final cold = state == RuntimeCase.coldStart;
    final active = state == RuntimeCase.interaction;
    if (state == RuntimeCase.saver) {
      // Keep the 8s trace within a single minute. Minute changes have
      // their own animation and belong in the 120s hardware run.
      final second = DateTime.now().second;
      if (second >= 48) {
        await Future<void>.delayed(Duration(seconds: 61 - second));
      }
      show(const ScreenSaverScreen());
    }
    tx = rx = 0;
    Timer? taps;
    final result = (await RuntimeBenchmark.measure(
      state,
      warmUp: Duration(milliseconds: cold ? 0 : 1500),
      duration: Duration(seconds: cold ? 5 : 8),
      scratch: Directory.systemTemp,
      onStart: () {
        if (cold) show(room);
        if (active) {
          var sent = 0;
          taps = Timer.periodic(const Duration(seconds: 1), (timer) {
            tap();
            if (++sent == 6) timer.cancel();
          });
        }
      },
    ))!;
    taps?.cancel();
    final report = {
      'width': view.physicalSize.width,
      'height': view.physicalSize.height,
      'dpr': view.devicePixelRatio,
      'loopback_tx_bytes': tx,
      'loopback_rx_bytes': rx,
      ...result,
    };
    debugPrintSynchronously('DRO1_FIXTURE ${jsonEncode(report)}');
    expect(result['usable_us'], cold ? isPositive : isNull);
    expect(result['taps'], active ? 6 : 0);
    expect((result['feedback'] as Map)['count'], active ? 6 : 0);
    expect((result['confirmed'] as Map)['count'], active ? 6 : 0);
    expect(result['unconfirmed'], 0);
    expect(tx, active ? 96 : 0);
    expect(rx, active ? 48 : 0);
    if (state != RuntimeCase.saver) {
      expect(
        (result['frames'] as Map)['count'],
        active || cold ? isPositive : isZero,
      );
    }
    expect(result['temp_bytes'], [0, 0]);
  }
  runApp(const SizedBox.shrink());
  await binding.endOfFrame;
}
