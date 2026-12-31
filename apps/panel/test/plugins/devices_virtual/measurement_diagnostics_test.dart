import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/presentation/measurement_diagnostics.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import '../../helpers/screen_service.dart';

class MockDevicesService extends Mock implements DevicesService {}

class _Display extends ChangeNotifier implements DisplayRepository {
  @override
  TemperatureUnit? temperatureUnit;

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _Config extends Mock implements ConfigModuleService {}

void main() {
  late _Display display;

  setUp(() {
    registerTestScreenService();
    display = _Display();
    locator
      ..registerSingleton<DisplayRepository>(display)
      ..registerSingleton<ConfigModuleService>(_Config());
  });
  tearDown(() {
    locator
      ..unregister<DisplayRepository>()
      ..unregister<ConfigModuleService>();
  });

  /// What the row of the input [id] says: its title, the line under it and
  /// its value.
  List<String?> row(WidgetTester tester, String id) => tester
      .widgetList<Text>(
        find.descendant(
          of: find.byKey(ValueKey('measurement-input-$id')),
          matching: find.byType(Text),
        ),
      )
      .map((text) => text.data)
      .toList();

  List<String?> quality(WidgetTester tester) => tester
      .widgetList<Text>(
        find.descendant(
          of: find.byKey(const ValueKey('measurement-quality')),
          matching: find.byType(Text),
        ),
      )
      .map((text) => text.data)
      .toList();

  Widget app(
    ChannelPropertyView property,
    MeasurementDiagnosticsLoader loader,
  ) => MaterialApp(
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    home: Scaffold(
      body: SingleChildScrollView(
        child: VirtualMeasurementDiagnostics(
          property: property,
          loader: loader,
        ),
      ),
    ),
  );
  ChannelPropertyView property() => ChannelPropertyView(
    id: 'output',
    type: 'virtual',
    channel: 'channel',
    valueState: const PropertyValueState(
      producer: PropertyProducerState(
        quality: PropertyProducerQuality.unavailable,
        reasons: ['missing'],
        revision: 1,
      ),
    ),
  );

  test(
    'diagnostic labels explain known and unknown codes in the selected locale',
    () {
      final l = lookupAppLocalizations(const Locale('en'));
      expect(
        measurementDiagnosticLabel(l, 'missing:member-id'),
        'Source missing · member-id',
      );
      expect(
        measurementDiagnosticLabel(l, 'new_reason'),
        'Unknown diagnostic (new_reason)',
      );
    },
  );

  testWidgets(
    'shows aggregate member identities and exclusions without claiming availability',
    (tester) async {
      await tester.pumpWidget(
        app(
          property(),
          (_) async => const MeasurementDiagnostics(
            transform: false,
            inputs: [
              MeasurementInputDiagnostic(
                identity: 'deleted member',
                exclusion: 'missing',
              ),
            ],
          ),
        ),
      );
      await tester.pump();
      expect(quality(tester), ['Quality', 'Source missing', 'Unavailable']);
      expect(find.text('SOURCES'), findsOneWidget);
      // The id of a device that is gone says nothing to the reader.
      expect(row(tester, 'deleted member'), [
        'Removed device',
        'Source missing',
        '–',
      ]);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
  testWidgets('a quality whose reason reads the same says it once', (
    tester,
  ) async {
    final now = DateTime.now();
    await tester.pumpWidget(
      app(
        ChannelPropertyView(
          id: 'output',
          type: 'virtual',
          channel: 'channel',
          valueState: PropertyValueState(
            producer: PropertyProducerState(
              quality: PropertyProducerQuality.degraded,
              reasons: const ['input_degraded'],
              revision: 1,
              evaluatedAt: now,
              sampledAt: now,
              expiresAt: now.add(const Duration(hours: 1)),
            ),
          ),
        ),
        (_) async => const MeasurementDiagnostics(transform: false, inputs: []),
      ),
    );
    await tester.pump();
    expect(quality(tester), ['Quality', 'Reduced quality']);
  });

  testWidgets('a source the panel does not know is not called removed', (
    tester,
  ) async {
    await tester.pumpWidget(
      app(
        property(),
        (_) async => const MeasurementDiagnostics(
          transform: false,
          inputs: [
            MeasurementInputDiagnostic(identity: 'aaaaaaaa-1', sourceId: 'a'),
            MeasurementInputDiagnostic(identity: 'bbbbbbbb-1', sourceId: 'b'),
            MeasurementInputDiagnostic(identity: 'cccccccc-1'),
          ],
        ),
      ),
    );
    await tester.pump();
    expect(row(tester, 'aaaaaaaa-1').first, 'Unknown device · aaaaaaaa');
    expect(row(tester, 'bbbbbbbb-1').first, 'Unknown device · bbbbbbbb');
    expect(row(tester, 'cccccccc-1').first, 'Removed device');
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets('sources of one name show their identity, and small weights', (
    tester,
  ) async {
    final service = MockDevicesService();
    locator.registerSingleton<DevicesService>(service);
    addTearDown(() => locator.unregister<DevicesService>());
    for (final id in ['a', 'b']) {
      when(() => service.getChannelProperty(id)).thenReturn(
        ChannelPropertyView(
          id: id,
          type: 'generic',
          name: 'Value',
          channel: 'channel-$id',
        ),
      );
      when(() => service.getChannel('channel-$id')).thenReturn(
        ChannelView(
          id: 'channel-$id',
          type: 'generic',
          name: 'Reading',
          device: 'device-$id',
          properties: const [],
        ),
      );
      when(() => service.getDevice('device-$id')).thenReturn(
        DeviceView(
          id: 'device-$id',
          type: 'generic',
          name: 'Meter',
          channels: const [],
        ),
      );
    }
    await tester.pumpWidget(
      app(
        property(),
        (_) async => const MeasurementDiagnostics(
          transform: false,
          inputs: [
            MeasurementInputDiagnostic(
              identity: 'aaaaaaaa-1',
              sourceId: 'a',
              weight: 0.001,
            ),
            MeasurementInputDiagnostic(
              identity: 'bbbbbbbb-1',
              sourceId: 'b',
              weight: 2,
            ),
          ],
        ),
      ),
    );
    await tester.pump();
    expect(row(tester, 'aaaaaaaa-1').take(2), [
      'Meter · Reading · Value · aaaaaaaa',
      'Weight 0.001',
    ]);
    expect(row(tester, 'bbbbbbbb-1').take(2), [
      'Meter · Reading · Value · bbbbbbbb',
      'Weight 2',
    ]);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets('a small rounding step keeps its digits', (tester) async {
    for (final (step, text) in [
      (0.0001, '0.0001 V'),
      (0.00025, '0.00025 V'),
      (0.000001, '0.000001 V'),
      (2.5, '2.5 V'),
      (1.0001, '1.0001 V'),
    ]) {
      await tester.pumpWidget(
        app(
          property(),
          (_) async => MeasurementDiagnostics(
            transform: false,
            outputStep: step,
            unit: 'V',
            inputs: const [],
          ),
        ),
      );
      await tester.pump();
      expect(find.text(text), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    }
  });
  testWidgets('temperatures follow the unit of the display', (tester) async {
    final now = DateTime.now();
    for (final (unit, step, rounded, value) in [
      (TemperatureUnit.celsius, 1, '1 °C', '21.5 °C'),
      (TemperatureUnit.fahrenheit, 1, '1.8 °F', '70.7 °F'),
      (TemperatureUnit.fahrenheit, 0.1, '0.18 °F', '70.7 °F'),
      (TemperatureUnit.fahrenheit, 0.01, '0.018 °F', '70.7 °F'),
    ]) {
      display.temperatureUnit = unit;
      await tester.pumpWidget(
        app(
          // The unit of the result counts, also when no source tells one.
          ChannelPropertyView(
            id: 'output',
            type: 'virtual',
            channel: 'channel',
            unit: '°C',
          ),
          (_) async => MeasurementDiagnostics(
            transform: false,
            outputStep: step,
            inputs: [
              MeasurementInputDiagnostic(
                identity: 'elsewhere',
                sourceId: 'not-known-here',
                value: 21.5,
                unit: '°C',
                sampledAt: now.subtract(const Duration(seconds: 2)),
                expiresAt: now.add(const Duration(seconds: 60)),
              ),
            ],
          ),
        ),
      );
      await tester.pump();
      expect(find.text(rounded), findsOneWidget);
      expect(row(tester, 'elsewhere').last, value);
      await tester.pumpWidget(const SizedBox.shrink());
    }
  });
  testWidgets('distinguishes two resolved inputs from the same channel', (
    tester,
  ) async {
    final service = MockDevicesService();
    locator.registerSingleton<DevicesService>(service);
    addTearDown(() => locator.unregister<DevicesService>());
    final channel = ChannelView(
      id: 'source-channel',
      type: 'generic',
      name: 'Measurements',
      device: 'source-device',
      properties: const [],
    );
    final device = DeviceView(
      id: 'source-device',
      type: 'generic',
      name: 'Meter',
      channels: [channel],
    );
    for (final id in ['voltage', 'current']) {
      when(() => service.getChannelProperty(id)).thenReturn(
        ChannelPropertyView(
          id: id,
          type: 'generic',
          name: id == 'voltage' ? 'Voltage' : 'Current',
          channel: channel.id,
        ),
      );
    }
    when(() => service.getChannel(channel.id)).thenReturn(channel);
    when(() => service.getDevice(device.id)).thenReturn(device);
    await tester.pumpWidget(
      app(
        property(),
        (_) async => const MeasurementDiagnostics(
          transform: false,
          inputs: [
            MeasurementInputDiagnostic(
              identity: 'voltage',
              sourceId: 'voltage',
            ),
            MeasurementInputDiagnostic(
              identity: 'current',
              sourceId: 'current',
            ),
          ],
        ),
      ),
    );
    await tester.pump();
    expect(find.text('Meter · Measurements · Voltage'), findsOneWidget);
    expect(find.text('Meter · Measurements · Current'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets('shows converter input error separately from live quality', (
    tester,
  ) async {
    await tester.pumpWidget(
      app(
        property(),
        (_) async => const MeasurementDiagnostics(
          transform: true,
          inputs: [
            MeasurementInputDiagnostic(
              identity: 'voltage input',
              value: 3.3,
              unit: 'V',
              exclusion: 'invalid_domain',
            ),
          ],
          errors: ['invalid_domain'],
        ),
      ),
    );
    await tester.pump();
    expect(find.text('SOURCE'), findsOneWidget);
    expect(quality(tester).last, 'Unavailable');
    expect(row(tester, 'voltage input')[1], 'Outside mathematical domain');
    expect(find.text('Outside mathematical domain'), findsNWidgets(2));
    await tester.pumpWidget(const SizedBox.shrink());
  });
  testWidgets(
    'resume replaces a pending diagnostics read without waiting for a poll',
    (tester) async {
      final reads = <Completer<MeasurementDiagnostics>>[];
      final view = app(property(), (_) {
        reads.add(Completer());
        return reads.last.future;
      });
      Future<void> show(bool enabled) =>
          tester.pumpWidget(TickerMode(enabled: enabled, child: view));

      await show(true);
      await show(false);
      await show(true);
      expect(reads, hasLength(1));
      reads.single.completeError(StateError('stale failure'));
      await tester.pump();
      await tester.pump();
      expect(reads, hasLength(2));
      expect(find.byKey(const ValueKey('measurement-error')), findsNothing);
      reads.last.complete(
        const MeasurementDiagnostics(
          transform: false,
          inputs: [MeasurementInputDiagnostic(identity: 'fresh')],
        ),
      );
      await tester.pump();
      await tester.pump();
      expect(row(tester, 'fresh'), isNotEmpty);
      await tester.pump(const Duration(seconds: 5));
      expect(reads, hasLength(3));
      await show(false);
      await show(true);
      await show(false);
      reads.last.complete(
        const MeasurementDiagnostics(transform: false, inputs: []),
      );
      await tester.pump(const Duration(seconds: 10));
      expect(reads, hasLength(3));
      await show(true);
      expect(reads, hasLength(4));
      await tester.pumpWidget(const SizedBox.shrink());
      reads.last.completeError(StateError('disposed'));
      await tester.pump();
      expect(reads, hasLength(4));
    },
  );

  testWidgets(
    'failed diagnostics clears prior data and offers a read-only retry',
    (tester) async {
      var calls = 0;
      await tester.pumpWidget(
        app(property(), (_) async {
          calls++;
          if (calls == 1) throw StateError('offline');

          return const MeasurementDiagnostics(transform: false, inputs: []);
        }),
      );
      await tester.pump();
      expect(find.text('Failed to load Details'), findsOneWidget);
      expect(quality(tester).last, 'Unavailable');

      await tester.tap(find.text('Retry'));
      await tester.pump();
      expect(calls, 2);
      expect(find.byKey(const ValueKey('measurement-error')), findsNothing);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
  testWidgets(
    'binary diagnostics preserve false and outlier exclusion with explicit grid and age',
    (tester) async {
      final now = DateTime.now();
      await tester.pumpWidget(
        app(
          property(),
          (_) async => MeasurementDiagnostics(
            transform: false,
            outputStep: 0.1,
            unit: 'lx',
            inputs: [
              MeasurementInputDiagnostic(
                identity: 'boolean source',
                value: false,
                sampledAt: now.subtract(const Duration(seconds: 2)),
                expiresAt: now.add(const Duration(seconds: 20)),
              ),
              MeasurementInputDiagnostic(
                identity: 'rejected source',
                value: 99,
                weight: 2,
                unit: 'lx',
                exclusion: 'outlier',
                sampledAt: now.subtract(const Duration(seconds: 2)),
                expiresAt: now.add(const Duration(seconds: 20)),
              ),
            ],
          ),
        ),
      );
      await tester.pump();
      expect(row(tester, 'boolean source'), [
        'Removed device · boolean ',
        'just now',
        'Not detected',
      ]);
      expect(row(tester, 'rejected source'), [
        'Removed device · rejected',
        'Outlier excluded · Weight 2 · just now',
        '–',
      ]);
      expect(find.text('Rounded to'), findsOneWidget);
      expect(find.text('0.1 lx'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
  test(
    'input diagnostics hide values at expiry and when timestamp lies in the future',
    () {
      final now = DateTime.now();
      for (final diagnostic in [
        MeasurementInputDiagnostic(
          identity: 'expired',
          value: false,
          sampledAt: now.subtract(const Duration(seconds: 5)),
          expiresAt: now,
        ),
        MeasurementInputDiagnostic(
          identity: 'future',
          value: 3,
          sampledAt: now.add(const Duration(seconds: 1)),
          expiresAt: now.add(const Duration(seconds: 5)),
        ),
        MeasurementInputDiagnostic(
          identity: 'stale',
          value: 3,
          exclusion: 'stale',
          sampledAt: now,
          expiresAt: now.add(const Duration(seconds: 5)),
        ),
      ]) {
        expect(diagnostic.valueAt(now), isNull);
      }
    },
  );
  test(
    'source-generated API decodes both dew-point roles and retained missing identity through the actual diagnostics loader',
    () async {
      final now = DateTime.now();
      final calls = <String>[];
      final dio = Dio();
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            calls.add(options.path);
            handler.resolve(
              Response(
                requestOptions: options,
                data: {
                  'status': 'success',
                  'timestamp': now.toIso8601String(),
                  'request_id': 'fixture',
                  'path': options.path,
                  'method': 'GET',
                  'metadata': {
                    'request_duration_ms': 1.0,
                    'server_time': now.toIso8601String(),
                    'cpu_usage': 0.0,
                  },
                  'data': {
                    'output_property': 'output',
                    'schema_version': 1,
                    'formula_version': 'magnus-water-17.62-243.12-v1',
                    'revision': 1,
                    'graph_revision': 5,
                    'maximum_age_seconds': 30,
                    'maximum_skew_seconds': 2,
                    'quantity': 'dew_point',
                    'unit': '°C',
                    'quality': 'unavailable',
                    'current_value': null,
                    'expires_at': null,
                    'errors': ['missingRH', 'lineage'],
                    'sources': [
                      {
                        'role': 'dry_bulb',
                        'source_property': 't',
                        'source_identity': 't',
                        'contract_fingerprint': 't-fingerprint',
                        'quantity': 'temperature',
                        'unit': '°C',
                        'domain': {
                          'minimum': -45,
                          'maximum': 60,
                          'minimumExclusive': true,
                        },
                        'current_value': 20,
                        'sampled_at': now.toIso8601String(),
                        'age_seconds': 0,
                        'errors': [],
                      },
                      {
                        'role': 'relative_humidity',
                        'source_property': null,
                        'source_identity': 'retained-rh',
                        'contract_fingerprint': 'rh-fingerprint',
                        'quantity': 'humidity',
                        'unit': '%',
                        'domain': {
                          'minimum': 0,
                          'maximum': 100,
                          'minimumExclusive': true,
                        },
                        'current_value': null,
                        'sampled_at': null,
                        'age_seconds': null,
                        'errors': ['missing'],
                      },
                    ],
                  },
                },
              ),
            );
          },
        ),
      );
      locator.registerSingleton<ApiClient>(
        ApiClient(dio, baseUrl: 'http://fixture.invalid'),
      );
      try {
        final diagnostics = await loadMeasurementDiagnostics('output');
        expect(calls, hasLength(1));
        expect(calls.single, contains('/dew-points/output'));
        expect(diagnostics.dewPoint, isTrue);
        expect(diagnostics.transform, isFalse);
        expect(diagnostics.errors, ['missingRH', 'lineage']);
        expect(diagnostics.inputs.map((input) => input.role), [
          'dry_bulb',
          'relative_humidity',
        ]);
        expect(diagnostics.inputs[1].identity, 'retained-rh');
        expect(diagnostics.inputs[1].sourceId, isNull);
        expect(diagnostics.inputs[0].unit, '°C');
        expect(diagnostics.inputs[1].unit, '%');
        expect(
          diagnostics.inputs.every((input) => input.valueAt(now) == null),
          isTrue,
        );
      } finally {
        locator.unregister<ApiClient>();
        dio.close();
      }
    },
  );
  testWidgets(
    'dew-point diagnostics label BOTH roles and retained source blockers without claiming a live ambient temperature',
    (tester) async {
      await tester.pumpWidget(
        app(
          property(),
          (_) async => const MeasurementDiagnostics(
            transform: false,
            dewPoint: true,
            inputs: [
              MeasurementInputDiagnostic(
                identity: 'temperature-id',
                role: 'dry_bulb',
                unit: '°C',
              ),
              MeasurementInputDiagnostic(
                identity: 'retained-rh',
                role: 'relative_humidity',
                unit: '%',
                exclusion: 'missing',
              ),
            ],
            errors: ['lineage'],
          ),
        ),
      );
      await tester.pump();
      expect(find.text('DEW POINT'), findsOneWidget);
      expect(row(tester, 'temperature-id').first, 'Temperature');
      expect(row(tester, 'retained-rh'), [
        'Humidity',
        'Source missing · Removed device · retained',
        '–',
      ]);
      expect(quality(tester).last, 'Unavailable');
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
  test(
    'unknown or lineage input failures cannot display a qualified numeric value',
    () {
      final now = DateTime.now();
      for (final reason in [
        'lineage',
        'skew',
        'awaiting_fresh_sample',
        'new_protection_failure',
      ]) {
        expect(
          MeasurementInputDiagnostic(
            identity: 'input',
            value: 20,
            exclusion: reason,
            sampledAt: now,
            expiresAt: now.add(const Duration(seconds: 30)),
          ).valueAt(now),
          isNull,
        );
      }
    },
  );
}
