import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_layout.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/models/device.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_permission_type.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/locked.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import 'virtual_thermostat_details.dart';

class MockDevicesService extends Mock implements DevicesService {}

void main() {
  setUpAll(registerThermostatTestServices);

  cachedSourceDeadlineTests();
  sameIdMappedViewLifecycleTests();
  testWidgets('shows requested heat separately from suspended physical output', (
    tester,
  ) async {
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
    // Comfort has its own HTTP lifecycle; these regressions count the mode/runtime pair.
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (options.path.endsWith('/comfort')) {
            handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {
                  'data': {
                    'controller': options.path
                        .split('/')
                        .reversed
                        .skip(1)
                        .first,
                    'revision': 1,
                    'graph_revision': 1,
                    'configuration': null,
                    'effective': {'source': 'manual', 'preset': null},
                    'clock_policy': 'server-policy',
                  },
                },
              ),
            );
          } else {
            handler.next(options);
          }
        },
      ),
    );
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          final runtime = options.path.endsWith('/runtime');
          handler.resolve(
            Response<Map<String, dynamic>>(
              requestOptions: options,
              statusCode: 200,
              data: {
                'data': runtime
                    ? {
                        'configuration_revision': 1,
                        'requested_mode': 'heat',
                        'heating_setpoint': 21.0,
                        'cooling_setpoint': null,
                        'current_temperature': 19.5,
                        'floor_temperature': 29.0,
                        'floor_latched': true,
                        'readiness': 'suspended',
                        'reasons': ['floor limit reached'],
                        'inputs': [
                          {
                            'binding': 'ambient',
                            'role': 'ambient',
                            'source_kind': 'physical',
                            'status': 'stale',
                            'quality': 'unavailable',
                            'age_seconds': 120,
                            'maximum_age_seconds': 60,
                          },
                          {
                            'binding': 'floor',
                            'role': 'floor',
                            'source_kind': 'derived',
                            'status': 'unavailable',
                            'quality': 'unavailable',
                            'maximum_age_seconds': 30,
                            'reasons': ['source_fault'],
                          },
                          {
                            'binding': 'contact',
                            'role': 'contact',
                            'source_kind': 'unknown',
                            'status': 'missing',
                            'quality': 'unavailable',
                            'maximum_age_seconds': 60,
                          },
                        ],
                        'branches': [
                          {'role': 'heating', 'activity': 'off'},
                        ],
                      }
                    : {
                        'revision': 1,
                        'requested_mode': 'heat',
                        'locked': false,
                        'policy': {
                          'heatingSetpoint': 21.0,
                          'coolingSetpoint': null,
                        },
                        'settings': [],
                      },
              },
            ),
          );
        },
      ),
    );
    locator.registerSingleton<Dio>(dio);
    addTearDown(() => locator.unregister<Dio>());

    final device = ThermostatDeviceView(
      id: 'controller',
      type: 'virtual',
      name: 'Room thermostat',
      channels: const [],
    );
    await tester.pumpWidget(
      thermostatApp(VirtualThermostatDeviceDetail(device: device)),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.byType(HeaderBackButton), findsOneWidget);
    await expectDetail(tester, 'Mode', 'Heat');
    await expectDetail(tester, 'Controller', 'Paused');
    await closeDetails(tester);
    // The floor guard holds heating: a note, not a hidden code.
    expect(
      find.text('The floor is too warm. Heating is held off.'),
      findsOneWidget,
    );
    final rows = await details(tester);
    expect(rows['Doing'], 'Paused');
    expect(rows['Why'], 'Floor too warm');
    expect(rows['Controller'], 'Paused');
    // A relay with no reading is unknown, never assumed off.
    expect(rows['Relay'], 'No data');
    expect(rows['Room sensor'], 'Too old');
    expect(rows['Floor sensor'], 'No data');
    expect(rows['Window contact'], 'Missing');
    // A stale reading is never shown as the room temperature.
    expect(rows['Room temperature'], 'No data');
    expect(await detail(tester, 'Room temperature'), isNot('19.5 °C'));
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
  });
  staleDeviceResponseTest();
  staleDeviceResponseTest(sameId: true);
  disposePendingCommandTest();
  commandSupersedesPollTest();
}

