// Throwaway screenshot harness for the DR-15 PR 2; not committed.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/thermostat.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

final _out = Platform.environment['SHOTS_DIR'] ?? '/tmp/shots';
final _tag = Platform.environment['SHOTS_TAG'] ?? 'after';

Future<void> _loadFonts() async {
  Future<void> load(String family, List<String> files) async {
    final loader = FontLoader(family);
    for (final f in files) {
      final bytes = File(f).readAsBytesSync();
      loader.addFont(Future.value(ByteData.view(bytes.buffer)));
    }
    await loader.load();
  }

  await load('Roboto', [
    'assets/fonts/Roboto-Regular.ttf',
    'assets/fonts/Roboto-Medium.ttf',
    'assets/fonts/Roboto-Bold.ttf',
  ]);
  await load('BarlowSemiCondensed', [
    'assets/fonts/BarlowSemiCondensed-Light.ttf',
    'assets/fonts/BarlowSemiCondensed-Medium.ttf',
  ]);
  await load('DIN1451', ['assets/fonts/DIN-1451.ttf']);
  await load('packages/material_design_icons_flutter/Material Design Icons', [
    '${Platform.environment['HOME']}/.pub-cache/hosted/pub.dev/material_design_icons_flutter-7.0.7296/lib/fonts/materialdesignicons-webfont.ttf',
  ]);
}

const _id = 'controller';

Map<String, dynamic> _comfort({required bool latched}) => {
  'controller': _id,
  'revision': 4,
  'graph_revision': 9,
  'configuration': {
    'heating_range': {'minimum': 5, 'maximum': 30},
    'presets': [
      for (final (preset, heat) in [('comfort', 22), ('eco', 18), ('away', 16)])
        {
          'preset': preset,
          'setpoints': {'heating_setpoint': heat, 'cooling_setpoint': null},
        },
    ],
    'selected_preset': 'eco',
    'user_off': latched,
    'temporary_override': latched
        ? null
        : {
            'id': 'override-id',
            'status': 'active',
            'preset': null,
            'resolved_setpoints': {
              'heating_setpoint': 22.5,
              'cooling_setpoint': null,
            },
            'expires_at': DateTime.now()
                .toUtc()
                .add(const Duration(hours: 2))
                .toIso8601String(),
          },
  },
  'effective': {'source': 'override', 'heating_setpoint': 22.5},
};

Map<String, dynamic> _thermostat(String path, {required bool latched}) {
  final now = DateTime.now().toUtc();
  final mode = latched ? 'off' : 'heat';
  if (path.endsWith('/runtime')) {
    return {
      'configuration_revision': 1,
      'requested_mode': mode,
      'heating_setpoint': 22.5,
      'current_temperature': 21.4,
      'readiness': 'ready',
      'reasons': [],
      'inputs': [
        {
          'binding': 'ambient',
          'role': 'ambient',
          'source_property': 'temperature',
          'source_kind': 'physical',
          'status': 'fresh',
          'quality': 'good',
          'sampled_at': now.toIso8601String(),
          'expires_at': now.add(const Duration(minutes: 5)).toIso8601String(),
          'age_seconds': 4,
          'maximum_age_seconds': 300,
        },
      ],
      'branches': [
        for (final n in [1, 2])
          {
            'claim': 'h$n',
            'physical_identity': 'Radiator $n',
            'role': 'heating',
            'claim_state': 'reserved',
            'activity': n == 1 && !latched ? 'on' : 'off',
            'activity_sampled_at': now.toIso8601String(),
            'activity_expires_at': now
                .add(const Duration(minutes: 5))
                .toIso8601String(),
            'qualification_ready': true,
          },
      ],
    };
  }

  return {
    'revision': 1,
    'locked': false,
    'requested_mode': mode,
    'policy': {'heatingSetpoint': 22.5, 'coolingSetpoint': null},
    'settings': [
      {'setting': 'heating_enabled', 'property': 'enable'},
      {'setting': 'heating_setpoint', 'property': 'target'},
    ],
    'actuators': [
      for (final n in [1, 2])
        {
          'id': 'h$n',
          'role': 'heating',
          'state': 'reserved',
          'physical_identity': 'Radiator $n',
          'protection': null,
        },
    ],
    'sources': [
      {
        'id': 'ambient',
        'role': 'ambient',
        'source_identity': 'ambient-sensor',
        'source_property': 'temperature',
      },
    ],
  };
}

