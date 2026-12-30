import 'package:dio/dio.dart';
import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/widgets/circular_control_dial.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/native_thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/thermostat.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import '../../../helpers/screen_service.dart';

class _Socket extends SocketService {
  bool connected = true;
  @override
  bool get isConnected => connected;
  final listeners = <void Function(bool)>[];
  @override
  void addConnectionListener(void Function(bool) listener) =>
      listeners.add(listener);
  @override
  void removeConnectionListener(void Function(bool) listener) =>
      listeners.remove(listener);
  void connection(bool connected) {
    this.connected = connected;
    for (final listener in listeners.toList()) {
      listener(connected);
    }
  }
}

Map<String, dynamic> snapshot(
  String id, {
  bool compound = false,
  String mode = 'off',
  String provider = 'zigbee2mqtt',
  double heating = 20.0,
  double cooling = 25.0,
}) => {
  'controller': id,
  'provider': provider,
  'control_strategy': 'native_unit',
  'revision': 7,
  'binding_state': 'bound',
  'requested': {
    'mode': mode,
    'heatingSetpoint': heating,
    'coolingSetpoint': cooling,
  },
  'observed': {
    'available': true,
    'temperature': 19.0,
    'mode': 'off',
    'heatingSetpoint': 18.0,
    'coolingSetpoint': 26.0,
    'activity': null,
    'observedAt': '2026-10-31T10:00:00Z',
    'reasons': [],
  },
  'capabilities': {
    'modes': ['off', 'heat', 'cool', if (compound) 'auto'],
    'heating': {'minimum': 10.0, 'maximum': 30.0, 'step': 0.5},
    'cooling': {'minimum': 10.0, 'maximum': 30.0, 'step': 0.5},
    'supportsCompound': compound,
  },
  'drift': ['heating_setpoint'],
  'latest_request': {
    'id': 'previous',
    'state': 'completed',
    'operations': [
      {'operation': 'mode', 'outcome': 'accepted', 'confirmed': false},
    ],
  },
};

Widget detail(String id) => MaterialApp(
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  supportedLocales: AppLocalizations.supportedLocales,
  home: NativeThermostatDeviceDetail(
    device: ThermostatDeviceView(
      id: id,
      type: 'virtual',
      name: id,
      channels: const [],
    ),
  ),
);

Future<void> settle(WidgetTester tester) async {
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 20));
}

Finder mode(String label) => find.descendant(
  of: find.byKey(const ValueKey('thermostat-modes')),
  matching: find.text(label),
);

/// The status line; an outcome line is rich text with its icon.
Finder status(String text) => find.descendant(
  of: find.byKey(const ValueKey('thermostat-status')),
  matching: find.textContaining(
    RegExp('(^|[^\\w])${RegExp.escape(text)}(\$|[^\\w])'),
    findRichText: true,
  ),
);

Finder details(String text) => find.descendant(
  of: find.byKey(const ValueKey('thermostat-details-panel')),
  matching: find.text(text),
);

final plus = find.descendant(
  of: find.byKey(const ValueKey('thermostat-dial')),
  matching: find.byIcon(MdiIcons.plus),
);

/// Plus, then the dial's 500 ms button debounce.
Future<void> raise(WidgetTester tester) async {
  await tester.tap(plus);
  await tester.pump(const Duration(milliseconds: 600));
  await settle(tester);
}

/// The header line; Details takes the place of the status line.
Finder header(String text) =>
    find.descendant(of: find.byType(PageHeader), matching: find.text(text));

CircularControlDial dialOf(WidgetTester tester) => tester
    .widget<CircularControlDial>(find.byKey(const ValueKey('thermostat-dial')));

/// The dial's own value text: what it shows, sent or not.
Finder dialShows(String text) => find.descendant(
  of: find.byKey(const ValueKey('thermostat-dial')),
  matching: find.textContaining(text, findRichText: true),
);

/// Auto with the given requested range and its own cooling bounds.
Map<String, dynamic> autoRange(
  double heating,
  double cooling, {
  Map<String, dynamic>? coolingBounds,
  String provider = 'zigbee2mqtt',
  List<String>? modes,
}) {
  final data = snapshot(
    'one',
    compound: true,
    mode: 'auto',
    heating: heating,
    cooling: cooling,
    provider: provider,
  );
  final capabilities = data['capabilities'] as Map;
  if (coolingBounds != null) capabilities['cooling'] = coolingBounds;
  if (modes != null) capabilities['modes'] = modes;
  data['drift'] = <String>[];
  return data;
}

const startNote =
    'Set both the heating and the cooling target to start a range.';

const crossedNote =
    'The heating target needs to be below the cooling target. Change it to set a range.';

Future<void> openDetails(WidgetTester tester) async {
  await tester.tap(find.byKey(const ValueKey('thermostat-details')));
  await settle(tester);
}

