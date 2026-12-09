import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_permission_type.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat_comfort.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/circular_control_dial.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/on.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/temperature.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import 'virtual_thermostat_details.dart';

class ComfortSocket extends Mock implements SocketService {}

class MockDevicesService extends Mock implements DevicesService {}

/// A display set to Fahrenheit; everything else unset.
class FahrenheitDisplay extends ChangeNotifier implements DisplayRepository {
  @override
  TemperatureUnit? get temperatureUnit => TemperatureUnit.fahrenheit;

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

/// No system configuration yet.
class NoConfig implements ConfigModuleService {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const _base = '/plugins/devices-virtual/producers/thermostats';

/// A comfort state: one Eco preset, OFF held by the user and an override
/// running for two more minutes, unless told otherwise.
Map<String, dynamic> configured({
  String controller = 'a',
  bool cooling = false,
  bool userOff = true,
  bool override = true,
  String? selected,
}) => {
  'controller': controller,
  'revision': 4,
  'graph_revision': 9,
  'clock_policy': 'bounded_absolute_recovery_with_uncertainty_inhibit',
  'configuration': {
    'heating_range': cooling ? null : {'minimum': 0, 'maximum': 30},
    'cooling_range': cooling ? {'minimum': 10, 'maximum': 35} : null,
    'presets': [
      {
        'preset': 'eco',
        'setpoints': {
          'heating_setpoint': cooling ? null : 17,
          'cooling_setpoint': cooling ? 26 : null,
        },
      },
    ],
    'selected_preset': selected,
    'user_off': userOff,
    'automation_enabled': false,
    'temporary_override': override
        ? {
            'id': 'override-id',
            'source': 'panel',
            'revision': 3,
            'status': 'active',
            'preset': 'eco',
            'resolved_setpoints': {
              'heating_setpoint': cooling ? null : 17,
              'cooling_setpoint': cooling ? 26 : null,
            },
            'expires_at': DateTime.now()
                .toUtc()
                .add(const Duration(minutes: 2))
                .toIso8601String(),
          }
        : null,
  },
  // Eco's targets while it or its override holds; the manual 21 °C else.
  'effective': {
    'source': override
        ? 'override'
        : selected == null
        ? 'manual'
        : 'preset',
    'preset': override ? 'eco' : selected,
    'heating_setpoint': cooling
        ? null
        : override || selected != null
        ? 17
        : 21,
    'cooling_setpoint': cooling && (override || selected != null) ? 26 : null,
  },
};

/// The comfort server: answers every comfort read with [state], applies the
/// writes it receives and records them.
class ComfortServer {
  ComfortServer() {
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          final hook = intercept;
          if (hook != null && hook(options, handler)) return;
          paths.add('${options.method} ${options.path}');
          if (!options.path.contains('/comfort')) {
            handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {'data': thermostat(options.path)},
              ),
            );
            return;
          }
          if (options.method == 'POST') {
            final body = Map<String, dynamic>.from(options.data as Map);
            writes.add(body);
            if (refuse != null) {
              handler.reject(
                DioException(
                  requestOptions: options,
                  response: Response(
                    requestOptions: options,
                    statusCode: refuse,
                  ),
                  type: DioExceptionType.badResponse,
                ),
              );
              return;
            }
            apply(options.path, body);
          }
          handler.resolve(
            Response(
              requestOptions: options,
              statusCode: 200,
              data: {'data': jsonDecode(jsonEncode(state))},
            ),
          );
        },
      ),
    );
  }

  final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
  Map<String, dynamic> state = configured();
  final writes = <Map<String, dynamic>>[];
  final paths = <String>[];

  /// A status code every write is refused with; null accepts them.
  int? refuse;

  /// Takes a request before the server does; true when it handled it.
  bool Function(RequestOptions, RequestInterceptorHandler)? intercept;

  String requestedMode = 'heat';

  /// The thermostat maps its manual heating setpoint to a property.
  bool manualSetpoint = false;

  /// The manual heating setpoint.
  double heatingSetpoint = 21;

  /// The band Auto keeps between its targets.
  double neutralMargin = 0;

  /// The manual cooling setpoint, mapped to a property when
  /// [manualSetpoint]; null without cooling.
  double? coolingSetpoint;

  /// The heating branch has its enable control: the modes are writable.
  bool modeSetting = false;

  /// The policy names the setpoints; false leaves them to the runtime.
  bool policySetpoints = true;

  bool locked = false;

  Map get configuration => state['configuration'] as Map;

  void apply(String path, Map<String, dynamic> body) {
    state['revision'] = (state['revision'] as int) + 1;
    if (path.endsWith('/override/cancel')) {
      (configuration['temporary_override'] as Map)['status'] = 'cancelled';
      state['effective'] = {
        'source': 'manual',
        'preset': null,
        'heating_setpoint': 21,
        'cooling_setpoint': null,
      };
    } else if (path.endsWith('/selection')) {
      configuration['selected_preset'] = body['preset'];
      if (body['clear_user_off'] == true) configuration['user_off'] = false;
    } else if (path.endsWith('/override')) {
      configuration['temporary_override'] = {
        'id': 'override-${writes.length}',
        'status': 'active',
        'preset': body['preset'],
        'setpoints': body['setpoints'],
        'resolved_setpoints': body['setpoints'],
        'expires_at': body['expires_at'],
      };
    }
  }

  /// The thermostat's own configuration and runtime.
  Map<String, dynamic> thermostat(String path) => path.endsWith('/runtime')
      ? {
          'configuration_revision': 1,
          'requested_mode': requestedMode,
          // The target in force; the top-level setpoints are the manual
          // ones.
          'effective_comfort': ?(state['configuration'] == null
              ? null
              : state['effective']),
          'heating_setpoint': heatingSetpoint,
          'cooling_setpoint': ?coolingSetpoint,
          'readiness': 'ready',
          'branches': [],
          'inputs': [],
        }
      : {
          'revision': 1,
          'locked': locked,
          'requested_mode': requestedMode,
          'policy': {
            if (policySetpoints) 'heatingSetpoint': heatingSetpoint,
            if (policySetpoints) 'coolingSetpoint': coolingSetpoint,
            'neutralMargin': neutralMargin,
          },
          'settings': [
            if (manualSetpoint)
              {'setting': 'heating_setpoint', 'property': 'virtual-target'},
            if (manualSetpoint && coolingSetpoint != null)
              {'setting': 'cooling_setpoint', 'property': 'virtual-cool'},
            if (modeSetting)
              {'setting': 'heating_enabled', 'property': 'virtual-enable'},
          ],
          'actuators': [],
          'sources': [],
        };

  void install() {
    locator.registerSingleton<Dio>(dio);
  }

  List<String> get posts => [
    for (final path in paths)
      if (path.startsWith('POST ')) path.substring(5),
  ];
}