void main() {
  setUpAll(_loadFonts);

  const boards = {
    'XS': (Size(400, 240), Size(356, 240)),
    'Mplus': (Size(640, 400), Size(584, 400)),
    'L': (Size(960, 540), Size(876, 540)),
    'square': (Size(240, 240), Size(240, 240)),
  };

  for (final variant in ['override', 'details', 'latched']) {
    for (final entry in boards.entries) {
      for (final dark in [false, true]) {
        testWidgets('virtual $variant ${entry.key} ${dark ? 'dark' : 'light'}', (
          tester,
        ) async {
          final (canvas, view) = entry.value;
          await locator.reset();
          locator.registerSingleton<ScreenService>(
            ScreenService(
              screenWidth: canvas.width * 2,
              screenHeight: canvas.height * 2,
              pixelRatio: 2,
            ),
          );
          locator.registerSingleton<VisualDensityService>(
            VisualDensityService(pixelRatio: 2),
          );
          locator.registerSingleton<EventBus>(EventBus());
          final latched = variant == 'latched';
          final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
          dio.interceptors.add(
            InterceptorsWrapper(
              onRequest: (options, handler) => handler.resolve(
                Response(
                  requestOptions: options,
                  statusCode: 200,
                  data: {
                    'data': options.path.endsWith('/comfort')
                        ? _comfort(latched: latched)
                        : _thermostat(options.path, latched: latched),
                  },
                ),
              ),
            ),
          );
          locator.registerSingleton<Dio>(dio);
          tester.view.physicalSize = view * 2;
          tester.view.devicePixelRatio = 2;
          addTearDown(tester.view.reset);
          final base = dark
              ? AppTheme.darkThemeFor(AppAccent.blue)
              : AppTheme.lightThemeFor(AppAccent.blue);
          final key = GlobalKey();
          await tester.pumpWidget(
            MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: base.copyWith(
                textTheme: base.textTheme.apply(fontFamily: 'Roboto'),
              ),
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              supportedLocales: AppLocalizations.supportedLocales,
              locale: const Locale('en'),
              home: RepaintBoundary(
                key: key,
                child: VirtualThermostatDeviceDetail(
                  device: ThermostatDeviceView(
                    id: _id,
                    type: 'virtual',
                    name: 'Living room',
                    channels: const [],
                  ),
                ),
              ),
            ),
          );
          for (var i = 0; i < 6; i++) {
            await tester.pump(const Duration(milliseconds: 100));
          }
          if (variant == 'details') {
            final button = find.byKey(const ValueKey('thermostat-details'));
            if (button.evaluate().isEmpty) return;
            await tester.tap(button);
            await tester.pump();
          }
          final exception = tester.takeException();
          if (exception != null) {
            // ignore: avoid_print
            print('EXCEPTION $variant ${entry.key}: $exception');
          }
          await tester.runAsync(() async {
            final boundary =
                key.currentContext!.findRenderObject()!
                    as RenderRepaintBoundary;
            final image = await boundary.toImage(pixelRatio: 2);
            final data = await image.toByteData(
              format: ui.ImageByteFormat.png,
            );
            Directory(_out).createSync(recursive: true);
            File(
              '$_out/$_tag-virtual-$variant-${entry.key}-${dark ? 'dark' : 'light'}.png',
            ).writeAsBytesSync(data!.buffer.asUint8List());
          });
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump(const Duration(seconds: 3));
          await locator.reset();
        });
      }
    }
  }
}