void commandSupersedesPollTest() {
  testWidgets('accepted command refresh supersedes an older pending poll', (
    tester,
  ) async {
    final service = MockDevicesService();
    when(
      () => service.setMultiplePropertyValues(
        properties: any(named: 'properties'),
        context: any(named: 'context'),
        requireAtomicBatch: any(named: 'requireAtomicBatch'),
      ),
    ).thenAnswer((_) async => true);
    locator.registerSingleton<DevicesService>(service);
    addTearDown(() => locator.unregister<DevicesService>());

    final heldPoll = <String, RequestInterceptorHandler>{};
    var holdPoll = false;
    var afterCommand = false;
    var requests = 0;
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
    // Comfort has its own HTTP lifecycle; these regressions count the mode/runtime pair.
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (options.path.endsWith('/comfort')) {
            handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {
                  'data': {
                    'controller': options.path
                        .split('/')
                        .reversed
                        .skip(1)
                        .first,
                    'revision': 1,
                    'graph_revision': 1,
                    'configuration': null,
                    'effective': {'source': 'manual', 'preset': null},
                    'clock_policy': 'server-policy',
                  },
                },
              ),
            );
          } else {
            handler.next(options);
          }
        },
      ),
    );
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          requests++;
          if (holdPoll && !afterCommand) {
            heldPoll[options.path] = handler;
            return;
          }
          handler.resolve(
            Response<Map<String, dynamic>>(
              requestOptions: options,
              statusCode: 200,
              data: {
                'data': options.path.endsWith('/runtime')
                    ? {
                        'configuration_revision': 1,
                        'requested_mode': afterCommand ? 'heat' : 'off',
                        'readiness': 'draft',
                        'reasons': [],
                      }
                    : {
                        'revision': 1,
                        'requested_mode': afterCommand ? 'heat' : 'off',
                        'locked': false,
                        'policy': {
                          'heatingSetpoint': null,
                          'coolingSetpoint': null,
                        },
                        'settings': [
                          {'setting': 'locked', 'property': 'locked'},
                        ],
                      },
              },
            ),
          );
        },
      ),
    );
    locator.registerSingleton<Dio>(dio);
    addTearDown(() => locator.unregister<Dio>());

    final device = ThermostatDeviceView(
      id: 'controller',
      type: 'virtual',
      name: 'Thermostat',
      channels: [
        ThermostatChannelView(
          id: 'thermostat',
          type: 'virtual',
          device: 'controller',
          properties: [
            LockedChannelPropertyView(
              id: 'locked',
              type: 'virtual',
              channel: 'thermostat',
              permission: const [DevicesModulePermissionType.rw],
            ),
          ],
        ),
      ],
    );
    await tester.pumpWidget(
      thermostatApp(VirtualThermostatDeviceDetail(device: device)),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    await expectDetail(tester, 'Mode', 'Off');
    expect(requests, 2);

    holdPoll = true;
    await tester.pump(const Duration(seconds: 5));
    await tester.pump(const Duration(milliseconds: 100));
    expect(heldPoll, hasLength(2));
    expect(requests, 4);

    afterCommand = true;
    await tester.tap(find.byKey(const ValueKey('thermostat-child-lock')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(requests, 6);
    await expectDetail(tester, 'Mode', 'Heat');

    for (final entry in heldPoll.entries) {
      entry.value.resolve(
        Response<Map<String, dynamic>>(
          requestOptions: RequestOptions(path: entry.key),
          statusCode: 200,
          data: {
            'data': entry.key.endsWith('/runtime')
                ? {
                    'configuration_revision': 1,
                    'requested_mode': 'off',
                    'readiness': 'draft',
                    'reasons': [],
                  }
                : {
                    'revision': 1,
                    'requested_mode': 'off',
                    'locked': false,
                    'policy': {
                      'heatingSetpoint': null,
                      'coolingSetpoint': null,
                    },
                    'settings': [
                      {'setting': 'locked', 'property': 'locked'},
                    ],
                  },
          },
        ),
      );
    }
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    await expectDetail(tester, 'Mode', 'Heat');
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
  });
}

void disposePendingCommandTest() {
  testWidgets('does not update disposed detail when a command completes', (
    tester,
  ) async {
    final pendingCommand = Completer<bool>();
    final service = MockDevicesService();
    when(
      () => service.setMultiplePropertyValues(
        properties: any(named: 'properties'),
        context: any(named: 'context'),
        requireAtomicBatch: any(named: 'requireAtomicBatch'),
      ),
    ).thenAnswer((_) => pendingCommand.future);
    locator.registerSingleton<DevicesService>(service);
    addTearDown(() => locator.unregister<DevicesService>());

    final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
    // Comfort has its own HTTP lifecycle; these regressions count the mode/runtime pair.
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (options.path.endsWith('/comfort')) {
            handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {
                  'data': {
                    'controller': options.path
                        .split('/')
                        .reversed
                        .skip(1)
                        .first,
                    'revision': 1,
                    'graph_revision': 1,
                    'configuration': null,
                    'effective': {'source': 'manual', 'preset': null},
                    'clock_policy': 'server-policy',
                  },
                },
              ),
            );
          } else {
            handler.next(options);
          }
        },
      ),
    );
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          handler.resolve(
            Response<Map<String, dynamic>>(
              requestOptions: options,
              statusCode: 200,
              data: {
                'data': options.path.endsWith('/runtime')
                    ? {
                        'configuration_revision': 1,
                        'requested_mode': 'off',
                        'readiness': 'draft',
                        'reasons': [],
                      }
                    : {
                        'revision': 1,
                        'requested_mode': 'off',
                        'locked': false,
                        'policy': {
                          'heatingSetpoint': null,
                          'coolingSetpoint': null,
                        },
                        'settings': [
                          {'setting': 'locked', 'property': 'locked'},
                        ],
                      },
              },
            ),
          );
        },
      ),
    );
    locator.registerSingleton<Dio>(dio);
    addTearDown(() => locator.unregister<Dio>());

    final device = ThermostatDeviceView(
      id: 'controller',
      type: 'virtual',
      name: 'Thermostat',
      channels: [
        ThermostatChannelView(
          id: 'thermostat',
          type: 'virtual',
          device: 'controller',
          properties: [
            LockedChannelPropertyView(
              id: 'locked',
              type: 'virtual',
              channel: 'thermostat',
              permission: const [DevicesModulePermissionType.rw],
            ),
          ],
        ),
      ],
    );
    await tester.pumpWidget(
      thermostatApp(VirtualThermostatDeviceDetail(device: device)),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.byKey(const ValueKey('thermostat-child-lock')));
    await tester.pump();
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
    pendingCommand.complete(true);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}