void main() {
  setUpAll(registerThermostatTestServices);

  late ComfortServer server;

  setUp(() {
    server = ComfortServer()..install();
  });
  tearDown(() async {
    await locator.unregister<Dio>();
    if (locator.isRegistered<SocketService>()) {
      await locator.unregister<SocketService>();
    }
  });

  /// Lets the fake HTTP round trips finish.
  Future<void> settle(WidgetTester tester) async {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    await tester.pump();
  }

  /// [work] after the round trips it starts have finished.
  Future<T> act<T>(WidgetTester tester, Future<T> work) async {
    await settle(tester);

    return work;
  }

  /// A controller that has read its first state.
  Future<VirtualThermostatComfortController> controller(
    WidgetTester tester, {
    String id = 'a',
    bool poll = false,
    VoidCallback? onChanged,
  }) async {
    final comfort = VirtualThermostatComfortController(
      deviceId: id,
      poll: poll,
      onChanged: onChanged,
    );
    // A polling controller is disposed by its test, before the binding
    // checks for pending timers.
    if (!poll) addTearDown(comfort.dispose);
    await settle(tester);

    return comfort;
  }

  group('comfort controller', () {
    testWidgets(
      'a thermostat without comfort stays manual and writes nothing',
      (tester) async {
        server.state['configuration'] = null;
        final comfort = await controller(tester);
        expect(comfort.loaded, isTrue);
        expect(comfort.configured, isFalse);
        expect(comfort.presets, isEmpty);
        expect(comfort.runningOverride, isNull);
        expect(comfort.holds, isFalse);
        expect(comfort.userOff, isFalse);
        expect(server.writes, isEmpty);
      },
    );

    testWidgets('a preset choice keeps the user OFF unless asked to clear it', (
      tester,
    ) async {
      final comfort = await controller(tester);
      expect(await act(tester, comfort.select('eco')), isTrue);
      await settle(tester);
      expect(server.writes.single, {
        'preset': 'eco',
        'clear_user_off': false,
        'expected_revision': 4,
        'expected_graph_revision': 9,
      });
      expect(comfort.userOff, isTrue);
      expect(
        await act(tester, comfort.select('eco', clearUserOff: true)),
        isTrue,
      );
      await settle(tester);
      expect(server.writes.last['clear_user_off'], isTrue);
      expect(server.writes.last['expected_revision'], 5);
      expect(comfort.userOff, isFalse);
    });

    testWidgets(
      'cancel names the running override and reads the new baseline',
      (tester) async {
        var changed = 0;
        final comfort = await controller(tester, onChanged: () => changed++);
        expect(comfort.runningOverride?['id'], 'override-id');
        expect(await act(tester, comfort.cancelOverride()), isTrue);
        await settle(tester);
        expect(server.posts.single, '$_base/a/comfort/override/cancel');
        expect(server.writes.single, {
          'override_id': 'override-id',
          'expected_revision': 4,
          'expected_graph_revision': 9,
        });
        expect(changed, 1);
        // A cancelled override is history, not a running one.
        expect(comfort.runningOverride, isNull);
        expect(comfort.latestOverride?['status'], 'cancelled');
        expect(await act(tester, comfort.cancelOverride()), isFalse);
        expect(server.writes, hasLength(1));
      },
    );

    for (final cooling in [false, true]) {
      testWidgets(
        'an override holds the ${cooling ? 'cooling' : 'heating'} target for the chosen duration',
        (tester) async {
          server.state = configured(cooling: cooling, override: false);
          final comfort = await controller(tester);
          final before = DateTime.now().toUtc();
          expect(
            await act(
              tester,
              comfort.keep(
                duration: ThermostatOverrideDuration.hours2.duration,
                setpoints: {
                  'heating_setpoint': cooling ? null : 22.5,
                  'cooling_setpoint': cooling ? 24.0 : null,
                },
              ),
            ),
            isTrue,
          );
          await settle(tester);
          final write = server.writes.single;
          expect(write['preset'], isNull);
          expect(write['setpoints'], {
            'heating_setpoint': cooling ? null : 22.5,
            'cooling_setpoint': cooling ? 24.0 : null,
          });
          final expires = DateTime.parse(write['expires_at'] as String);
          expect(
            expires.difference(before).inMinutes,
            inInclusiveRange(119, 120),
          );
          expect(comfort.runningOverride, isNotNull);
          expect(comfort.holds, isTrue);
        },
      );
    }

    testWidgets('an override of a preset sends no synthetic temperatures', (
      tester,
    ) async {
      final comfort = await controller(tester);
      await act(
        tester,
        comfort.keep(
          duration: ThermostatOverrideDuration.minutes30.duration,
          preset: 'eco',
          setpoints: {'heating_setpoint': 30, 'cooling_setpoint': null},
        ),
      );
      await settle(tester);
      expect(server.writes.single['preset'], 'eco');
      expect(server.writes.single['setpoints'], isNull);
    });

    testWidgets(
      'a choice made before a newer revision is refused and read again',
      (tester) async {
        final comfort = await controller(tester);
        final intent = comfort.intent();
        expect(comfort.intentHolds(intent), isTrue);
        server.state['revision'] = 5;
        await act(tester, comfort.read());
        expect(comfort.intentHolds(intent), isFalse);
        final reads = server.paths.length;
        expect(
          await act(tester, comfort.select('eco', intent: intent)),
          isFalse,
        );
        await settle(tester);
        expect(server.writes, isEmpty);
        expect(comfort.error, VirtualThermostatComfortError.conflict);
        // Refused, then read again: never replayed.
        expect(server.paths.length, reads + 1);
        comfort.clearError();
        expect(comfort.error, isNull);
      },
    );

    testWidgets(
      'a reconnect revokes an open choice even at the same revision',
      (tester) async {
        final socket = ComfortSocket();
        void Function(bool)? connection;
        when(() => socket.addConnectionListener(any())).thenAnswer((call) {
          connection = call.positionalArguments[0] as void Function(bool);
        });
        locator.registerSingleton<SocketService>(socket);
        final comfort = await controller(tester);
        final intent = comfort.intent();
        connection!(true);
        await settle(tester);
        expect(comfort.snapshot?['revision'], 4);
        expect(comfort.intentHolds(intent), isFalse);
        expect(
          await act(
            tester,
            comfort.keep(
              duration: ThermostatOverrideDuration.hour1.duration,
              setpoints: {'heating_setpoint': 18, 'cooling_setpoint': null},
              intent: intent,
            ),
          ),
          isFalse,
        );
        expect(server.writes, isEmpty);
      },
    );

    testWidgets(
      'a hint for a newer revision revokes open choices; one for another thermostat does not',
      (tester) async {
        final socket = ComfortSocket();
        void Function(String, Map<String, dynamic>)? hint;
        when(() => socket.registerEventHandler(any(), any())).thenAnswer((
          call,
        ) {
          hint =
              call.positionalArguments[1]
                  as void Function(String, Map<String, dynamic>);
        });
        locator.registerSingleton<SocketService>(socket);
        final comfort = await controller(tester);
        final intent = comfort.intent();
        hint!(VirtualThermostatComfortController.event, {
          'controller': 'b',
          'configuration_revision': 9,
        });
        expect(comfort.intentHolds(intent), isTrue);
        hint!(VirtualThermostatComfortController.event, {
          'controller': 'a',
          'configuration_revision': 9,
        });
        await settle(tester);
        expect(comfort.intentHolds(intent), isFalse);
        // The server still answers revision 4: older than the hint, refused.
        expect(comfort.readFailed, isTrue);
        expect(comfort.canAct, isFalse);
      },
    );

    testWidgets(
      'another thermostat drops the old state and a late answer for it',
      (tester) async {
        final comfort = await controller(tester);
        final intent = comfort.intent();
        RequestInterceptorHandler? late;
        RequestOptions? request;
        server.intercept = (options, handler) {
          if (options.path == '$_base/a/comfort' && late == null) {
            late = handler;
            request = options;
            return true;
          }
          return false;
        };
        final old = comfort.read();
        await settle(tester);
        server.state = configured(controller: 'b', override: false);
        comfort.deviceId = 'b';
        await settle(tester);
        late!.resolve(
          Response(
            requestOptions: request!,
            statusCode: 200,
            data: {'data': configured()},
          ),
        );
        await old;
        await settle(tester);
        expect(comfort.deviceId, 'b');
        expect(comfort.runningOverride, isNull);
        expect(comfort.snapshot?['controller'], 'b');
        expect(
          await act(tester, comfort.select('eco', intent: intent)),
          isFalse,
        );
        expect(server.writes, isEmpty);
      },
    );

    for (final (status, error) in [
      (409, VirtualThermostatComfortError.conflict),
      (422, VirtualThermostatComfortError.failed),
    ]) {
      testWidgets('a write refused with $status reads the server state again', (
        tester,
      ) async {
        var changed = 0;
        final comfort = await controller(tester, onChanged: () => changed++);
        server.refuse = status;
        final reads = server.paths.length;
        expect(await act(tester, comfort.select('eco')), isFalse);
        await settle(tester);
        expect(server.writes, hasLength(1));
        expect(comfort.error, error);
        expect(changed, 0);
        expect(comfort.pending, isFalse);
        expect(server.paths.length, reads + 2);
        expect(comfort.selectedPreset, isNull);
      });
    }

    testWidgets('an override past its end only asks the server', (
      tester,
    ) async {
      final override = server.configuration['temporary_override'] as Map;
      override['expires_at'] = DateTime.now()
          .subtract(const Duration(seconds: 1))
          .toUtc()
          .toIso8601String();
      final comfort = await controller(tester, poll: true);
      final reads = server.paths.length;
      await tester.pump(const Duration(seconds: 1));
      await settle(tester);
      expect(server.paths.length, reads + 1);
      // Still reported active: the countdown never ends it here.
      expect(comfort.runningOverride, isNotNull);
      await tester.pump(const Duration(seconds: 1));
      await settle(tester);
      expect(server.paths.length, reads + 1);
      expect(server.writes, isEmpty);
      comfort.dispose();
    });

    testWidgets('an override status this panel does not know stops actions', (
      tester,
    ) async {
      (server.configuration['temporary_override'] as Map)['status'] =
          'future-hold';
      final comfort = await controller(tester);
      expect(comfort.loaded, isTrue);
      expect(comfort.runningOverride, isNull);
      expect(comfort.canAct, isFalse);
      expect(await act(tester, comfort.select('eco')), isFalse);
      expect(server.writes, isEmpty);
    });

    testWidgets(
      'a failed read stops actions until a good read, then clears only the read error',
      (tester) async {
        final comfort = await controller(tester);
        server.intercept = (options, handler) {
          handler.reject(
            DioException(
              requestOptions: options,
              type: DioExceptionType.connectionError,
            ),
          );
          return true;
        };
        await act(tester, comfort.read());
        expect(comfort.readFailed, isTrue);
        expect(comfort.canAct, isFalse);
        // The last good state stays readable.
        expect(comfort.selectedPreset, isNull);
        expect(comfort.presets, hasLength(1));
        server.intercept = null;
        await act(tester, comfort.read());
        expect(comfort.readFailed, isFalse);
        expect(comfort.canAct, isTrue);
      },
    );

    testWidgets('an open choice holds back the periodic read', (tester) async {
      final comfort = await controller(tester, poll: true);
      final reads = server.paths.length;
      comfort.editing = true;
      await tester.pump(const Duration(seconds: 6));
      expect(server.paths.length, reads);
      comfort.editing = false;
      await tester.pump(const Duration(seconds: 5));
      await settle(tester);
      expect(server.paths.length, reads + 1);
      comfort.dispose();
    });

    testWidgets('locked after a failed first read, it polls no more', (
      tester,
    ) async {
      server.intercept = (options, handler) {
        handler.reject(
          DioException(
            requestOptions: options,
            type: DioExceptionType.connectionError,
          ),
        );
        return true;
      };
      var reads = 0;
      final intercept = server.intercept!;
      server.intercept = (options, handler) {
        reads++;
        return intercept(options, handler);
      };
      final comfort = await controller(tester, poll: true);
      expect(comfort.readFailed, isTrue);
      comfort.disabled = true;
      await settle(tester);
      final before = reads;
      await tester.pump(const Duration(seconds: 16));
      await settle(tester);
      expect(reads, before);
      // Unlocked: it reads again at once and polls as before.
      comfort.disabled = false;
      await settle(tester);
      expect(reads, before + 1);
      comfort.dispose();
    });

    testWidgets('locked right after it starts, its first read stays', (
      tester,
    ) async {
      final held = <(RequestOptions, RequestInterceptorHandler)>[];
      server.intercept = (options, handler) {
        held.add((options, handler));
        return true;
      };
      final comfort = VirtualThermostatComfortController(
        deviceId: 'a',
        poll: false,
      );
      addTearDown(comfort.dispose);
      await settle(tester);
      expect(held, hasLength(1));
      // Climate locks it while that read is out: no second read.
      comfort.disabled = true;
      await settle(tester);
      expect(held, hasLength(1));
      server.intercept = null;
      final (options, handler) = held.single;
      handler.resolve(
        Response(
          requestOptions: options,
          statusCode: 200,
          data: {'data': jsonDecode(jsonEncode(server.state))},
        ),
      );
      await settle(tester);
      expect(comfort.loaded, isTrue);
      expect(comfort.canAct, isFalse);
    });

    testWidgets('a revision change from the owner revokes open choices', (
      tester,
    ) async {
      final comfort = await controller(tester);
      comfort.revision = 1;
      await settle(tester);
      final intent = comfort.intent();
      comfort.revision = 2;
      await settle(tester);
      expect(comfort.intentHolds(intent), isFalse);
      comfort.disabled = true;
      await settle(tester);
      expect(comfort.canAct, isFalse);
    });
  });

  group('thermostat screen comfort', () {
    Future<void> mount(WidgetTester tester, {Locale? locale}) async {
      await tester.binding.setSurfaceSize(const Size(1280, 800));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await tester.pumpWidget(
        thermostatApp(
          VirtualThermostatDeviceDetail(
            device: ThermostatDeviceView(
              id: 'a',
              type: 'virtual',
              name: 'Room',
              channels: const [],
            ),
          ),
          locale: locale,
        ),
      );
      await settle(tester);
      await settle(tester);
      addTearDown(() => tester.pumpWidget(const SizedBox()));
    }

    Finder note() => find.byKey(const ValueKey('thermostat-note'));

    testWidgets('a preset from the row becomes the baseline', (tester) async {
      server.state = configured(userOff: false, override: false);
      await mount(tester);
      expect(preset('Eco'), findsOneWidget);
      expect(preset('Manual'), findsOneWidget);
      await tester.tap(preset('Eco'));
      await settle(tester);
      expect(server.posts.single, '$_base/a/comfort/selection');
      expect(server.writes.single['preset'], 'eco');
      expect(server.writes.single['clear_user_off'], isFalse);
    });

    testWidgets(
      'a dial edit under a preset asks how long to keep it, and Back sends nothing',
      (tester) async {
        server.state = configured(
          userOff: false,
          override: false,
          selected: 'eco',
        );
        await mount(tester);
        // The dial starts at Eco's 17 °C, not the manual 21 °C behind it.
        expect(
          tester
              .widget<CircularControlDial>(
                find.byKey(const ValueKey('thermostat-dial')),
              )
              .value,
          17,
        );
        await raise(tester);
        final picker = find.byKey(const ValueKey('thermostat-keep-picker'));
        expect(picker, findsOneWidget);
        expect(
          tester.widget<ThermostatDurationPicker>(picker).title,
          'Keep 17.5 °C for',
        );
        // No setpoint command: the preset keeps deciding until Keep.
        expect(server.writes, isEmpty);
        await tester.tap(find.text('Back'));
        await settle(tester);
        expect(picker, findsNothing);
        expect(server.writes, isEmpty);
        await raise(tester);
        await tester.tap(find.textContaining('2 hours'));
        await settle(tester);
        await tester.tap(find.text('Keep'));
        await settle(tester);
        expect(server.posts.single, '$_base/a/comfort/override');
        expect(server.writes.single['setpoints'], {
          'heating_setpoint': 17.5,
          'cooling_setpoint': null,
        });
        final expires = DateTime.parse(
          server.writes.single['expires_at'] as String,
        );
        expect(
          expires.difference(DateTime.now().toUtc()).inMinutes,
          inInclusiveRange(118, 120),
        );
        expect(picker, findsNothing);
      },
    );

    testWidgets('a dial edit under the automation asks how long to keep it', (
      tester,
    ) async {
      // No preset and no override: the automation sets 19 °C.
      server.state = configured(userOff: false, override: false);
      server.state['configuration']['automation_enabled'] = true;
      server.state['effective'] = {
        'source': 'automation',
        'preset': null,
        'heating_setpoint': 19,
        'cooling_setpoint': null,
      };
      await mount(tester);
      await raise(tester);
      final picker = find.byKey(const ValueKey('thermostat-keep-picker'));
      expect(picker, findsOneWidget);
      expect(
        tester.widget<ThermostatDurationPicker>(picker).title,
        'Keep 19.5 °C for',
      );
      // The manual setpoint is not touched: the automation resumes when the
      // hold ends.
      expect(server.writes, isEmpty);
      await tester.tap(find.textContaining('2 hours'));
      await settle(tester);
      await tester.tap(find.text('Keep'));
      await settle(tester);
      expect(server.posts.single, '$_base/a/comfort/override');
      expect(server.writes.single['setpoints'], {
        'heating_setpoint': 19.5,
        'cooling_setpoint': null,
      });
    });

    testWidgets('a kept edit stays on the dial while its write is out', (
      tester,
    ) async {
      server.state = configured(
        userOff: false,
        override: false,
        selected: 'eco',
      );
      await mount(tester);
      await raise(tester);
      await tester.tap(find.textContaining('2 hours'));
      await settle(tester);
      RequestInterceptorHandler? held;
      RequestOptions? request;
      server.intercept = (options, handler) {
        if (options.method != 'POST') return false;
        held = handler;
        request = options;
        return true;
      };
      double dial() => tester
          .widget<CircularControlDial>(
            find.byKey(const ValueKey('thermostat-dial')),
          )
          .value;
      await tester.tap(find.text('Keep'));
      await settle(tester);
      expect(held, isNotNull);
      expect(statusText(tester), 'Setting');
      expect(dial(), 17.5);
      // The answer: the override holds the kept target.
      server.intercept = null;
      final body = Map<String, dynamic>.from(request!.data as Map);
      server.apply(request!.path, body);
      (server.state['effective'] as Map)
        ..['source'] = 'override'
        ..['heating_setpoint'] = 17.5;
      held!.resolve(
        Response(
          requestOptions: request!,
          statusCode: 200,
          data: {'data': jsonDecode(jsonEncode(server.state))},
        ),
      );
      await settle(tester);
      await settle(tester);
      expect(statusText(tester), isNot('Setting'));
      expect(dial(), 17.5);
    });

    testWidgets('a preset left while the runtime read is out starts the dial '
        'at the new target', (tester) async {
      server.state = configured(
        userOff: false,
        override: false,
        selected: 'eco',
      );
      await mount(tester);
      double dial() => tester
          .widget<CircularControlDial>(
            find.byKey(const ValueKey('thermostat-dial')),
          )
          .value;
      expect(dial(), 17);
      // Manual is taken; the runtime read it starts stays out, the comfort
      // read answers first.
      final held = <(RequestOptions, RequestInterceptorHandler)>[];
      server.intercept = (options, handler) {
        if (options.method == 'POST') {
          server.state['effective'] = {
            'source': 'manual',
            'preset': null,
            'heating_setpoint': 21,
            'cooling_setpoint': null,
          };
          return false;
        }
        if (!options.path.endsWith('/runtime')) return false;
        held.add((options, handler));
        return true;
      };
      await tester.tap(preset('Manual'));
      await settle(tester);
      await settle(tester);
      expect(server.posts.single, '$_base/a/comfort/selection');
      expect(held, isNotEmpty);
      // The runtime still says Eco's 17 °C; the comfort state, newer, says
      // the manual 21 °C.
      expect(dial(), 21);

      server.intercept = null;
      for (final (options, handler) in held) {
        handler.resolve(
          Response(
            requestOptions: options,
            statusCode: 200,
            data: {'data': server.thermostat(options.path)},
          ),
        );
      }
      await settle(tester);
      expect(dial(), 21);
    });

    testWidgets('a runtime newer than the comfort state still sets the dial', (
      tester,
    ) async {
      server.state = configured(
        userOff: false,
        override: false,
        selected: 'eco',
      );
      await mount(tester);
      double dial() => tester
          .widget<CircularControlDial>(
            find.byKey(const ValueKey('thermostat-dial')),
          )
          .value;
      expect(dial(), 17);
      // The runtime reports another target in force; the comfort state has
      // not changed since.
      server.intercept = (options, handler) {
        if (!options.path.endsWith('/runtime')) return false;
        final runtime = server.thermostat(options.path);
        runtime['effective_comfort'] = {
          ...server.state['effective'] as Map,
          'heating_setpoint': 19,
        };
        handler.resolve(
          Response(
            requestOptions: options,
            statusCode: 200,
            data: {'data': runtime},
          ),
        );
        return true;
      };
      await tester.pump(const Duration(seconds: 3));
      await settle(tester);
      await tester.pump(const Duration(seconds: 3));
      await settle(tester);
      expect(dial(), 19);
    });

    testWidgets('the override row shows the hold and Cancel ends it', (
      tester,
    ) async {
      server.state = configured(userOff: false);
      await mount(tester);
      final row = find.byKey(const ValueKey('thermostat-override'));
      expect(row, findsOneWidget);
      expect(tester.widget<ThermostatOverrideRow>(row).text, contains('17.0'));
      await tester.tap(find.descendant(of: row, matching: find.text('Cancel')));
      await settle(tester);
      expect(server.posts.single, '$_base/a/comfort/override/cancel');
      expect(server.writes.single['override_id'], 'override-id');
      expect(row, findsNothing);
    });

    testWidgets('the user OFF reads as a sentence and Turn on clears it', (
      tester,
    ) async {
      server.state = configured(override: false);
      await mount(tester);
      expect(
        find.descendant(
          of: note(),
          matching: find.text(
            'Turned off. Stays off until someone turns it on.',
          ),
        ),
        findsOneWidget,
      );
      await tester.tap(
        find.descendant(of: note(), matching: find.text('Turn on')),
      );
      await settle(tester);
      expect(server.writes.single, {
        'preset': null,
        'clear_user_off': true,
        'expected_revision': 4,
        'expected_graph_revision': 9,
      });
      expect(note(), findsNothing);
    });

    testWidgets('a write refused as stale says it changed elsewhere', (
      tester,
    ) async {
      server.state = configured(userOff: false, override: false);
      server.refuse = 409;
      await mount(tester);
      await tester.tap(preset('Eco'));
      await settle(tester);
      expect(statusText(tester), 'Changed elsewhere');
    });

    for (final (language, eco, manual, turnOn) in [
      ('cs', 'Úsporný', 'Ruční', 'Zapnout'),
      ('de', 'Eco', 'Manuell', 'Einschalten'),
      ('es', 'Eco', 'Manual', 'Encender'),
      ('pl', 'Eco', 'Ręczny', 'Włącz'),
      ('sk', 'Úsporný', 'Ručne', 'Zapnúť'),
    ]) {
      testWidgets('renders the comfort controls in $language', (tester) async {
        server.state = configured(override: false);
        await mount(tester, locale: Locale(language));
        expect(preset(eco), findsOneWidget);
        expect(preset(manual), findsOneWidget);
        expect(
          find.descendant(of: note(), matching: find.text(turnOn)),
          findsOneWidget,
        );
      });
    }
  });

  group('the dial and the comfort state', () {
    late List<List<PropertyCommandItem>> commands;

    setUp(() {
      server.manualSetpoint = true;
      commands = [];
      final devices = MockDevicesService();
      when(
        () => devices.setMultiplePropertyValues(
          properties: any(named: 'properties'),
          context: any(named: 'context'),
          requireAtomicBatch: any(named: 'requireAtomicBatch'),
        ),
      ).thenAnswer((invocation) async {
        commands.add(
          invocation.namedArguments[#properties] as List<PropertyCommandItem>,
        );
        return true;
      });
      locator.registerSingleton<DevicesService>(devices);
    });
    tearDown(() => locator.unregister<DevicesService>());

    /// Thermostat [id] with its manual setpoint on a 10–28 °C property, and
    /// its cooling one on 15.5–30 °C in whole degrees.
    ThermostatDeviceView thermostat(
      String id, {
      List<num> heating = const [10, 28],
    }) => ThermostatDeviceView(
      id: id,
      type: 'virtual',
      name: 'Room',
      channels: [
        ThermostatChannelView(
          id: 'settings',
          type: 'virtual',
          device: id,
          properties: [
            OnChannelPropertyView(
              id: 'virtual-enable',
              type: 'virtual',
              channel: 'settings',
              permission: const [DevicesModulePermissionType.rw],
            ),
            TemperatureChannelPropertyView(
              id: 'virtual-target',
              type: 'virtual',
              channel: 'settings',
              permission: const [DevicesModulePermissionType.rw],
              format: NumberListFormatType(heating),
            ),
            TemperatureChannelPropertyView(
              id: 'virtual-cool',
              type: 'virtual',
              channel: 'settings',
              permission: const [DevicesModulePermissionType.rw],
              format: NumberListFormatType([15.5, 30]),
              step: 1,
            ),
          ],
        ),
      ],
    );

    /// The thermostat the screen shows; a new value is a new device object.
    late ValueNotifier<ThermostatDeviceView> shown;

    Future<void> mount(
      WidgetTester tester, {
      bool square = false,
      List<num> heating = const [10, 28],
    }) async {
      if (square) {
        await squareScreen(tester);
      } else {
        await tester.binding.setSurfaceSize(const Size(1280, 800));
        addTearDown(() => tester.binding.setSurfaceSize(null));
      }
      shown = ValueNotifier(thermostat('a', heating: heating));
      addTearDown(shown.dispose);
      await tester.pumpWidget(
        thermostatApp(
          ValueListenableBuilder<ThermostatDeviceView>(
            valueListenable: shown,
            builder: (context, device, _) =>
                VirtualThermostatDeviceDetail(device: device),
          ),
        ),
      );
      await settle(tester);
      await settle(tester);
      addTearDown(() => tester.pumpWidget(const SizedBox()));
    }

    CircularControlDial dial(WidgetTester tester) =>
        tester.widget(find.byKey(const ValueKey('thermostat-dial')));

    testWidgets('the dial waits for the comfort state before it writes', (
      tester,
    ) async {
      // Eco holds the target, but the comfort read fails: whether a preset
      // holds is not known, so a manual write could change nothing.
      server.state = configured(
        userOff: false,
        override: false,
        selected: 'eco',
      );
      server.intercept = (options, handler) {
        if (!options.path.endsWith('/comfort')) return false;
        handler.reject(
          DioException(
            requestOptions: options,
            type: DioExceptionType.connectionError,
          ),
        );
        return true;
      };
      await mount(tester);
      expect(dial(tester).enabled, isFalse);
      await tester.tap(plus);
      await tester.pump(const Duration(milliseconds: 600));
      await settle(tester);
      expect(commands, isEmpty);
      expect(server.writes, isEmpty);

      // The comfort state arrives: Eco holds, so an edit asks how long.
      // The poll reads it again within five seconds.
      server.intercept = null;
      await tester.pump(const Duration(seconds: 5));
      await settle(tester);
      expect(dial(tester).enabled, isTrue);
      await raise(tester);
      expect(
        find.byKey(const ValueKey('thermostat-keep-picker')),
        findsOneWidget,
      );
      expect(commands, isEmpty);
    });

    testWidgets('a failed comfort read says no data, not a failed command', (
      tester,
    ) async {
      server.state = configured(userOff: false, override: false);
      server.intercept = (options, handler) {
        if (!options.path.endsWith('/comfort')) return false;
        handler.reject(
          DioException(
            requestOptions: options,
            type: DioExceptionType.connectionError,
          ),
        );
        return true;
      };
      await mount(tester);
      expect(dial(tester).enabled, isFalse);
      expect(statusText(tester), 'No data');
      expect(
        tester
            .widget<ThermostatStatusLine>(
              find.byKey(const ValueKey('thermostat-status')),
            )
            .outcome,
        AppOutcome.unavailable,
      );
      await expectDetail(tester, 'Comfort preset', 'No data');
      await expectDetail(tester, 'Last command', null);
    });

    testWidgets('Manual edits the setpoint within the property bounds', (
      tester,
    ) async {
      server.state = configured(userOff: false, override: false);
      await mount(tester);
      // The comfort range is 0–30 °C; the setpoint property takes 10–28.
      expect(dial(tester).minValue, 10);
      expect(dial(tester).maxValue, 28);
      await raise(tester);
      expect(commands.single.single.propertyId, 'virtual-target');
      expect(commands.single.single.value, 21.5);
    });

    testWidgets('a display in Fahrenheit shows and edits in Fahrenheit', (
      tester,
    ) async {
      locator
        ..registerSingleton<DisplayRepository>(FahrenheitDisplay())
        ..registerSingleton<ConfigModuleService>(NoConfig());
      addTearDown(() async {
        await locator.unregister<DisplayRepository>();
        await locator.unregister<ConfigModuleService>();
      });
      server.state = configured(userOff: false, override: false);
      await mount(tester);
      // 10–28 °C in whole degrees Fahrenheit, 21 °C on them.
      expect(dial(tester).minValue, 50);
      expect(dial(tester).maxValue, 82);
      expect(dial(tester).value, 70);
      expect(dial(tester).step, 1);
      expect(dial(tester).temperatureUnitSymbol, '°F');
      await expectDetail(tester, 'Target', '69.8 °F');
      await closeDetails(tester);
      final presets = tester.widget<ThermostatPresetRow>(
        find.byKey(const ValueKey('thermostat-presets')),
      );
      expect(
        presets.presets.map((preset) => preset.temperature).nonNulls,
        everyElement(endsWith(' °F')),
      );
      // 71 °F is 21.67 °C: the property takes 21.5 on its 0.5 grid.
      await raise(tester);
      expect(commands.single.single.propertyId, 'virtual-target');
      expect(commands.single.single.value, 21.5);
    });

    testWidgets('an override takes the comfort range', (tester) async {
      server.state = configured(
        userOff: false,
        override: false,
        selected: 'eco',
      );
      await mount(tester);
      expect(dial(tester).minValue, 0);
      expect(dial(tester).maxValue, 30);
    });

    testWidgets('the square ends a running override from its row', (
      tester,
    ) async {
      server.state = configured(userOff: false);
      await mount(tester, square: true);
      final row = find.byKey(const ValueKey('thermostat-square-override'));
      expect(row, findsOneWidget);
      expect(
        find.descendant(of: row, matching: find.textContaining('17.0 °C')),
        findsOneWidget,
      );
      await tester.tap(find.descendant(of: row, matching: find.text('Cancel')));
      await settle(tester);
      expect(server.posts.single, '$_base/a/comfort/override/cancel');
      expect(server.writes.single['override_id'], 'override-id');
      expect(row, findsNothing);
    });

    testWidgets('the square ends an override from the presets when an outcome '
        'takes its row', (tester) async {
      server.state = configured(userOff: false);
      server.refuse = 409;
      await mount(tester, square: true);
      final rail = find.byKey(const ValueKey('thermostat-rail-presets'));
      await tester.tap(rail);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Eco').last);
      await settle(tester);
      // "Changed elsewhere" holds the one row; the override row is gone.
      expect(statusText(tester), 'Changed elsewhere');
      expect(
        find.byKey(const ValueKey('thermostat-square-override')),
        findsNothing,
      );

      server.refuse = null;
      server.writes.clear();
      server.paths.clear();
      await tester.tap(rail);
      await tester.pumpAndSettle();
      await tester.tap(find.text('End override'));
      await settle(tester);
      expect(server.posts.single, '$_base/a/comfort/override/cancel');
      expect(server.writes.single['override_id'], 'override-id');
    });

    testWidgets('a square turned off still ends a running override', (
      tester,
    ) async {
      // The user OFF holds, and an override still runs: the rail keeps the
      // presets beside Turn on.
      server
        ..state = configured()
        ..requestedMode = 'off';
      await mount(tester, square: true);
      expect(
        find.byKey(const ValueKey('thermostat-rail-turn-on')),
        findsOneWidget,
      );
      await tester.tap(find.byKey(const ValueKey('thermostat-rail-presets')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('End override'));
      await settle(tester);
      expect(server.posts.single, '$_base/a/comfort/override/cancel');
      expect(server.writes.single['override_id'], 'override-id');
    });

    testWidgets('a chooser left open when another thermostat is shown '
        'closes and reaches nothing', (tester) async {
      server.state = configured(userOff: false, override: false);
      await mount(tester, square: true);
      await tester.tap(find.byKey(const ValueKey('thermostat-rail-presets')));
      await tester.pumpAndSettle();
      expect(find.byType(AppDialog), findsOneWidget);

      server
        ..paths.clear()
        ..state = configured(controller: 'b', userOff: false, override: false);
      shown.value = thermostat('b');
      await settle(tester);
      await tester.pumpAndSettle();
      // The chooser was made for "a": it goes, and nothing of it reaches
      // "b", whose comfort state is read.
      expect(find.byType(AppDialog), findsNothing);
      expect(server.paths, contains('GET $_base/b/comfort'));
      expect(server.writes, isEmpty);
      expect(commands, isEmpty);
      // "b"'s own chooser takes a choice, and sends it to "b".
      await tester.tap(find.byKey(const ValueKey('thermostat-rail-presets')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Eco'));
      await settle(tester);
      expect(server.posts, ['$_base/b/comfort/selection']);
      expect(server.writes.single['preset'], 'eco');
    });

    testWidgets('an override answered after another thermostat is shown '
        'leaves that one\'s dial alone', (tester) async {
      server.state = configured(
        userOff: false,
        override: false,
        selected: 'eco',
      );
      final held = <VoidCallback>[];
      server.intercept = (options, handler) {
        if (options.method != 'POST' ||
            !options.path.endsWith('/comfort/override')) {
          return false;
        }
        held.add(
          () => handler.resolve(
            Response(
              requestOptions: options,
              statusCode: 200,
              data: {'data': jsonDecode(jsonEncode(server.state))},
            ),
          ),
        );
        return true;
      };
      await mount(tester);
      final picker = find.byKey(const ValueKey('thermostat-keep-picker'));
      await raise(tester);
      tester.widget<ThermostatDurationPicker>(picker).onKeep!(
        ThermostatOverrideDuration.hour1,
      );
      await settle(tester);
      expect(held, hasLength(1));

      // Thermostat "b", where Eco holds too: an edit opens its own picker.
      server.state = configured(
        controller: 'b',
        userOff: false,
        override: false,
        selected: 'eco',
      );
      shown.value = thermostat('b');
      await settle(tester);
      await settle(tester);
      await raise(tester);
      expect(picker, findsOneWidget);
      final draft = dial(tester).value;

      // The answer for "a" arrives: "b" keeps its picker and its draft.
      held.single();
      await settle(tester);
      expect(picker, findsOneWidget);
      expect(dial(tester).value, draft);
    });

    testWidgets('a mode chosen after the thermostat locked is not sent', (
      tester,
    ) async {
      server
        ..state = configured(userOff: false, override: false)
        ..modeSetting = true;
      await mount(tester, square: true);
      await tester.tap(find.byKey(const ValueKey('thermostat-rail-mode')));
      await tester.pumpAndSettle();
      expect(find.byType(AppDialog), findsOneWidget);

      // Locked elsewhere while the chooser is open: the next read says so.
      server.locked = true;
      shown.value = thermostat('a');
      await settle(tester);
      await settle(tester);
      await tester.tap(
        find.descendant(of: find.byType(AppDialog), matching: find.text('Off')),
      );
      await settle(tester);
      expect(commands, isEmpty);
    });

    testWidgets('a branch only the runtime reports still takes the mode', (
      tester,
    ) async {
      // The policy names no setpoint; the runtime reports the heating one,
      // so the mode row offers Heat and Off.
      server
        ..state = configured(userOff: false, override: false)
        ..modeSetting = true
        ..policySetpoints = false;
      await mount(tester, square: true);
      await tester.tap(find.byKey(const ValueKey('thermostat-rail-mode')));
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(of: find.byType(AppDialog), matching: find.text('Off')),
      );
      await settle(tester);
      expect(commands.single.single.propertyId, 'virtual-enable');
      expect(commands.single.single.value, false);
    });

    testWidgets('in Auto in Fahrenheit each thumb keeps to its own range', (
      tester,
    ) async {
      locator
        ..registerSingleton<DisplayRepository>(FahrenheitDisplay())
        ..registerSingleton<ConfigModuleService>(NoConfig());
      addTearDown(() async {
        await locator.unregister<DisplayRepository>();
        await locator.unregister<ConfigModuleService>();
      });
      server
        ..state['configuration'] = null
        ..requestedMode = 'auto'
        ..coolingSetpoint = 25;
      final handle = tester.ensureSemantics();
      await mount(tester);
      // Heating 10–28 °C and cooling 15.5–30 °C, in whole degrees inside each.
      expect(dial(tester).minValue, 50);
      expect(dial(tester).maxValue, 86);
      expect(dial(tester).thumbMinValue, 50);
      expect(dial(tester).thumbMaxValue, 82);
      expect(dial(tester).secondMinValue, 60);
      expect(dial(tester).secondMaxValue, 86);
      expect(dial(tester).secondValue, 77);
      tester.semantics.performAction(
        find.semantics.byLabel('Cooling setpoint'),
        SemanticsAction.increase,
      );
      await tester.pump(const Duration(milliseconds: 600));
      await settle(tester);
      // 78 °F is 25.56 °C: cooling's grid from 15.5 in whole degrees takes 25.5.
      final cooling = [
        for (final batch in commands)
          for (final item in batch)
            if (item.propertyId == 'virtual-cool') item.value,
      ];
      expect(cooling.last, 25.5);
      handle.dispose();
    });

    void fahrenheitDisplay() {
      locator
        ..registerSingleton<DisplayRepository>(FahrenheitDisplay())
        ..registerSingleton<ConfigModuleService>(NoConfig());
      addTearDown(() async {
        await locator.unregister<DisplayRepository>();
        await locator.unregister<ConfigModuleService>();
      });
    }

    testWidgets('a Fahrenheit degree that lands back on a 1 °C grid moves one '
        'step', (tester) async {
      fahrenheitDisplay();
      server
        ..state['configuration'] = null
        ..requestedMode = 'auto'
        ..coolingSetpoint = 25.5;
      final handle = tester.ensureSemantics();
      await mount(tester);
      expect(dial(tester).secondValue, 78);
      tester.semantics.performAction(
        find.semantics.byLabel('Cooling setpoint'),
        SemanticsAction.decrease,
      );
      await tester.pump(const Duration(milliseconds: 600));
      await settle(tester);
      // 77 °F is 25 °C, which cooling's grid from 15.5 rounds back to 25.5:
      // the step goes on to 24.5.
      final cooling = [
        for (final batch in commands)
          for (final item in batch)
            if (item.propertyId == 'virtual-cool') item.value,
      ];
      expect(cooling.last, 24.5);
      handle.dispose();
    });

    testWidgets('a Fahrenheit step back to the grid never crosses the other '
        'target', (tester) async {
      fahrenheitDisplay();
      server
        ..state['configuration'] = null
        ..requestedMode = 'auto'
        ..heatingSetpoint = 25
        ..coolingSetpoint = 25.5;
      final handle = tester.ensureSemantics();
      await mount(tester);
      expect(dial(tester).value, 77);
      expect(dial(tester).secondValue, 78);
      tester.semantics.performAction(
        find.semantics.byLabel('Cooling setpoint'),
        SemanticsAction.decrease,
      );
      await tester.pump(const Duration(milliseconds: 600));
      await settle(tester);
      // 77 °F goes back to 25.5 °C and one step on to 24.5 °C, below
      // heating's 25 °C: nothing is sent and the dial goes back.
      expect(commands, isEmpty);
      expect(dial(tester).secondValue, 78);
      handle.dispose();
    });

    testWidgets('in Auto a cooling target inside the band is never sent', (
      tester,
    ) async {
      server
        ..state['configuration'] = null
        ..requestedMode = 'auto'
        ..heatingSetpoint = 24
        ..coolingSetpoint = 25.5
        ..neutralMargin = 1;
      final handle = tester.ensureSemantics();
      await mount(tester);
      tester.semantics.performAction(
        find.semantics.byLabel('Cooling setpoint'),
        SemanticsAction.decrease,
      );
      await tester.pump(const Duration(milliseconds: 600));
      await settle(tester);
      // 24.5 °C is half a degree above heating: the controller keeps one.
      expect(commands, isEmpty);
      expect(dial(tester).secondValue, 25.5);
      handle.dispose();
    });

    testWidgets('a range with one whole Fahrenheit degree shows a still dial', (
      tester,
    ) async {
      fahrenheitDisplay();
      server.state = configured(userOff: false, override: false);
      // 20–20.4 °C is 68–68.72 °F: 68 is its one whole degree.
      await mount(tester, heating: const [20, 20.4]);
      expect(tester.takeException(), isNull);
      expect(dial(tester).enabled, isFalse);
      expect(dial(tester).minValue, closeTo(68, 0.01));
      expect(dial(tester).maxValue, closeTo(68.72, 0.01));
    });

    testWidgets('a range with no whole Fahrenheit degree shows a still dial', (
      tester,
    ) async {
      fahrenheitDisplay();
      server.state = configured(userOff: false, override: false);
      // 20.1–20.2 °C is 68.18–68.36 °F.
      await mount(tester, heating: const [20.1, 20.2]);
      expect(tester.takeException(), isNull);
      expect(dial(tester).enabled, isFalse);
      expect(dial(tester).minValue, closeTo(68.18, 0.01));
      expect(dial(tester).maxValue, closeTo(68.36, 0.01));
      expect(dial(tester).value, closeTo(68.36, 0.01));
    });

    testWidgets('in Auto each thumb keeps to its own range\'s grid', (
      tester,
    ) async {
      server
        ..state['configuration'] = null
        ..requestedMode = 'auto'
        ..coolingSetpoint = 25;
      final handle = tester.ensureSemantics();
      await mount(tester);
      // One arc from 10 °C; cooling's grid starts at 15.5.
      expect(dial(tester).minValue, 10);
      expect(dial(tester).stepOrigin, 10);
      expect(dial(tester).secondStepOrigin, 15.5);
      tester.semantics.performAction(
        find.semantics.byLabel('Cooling setpoint'),
        SemanticsAction.increase,
      );
      await tester.pump(const Duration(milliseconds: 600));
      await settle(tester);
      // 25 is off cooling's grid: one step up lands on 25.5, not 26.
      final cooling = [
        for (final batch in commands)
          for (final item in batch)
            if (item.propertyId == 'virtual-cool') item.value,
      ];
      expect(cooling.last, 25.5);
      handle.dispose();
    });
  });
}