void main() {
  setUpAll(() {
    registerTestScreenService();
    if (!locator.isRegistered<EventBus>()) {
      locator.registerSingleton<EventBus>(EventBus());
    }
  });

  late Dio dio;
  setUp(() {
    dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
    locator.registerSingleton<Dio>(dio);
  });
  tearDown(() async {
    dio.close(force: true);
    if (locator.isRegistered<SocketService>()) {
      await locator.unregister<SocketService>();
    }
    await locator.unregister<Dio>();
  });

  Future<void> size(WidgetTester tester) async {
    tester.view.physicalSize = const Size(800, 1280);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
  }

  void serve(Map<String, dynamic> Function(RequestOptions) data) =>
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) => handler.resolve(
            Response(
              requestOptions: options,
              statusCode: 200,
              data: {'data': data(options)},
            ),
          ),
        ),
      );

  testWidgets(
    'a pending command completes behind the lock, polling resumes once',
    (tester) async {
      await size(tester);
      var reads = 0;
      var writes = 0;
      var heat = false;
      late VoidCallback reply;
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            void answer() => handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {'data': snapshot('one', mode: heat ? 'heat' : 'off')},
              ),
            );
            if (options.method == 'POST') {
              writes++;
              reply = () {
                heat = true;
                answer();
              };
            } else {
              reads++;
              answer();
            }
          },
        ),
      );
      final app = detail('one');
      Future<void> show(bool enabled) async {
        await tester.pumpWidget(TickerMode(enabled: enabled, child: app));
        await settle(tester);
      }

      await show(true);
      expect(reads, 1);
      await tester.tap(mode('Heat'));
      await settle(tester);
      expect(writes, 1);
      await show(false);
      reply();
      await settle(tester);
      // The command still gets its confirmation read.
      expect(reads, 2);
      for (var cycle = 0; cycle < 3; cycle++) {
        final before = reads;
        await tester.pump(const Duration(minutes: 1));
        expect(reads, before);
        await show(true);
        expect(status('Heat'), findsOneWidget);
        expect(reads, before + 1);
        await tester.pump(const Duration(seconds: 5));
        await settle(tester);
        expect(reads, before + 2);
        await show(false);
      }
      expect(writes, 1);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'explicit Z2M commands carry UUID and CAS; acceptance never fabricates activity',
    (tester) async {
      await size(tester);
      final writes = <RequestOptions>[];
      serve((options) {
        if (options.method == 'POST') writes.add(options);
        return snapshot('one', mode: writes.isEmpty ? 'off' : 'heat');
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      expect(status('Off'), findsOneWidget);
      expect(find.byType(HeaderBackButton), findsOneWidget);
      // Drift has no author: it may be the unit's own buttons.
      expect(find.text('Changed outside the panel'), findsOneWidget);
      expect(writes, isEmpty);
      // Plain modes only: no compound support, no Auto.
      expect(mode('Auto'), findsNothing);

      await tester.tap(mode('Heat'));
      await settle(tester);
      expect(writes, hasLength(1));
      expect(
        writes.single.path,
        '/plugins/devices-virtual/producers/thermostats/native/one/requests',
      );
      final body = Map<String, dynamic>.from(writes.single.data as Map);
      expect(body.keys.toSet(), {'request_id', 'expected_revision', 'mode'});
      expect(body['expected_revision'], 7);
      expect(body['mode'], 'heat');
      expect(
        body['request_id'],
        matches(
          RegExp(
            r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
          ),
        ),
      );

      // The accepted request is not activity: the thermostat reported none.
      expect(status('Heat'), findsOneWidget);
      await openDetails(tester);
      expect(details('Doing'), findsOneWidget);
      expect(details('No data'), findsOneWidget);
      expect(details('Accepted'), findsOneWidget);

      // The dial steps the requested target, never a typed value.
      await raise(tester);
      expect(writes, hasLength(2));
      final target = writes.last.data as Map;
      expect(target.keys.toSet(), {
        'request_id',
        'expected_revision',
        'heating_setpoint',
      });
      expect(target['heating_setpoint'], 20.5);
      expect(target['request_id'], isNot(body['request_id']));
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'preserves an advertised Fahrenheit quantum when incrementing its Celsius target',
    (tester) async {
      await size(tester);
      final writes = <Map>[];
      serve((options) {
        if (options.method == 'POST') writes.add(options.data as Map);
        final data = snapshot('one', compound: true, mode: 'heat');
        final prior = data['capabilities'] as Map;
        data['capabilities'] = <String, dynamic>{
          ...prior,
          'modes': ['off', 'heat'],
          'cooling': null,
          'heating': <String, dynamic>{
            ...prior['heating'] as Map,
            'step': 1 / 18,
          },
        };
        return data;
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      await raise(tester);
      expect(writes, hasLength(1));
      // 20°C is 68°F; one physical step must remain 68.1°F without decimal truncation.
      expect(
        (writes.single['heating_setpoint'] as num) * 9 / 5 + 32,
        closeTo(68.1, 1e-9),
      );
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'Auto sends one combined ordered range from the requested targets',
    (tester) async {
      await size(tester);
      final writes = <Map>[];
      serve((options) {
        if (options.method == 'POST') writes.add(options.data as Map);
        return snapshot('one', compound: true);
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      await tester.tap(mode('Auto'));
      await settle(tester);
      expect(writes, hasLength(1));
      expect(writes.single, containsPair('mode', 'auto'));
      expect(writes.single, containsPair('heating_setpoint', 20.0));
      expect(writes.single, containsPair('cooling_setpoint', 25.0));
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets('Auto is hidden without an ordered requested range', (
    tester,
  ) async {
    await size(tester);
    serve((_) => snapshot('one', compound: true, heating: 24, cooling: 22));
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(mode('Heat'), findsOneWidget);
    expect(mode('Auto'), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets(
    'auto-only HA target controls send a complete range with the other requested target',
    (tester) async {
      await size(tester);
      final writes = <Map>[];
      serve((options) {
        if (options.method == 'POST') writes.add(options.data as Map);
        final data = snapshot(
          'one',
          compound: true,
          provider: 'home-assistant',
        );
        (data['capabilities'] as Map)['modes'] = ['off', 'auto'];
        return data;
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      await raise(tester);
      expect(writes, hasLength(1));
      expect(writes.single, containsPair('mode', 'auto'));
      expect(writes.single, containsPair('heating_setpoint', 20.5));
      expect(writes.single, containsPair('cooling_setpoint', 25.0));
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets('HA heat target adds the heat mode', (tester) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      return snapshot('one', mode: 'heat', provider: 'home-assistant');
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    await raise(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('mode', 'heat'));
    expect(writes.single, containsPair('heating_setpoint', 20.5));
    expect(writes.single.containsKey('cooling_setpoint'), isFalse);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets(
    'provider-unavailable observations stay unavailable despite a fresh successful HTTP response',
    (tester) async {
      await size(tester);
      serve((_) {
        final data = snapshot('one');
        (data['observed'] as Map).addAll(<String, Object?>{
          'available': false,
          'temperature': 19.0,
          'activity': 'heating',
          'reasons': ['provider_offline'],
        });
        return data;
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      await openDetails(tester);
      expect(details('Heating'), findsNothing);
      expect(find.textContaining('19.0'), findsNothing);
      // Doing, room, reported mode, both reported targets and last report.
      expect(details('No data'), findsNWidgets(6));
      await tester.scrollUntilVisible(
        details('The thermostat is offline'),
        100,
        scrollable: find.descendant(
          of: find.byKey(const ValueKey('thermostat-details-panel')),
          matching: find.byType(Scrollable),
        ),
      );
      expect(details('Linked'), findsOneWidget);
      expect(details('The thermostat is offline'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets('a refusal reads as refused with a note', (tester) async {
    await size(tester);
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (options.method == 'POST') {
            handler.reject(
              DioException(
                requestOptions: options,
                type: DioExceptionType.badResponse,
                response: Response(requestOptions: options, statusCode: 409),
              ),
            );
            return;
          }
          handler.resolve(
            Response(
              requestOptions: options,
              statusCode: 200,
              data: {'data': snapshot('one')},
            ),
          );
        },
      ),
    );
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    await tester.tap(mode('Heat'));
    await settle(tester);
    expect(status('Refused'), findsOneWidget);
    expect(find.text('The thermostat refused the change.'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  Future<void> square(WidgetTester tester) async {
    // One design px is one logical px at DPR 2. The default service is
    // disposed with its registration, so its binding observer goes too.
    await locator.unregister<ScreenService>(
      disposingFunction: (screen) => screen.dispose(),
    );
    locator.registerSingleton<ScreenService>(
      ScreenService(screenWidth: 480, screenHeight: 480, pixelRatio: 2),
      dispose: (screen) => screen.dispose(),
    );
    addTearDown(() async {
      await locator.unregister<ScreenService>();
      registerTestScreenService();
    });
    tester.view.physicalSize = const Size(480, 480);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
  }

  testWidgets('shows the layout in skeleton blocks until the first read', (
    tester,
  ) async {
    await size(tester);
    final held = <void Function()>[];
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) => held.add(
          () => handler.resolve(
            Response(
              requestOptions: options,
              statusCode: 200,
              data: {'data': snapshot('one')},
            ),
          ),
        ),
      ),
    );
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(find.byKey(const ValueKey('thermostat-loading')), findsOneWidget);
    expect(find.byKey(const ValueKey('thermostat-dial')), findsNothing);
    held.first();
    await settle(tester);
    expect(find.byKey(const ValueKey('thermostat-loading')), findsNothing);
    expect(find.byKey(const ValueKey('thermostat-dial')), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a fenced write leaves no preview behind', (tester) async {
    await size(tester);
    final socket = _Socket();
    locator.registerSingleton<SocketService>(socket);
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          // The write never answers.
          if (options.method == 'POST') return;
          handler.resolve(
            Response(
              requestOptions: options,
              statusCode: 200,
              data: {'data': snapshot('one', mode: 'heat')},
            ),
          );
        },
      ),
    );
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    await raise(tester);
    expect(dialOf(tester).value, 20.5);
    socket.connection(false);
    await tester.pump();
    socket.connection(true);
    await settle(tester);
    expect(dialOf(tester).value, 20.0);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('an Auto edit onto the other target is not sent', (tester) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      return autoRange(20, 20.5);
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // Heating onto cooling would need a cooling target nobody set.
    await raise(tester);
    expect(writes, isEmpty);
    expect(dialOf(tester).value, 20.0);
    expect(dialOf(tester).secondValue, 20.5);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('an edit that cannot be sent puts the dial back', (tester) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      // Cooling ends at 21: heat at 21 leaves it nowhere to go.
      return autoRange(
        20.5,
        21,
        coolingBounds: {'minimum': 10.0, 'maximum': 21.0, 'step': 0.5},
      );
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(dialShows('20.5–21'), findsOneWidget);
    await raise(tester);
    expect(writes, isEmpty);
    expect(dialShows('20.5–21'), findsOneWidget);
    expect(dialShows('21–21'), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('each Auto thumb is sent on its own branch grid', (tester) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      return autoRange(
        20,
        25,
        coolingBounds: {'minimum': 10.0, 'maximum': 30.0, 'step': 1.0},
      );
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // Each thumb steps on its own grid.
    expect(dialOf(tester).step, 0.5);
    expect(dialOf(tester).secondStep, 1.0);
    // A drag between two cooling steps is put on the cooling grid.
    dialOf(tester).onSecondChanged!(25.5);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 20.0));
    expect(writes.single, containsPair('cooling_setpoint', 26.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('each Auto thumb steps from its own branch minimum', (
    tester,
  ) async {
    await size(tester);
    serve(
      (_) => autoRange(
        20,
        25.5,
        coolingBounds: {'minimum': 10.5, 'maximum': 30.5, 'step': 1.0},
      ),
    );
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // One arc from 10, but cooling's grid is 10.5, 11.5, …
    expect(dialOf(tester).minValue, 10.0);
    expect(dialOf(tester).stepOrigin, 10.0);
    expect(dialOf(tester).secondStepOrigin, 10.5);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('each Auto thumb keeps to its own branch bounds', (tester) async {
    await size(tester);
    serve((_) {
      final data = autoRange(
        20,
        25,
        coolingBounds: {'minimum': 15.0, 'maximum': 30.0, 'step': 0.5},
      );
      (data['capabilities'] as Map)['heating'] = {
        'minimum': 10.0,
        'maximum': 25.0,
        'step': 0.5,
      };
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(dialOf(tester).minValue, 10.0);
    expect(dialOf(tester).maxValue, 30.0);
    expect(dialOf(tester).thumbMinValue, 10.0);
    expect(dialOf(tester).thumbMaxValue, 25.0);
    expect(dialOf(tester).secondMinValue, 15.0);
    expect(dialOf(tester).secondMaxValue, 30.0);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('the dial stays off without complete branch bounds', (
    tester,
  ) async {
    await size(tester);
    serve((_) {
      final data = snapshot('one', mode: 'heat');
      data['drift'] = <String>[];
      // No step: no request could be sent.
      (data['capabilities'] as Map)['heating'] = {
        'minimum': 10.0,
        'maximum': 30.0,
      };
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(dialOf(tester).enabled, isFalse);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('the top of a decimal grid is sent as the maximum', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      final data = snapshot('one', mode: 'heat', heating: 30.1);
      data['drift'] = <String>[];
      // 16 + 142 × 0.1 is a hair over 30.2 in binary.
      (data['capabilities'] as Map)['heating'] = {
        'minimum': 16.0,
        'maximum': 30.2,
        'step': 0.1,
      };
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    dialOf(tester).onChanged!(30.2);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 30.2));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a refused edit puts the dial back on the requested target', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (options.method == 'POST') {
            writes.add(options.data as Map);
            handler.reject(
              DioException(
                requestOptions: options,
                type: DioExceptionType.badResponse,
                response: Response(requestOptions: options, statusCode: 409),
              ),
            );
            return;
          }
          final data = snapshot('one', mode: 'heat');
          data['drift'] = <String>[];
          handler.resolve(
            Response(
              requestOptions: options,
              statusCode: 200,
              data: {'data': data},
            ),
          );
        },
      ),
    );
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // The refusal and the read after it land before the next frame, so the
    // requested target never changes between two builds.
    await raise(tester);
    expect(writes.single, containsPair('heating_setpoint', 20.5));
    expect(dialShows('20.5'), findsNothing);
    expect(dialShows('20'), findsOneWidget);

    // The next plus starts from the requested 20, not the refused 20.5.
    await raise(tester);
    expect(writes, hasLength(2));
    expect(writes.last, containsPair('heating_setpoint', 20.5));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('plus from an off-grid requested target lands on the grid', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      // Set to 20.3 outside the panel, off the half-degree grid.
      final data = snapshot('one', mode: 'heat', heating: 20.3);
      data['drift'] = <String>[];
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    await raise(tester);
    // The next grid point, not 20.8 snapped on to 21.
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 20.5));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('each thumb tops out at the last point of its own grid', (
    tester,
  ) async {
    await size(tester);
    serve((_) {
      final data = autoRange(
        20,
        25,
        coolingBounds: {'minimum': 10.0, 'maximum': 30.4, 'step': 1.0},
      );
      (data['capabilities'] as Map)['heating'] = {
        'minimum': 10.0,
        'maximum': 25.3,
        'step': 1.0,
      };
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // 25.3 and 30.4 are off the whole-degree grids: a thumb would show them
    // and send 25 and 30.
    expect(dialOf(tester).thumbMaxValue, 25.0);
    expect(dialOf(tester).secondMaxValue, 30.0);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a missing Auto target is set on the dial first', (tester) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      final data = autoRange(20, 25, modes: ['off', 'auto']);
      // Auto merged over an earlier heating setpoint: no cooling target,
      // and the unit reports none either.
      data['requested'] = {'mode': 'auto', 'heatingSetpoint': 20.0};
      (data['observed'] as Map).remove('coolingSetpoint');
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // The dial sets cooling, starting one step past heating.
    expect(dialOf(tester).enabled, isTrue);
    expect(dialOf(tester).value, 20.5);
    await raise(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('mode', 'auto'));
    expect(writes.single, containsPair('heating_setpoint', 20.0));
    expect(writes.single, containsPair('cooling_setpoint', 21.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('an off-grid reported target is set on the dial, never moved', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      final data = autoRange(20, 25, modes: ['off', 'auto']);
      // No requested cooling target; the unit reports 25.3 on a 0.5 grid.
      data['requested'] = {'mode': 'auto', 'heatingSetpoint': 20.0};
      (data['observed'] as Map)['coolingSetpoint'] = 25.3;
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // The dial shows cooling on the grid, so what is sent is what it shows.
    expect(dialOf(tester).value, 25.5);
    await raise(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 20.0));
    expect(writes.single, containsPair('cooling_setpoint', 26.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('with no Auto target both thumbs show where they start', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      final data = autoRange(20, 25, modes: ['off', 'auto']);
      data['requested'] = {'mode': 'auto'};
      (data['observed'] as Map)
        ..remove('heatingSetpoint')
        ..remove('coolingSetpoint');
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // Heating at the room temperature, cooling one step above it: both are
    // on the dial before anything is sent.
    expect(dialOf(tester).enabled, isTrue);
    expect(dialOf(tester).value, 19.0);
    expect(dialOf(tester).secondValue, 19.5);
    expect(find.text(startNote), findsOneWidget);
    // One target set is held, not sent with a heating target nobody chose.
    dialOf(tester).onSecondChanged!(23.0);
    await settle(tester);
    expect(writes, isEmpty);
    expect(dialOf(tester).secondValue, 23.0);
    // Both set: the range goes out with the two chosen targets.
    dialOf(tester).onChanged!(18.0);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('mode', 'auto'));
    expect(writes.single, containsPair('heating_setpoint', 18.0));
    expect(writes.single, containsPair('cooling_setpoint', 23.0));
    await tester.pumpWidget(const SizedBox());
  });

  Map<String, dynamic> emptyAuto({String mode = 'auto', double room = 19}) {
    final data = autoRange(20, 25, modes: ['off', 'heat', 'auto']);
    data['requested'] = {'mode': mode};
    (data['observed'] as Map)
      ..remove('heatingSetpoint')
      ..remove('coolingSetpoint')
      ..['temperature'] = room;
    return data;
  }

  /// Plus in Heat just before a poll whose answer is [polled]; the
  /// button debounce runs out after the poll is in.
  Future<List<Map>> raiseAcrossPoll(
    WidgetTester tester,
    Map<String, dynamic> Function() polled, {
    Map<String, dynamic>? initial,
  }) async {
    await size(tester);
    final writes = <Map>[];
    var state = initial ?? snapshot('one', mode: 'heat');
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      return state;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    await tester.pump(const Duration(milliseconds: 4700));
    await tester.tap(plus);
    await tester.pump(const Duration(milliseconds: 100));
    state = polled();
    await tester.pump(const Duration(milliseconds: 300));
    await settle(tester);
    await tester.pump(const Duration(milliseconds: 600));
    await settle(tester);
    return writes;
  }

  testWidgets('a waiting edit is dropped when the request changes elsewhere', (
    tester,
  ) async {
    // Another revision with only the cooling target changed: the heating
    // target shown stays, but the edit was made against the old request.
    final writes = await raiseAcrossPoll(
      tester,
      () => snapshot('one', mode: 'heat', cooling: 26)..['revision'] = 8,
    );
    expect(writes, isEmpty);
    expect(dialOf(tester).value, 20.0);
    await tester.pumpWidget(const SizedBox());
  });

  /// Auto with a requested heating target only: the unit's reported
  /// cooling target is the other end of the range.
  Map<String, dynamic> reportedCooling(double cooling) {
    final data = autoRange(20, 25);
    data['requested'] = {'mode': 'auto', 'heatingSetpoint': 20.0};
    (data['observed'] as Map)['coolingSetpoint'] = cooling;
    return data;
  }

  testWidgets(
    'a waiting edit is dropped when the reported other target moves',
    (tester) async {
      final writes = await raiseAcrossPoll(
        tester,
        () => reportedCooling(27),
        initial: reportedCooling(26),
      );
      // Sent now it would carry 27, a cooling target the dial never showed.
      expect(writes, isEmpty);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets('a waiting range edit is sent over an unchanged report', (
    tester,
  ) async {
    final writes = await raiseAcrossPoll(
      tester,
      () => reportedCooling(26),
      initial: reportedCooling(26),
    );
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('cooling_setpoint', 26.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a waiting edit is sent over a poll with the same request', (
    tester,
  ) async {
    final writes = await raiseAcrossPoll(
      tester,
      () => snapshot('one', mode: 'heat'),
    );
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 20.5));
    expect(writes.single, containsPair('expected_revision', 7));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('an Auto unit without range writes sets each target alone', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      final data = snapshot('one', mode: 'auto');
      (data['capabilities'] as Map)['modes'] = ['off', 'heat', 'cool', 'auto'];
      data['drift'] = <String>[];
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(dialOf(tester).onSecondChanged, isNotNull);
    dialOf(tester).onSecondChanged!(26.0);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('cooling_setpoint', 26.0));
    expect(writes.single.containsKey('heating_setpoint'), isFalse);
    // Onto the other target: refused, never sent as a crossed pair.
    dialOf(tester).onChanged!(25.0);
    await settle(tester);
    dialOf(tester).onSecondChanged!(20.0);
    await settle(tester);
    expect(writes, hasLength(1));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('an Auto-only unit that is off shows both targets', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      final data = autoRange(
        20,
        25,
        provider: 'home-assistant',
        modes: ['off', 'auto'],
      );
      (data['requested'] as Map)['mode'] = 'off';
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(dialOf(tester).value, 20.0);
    expect(dialOf(tester).secondValue, 25.0);
    expect(dialOf(tester).onSecondChanged, isNotNull);
    dialOf(tester).onSecondChanged!(26.0);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 20.0));
    expect(writes.single, containsPair('cooling_setpoint', 26.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('an Auto unit without range writes can set a missing target', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      final data = snapshot('one', mode: 'auto');
      (data['capabilities'] as Map)['modes'] = ['off', 'heat', 'cool', 'auto'];
      data['requested'] = {'mode': 'auto', 'heatingSetpoint': 20.0};
      (data['observed'] as Map).remove('coolingSetpoint');
      data['drift'] = <String>[];
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // The missing cooling target starts one step above heating; nothing is
    // sent for it until it is set.
    expect(dialOf(tester).value, 20.0);
    expect(dialOf(tester).secondValue, 20.5);
    expect(writes, isEmpty);
    dialOf(tester).onSecondChanged!(24.0);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('cooling_setpoint', 24.0));
    expect(writes.single.containsKey('heating_setpoint'), isFalse);
    // With no cooling target held, heating is sent on its own too.
    dialOf(tester).onChanged!(19.0);
    await settle(tester);
    expect(writes, hasLength(2));
    expect(writes.last, containsPair('heating_setpoint', 19.0));
    expect(writes.last.containsKey('cooling_setpoint'), isFalse);
    await tester.pumpWidget(const SizedBox());
  });

  /// Auto with crossed requested targets on a unit without range writes.
  Map<String, dynamic> crossedSingle({double heatingMinimum = 10}) {
    final data = snapshot('one', mode: 'auto', heating: 24, cooling: 20);
    final capabilities = data['capabilities'] as Map;
    capabilities['modes'] = ['off', 'heat', 'cool', 'auto'];
    capabilities['heating'] = {
      'minimum': heatingMinimum,
      'maximum': 30.0,
      'step': 0.5,
    };
    data['drift'] = <String>[];
    return data;
  }

  testWidgets('crossed targets without range writes are put right alone', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      return crossedSingle();
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(find.text(crossedNote), findsOneWidget);
    expect(dialOf(tester).onSecondChanged, isNull);
    expect(dialOf(tester).value, 24.0);
    // Still crossed: refused, never sent.
    dialOf(tester).onChanged!(23.0);
    await settle(tester);
    expect(writes, isEmpty);
    // Below cooling: heating is sent on its own.
    dialOf(tester).onChanged!(19.5);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 19.5));
    expect(writes.single.containsKey('cooling_setpoint'), isFalse);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('crossed targets without range writes go on cooling when only '
      'it can put them right', (tester) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      return crossedSingle(heatingMinimum: 21);
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // No heating step fits below cooling 20: the dial sets cooling.
    expect(dialOf(tester).value, 20.0);
    dialOf(tester).onChanged!(22.0);
    await settle(tester);
    expect(writes, isEmpty);
    dialOf(tester).onChanged!(24.5);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('cooling_setpoint', 24.5));
    expect(writes.single.containsKey('heating_setpoint'), isFalse);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a held start target is dropped when the mode changes', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    var state = emptyAuto();
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      return state;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    dialOf(tester).onChanged!(18.0);
    await settle(tester);
    expect(writes, isEmpty);
    expect(dialOf(tester).value, 18.0);
    // Heat, set elsewhere, then back to an empty Auto range.
    state = emptyAuto(mode: 'heat')..['revision'] = 8;
    await tester.pump(const Duration(seconds: 5));
    await settle(tester);
    state = emptyAuto()..['revision'] = 9;
    await tester.pump(const Duration(seconds: 5));
    await settle(tester);
    expect(find.text(startNote), findsOneWidget);
    expect(dialOf(tester).value, 19.0);
    // The old heating choice is gone: one cooling target is held, not sent
    // with it.
    dialOf(tester).onSecondChanged!(23.0);
    await settle(tester);
    expect(writes, isEmpty);
    dialOf(tester).onChanged!(17.0);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 17.0));
    expect(writes.single, containsPair('cooling_setpoint', 23.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a held start target is dropped when the limits change', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    var state = emptyAuto();
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      return state;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    dialOf(tester).onChanged!(18.0);
    await settle(tester);
    state = emptyAuto();
    (state['capabilities'] as Map)['heating'] = {
      'minimum': 16.0,
      'maximum': 30.0,
      'step': 1.0,
    };
    await tester.pump(const Duration(seconds: 5));
    await settle(tester);
    dialOf(tester).onSecondChanged!(23.0);
    await settle(tester);
    expect(writes, isEmpty);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets(
    'a held start target is dropped when a reported one comes and goes',
    (tester) async {
      await size(tester);
      final writes = <Map>[];
      var state = emptyAuto();
      serve((options) {
        if (options.method == 'POST') writes.add(options.data as Map);
        return state;
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      dialOf(tester).onChanged!(18.0);
      await settle(tester);
      // The unit reports a heating target, then drops it again.
      state = emptyAuto();
      (state['observed'] as Map)['heatingSetpoint'] = 20.0;
      await tester.pump(const Duration(seconds: 5));
      await settle(tester);
      state = emptyAuto();
      await tester.pump(const Duration(seconds: 5));
      await settle(tester);
      expect(find.text(startNote), findsOneWidget);
      expect(dialOf(tester).value, 19.0);
      dialOf(tester).onSecondChanged!(23.0);
      await settle(tester);
      expect(writes, isEmpty);
      await tester.pumpWidget(const SizedBox());
    },
  );

  /// An empty Auto range whose reads can fail ([failing]) or never answer
  /// ([hanging]); writes are recorded.
  ({List<Map> writes, void Function(String) set}) unreliable() {
    final writes = <Map>[];
    var how = 'ok';
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (options.method == 'POST') writes.add(options.data as Map);
          if (options.method == 'GET' && how == 'failing') {
            handler.reject(
              DioException(
                requestOptions: options,
                type: DioExceptionType.connectionError,
              ),
            );
            return;
          }
          if (options.method == 'GET' && how == 'hanging') return;
          handler.resolve(
            Response(
              requestOptions: options,
              statusCode: 200,
              data: {'data': emptyAuto()},
            ),
          );
        },
      ),
    );
    return (writes: writes, set: (value) => how = value);
  }

  /// Reads answer again: pumps until a read is in, past the deadline of
  /// one left hanging, and the dial takes edits.
  Future<void> recover(WidgetTester tester, void Function(String) set) async {
    set('ok');
    for (var i = 0; i < 30 && !dialOf(tester).enabled; i++) {
      await tester.pump(const Duration(seconds: 1));
      await settle(tester);
    }
    expect(dialOf(tester).enabled, isTrue);
  }

  /// The range started again from scratch: one cooling edit is held, and
  /// the heating edit sends both chosen targets, not the old choice.
  Future<void> startsAgain(WidgetTester tester, List<Map> writes) async {
    expect(find.text(startNote), findsOneWidget);
    expect(dialOf(tester).value, 19.0);
    dialOf(tester).onSecondChanged!(23.0);
    await settle(tester);
    expect(writes, isEmpty);
    dialOf(tester).onChanged!(17.0);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 17.0));
    expect(writes.single, containsPair('cooling_setpoint', 23.0));
  }

  testWidgets('a held start target is dropped when a read fails', (
    tester,
  ) async {
    await size(tester);
    final server = unreliable();
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    dialOf(tester).onChanged!(18.0);
    await settle(tester);
    expect(dialOf(tester).value, 18.0);
    server.set('failing');
    await tester.pump(const Duration(seconds: 5));
    await settle(tester);
    // The same state read again: the choice made before the gap is gone.
    await recover(tester, server.set);
    await startsAgain(tester, server.writes);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a held start target is dropped when the data goes stale', (
    tester,
  ) async {
    await size(tester);
    final server = unreliable();
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    dialOf(tester).onChanged!(18.0);
    await settle(tester);
    server.set('hanging');
    await tester.pump(const Duration(seconds: 15));
    await settle(tester);
    expect(dialOf(tester).enabled, isFalse);
    await recover(tester, server.set);
    await startsAgain(tester, server.writes);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a held start target stays over a new room temperature', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    var state = emptyAuto();
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      return state;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    dialOf(tester).onChanged!(18.0);
    await settle(tester);
    state = emptyAuto(room: 20.5);
    await tester.pump(const Duration(seconds: 5));
    await settle(tester);
    expect(dialOf(tester).value, 18.0);
    dialOf(tester).onSecondChanged!(23.0);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 18.0));
    expect(writes.single, containsPair('cooling_setpoint', 23.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets(
    'an empty Auto range in a warm room starts under the cooling top',
    (tester) async {
      await size(tester);
      final writes = <Map>[];
      serve((options) {
        if (options.method == 'POST') writes.add(options.data as Map);
        final data = autoRange(
          20,
          25,
          modes: ['off', 'auto'],
          coolingBounds: {'minimum': 10.0, 'maximum': 25.0, 'step': 0.5},
        );
        data['requested'] = {'mode': 'auto'};
        (data['observed'] as Map)
          ..remove('heatingSetpoint')
          ..remove('coolingSetpoint')
          ..['temperature'] = 29.5;
        return data;
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      // 29.5 leaves no cooling step above it: heating starts one step under
      // the cooling top.
      expect(dialOf(tester).value, 24.5);
      expect(dialOf(tester).secondValue, 25.0);
      dialOf(tester).onChanged!(24.0);
      await settle(tester);
      expect(writes, isEmpty);
      dialOf(tester).onSecondChanged!(25.0);
      await settle(tester);
      expect(writes, hasLength(1));
      expect(writes.single, containsPair('heating_setpoint', 24.0));
      expect(writes.single, containsPair('cooling_setpoint', 25.0));
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets('an off-grid requested range target is set again on the dial', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      // An Auto-only unit that is off, with a requested cooling target of
      // 25.3 on a 0.5 grid: no range with it can be sent.
      final data = autoRange(
        20,
        25.3,
        provider: 'home-assistant',
        modes: ['off', 'auto'],
      );
      (data['requested'] as Map)['mode'] = 'off';
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // The dial shows cooling on the grid, so the user sets it again.
    expect(dialOf(tester).value, 25.5);
    await raise(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('mode', 'auto'));
    expect(writes.single, containsPair('heating_setpoint', 20.0));
    expect(writes.single, containsPair('cooling_setpoint', 26.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('an ordered Auto range with an off-grid target shows that one', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      // Ordered, but cooling 25.3 is off the 0.5 grid.
      return autoRange(20, 25.3);
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // One thumb, on cooling, on the grid: no heating edit is refused unseen.
    expect(dialOf(tester).secondValue, isNull);
    expect(dialOf(tester).value, 25.5);
    await raise(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 20.0));
    expect(writes.single, containsPair('cooling_setpoint', 26.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a range started from an off-grid target shows what it sends', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      final data = autoRange(20, 25, modes: ['off', 'auto']);
      // No heating target anywhere, and cooling 25.3 is off the grid.
      data['requested'] = {'mode': 'auto', 'coolingSetpoint': 25.3};
      (data['observed'] as Map)
        ..remove('heatingSetpoint')
        ..remove('coolingSetpoint');
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(dialOf(tester).value, 19.0);
    expect(dialOf(tester).secondValue, 25.5);
    dialOf(tester).onChanged!(20.0);
    await settle(tester);
    expect(writes, isEmpty);
    dialOf(tester).onSecondChanged!(25.5);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 20.0));
    expect(writes.single, containsPair('cooling_setpoint', 25.5));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a Heat unit with no target starts at the room temperature', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      final data = snapshot('one', compound: true, mode: 'heat');
      data['requested'] = {'mode': 'heat'};
      (data['observed'] as Map)
        ..remove('heatingSetpoint')
        ..remove('coolingSetpoint');
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(dialOf(tester).enabled, isTrue);
    expect(dialOf(tester).value, 19.0);
    await raise(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('heating_setpoint', 19.5));
    expect(writes.single.containsKey('cooling_setpoint'), isFalse);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets(
    'a Cool unit with no requested target starts at the reported one',
    (tester) async {
      await size(tester);
      final writes = <Map>[];
      serve((options) {
        if (options.method == 'POST') writes.add(options.data as Map);
        final data = snapshot('one', compound: true, mode: 'cool');
        data['requested'] = {'mode': 'cool'};
        return data;
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      // The unit reports a cooling target of 26.
      expect(dialOf(tester).value, 26.0);
      await raise(tester);
      expect(writes, hasLength(1));
      expect(writes.single, containsPair('cooling_setpoint', 26.5));
      expect(writes.single.containsKey('heating_setpoint'), isFalse);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'a missing requested Auto target takes the one the unit reports',
    (tester) async {
      await size(tester);
      final writes = <Map>[];
      serve((options) {
        if (options.method == 'POST') writes.add(options.data as Map);
        final data = autoRange(20, 25, modes: ['off', 'auto']);
        // An Auto-only unit with no requested cooling target; it reports 26.
        data['requested'] = {'mode': 'auto', 'heatingSetpoint': 20.0};
        return data;
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      expect(dialOf(tester).enabled, isTrue);
      await raise(tester);
      expect(writes, hasLength(1));
      expect(writes.single, containsPair('mode', 'auto'));
      expect(writes.single, containsPair('heating_setpoint', 20.5));
      expect(writes.single, containsPair('cooling_setpoint', 26.0));
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets('with only a cooling target requested the dial sets cooling', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      final data = autoRange(20, 25, modes: ['off', 'auto']);
      // No requested heating target; the unit reports 18.
      data['requested'] = {'mode': 'auto', 'coolingSetpoint': 25.0};
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(dialOf(tester).value, 25.0);
    await raise(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('cooling_setpoint', 25.5));
    expect(writes.single, containsPair('heating_setpoint', 18.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('one press moves the cooling thumb one cooling step', (
    tester,
  ) async {
    await size(tester);
    final handle = tester.ensureSemantics();
    final writes = <Map>[];
    // The unit takes each range it is sent.
    var heating = 20.0;
    var cooling = 25.0;
    serve((options) {
      if (options.method == 'POST') {
        final write = options.data as Map;
        writes.add(write);
        heating = write['heating_setpoint'] as double;
        cooling = write['cooling_setpoint'] as double;
      }
      return autoRange(
        heating,
        cooling,
        coolingBounds: {'minimum': 10.0, 'maximum': 30.0, 'step': 1.0},
      );
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);

    Future<void> press(String label, SemanticsAction action) async {
      tester.semantics.performAction(find.semantics.byLabel(label), action);
      await tester.pump(const Duration(milliseconds: 600));
      await settle(tester);
    }

    // Down and up on the cooling thumb: one press, one whole degree.
    await press('Cooling setpoint', SemanticsAction.decrease);
    await press('Cooling setpoint', SemanticsAction.increase);
    // The heating thumb keeps its half degree.
    await press('Heating setpoint', SemanticsAction.decrease);
    expect(writes, hasLength(3));
    expect(writes[0], containsPair('cooling_setpoint', 24.0));
    expect(writes[1], containsPair('cooling_setpoint', 25.0));
    expect(writes[2], containsPair('heating_setpoint', 19.5));
    expect(writes[2], containsPair('cooling_setpoint', 25.0));
    handle.dispose();
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('an edit onto the other target on a fine grid is not sent', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      final data = autoRange(
        10.1,
        10.2,
        coolingBounds: {'minimum': 10.0, 'maximum': 30.0, 'step': 0.1},
      );
      (data['capabilities'] as Map)['heating'] = {
        'minimum': 10.0,
        'maximum': 30.0,
        'step': 0.1,
      };
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // Heat onto cool at 10.2: (10.2 − 10) / 0.1 is just under 2 in floating
    // point, and the edit still lands on cooling, so it is not sent.
    await raise(tester);
    expect(writes, isEmpty);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('crossed requested targets read as such and can be put right', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      return autoRange(
        24,
        22,
        provider: 'home-assistant',
        modes: ['off', 'auto'],
      );
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(dialOf(tester).secondValue, isNull);
    expect(find.text(crossedNote), findsOneWidget);
    // Up from 24 still crosses cooling 22: not sent, and cooling is kept.
    await raise(tester);
    expect(writes, isEmpty);
    // Heating under cooling gives the range.
    dialOf(tester).onChanged!(21.5);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('mode', 'auto'));
    expect(writes.single, containsPair('heating_setpoint', 21.5));
    expect(writes.single, containsPair('cooling_setpoint', 22.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('crossed targets over the cooling top are put right on heating', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      // Heating 30 over cooling 20, and cooling stops at 25: only heating
      // can go back under cooling.
      return autoRange(
        30,
        20,
        coolingBounds: {'minimum': 10.0, 'maximum': 25.0, 'step': 0.5},
      );
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(find.text(crossedNote), findsOneWidget);
    expect(dialOf(tester).value, 30.0);
    dialOf(tester).onChanged!(19.5);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('mode', 'auto'));
    expect(writes.single, containsPair('heating_setpoint', 19.5));
    expect(writes.single, containsPair('cooling_setpoint', 20.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets(
    'crossed targets under the heating bottom are put right on cooling',
    (tester) async {
      await size(tester);
      final writes = <Map>[];
      serve((options) {
        if (options.method == 'POST') writes.add(options.data as Map);
        // Heating 24 over cooling 20, and heating starts at 21: no heating
        // target fits under cooling, so the dial shows cooling.
        final data = autoRange(24, 20);
        (data['capabilities'] as Map)['heating'] = {
          'minimum': 21.0,
          'maximum': 30.0,
          'step': 0.5,
        };
        return data;
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      expect(dialOf(tester).value, 20.0);
      dialOf(tester).onChanged!(24.5);
      await settle(tester);
      expect(writes, hasLength(1));
      expect(writes.single, containsPair('cooling_setpoint', 24.5));
      expect(writes.single, containsPair('heating_setpoint', 24.0));
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'crossed targets of an Auto-only unit that is off go on cooling',
    (tester) async {
      await size(tester);
      final writes = <Map>[];
      serve((options) {
        if (options.method == 'POST') writes.add(options.data as Map);
        final data = autoRange(
          24,
          20,
          provider: 'home-assistant',
          modes: ['off', 'auto'],
        );
        (data['requested'] as Map)['mode'] = 'off';
        (data['capabilities'] as Map)['heating'] = {
          'minimum': 21.0,
          'maximum': 30.0,
          'step': 0.5,
        };
        return data;
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      // Off, the unit still takes only ranges: the dial shows cooling.
      expect(dialOf(tester).value, 20.0);
      dialOf(tester).onChanged!(24.5);
      await settle(tester);
      expect(writes, hasLength(1));
      expect(writes.single, containsPair('mode', 'auto'));
      expect(writes.single, containsPair('cooling_setpoint', 24.5));
      expect(writes.single, containsPair('heating_setpoint', 24.0));
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets('a crossed-range edit stays in Auto when Heat is offered too', (
    tester,
  ) async {
    await size(tester);
    final writes = <Map>[];
    serve((options) {
      if (options.method == 'POST') writes.add(options.data as Map);
      return autoRange(
        24,
        22,
        provider: 'home-assistant',
        modes: ['off', 'heat', 'cool', 'auto'],
      );
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    dialOf(tester).onChanged!(21.5);
    await settle(tester);
    expect(writes, hasLength(1));
    expect(writes.single, containsPair('mode', 'auto'));
    expect(writes.single, containsPair('heating_setpoint', 21.5));
    expect(writes.single, containsPair('cooling_setpoint', 22.0));
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('equal targets read as a range to put right', (tester) async {
    await size(tester);
    serve((_) => autoRange(22, 22));
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(dialOf(tester).secondValue, isNull);
    expect(find.text(crossedNote), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('the square shows Setting over a note while a request is out', (
    tester,
  ) async {
    await square(tester);
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          // The write is still out.
          if (options.method == 'POST') return;
          handler.resolve(
            Response(
              requestOptions: options,
              statusCode: 200,
              data: {'data': autoRange(24, 22)},
            ),
          );
        },
      ),
    );
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(find.text(crossedNote), findsOneWidget);
    dialOf(tester).onChanged!(21.5);
    await settle(tester);
    expect(status('Setting'), findsOneWidget);
    expect(find.text(crossedNote), findsNothing);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox());
  });

  for (final (outcome, line) in [
    ('unknown', 'Result unknown'),
    ('refused', 'Refused'),
  ]) {
    testWidgets('the square shows a $outcome last request over a range note', (
      tester,
    ) async {
      await square(tester);
      serve((_) {
        final data = autoRange(24, 22);
        data['latest_request'] = {
          'id': 'previous',
          'state': 'completed',
          'operations': [
            {'operation': 'setpoint', 'outcome': outcome, 'confirmed': false},
          ],
        };
        return data;
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      expect(status(line), findsOneWidget);
      expect(find.text(crossedNote), findsNothing);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
    });
  }

  testWidgets(
    'a heat edit still waiting is dropped when the unit turns to cool',
    (tester) async {
      await size(tester);
      final writes = <Map>[];
      var cooling = false;
      serve((options) {
        if (options.method == 'POST') writes.add(options.data as Map);
        // Equal targets: the dial's value does not change with the branch.
        return snapshot(
          'one',
          mode: cooling ? 'cool' : 'heat',
          heating: 20,
          cooling: 20,
        );
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      // Just before the 5 s poll, which reports Cool inside the dial's wait.
      await tester.pump(const Duration(milliseconds: 4600));
      cooling = true;
      await tester.tap(plus);
      await tester.pump(const Duration(milliseconds: 450));
      await tester.pump(const Duration(seconds: 1));
      expect(status('Cool'), findsOneWidget);
      expect(writes, isEmpty);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets('the square keeps the no-data note and Check again', (
    tester,
  ) async {
    await square(tester);
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) => handler.reject(
          DioException(
            requestOptions: options,
            type: DioExceptionType.connectionError,
          ),
        ),
      ),
    );
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    expect(find.text('Check again'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a waiting dial edit is never sent to the next unit', (
    tester,
  ) async {
    await size(tester);
    final paths = <String>[];
    serve((options) {
      if (options.method == 'POST') paths.add(options.path);
      final id = options.path.split('/')[6];
      final data = snapshot(id, mode: 'heat');
      data['drift'] = <String>[];
      return data;
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    // Plus waits for the dial's debounce; the screen moves to a unit with
    // the same mode and target meanwhile.
    await tester.tap(plus);
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pumpWidget(detail('two'));
    await settle(tester);
    await tester.pump(const Duration(milliseconds: 600));
    await settle(tester);
    expect(paths, isEmpty);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('a mode chosen for one unit is never sent to the next', (
    tester,
  ) async {
    await square(tester);
    final paths = <String>[];
    serve((options) {
      if (options.method == 'POST') paths.add(options.path);
      final id = options.path.split('/')[6];
      return snapshot(id, mode: 'heat');
    });
    await tester.pumpWidget(detail('one'));
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('thermostat-rail-mode')));
    await tester.pumpAndSettle();
    await tester.pumpWidget(detail('two'));
    await settle(tester);
    await tester.tap(find.text('Cool').last);
    await tester.pumpAndSettle();
    expect(paths, isEmpty);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets(
    'a mode the unit stops offering while the dialog is open is not sent',
    (tester) async {
      await square(tester);
      final writes = <Map>[];
      var modes = ['off', 'heat', 'cool'];
      serve((options) {
        if (options.method == 'POST') writes.add(options.data as Map);
        final data = snapshot('one', mode: 'heat');
        (data['capabilities'] as Map)['modes'] = modes;
        return data;
      });
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      await tester.tap(find.byKey(const ValueKey('thermostat-rail-mode')));
      await tester.pumpAndSettle();
      // The next read, while the dialog is open, no longer offers Cool.
      modes = ['off', 'heat'];
      await tester.pump(const Duration(seconds: 5));
      await settle(tester);
      await tester.tap(find.text('Cool').last);
      await tester.pumpAndSettle();
      expect(writes, isEmpty);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'network failure never probes guarded; only initial native 404 falls back',
    (tester) async {
      await size(tester);
      final paths = <String>[];
      var missing = false;
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            paths.add(options.path);
            handler.reject(
              DioException(
                requestOptions: options,
                type: missing
                    ? DioExceptionType.badResponse
                    : DioExceptionType.connectionError,
                response: missing
                    ? Response(requestOptions: options, statusCode: 404)
                    : null,
              ),
            );
          },
        ),
      );
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      expect(find.byType(VirtualThermostatDeviceDetail), findsNothing);
      expect(
        find.text('No data from the thermostat. Controls are paused.'),
        findsOneWidget,
      );
      expect(paths.every((path) => path.contains('/native/')), isTrue);
      missing = true;
      await tester.tap(find.text('Check again'));
      await settle(tester);
      expect(find.byType(VirtualThermostatDeviceDetail), findsOneWidget);
      await settle(
        tester,
      ); // Join the newly mounted guarded client's original HTTP dispatch.
      expect(paths.any((path) => !path.contains('/native/')), isTrue);
      await tester.pumpWidget(const SizedBox());
      // The virtual screen's first comfort read (it reads once even with
      // its controls off) finishes failing.
      await tester.pump(const Duration(milliseconds: 10));
    },
  );

  testWidgets(
    'late old-device reads and writes cannot replace a new controller',
    (tester) async {
      await size(tester);
      final held = <void Function()>[];
      var hold = false;
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            final id = options.path.split('/')[6];
            void respond() => handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {
                  'data': snapshot(id, mode: id == 'one' ? 'heat' : 'cool'),
                },
              ),
            );
            if (hold && id == 'one') {
              held.add(respond);
            } else {
              respond();
            }
          },
        ),
      );
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      expect(status('Heat'), findsOneWidget);
      hold = true;
      await tester.tap(mode('Off'));
      await settle(tester);
      expect(held, hasLength(1));
      await tester.pumpWidget(detail('two'));
      await settle(tester);
      held.single();
      await settle(tester);
      expect(status('Cool'), findsOneWidget);
      expect(status('Heat'), findsNothing);
      // A second pending read is fenced by a subsequent ID replacement too.
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      expect(held, hasLength(2));
      await tester.pumpWidget(detail('two'));
      await settle(tester);
      held.last();
      await settle(tester);
      expect(status('Cool'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'lost write response is unknown, never replayed, and requires authoritative refresh',
    (tester) async {
      await size(tester);
      var writes = 0;
      var reads = 0;
      final held = <void Function()>[];
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            void respond() => handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {'data': snapshot('one')},
              ),
            );
            if (options.method == 'POST') {
              writes++;
              held.add(respond);
            } else if (++reads == 1) {
              respond();
            } else {
              held.add(respond);
            }
          },
        ),
      );
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      await tester.tap(mode('Heat'));
      await settle(tester);
      expect(status('Setting'), findsOneWidget);
      await tester.pump(const Duration(seconds: 10));
      await settle(tester);
      expect(writes, 1);
      expect(status('Result unknown'), findsOneWidget);
      expect(
        find.text(
          'The thermostat did not answer. The change may or may not be set.',
        ),
        findsOneWidget,
      );
      // Completing the original request cannot restore a snapshot after its deadline.
      held.first();
      await settle(tester);
      expect(status('Result unknown'), findsOneWidget);
      held.last();
      await settle(tester);
      expect(status('Result unknown'), findsNothing);
      expect(writes, 1);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'poll deadline withholds stale observations, reconnect fences read, disposal unregisters',
    (tester) async {
      await size(tester);
      final socket = _Socket();
      locator.registerSingleton<SocketService>(socket);
      var reads = 0;
      final held = <void Function()>[];
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            void respond() => handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {'data': snapshot('one')},
              ),
            );
            if (++reads == 1) {
              respond();
            } else {
              held.add(respond);
            }
          },
        ),
      );
      await tester.pumpWidget(detail('one'));
      await settle(tester);
      await openDetails(tester);
      final room = details('19.0 °C');
      expect(socket.listeners, hasLength(1));
      expect(room, findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
      await settle(tester);
      socket.connection(false);
      await tester.pump();
      expect(room, findsNothing);
      expect(header('No data'), findsOneWidget);
      held.first();
      await settle(tester);
      expect(room, findsNothing);
      socket.connection(true);
      await settle(tester);
      held.last();
      await settle(tester);
      expect(room, findsOneWidget);
      await tester.pump(const Duration(seconds: 16));
      await settle(tester);
      expect(room, findsNothing);
      expect(header('No data'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
      expect(socket.listeners, isEmpty);
    },
  );
}