// A detail State is reused when navigation changes between virtual thermostats.
// The older network response must never replace the new device's state.
void staleDeviceResponseTest({bool sameId = false}) {
  testWidgets(
    'discards an earlier device response after ${sameId ? 'the same device model' : 'the device'} changes',
    (tester) async {
      final pending = <String, List<RequestInterceptorHandler>>{};
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
      // Comfort has its own HTTP lifecycle; these regressions count the mode/runtime pair.
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            if (options.path.endsWith('/comfort')) {
              handler.resolve(
                Response(
                  requestOptions: options,
                  statusCode: 200,
                  data: {
                    'data': {
                      'controller': options.path
                          .split('/')
                          .reversed
                          .skip(1)
                          .first,
                      'revision': 1,
                      'graph_revision': 1,
                      'configuration': null,
                      'effective': {'source': 'manual', 'preset': null},
                      'clock_policy': 'server-policy',
                    },
                  },
                ),
              );
            } else {
              handler.next(options);
            }
          },
        ),
      );
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            (pending[options.path] ??= []).add(handler);
          },
        ),
      );
      locator.registerSingleton<Dio>(dio);
      addTearDown(() => locator.unregister<Dio>());

      final oldDevice = ThermostatDeviceView(
        id: 'old',
        type: 'virtual',
        name: 'Old',
        channels: const [],
      );
      final newDevice = ThermostatDeviceView(
        id: sameId ? 'old' : 'new',
        type: 'virtual',
        name: 'New',
        channels: const [],
      );
      await tester.pumpWidget(
        thermostatApp(VirtualThermostatDeviceDetail(device: oldDevice)),
      );
      await tester.pump();
      await tester.pumpWidget(
        thermostatApp(VirtualThermostatDeviceDetail(device: newDevice)),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(
        pending.keys,
        contains(
          '/plugins/devices-virtual/producers/thermostats/${newDevice.id}',
        ),
      );

      void complete(String device, String mode, {int index = 0}) {
        final path = '/plugins/devices-virtual/producers/thermostats/$device';
        for (final suffix in ['', '/runtime']) {
          final options = RequestOptions(path: '$path$suffix');
          pending['$path$suffix']![index].resolve(
            Response<Map<String, dynamic>>(
              requestOptions: options,
              statusCode: 200,
              data: {
                'data': {
                  'requested_mode': mode,
                  if (suffix.isEmpty) ...{
                    'revision': 1,
                    'locked': false,
                    'policy': {
                      'heatingSetpoint': null,
                      'coolingSetpoint': null,
                    },
                    'settings': [],
                  } else ...{
                    'configuration_revision': 1,
                    'readiness': 'suspended',
                    'reasons': [],
                  },
                },
              },
            ),
          );
        }
      }

      complete(newDevice.id, 'off', index: sameId ? 1 : 0);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      complete('old', 'heat');
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      await expectDetail(tester, 'Mode', 'Off');
      expect(await detail(tester, 'Mode'), isNot('Heat'));
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpAndSettle();
    },
  );
}

void cachedSourceDeadlineTests() {
  for (final role in ['ambient', 'floor', 'contact']) {
    for (final gap in ['omitted', 'mismatched']) {
      testWidgets(
        '$role runtime property $gap cannot recover at the same sample in actual detail',
        (tester) async {
          final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
          final initial = DateTime.now().subtract(
            const Duration(milliseconds: 10),
          );
          final expiry = initial.add(const Duration(minutes: 1));
          var stamp = initial;
          var broken = false;
          var reads = 0;
          Map declared(String id, String sourceRole) => {
            'id': id,
            'role': sourceRole,
            'source_identity': id,
            'source_property': 'property-$id',
          };
          Map diagnostic(String id, String sourceRole) => {
            'binding': id,
            'role': sourceRole,
            if (!(broken && sourceRole == role && gap == 'omitted'))
              'source_property':
                  broken && sourceRole == role && gap == 'mismatched'
                  ? 'wrong-property'
                  : 'property-$id',
            'source_kind': 'physical',
            'status': 'fresh',
            'quality': 'good',
            'sampled_at': (sourceRole == role ? stamp : initial)
                .toIso8601String(),
            'expires_at': expiry.toIso8601String(),
            'age_seconds': 0,
            'maximum_age_seconds': 60,
          };
          dio.interceptors.add(
            InterceptorsWrapper(
              onRequest: (options, handler) {
                final runtime = options.path.endsWith('/runtime'),
                    comfort = options.path.endsWith('/comfort');
                if (runtime) reads++;
                handler.resolve(
                  Response(
                    requestOptions: options,
                    statusCode: 200,
                    data: {
                      'data': comfort
                          ? {
                              'controller': 'controller',
                              'revision': 1,
                              'graph_revision': 1,
                              'configuration': null,
                              'effective': {'source': 'manual'},
                            }
                          : runtime
                          ? {
                              'configuration_revision': 1,
                              'readiness': 'ready',
                              'current_temperature': 19.5,
                              'floor_temperature': 22,
                              'inputs': [
                                diagnostic('ambient', 'ambient'),
                                if (role != 'ambient') diagnostic(role, role),
                              ],
                              'branches': [],
                            }
                          : {
                              'revision': 1,
                              'locked': false,
                              'policy': {},
                              'settings': [],
                              'actuators': [],
                              'sources': [
                                declared('ambient', 'ambient'),
                                if (role != 'ambient') declared(role, role),
                              ],
                            },
                    },
                  ),
                );
              },
            ),
          );
          locator.registerSingleton<Dio>(dio);
          addTearDown(() => locator.unregister<Dio>());
          addTearDown(() async {
            await tester.pumpWidget(const SizedBox());
            await tester.pumpAndSettle();
          });
          await tester.binding.setSurfaceSize(const Size(1200, 4000));
          addTearDown(() => tester.binding.setSurfaceSize(null));
          await tester.pumpWidget(
            thermostatApp(
              VirtualThermostatDeviceDetail(
                device: ThermostatDeviceView(
                  id: 'controller',
                  type: 'virtual',
                  name: 'Room',
                  channels: const [],
                ),
              ),
            ),
          );
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 100));
          expect(reads, 1);
          await expectDetail(tester, 'Controller', 'Ready');
          if (role == 'ambient') {
            await expectDetail(tester, 'Room temperature', '19.5 °C');
          }
          if (role == 'floor') {
            await expectDetail(tester, 'Floor temperature', '22.0 °C');
          }
          broken = true;
          await tester.pump(const Duration(seconds: 3));
          await tester.pump();
          expect(reads, 2);
          await expectDetail(tester, 'Controller', 'No data');
          if (role == 'ambient') {
            expect(await detail(tester, 'Room temperature'), isNot('19.5 °C'));
          }
          if (role == 'floor') {
            expect(await detail(tester, 'Floor temperature'), isNot('22.0 °C'));
          }
          broken = false;
          // Restoring the property without a publication must not resurrect S.
          await tester.pump(const Duration(seconds: 3));
          await tester.pump();
          expect(reads, 3);
          await expectDetail(tester, 'Controller', 'No data');
          if (role == 'ambient') {
            expect(await detail(tester, 'Room temperature'), isNot('19.5 °C'));
          }
          if (role == 'floor') {
            expect(await detail(tester, 'Floor temperature'), isNot('22.0 °C'));
          }
          stamp = DateTime.now();
          expect(stamp.isAfter(initial), isTrue);
          await tester.pump(const Duration(seconds: 3));
          await tester.pump();
          expect(reads, 4);
          await expectDetail(tester, 'Controller', 'Ready');
          if (role == 'ambient') {
            await expectDetail(tester, 'Room temperature', '19.5 °C');
          }
          if (role == 'floor') {
            await expectDetail(tester, 'Floor temperature', '22.0 °C');
          }
          await tester.pumpWidget(const SizedBox());
          await tester.pumpAndSettle();
        },
      );
    }
  }

  for (final role in ['member', 'ambient', 'floor', 'contact', 'contacts']) {
    testWidgets(
      'cached $role HTTP before an expired frame cannot renew its original monotonic deadline',
      (tester) async {
        final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
        final initial = DateTime.now().subtract(
          const Duration(milliseconds: 10),
        );
        var stamp = initial;
        Map diagnostic(
          String binding,
          String inputRole, {
          bool longLived = false,
        }) => {
          'binding': binding,
          'role': inputRole,
          'source_property': binding,
          'source_kind': 'physical',
          'status': 'fresh',
          'quality': 'good',
          'sampled_at': (longLived ? initial : stamp).toIso8601String(),
          'expires_at':
              (longLived
                      ? initial.add(const Duration(minutes: 1))
                      : stamp.add(const Duration(seconds: 2)))
                  .toIso8601String(),
          'age_seconds': 0,
          'maximum_age_seconds': longLived ? 60 : 2,
        };
        Map declared(String binding, String inputRole) => {
          'id': binding,
          'role': inputRole,
          'source_property': binding,
          'source_identity': binding,
        };
        final member = {
          'id': 'one',
          'role': 'heating',
          'state': 'reserved',
          'source_identity': 'relay',
          'physical_identity': 'relay',
          'protection': {'source_identity': 'floor-sensor'},
        };
        dio.interceptors.add(
          InterceptorsWrapper(
            onRequest: (options, handler) {
              final comfort = options.path.endsWith('/comfort'),
                  runtime = options.path.endsWith('/runtime');
              handler.resolve(
                Response(
                  requestOptions: options,
                  statusCode: 200,
                  data: {
                    'data': comfort
                        ? {
                            'controller': 'controller',
                            'revision': 1,
                            'graph_revision': 1,
                            'configuration': null,
                            'effective': {'source': 'manual'},
                          }
                        : runtime
                        ? {
                            'configuration_revision': 1,
                            'requested_mode': 'heat',
                            'readiness': 'ready',
                            'reasons': [],
                            'current_temperature': 19.5,
                            'floor_temperature': 22,
                            'inputs': [
                              diagnostic(
                                'ambient',
                                'ambient',
                                longLived: role != 'ambient',
                              ),
                              if (role == 'floor' || role == 'contact')
                                diagnostic(role, role),
                              if (role == 'contacts') ...[
                                diagnostic(
                                  'contact-a',
                                  'contact',
                                  longLived: true,
                                ),
                                diagnostic('contact-b', 'contact'),
                              ],
                            ],
                            'branches': [
                              if (role == 'member')
                                {
                                  'claim': 'one',
                                  'physical_identity': 'relay',
                                  'role': 'heating',
                                  'activity': 'off',
                                  'protection': {
                                    ...diagnostic('floor-sensor', 'floor'),
                                    'claim': 'one',
                                    'source_identity': 'floor-sensor',
                                    'temperature': 20,
                                    'ready': true,
                                    'latched': false,
                                  },
                                },
                            ],
                          }
                        : {
                            'revision': 1,
                            'locked': false,
                            'policy': {'heatingSetpoint': 21},
                            'settings': [],
                            'sources': [
                              declared('ambient', 'ambient'),
                              if (role == 'floor' || role == 'contact')
                                declared(role, role),
                              if (role == 'contacts') ...[
                                declared('contact-a', 'contact'),
                                declared('contact-b', 'contact'),
                              ],
                            ],
                            'actuators': [if (role == 'member') member],
                          },
                  },
                ),
              );
            },
          ),
        );
        locator.registerSingleton<Dio>(dio);
        addTearDown(() => locator.unregister<Dio>());
        addTearDown(() async {
          await tester.pumpWidget(const SizedBox());
          await tester.pumpAndSettle();
        });
        await tester.binding.setSurfaceSize(const Size(1200, 4000));
        addTearDown(() => tester.binding.setSurfaceSize(null));
        await tester.pumpWidget(
          thermostatApp(
            VirtualThermostatDeviceDetail(
              device: ThermostatDeviceView(
                id: 'controller',
                type: 'virtual',
                name: 'Room',
                channels: const [],
              ),
            ),
          ),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));
        await expectDetail(tester, 'Controller', 'Ready');
        if (role == 'ambient') {
          await expectDetail(tester, 'Room temperature', '19.5 °C');
        }
        if (role == 'member') {
          await expectDetail(tester, 'relay · floor', '20.0 °C');
        }
        // Coalesced fake monotonic time. Real wall remains before original expiry;
        // cached HTTP arrives before any frame has observed expiration.
        await tester.pump(const Duration(seconds: 3));
        await tester.pump();
        expect(await detail(tester, 'Controller'), isNot('Ready'));
        await expectDetail(tester, 'Controller', 'No data');
        if (role == 'ambient') {
          expect(await detail(tester, 'Room temperature'), isNot('19.5 °C'));
        }
        if (role == 'member') {
          await expectDetail(tester, 'relay · floor', 'No data');
        }
        // A genuine later wall timestamp, not fetch/config identity, recovers.
        stamp = DateTime.now();
        expect(stamp.isAfter(initial), isTrue);
        await tester.pump(const Duration(seconds: 3));
        await tester.pump();
        await expectDetail(tester, 'Controller', 'Ready');
        await tester.pumpWidget(const SizedBox());
        await tester.pumpAndSettle();
      },
    );
  }

  for (final role in ['ambient', 'floor']) {
    for (final missing in ['declaration', 'diagnostic']) {
      testWidgets(
        'positive $role value requires declared joined evidence: missing $missing',
        (tester) async {
          final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
          final now = DateTime.now();
          dio.interceptors.add(
            InterceptorsWrapper(
              onRequest: (options, handler) {
                final runtime = options.path.endsWith('/runtime'),
                    comfort = options.path.endsWith('/comfort');
                handler.resolve(
                  Response(
                    requestOptions: options,
                    statusCode: 200,
                    data: {
                      'data': comfort
                          ? {
                              'controller': 'controller',
                              'revision': 1,
                              'graph_revision': 1,
                              'configuration': null,
                            }
                          : runtime
                          ? {
                              'configuration_revision': 1,
                              'readiness': 'ready',
                              'current_temperature': 19.5,
                              'floor_temperature': 22,
                              'branches': [],
                              'inputs': [
                                if (missing != 'diagnostic')
                                  {
                                    'binding': role,
                                    'role': role,
                                    'source_kind': 'physical',
                                    'status': 'fresh',
                                    'quality': 'good',
                                    'sampled_at': now.toIso8601String(),
                                    'expires_at': now
                                        .add(const Duration(minutes: 1))
                                        .toIso8601String(),
                                    'age_seconds': 0,
                                    'maximum_age_seconds': 60,
                                  },
                              ],
                            }
                          : {
                              'revision': 1,
                              'locked': false,
                              'policy': {},
                              'settings': [],
                              'actuators': [],
                              'sources': [
                                if (missing != 'declaration')
                                  {
                                    'id': role,
                                    'role': role,
                                    'source_identity': role,
                                  },
                              ],
                            },
                    },
                  ),
                );
              },
            ),
          );
          locator.registerSingleton<Dio>(dio);
          addTearDown(() => locator.unregister<Dio>());
          await tester.pumpWidget(
            thermostatApp(
              VirtualThermostatDeviceDetail(
                device: ThermostatDeviceView(
                  id: 'controller',
                  type: 'virtual',
                  name: 'Room',
                  channels: const [],
                ),
              ),
            ),
          );
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 100));
          expect(await detail(tester, 'Room temperature'), isNot('19.5 °C'));
          expect(await detail(tester, 'Floor temperature'), isNot('22.0 °C'));
          expect(await detail(tester, 'Controller'), isNot('Ready'));
          await tester.pumpWidget(const SizedBox());
          await tester.pumpAndSettle();
        },
      );
    }
  }
  for (final scenario in [
    'opaque-suspended',
    'opaque-ready',
    'overflow-ready',
  ]) {
    testWidgets(
      'member identity classification $scenario never invents qualified readiness',
      (tester) async {
        final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
        final now = DateTime.now();
        dio.interceptors.add(
          InterceptorsWrapper(
            onRequest: (options, handler) {
              final runtime = options.path.endsWith('/runtime'),
                  comfort = options.path.endsWith('/comfort');
              handler.resolve(
                Response(
                  requestOptions: options,
                  statusCode: 200,
                  data: {
                    'data': comfort
                        ? {
                            'controller': 'controller',
                            'revision': 1,
                            'graph_revision': 1,
                            'configuration': null,
                          }
                        : runtime
                        ? {
                            'configuration_revision': 1,
                            'readiness': scenario == 'opaque-suspended'
                                ? 'suspended'
                                : 'ready',
                            'inputs': [],
                            'branches': scenario.startsWith('opaque')
                                ? [
                                    {'role': 'heating', 'activity': 'off'},
                                  ]
                                : [
                                    for (var n = 0; n < 17; n++)
                                      {
                                        'claim': 'claim$n',
                                        'role': 'heating',
                                        'protection': {
                                          'status': 'fresh',
                                          'quality': 'good',
                                          'temperature': 20,
                                          'sampled_at': now.toIso8601String(),
                                          'expires_at': now
                                              .add(const Duration(minutes: 1))
                                              .toIso8601String(),
                                          'age_seconds': 0,
                                          'maximum_age_seconds': 60,
                                        },
                                      },
                                  ],
                          }
                        : {
                            'revision': 1,
                            'locked': false,
                            'policy': {},
                            'settings': [],
                            'sources': [],
                            'actuators': [],
                          },
                  },
                ),
              );
            },
          ),
        );
        locator.registerSingleton<Dio>(dio);
        addTearDown(() => locator.unregister<Dio>());
        await tester.pumpWidget(
          thermostatApp(
            VirtualThermostatDeviceDetail(
              device: ThermostatDeviceView(
                id: 'controller',
                type: 'virtual',
                name: 'Room',
                channels: const [],
              ),
            ),
          ),
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));
        expect(await detail(tester, 'Controller'), isNot('Ready'));
        await expectDetail(
          tester,
          'Controller',
          scenario == 'opaque-suspended' ? 'Paused' : 'No data',
        );
        await tester.pumpWidget(const SizedBox());
        await tester.pumpAndSettle();
      },
    );
  }
  testWidgets(
    'turned off with no relay seen and a paused controller, Doing says No data as the status line does',
    (tester) async {
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            final runtime = options.path.endsWith('/runtime'),
                comfort = options.path.endsWith('/comfort');
            handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {
                  'data': comfort
                      ? {
                          'controller': 'controller',
                          'revision': 1,
                          'graph_revision': 1,
                          'configuration': null,
                        }
                      : runtime
                      ? {
                          'configuration_revision': 1,
                          'requested_mode': 'off',
                          'readiness': 'suspended',
                          'inputs': [],
                          // No claim: no relay is seen.
                          'branches': [
                            {'role': 'heating', 'activity': 'off'},
                          ],
                        }
                      : {
                          'revision': 1,
                          'requested_mode': 'off',
                          'locked': false,
                          'policy': {'heatingSetpoint': 21.0},
                          'settings': [],
                          'sources': [],
                          'actuators': [],
                        },
                },
              ),
            );
          },
        ),
      );
      locator.registerSingleton<Dio>(dio);
      addTearDown(() => locator.unregister<Dio>());
      await tester.pumpWidget(
        thermostatApp(
          VirtualThermostatDeviceDetail(
            device: ThermostatDeviceView(
              id: 'controller',
              type: 'virtual',
              name: 'Room',
              channels: const [],
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(statusText(tester), 'No data');
      expect(
        tester.widget<PageHeader>(find.byType(PageHeader)).subtitle,
        'No data',
      );
      await expectDetail(tester, 'Doing', 'No data');
      // The controller's own state keeps its row.
      await expectDetail(tester, 'Controller', 'Paused');
      await tester.pumpWidget(const SizedBox());
      await tester.pumpAndSettle();
    },
  );
}

// Exercise the same production mapper that DevicesService uses after repository
// updates. Only command transport is mocked; no private widget state/clock seam.
class _MappedDetailFixture {
  final elapsed = Stopwatch()..start();
  final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
  final service = MockDevicesService();
  final command = Completer<bool>();
  final held = <MapEntry<RequestOptions, RequestInterceptorHandler>>[];
  final writes = <Map<String, dynamic>>[];
  late DateTime sample = DateTime.now().subtract(
    const Duration(milliseconds: 1),
  );
  late final DateTime expiry = sample.add(const Duration(minutes: 2));
  bool holdDetail = false;
  String? selectedPreset;
  int revision = 4, detailGets = 0, comfortGets = 0, commandCalls = 0;

  _MappedDetailFixture() {
    when(
      () => service.setMultiplePropertyValues(
        properties: any(named: 'properties'),
        context: any(named: 'context'),
        requireAtomicBatch: any(named: 'requireAtomicBatch'),
      ),
    ).thenAnswer((_) {
      commandCalls++;
      return command.future;
    });
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (options.path.contains('/comfort')) {
            if (options.method == 'GET') comfortGets++;
            if (options.method == 'POST') {
              writes.add(Map<String, dynamic>.from(options.data as Map));
            }
            handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {'data': comfort(options.path.split('/')[5])},
              ),
            );
            return;
          }
          detailGets++;
          if (holdDetail) {
            held.add(MapEntry(options, handler));
          } else {
            resolve(MapEntry(options, handler));
          }
        },
      ),
    );
  }

  Map<String, dynamic> comfort(String id) => {
    'controller': id,
    'revision': revision,
    'graph_revision': 9,
    'configuration': {
      'heating_range': {'minimum': 0, 'maximum': 30},
      'presets': [
        {
          'preset': 'eco',
          'setpoints': {'heating_setpoint': 17, 'cooling_setpoint': null},
        },
      ],
      'selected_preset': selectedPreset,
      'user_off': false,
      'automation_enabled': false,
      'temporary_override': null,
    },
    'effective': {'source': 'manual', 'preset': null},
    'clock_policy': 'bounded_absolute_recovery_with_uncertainty_inhibit',
  };

  Map<String, dynamic> snapshot(bool runtime, {double target = 21}) => runtime
      ? {
          'configuration_revision': revision,
          'requested_mode': 'heat',
          'heating_setpoint': target,
          'readiness': 'ready',
          'current_temperature': 19.5,
          'branches': [],
          'inputs': [
            {
              'binding': 'ambient',
              'role': 'ambient',
              'source_property': 'temperature',
              'source_kind': 'physical',
              'status': 'fresh',
              'quality': 'good',
              'sampled_at': sample.toIso8601String(),
              'expires_at': expiry.toIso8601String(),
              'age_seconds': 0,
              'maximum_age_seconds': 2,
            },
          ],
        }
      : {
          'revision': revision,
          'locked': false,
          'requested_mode': 'heat',
          'policy': {'heatingSetpoint': target, 'coolingSetpoint': null},
          'settings': [
            {'setting': 'locked', 'property': 'locked'},
          ],
          'actuators': [],
          'sources': [
            {
              'id': 'ambient',
              'role': 'ambient',
              'source_identity': 'ambient-sensor',
              'source_property': 'temperature',
            },
          ],
        };

  ThermostatDeviceView mapped({
    String id = '11111111-1111-4111-8111-111111111111',
    String name = 'Room',
  }) =>
      buildDeviceView(
            VirtualDeviceModel(
              id: id,
              name: name,
              category: DevicesModuleDeviceCategory.thermostat,
              mode: VirtualDeviceMode.climateController,
            ),
            [
              ThermostatChannelView(
                id: 'thermostat',
                type: 'virtual',
                device: id,
                properties: [
                  LockedChannelPropertyView(
                    id: 'locked',
                    type: 'virtual',
                    channel: 'thermostat',
                    permission: const [DevicesModulePermissionType.rw],
                  ),
                ],
              ),
            ],
          )
          as ThermostatDeviceView;

  void resolve(
    MapEntry<RequestOptions, RequestInterceptorHandler> request, {
    double target = 21,
    bool nullRuntime = false,
  }) {
    final runtime = request.key.path.endsWith('/runtime');
    request.value.resolve(
      Response(
        requestOptions: request.key,
        statusCode: 200,
        data: {
          'data': runtime && nullRuntime
              ? null
              : snapshot(runtime, target: target),
        },
      ),
    );
  }

  void completeHeld({
    double target = 21,
    bool nullRuntime = false,
    bool fail = false,
  }) {
    final batch = List.of(held);
    held.clear();
    for (final request in batch) {
      if (fail) {
        request.value.reject(
          DioException(
            requestOptions: request.key,
            message: 'controlled read failure',
            type: DioExceptionType.connectionError,
          ),
        );
      } else {
        resolve(request, target: target, nullRuntime: nullRuntime);
      }
    }
  }

  Future<void> flush(WidgetTester tester) async {
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
  }

  Future<void> mount(WidgetTester tester, ThermostatDeviceView view) async {
    await tester.pumpWidget(
      thermostatApp(VirtualThermostatDeviceDetail(device: view)),
    );
    await flush(tester);
  }

  Future<void> read(WidgetTester tester) async {
    final work = refreshNow(tester);
    await flush(tester);
    await work;
  }

  /// Whether the presets take a choice: the row, or the square's rail.
  Future<bool> presetsEnabled(WidgetTester tester) async {
    await closeDetails(tester);
    final rail = find.byKey(const ValueKey('thermostat-rail-presets'));
    if (rail.evaluate().isNotEmpty) {
      return tester.widget<ThermostatRailButton>(rail).onTap != null;
    }

    return tester
            .widget<ThermostatPresetRow>(
              find.byKey(const ValueKey('thermostat-presets')),
            )
            .state ==
        ControlState.idle;
  }

  /// The lock in the header; null while it takes no tap.
  VoidCallback? lock(WidgetTester tester) => tester
      .widget<HeaderIconButton>(
        find.byKey(const ValueKey('thermostat-child-lock')),
      )
      .onTap;

  Future<void> install(WidgetTester tester, {bool square = false}) async {
    locator.registerSingleton<Dio>(dio);
    locator.registerSingleton<DevicesService>(service);
    if (square) {
      await squareScreen(tester);
    } else {
      await tester.binding.setSurfaceSize(const Size(1200, 4000));
    }
    addTearDown(() async {
      await tester.pumpWidget(const SizedBox());
      completeHeld();
      if (!command.isCompleted) command.complete(false);
      dio.close(force: true);
      await tester.pumpAndSettle();
      await locator.unregister<Dio>();
      await locator.unregister<DevicesService>();
      await tester.binding.setSurfaceSize(null);
      elapsed.stop();
    });
    await mount(tester, mapped());
    // Initial readiness only: never settle inside a deliberately held read gap.
    await tester.pumpAndSettle();
    expect(detailGets, 2);
    expect(comfortGets, 2);
    expect(await presetsEnabled(tester), isTrue);
    await expectDetail(tester, 'Target', '21.0 °C');
    await expectDetail(tester, 'Room temperature', '19.5 °C');
    await expectDetail(tester, 'Controller', 'Ready');
  }
}

void sameIdMappedViewLifecycleTests() {
  testWidgets(
    'same-ID mapped update retains accepted settings and discards older held GET',
    (tester) async {
      final h = _MappedDetailFixture();
      await h.install(tester);
      final comfortReads = h.comfortGets;
      h.holdDetail = true;
      final oldRead = refreshNow(tester);
      await h.flush(tester);
      final oldBatch = List.of(h.held);
      h.held.clear();
      final priorView = tester
          .widget<VirtualThermostatDeviceDetail>(
            find.byType(VirtualThermostatDeviceDetail),
          )
          .device;
      final replacement = h.mapped(name: 'Updated room');
      expect(replacement.id, priorView.id);
      expect(identical(replacement, priorView), isFalse);
      await h.mount(tester, replacement);
      expect(h.detailGets, 6);
      await expectDetail(tester, 'Target', '21.0 °C');
      // Comfort is kept for the same thermostat: no new read, presets stay.
      expect(h.comfortGets, comfortReads);
      expect(await h.presetsEnabled(tester), isTrue);
      expect(await detail(tester, 'Room temperature'), isNot('19.5 °C'));
      await expectDetail(tester, 'Controller', 'No data');
      h.completeHeld();
      await h.flush(tester);
      for (final request in oldBatch) {
        h.resolve(request, target: 29);
      }
      await h.flush(tester);
      await oldRead;
      await expectDetail(tester, 'Target', '21.0 °C');
      expect(await detail(tester, 'Target'), isNot('29.0 °C'));
      await expectDetail(tester, 'Room temperature', '19.5 °C');
    },
  );

  for (final failure in ['HTTP failure', 'null runtime']) {
    testWidgets(
      'same-ID $failure retains configuration without renewing original sample budget',
      (tester) async {
        final h = _MappedDetailFixture();
        final fakeStart = tester.binding.clock.now();
        await h.install(tester);
        h.holdDetail = true;
        await h.mount(tester, h.mapped(name: 'Updated room'));
        h.completeHeld(
          fail: failure == 'HTTP failure',
          nullRuntime: failure == 'null runtime',
        );
        await h.flush(tester);
        await expectDetail(tester, 'Target', '21.0 °C');
        expect(await detail(tester, 'Room temperature'), isNot('19.5 °C'));
        await expectDetail(tester, 'Controller', 'No data');
        h.holdDetail = false;
        await h.read(tester);
        await expectDetail(tester, 'Room temperature', '19.5 °C');
        // Measured past-original-budget check, followed by fresh cached HTTP: not
        // a literal 2s widget boundary and not merely the five-second display TTL.
        final fakeElapsed = tester.binding.clock.now().difference(fakeStart);
        final bound = h.elapsed.elapsed > fakeElapsed
            ? h.elapsed.elapsed
            : fakeElapsed;
        await tester.pump(bound + const Duration(seconds: 3));
        await h.flush(tester);
        await h.read(tester);
        await expectDetail(tester, 'Target', '21.0 °C');
        expect(await detail(tester, 'Room temperature'), isNot('19.5 °C'));
        await expectDetail(tester, 'Controller', 'No data');
        h.sample = DateTime.now();
        await h.read(tester);
        await expectDetail(tester, 'Room temperature', '19.5 °C');
      },
    );
  }

  for (final accepted in [true, false]) {
    testWidgets(
      'same-ID update during held command defers one refresh after accepted=$accepted',
      (tester) async {
        final h = _MappedDetailFixture();
        await h.install(tester);
        await tester.tap(find.byKey(const ValueKey('thermostat-child-lock')));
        await h.flush(tester);
        expect(h.commandCalls, 1);
        h.holdDetail = true;
        await h.mount(tester, h.mapped(name: 'Update during command'));
        expect(h.detailGets, 2);
        await expectDetail(tester, 'Target', '21.0 °C');
        expect(h.lock(tester), isNull);
        expect(await detail(tester, 'Room temperature'), isNot('19.5 °C'));
        h.holdDetail = false;
        h.command.complete(accepted);
        await h.flush(tester);
        await h.flush(tester);
        expect(h.detailGets, 4);
        expect(h.commandCalls, 1);
        expect(h.lock(tester), isNotNull);
        await h.flush(tester);
        expect(h.detailGets, 4);
        expect(h.commandCalls, 1);
      },
    );
  }

  for (final route in ['override', 'preset']) {
    for (final changedRevision in [false, true]) {
      testWidgets(
        'same-ID mapped update retains the $route choice and fences CAS changedRevision=$changedRevision',
        (tester) async {
          final h = _MappedDetailFixture();
          // A preset in force: a dial edit becomes an override.
          if (route == 'override') h.selectedPreset = 'eco';
          // The preset sheet opens from the square's rail.
          await h.install(tester, square: route == 'preset');
          final comfortReads = h.comfortGets;
          if (route == 'override') {
            await raise(tester);
            expect(
              find.byKey(const ValueKey('thermostat-keep-picker')),
              findsOneWidget,
            );
          } else {
            await closeDetails(tester);
            await tester.tap(
              find.byKey(const ValueKey('thermostat-rail-presets')),
            );
            await tester.pumpAndSettle();
            expect(find.text('Eco'), findsWidgets);
          }
          h.holdDetail = true;
          await h.mount(tester, h.mapped(name: 'Updated while editing'));
          // The open choice survives a same-ID update.
          expect(h.comfortGets, comfortReads);
          if (route == 'override') {
            expect(
              find.byKey(const ValueKey('thermostat-keep-picker')),
              findsOneWidget,
            );
          }
          if (changedRevision) {
            h.revision = 5;
            h.completeHeld();
            await h.flush(tester);
          }
          if (route == 'override') {
            final picker = find.byKey(const ValueKey('thermostat-keep-picker'));
            if (changedRevision) {
              // The thermostat changed: the picker made for the old revision
              // closes and nothing is written.
              expect(picker, findsNothing);
            } else {
              tester.widget<ThermostatDurationPicker>(picker).onKeep!(
                ThermostatOverrideDuration.hour1,
              );
              await tester.pumpAndSettle();
            }
          } else {
            await tester.tap(find.text('Eco').last);
            await tester.pumpAndSettle();
          }
          expect(h.writes.length, changedRevision ? 0 : 1);
          if (!changedRevision) {
            expect(h.writes.single['expected_revision'], 4);
            expect(h.writes.single['expected_graph_revision'], 9);
            if (route == 'override') {
              expect(
                (h.writes.single['setpoints'] as Map)['heating_setpoint'],
                21.5,
              );
            } else {
              expect(h.writes.single['preset'], 'eco');
            }
          }
        },
      );
    }
  }

  testWidgets(
    'different-ID mapped replacement clears settings and retires old popup without side effects',
    (tester) async {
      final h = _MappedDetailFixture();
      await h.install(tester, square: true);
      await closeDetails(tester);
      await tester.tap(find.byKey(const ValueKey('thermostat-rail-presets')));
      await tester.pumpAndSettle();
      h.holdDetail = true;
      await h.mount(
        tester,
        h.mapped(
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Replacement',
        ),
      );
      final readsBefore = h.detailGets;
      // The sheet opened for the old thermostat is retired: no choice from
      // it can reach the new one.
      await tester.pumpAndSettle();
      expect(find.byType(AppDialog), findsNothing);
      expect(h.writes, isEmpty);
      expect(h.detailGets, readsBefore);
      // Nothing of the old thermostat stays: the new one is still loading.
      expect(find.byKey(const ValueKey('thermostat-dial')), findsNothing);
      expect(find.textContaining('21.0'), findsNothing);
      expect(find.textContaining('19.5'), findsNothing);
      h.completeHeld();
      await h.flush(tester);
      await expectDetail(tester, 'Target', '21.0 °C');
      // The new thermostat's presets are ready to choose from.
      expect(await h.presetsEnabled(tester), isTrue);
      expect(h.writes, isEmpty);
    },
  );

  testWidgets(
    'a command answered after the screen went to another thermostat and back leaves the new command running',
    (tester) async {
      final h = _MappedDetailFixture();
      await h.install(tester);
      await tester.tap(find.byKey(const ValueKey('thermostat-child-lock')));
      await h.flush(tester);
      expect(h.commandCalls, 1);
      expect(h.lock(tester), isNull);
      // A, B and A again while the first command is still on its way.
      await h.mount(
        tester,
        h.mapped(id: '22222222-2222-4222-8222-222222222222', name: 'Other'),
      );
      await h.mount(tester, h.mapped());
      await h.flush(tester);
      expect(h.lock(tester), isNotNull);
      final second = Completer<bool>();
      when(
        () => h.service.setMultiplePropertyValues(
          properties: any(named: 'properties'),
          context: any(named: 'context'),
          requireAtomicBatch: any(named: 'requireAtomicBatch'),
        ),
      ).thenAnswer((_) {
        h.commandCalls++;
        return second.future;
      });
      await tester.tap(find.byKey(const ValueKey('thermostat-child-lock')));
      await h.flush(tester);
      expect(h.commandCalls, 2);
      expect(h.lock(tester), isNull);
      // The first answer belongs to the earlier visit: the second command
      // still runs, so the lock takes no tap.
      h.command.complete(true);
      await h.flush(tester);
      await h.flush(tester);
      expect(h.lock(tester), isNull);
      second.complete(true);
      await h.flush(tester);
      await h.flush(tester);
      expect(h.lock(tester), isNotNull);
      expect(h.commandCalls, 2);
    },
  );

  testWidgets(
    'a command whose read back ends after a newer command started leaves the newer one running',
    (tester) async {
      final h = _MappedDetailFixture();
      await h.install(tester);
      await tester.tap(find.byKey(const ValueKey('thermostat-child-lock')));
      await h.flush(tester);
      expect(h.commandCalls, 1);
      // The first command is accepted; its read back is held.
      h.holdDetail = true;
      h.command.complete(true);
      await h.flush(tester);
      expect(h.held, isNotEmpty);
      expect(h.lock(tester), isNotNull);
      final second = Completer<bool>();
      when(
        () => h.service.setMultiplePropertyValues(
          properties: any(named: 'properties'),
          context: any(named: 'context'),
          requireAtomicBatch: any(named: 'requireAtomicBatch'),
        ),
      ).thenAnswer((_) {
        h.commandCalls++;
        return second.future;
      });
      await tester.tap(find.byKey(const ValueKey('thermostat-child-lock')));
      await h.flush(tester);
      expect(h.commandCalls, 2);
      expect(h.lock(tester), isNull);
      // The first read back ends: the second command still runs.
      h.completeHeld();
      await h.flush(tester);
      await h.flush(tester);
      expect(h.lock(tester), isNull);
      await closeDetails(tester);
      expect(statusText(tester), 'Setting');
      h.holdDetail = false;
      second.complete(true);
      await h.flush(tester);
      await h.flush(tester);
      expect(h.lock(tester), isNotNull);
      expect(h.commandCalls, 2);
    },
  );
}
