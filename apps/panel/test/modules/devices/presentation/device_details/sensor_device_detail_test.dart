import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_permission_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/vertical_scroll_with_gradient.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/sensor.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_channel_detail_page.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_data.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_history_chart.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_timeseries.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/sensor.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class _MockDevicesService extends Mock implements DevicesService {}

class _MockTimeseries extends Mock implements PropertyTimeseriesService {}

class _Display extends ChangeNotifier implements DisplayRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _Config extends Mock implements ConfigModuleService {}

const _id = 'sensor-1';

/// The time each test starts at: every age in it counts from here, so a slow
/// run does not move its readings against each other.
late DateTime _start;

ChannelPropertyView _property(
  String channel,
  DevicesModulePropertyCategory category,
  ValueType? value, {
  DevicesModuleDataType dataType = DevicesModuleDataType.float,
  String? unit,
  Duration age = Duration.zero,
}) => ChannelPropertyView(
  id: '$channel-${category.name}',
  type: 'test',
  channel: channel,
  category: category,
  dataType: dataType,
  unit: unit,
  permission: const [DevicesModulePermissionType.ro],
  valueState: PropertyValueState(
    value: value,
    lastUpdated: _start.subtract(age),
  ),
);

ChannelView _channel(
  String id,
  DevicesModuleChannelCategory category,
  List<ChannelPropertyView> properties, {
  String? name,
}) => ChannelView(
  id: id,
  type: 'test',
  category: category,
  name: name,
  device: _id,
  properties: properties,
);

ChannelView _temperature({
  String id = 'temp',
  String name = 'Temperature',
  double? value = 21.4,
  Duration age = Duration.zero,
}) => _channel(id, DevicesModuleChannelCategory.temperature, [
  _property(
    id,
    DevicesModulePropertyCategory.temperature,
    value == null ? null : NumberValueType(value),
    unit: '°C',
    age: age,
  ),
], name: name);

ChannelView _contact(Object? open, {Duration age = Duration.zero}) =>
    _channel('contact', DevicesModuleChannelCategory.contact, [
      _property(
        'contact',
        DevicesModulePropertyCategory.detected,
        switch (open) {
          final bool value => BooleanValueType(value),
          final num value => NumberValueType(value),
          _ => null,
        },
        dataType: DevicesModuleDataType.valueBool,
        age: age,
      ),
    ], name: 'Window');

ChannelView _leak(bool leak) =>
    _channel('leak', DevicesModuleChannelCategory.leak, [
      _property(
        'leak',
        DevicesModulePropertyCategory.detected,
        BooleanValueType(leak),
        dataType: DevicesModuleDataType.valueBool,
      ),
    ], name: 'Leak');

ChannelView _co2({bool detected = false}) =>
    _channel('co2', DevicesModuleChannelCategory.carbonDioxide, [
      _property(
        'co2',
        DevicesModulePropertyCategory.concentration,
        NumberValueType(1600),
        unit: 'ppm',
      ),
      _property(
        'co2',
        DevicesModulePropertyCategory.detected,
        BooleanValueType(detected),
        dataType: DevicesModuleDataType.valueBool,
      ),
    ], name: 'CO₂');

ChannelView _battery(String status, {Duration age = Duration.zero}) =>
    _channel('battery', DevicesModuleChannelCategory.battery, [
      _property(
        'battery',
        DevicesModulePropertyCategory.percentage,
        NumberValueType(12),
        unit: '%',
        age: age,
      ),
      _property(
        'battery',
        DevicesModulePropertyCategory.status,
        StringValueType(status),
        dataType: DevicesModuleDataType.valueEnum,
      ),
    ], name: 'Battery');

SensorDeviceView _device(
  List<ChannelView> channels, {
  bool isOnline = true,
  DateTime? lastSeen,
}) => SensorDeviceView(
  lastStateChange: lastSeen,
  id: _id,
  type: 'sensor',
  category: DevicesModuleDeviceCategory.sensor,
  name: 'Room sensor',
  isOnline: isOnline,
  channels: channels,
);

TimeseriesPoint _at(Duration ago, double value, {String? text}) =>
    TimeseriesPoint(
      time: _start.subtract(ago),
      numericValue: value,
      text: text,
    );

void main() {
  late _MockDevicesService devices;
  late VoidCallback onDevicesChanged;
  late SensorDeviceView current;

  /// What the gateway answers, and what it was asked.
  late Future<PropertyTimeseries?> Function(String property, TimeRange range)
  answer;
  final asked = <(String, TimeRange, bool)>[];

  void answerWith(List<TimeseriesPoint> points) =>
      answer = (_, _) async => PropertyTimeseries(points: points);

  setUpAll(() => registerFallbackValue(TimeRange.oneDay));

  setUp(() {
    _start = DateTime.now();
    asked.clear();
    answerWith([
      _at(const Duration(hours: 6), 20.1),
      _at(const Duration(hours: 2), 21.1),
      _at(const Duration(minutes: 10), 21.4),
    ]);
    devices = _MockDevicesService();
    when(() => devices.addListener(any())).thenAnswer((invocation) {
      onDevicesChanged = invocation.positionalArguments.first as VoidCallback;
    });
    when(() => devices.removeListener(any())).thenReturn(null);
    when(() => devices.getDevice(_id)).thenAnswer((_) => current);
    when(() => devices.getChannel(any())).thenAnswer(
      (invocation) => current.channels
          .where((c) => c.id == invocation.positionalArguments.first)
          .firstOrNull,
    );
    final timeseries = _MockTimeseries();
    when(
      () => timeseries.getTimeseries(
        channelId: any(named: 'channelId'),
        propertyId: any(named: 'propertyId'),
        timeRange: any(named: 'timeRange'),
        states: any(named: 'states'),
      ),
    ).thenAnswer((invocation) {
      final property = invocation.namedArguments[#propertyId] as String;
      final range = invocation.namedArguments[#timeRange] as TimeRange;
      asked.add((property, range, invocation.namedArguments[#states] as bool));

      return answer(property, range);
    });
    locator
      ..registerSingleton<DevicesService>(devices)
      ..registerSingleton<PropertyTimeseriesService>(timeseries)
      ..registerSingleton<EventBus>(EventBus())
      ..registerSingleton<DisplayRepository>(_Display())
      ..registerSingleton<ConfigModuleService>(_Config())
      ..registerSingleton<VisualDensityService>(
        VisualDensityService(pixelRatio: 2),
      );
  });

  tearDown(() => locator.reset());

  Future<void> mountWidget(WidgetTester tester, Widget home, Size size) async {
    locator.registerSingleton<ScreenService>(
      ScreenService(
        screenWidth: size.width * 2,
        screenHeight: size.height * 2,
        pixelRatio: 2,
      ),
      dispose: (screen) => screen.dispose(),
    );
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: home,
      ),
    );
    await tester.pump();
  }

  Future<void> mount(
    WidgetTester tester,
    List<ChannelView> channels, {
    bool isOnline = true,
    String? initialChannelId,
    Size size = const Size(1280, 800),
    DeviceDetailConfig? config,
  }) {
    current = _device(channels, isOnline: isOnline);
    final detail = SensorDeviceDetail(
      device: current,
      initialChannelId: initialChannelId,
      config: config,
    );

    return mountWidget(
      tester,
      config == null ? detail : Scaffold(body: detail),
      size,
    );
  }

  Future<void> update(
    WidgetTester tester,
    List<ChannelView> channels, {
    bool isOnline = true,
  }) async {
    current = _device(channels, isOnline: isOnline);
    onDevicesChanged();
    await tester.pump();
    await tester.pump();
  }

  final hero = find.byKey(const ValueKey('sensor-hero'));
  Finder inHero(String text) => find.descendant(
    of: hero,
    matching: find.textContaining(text, findRichText: true),
  );
  Finder inRow(String key, String text) =>
      find.descendant(of: find.byKey(ValueKey(key)), matching: find.text(text));
  SensorHistoryChart chart(WidgetTester tester) =>
      tester.widget<SensorHistoryChart>(find.byType(SensorHistoryChart));

  group('a level', () {
    testWidgets('shows its value, change, chart and statistics', (
      tester,
    ) async {
      await mount(tester, [_temperature(), _battery('ok')]);

      expect(find.text('Room sensor'), findsOneWidget);
      expect(find.text('Reporting · just now'), findsOneWidget);
      expect(inHero('Temperature'), findsOneWidget);
      expect(inHero('21.4'), findsWidgets);
      expect(inHero('Up 0.3° in the last hour'), findsOneWidget);
      expect(chart(tester).bars, hasLength(24));
      expect(chart(tester).muted, isFalse);
      expect(inRow('sensor-min', '20.1°'), findsOneWidget);
      expect(inRow('sensor-max', '21.4°'), findsOneWidget);
      // By time: 20.1 for four of the six hours.
      expect(inRow('sensor-avg', '20.4°'), findsOneWidget);
      expect(asked, [('temp-temperature', TimeRange.oneDay, false)]);
    });

    testWidgets('that fell or stayed says so', (tester) async {
      await mount(tester, [_temperature(value: 20.6)]);
      expect(inHero('Down 0.5° in the last hour'), findsOneWidget);

      await update(tester, [_temperature(value: 21.1)]);
      expect(inHero('Steady for the last hour'), findsOneWidget);
    });

    testWidgets('that changed once is drawn where it ended', (tester) async {
      // 20 and 30 within one bucket, and 30 for the ten hours since.
      answerWith([_at(const Duration(hours: 10), 25)]);
      await mount(tester, [
        _temperature(value: 30, age: const Duration(minutes: 1)),
      ]);
      expect(inRow('sensor-avg', '30.0°'), findsOneWidget);

      // A later change does not reach back to then.
      await update(tester, [_temperature(value: 40)]);
      expect(inRow('sensor-avg', '30.0°'), findsOneWidget);
    });

    testWidgets('keeps the single points at the start of its history', (
      tester,
    ) async {
      // 5 came and went between 10 and 30, and the page missed it.
      answer = (_, _) async => PropertyTimeseries(
        points: [_at(const Duration(hours: 23, minutes: 55), 5)],
        bucketsFrom: _start.subtract(const Duration(hours: 23, minutes: 50)),
      );
      await mount(tester, [
        _temperature(value: 10, age: const Duration(hours: 23, minutes: 56)),
      ]);
      await update(tester, [
        _temperature(
          value: 30,
          age: const Duration(hours: 23, minutes: 54, seconds: 30),
        ),
      ]);

      expect(inRow('sensor-min', '5.0°'), findsOneWidget);
    });

    testWidgets('that changed since its history loaded counts from then', (
      tester,
    ) async {
      answerWith([_at(const Duration(hours: 10), 20)]);
      await mount(tester, [
        _temperature(value: 20, age: const Duration(hours: 10)),
      ]);
      // 30 for five of the ten hours, and 40 since.
      await update(tester, [
        _temperature(value: 30, age: const Duration(hours: 5)),
      ]);
      await update(tester, [_temperature(value: 40)]);
      expect(inRow('sensor-avg', '25.0°'), findsOneWidget);

      // The next history has them; they do not count twice.
      answerWith([
        _at(const Duration(hours: 10), 20),
        _at(const Duration(hours: 5), 30),
        _at(Duration.zero, 40),
      ]);
      await tester.pump(SensorDetailMetrics.reloadInterval);
      await tester.pump();
      expect(asked, hasLength(2));
      expect(inRow('sensor-avg', '25.0°'), findsOneWidget);
    });

    testWidgets('keeps a change that came during the request', (tester) async {
      final loading = Completer<PropertyTimeseries?>();
      answer = (_, _) => loading.future;
      await mount(tester, [
        _temperature(value: 20, age: const Duration(hours: 10)),
      ]);
      // Read at the gateway already, five hours ago by its time.
      await update(tester, [
        _temperature(value: 30, age: const Duration(hours: 5)),
      ]);
      loading.complete(
        PropertyTimeseries(
          points: [
            _at(const Duration(hours: 10), 20),
            _at(const Duration(hours: 5), 30),
          ],
        ),
      );
      await tester.pump();
      await tester.pump();

      expect(inRow('sensor-avg', '25.0°'), findsOneWidget);
    });

    testWidgets('loads another period, in grey meanwhile', (tester) async {
      await mount(tester, [_temperature()]);
      final month = Completer<PropertyTimeseries?>();
      answer = (_, _) => month.future;

      await tester.tap(find.text('30D'));
      await tester.pump();
      expect(asked.last.$2, TimeRange.thirtyDays);
      expect(chart(tester).muted, isTrue);
      expect(find.text('LAST 24 HOURS'), findsOneWidget);

      month.complete(
        PropertyTimeseries(points: [_at(const Duration(days: 20), 18)]),
      );
      await tester.pump();
      await tester.pump();
      expect(chart(tester).muted, isFalse);
      expect(chart(tester).bars, hasLength(30));
      expect(find.text('LAST 30 DAYS'), findsOneWidget);
      expect(inRow('sensor-min', '18.0°'), findsOneWidget);
    });

    testWidgets('ignores the late answer to an older request', (tester) async {
      await mount(tester, [_temperature()]);
      final week = Completer<PropertyTimeseries?>();
      answer = (_, range) => range == TimeRange.sevenDays
          ? week.future
          : Future.value(
              PropertyTimeseries(points: [_at(const Duration(days: 20), 18)]),
            );

      await tester.tap(find.text('7D'));
      await tester.pump();
      await tester.tap(find.text('30D'));
      await tester.pump();
      await tester.pump();
      week.complete(
        PropertyTimeseries(points: [_at(const Duration(days: 2), 5)]),
      );
      await tester.pump();
      await tester.pump();

      expect(find.text('LAST 30 DAYS'), findsOneWidget);
      expect(inRow('sensor-min', '18.0°'), findsOneWidget);
    });

    testWidgets('whose history fails offers Retry', (tester) async {
      answer = (_, _) async => null;
      await mount(tester, [_temperature()]);

      final retry = find.byKey(const ValueKey('sensor-history-retry'));
      expect(retry, findsOneWidget);
      expect(inHero('21.4'), findsWidgets);

      answerWith([_at(const Duration(hours: 2), 20)]);
      await tester.tap(retry);
      await tester.pump();
      await tester.pump();
      expect(retry, findsNothing);
      expect(find.byType(SensorHistoryChart), findsOneWidget);
    });

    testWidgets('without history does not claim it never changed', (
      tester,
    ) async {
      answerWith([]);
      await mount(tester, [_temperature()]);

      expect(find.text('No history for this period'), findsOneWidget);
      expect(inRow('sensor-min', '–'), findsOneWidget);
    });

    testWidgets('keeps its history when a later reload fails', (tester) async {
      await mount(tester, [_temperature()]);
      answer = (_, _) async => null;

      await tester.pump(const Duration(minutes: 5));
      await tester.pump();
      expect(asked, hasLength(2));
      expect(chart(tester).muted, isFalse);
      expect(inRow('sensor-min', '20.1°'), findsOneWidget);
    });

    testWidgets('keeps its history when a later reload has no points', (
      tester,
    ) async {
      await mount(tester, [_temperature()]);
      answerWith([]);
      await tester.pump(SensorDetailMetrics.reloadInterval);
      await tester.pump();

      expect(asked, hasLength(2));
      expect(inRow('sensor-min', '20.1°'), findsOneWidget);

      // Another period may well have none.
      await tester.tap(find.text('1H'));
      await tester.pump();
      await tester.pump();
      expect(
        find.byKey(const ValueKey('sensor-history-empty')),
        findsOneWidget,
      );
    });

    testWidgets('keeps its history when a later reload lacks its start', (
      tester,
    ) async {
      await mount(tester, [_temperature()]);
      answer = (_, _) async => PropertyTimeseries(
        points: [_at(const Duration(minutes: 10), 21.4)],
        isComplete: false,
      );
      await tester.pump(SensorDetailMetrics.reloadInterval);
      await tester.pump();
      expect(asked, hasLength(2));
      expect(inRow('sensor-min', '20.1°'), findsOneWidget);

      // It is better than nothing for another period, and a newer one like it
      // takes its place.
      await tester.tap(find.text('7D'));
      await tester.pump();
      await tester.pump();
      expect(inRow('sensor-min', '21.4°'), findsOneWidget);
      answer = (_, _) async => PropertyTimeseries(
        points: [_at(const Duration(minutes: 5), 21)],
        isComplete: false,
      );
      await tester.pump(SensorDetailMetrics.reloadInterval);
      await tester.pump();
      expect(inRow('sensor-min', '21.0°'), findsOneWidget);
    });

    testWidgets('keeps the times of its changes beside the averages', (
      tester,
    ) async {
      const start = Duration(hours: 10);
      answerWith([_at(start, 20)]);
      await mount(tester, [_temperature(value: 20, age: start)]);
      await update(tester, [
        _temperature(value: 40, age: const Duration(hours: 8)),
      ]);
      await update(tester, [
        _temperature(value: 20, age: const Duration(hours: 3)),
      ]);
      // Both changes are in the history now, the first one as an average.
      answerWith([
        _at(start, 20),
        _at(const Duration(hours: 8, seconds: 30), 30),
        _at(const Duration(hours: 3, seconds: 30), 20),
      ]);
      await tester.pump(SensorDetailMetrics.reloadInterval);
      await tester.pump();

      // 40 for five of the ten hours.
      expect(asked, hasLength(2));
      expect(inRow('sensor-avg', '30.0°'), findsOneWidget);
    });

    testWidgets('remembers the last changes only', (tester) async {
      answerWith([_at(const Duration(hours: 10), 20)]);
      await mount(tester, [
        _temperature(value: 20, age: const Duration(hours: 10)),
      ]);
      await update(tester, [
        _temperature(value: 90, age: const Duration(hours: 5)),
      ]);
      expect(inRow('sensor-max', '90.0°'), findsOneWidget);
      for (var i = 0; i < SensorDetailMetrics.keptChanges; i++) {
        await update(tester, [_temperature(value: 20 + i % 2)]);
      }
      expect(inRow('sensor-max', '21.0°'), findsOneWidget);
    });

    testWidgets('that changes starts a history without points', (tester) async {
      final empty = find.byKey(const ValueKey('sensor-history-empty'));
      answerWith([]);
      await mount(tester, [_temperature(value: 20)]);
      expect(empty, findsOneWidget);

      await update(tester, [_temperature(value: 22)]);
      expect(empty, findsNothing);
      expect(inRow('sensor-min', '20.0°'), findsOneWidget);
      expect(inRow('sensor-max', '22.0°'), findsOneWidget);

      // Nor does a reload without points empty it again.
      await tester.pump(SensorDetailMetrics.reloadInterval);
      await tester.pump();
      expect(asked, hasLength(2));
      expect(empty, findsNothing);
      expect(inRow('sensor-min', '20.0°'), findsOneWidget);
    });

    testWidgets('keeps the time of a change through a reload', (tester) async {
      answerWith([_at(const Duration(hours: 10), 20)]);
      await mount(tester, [
        _temperature(value: 20, age: const Duration(hours: 10)),
      ]);
      await update(tester, [
        _temperature(value: 30, age: const Duration(hours: 5)),
      ]);
      // Reported again since, and not stored yet when the history reloads.
      await update(tester, [_temperature(value: 30)]);
      await tester.pump(SensorDetailMetrics.reloadInterval);
      await tester.pump();

      expect(asked, hasLength(2));
      expect(inRow('sensor-avg', '25.0°'), findsOneWidget);
    });

    testWidgets('that comes back after none has no time of change', (
      tester,
    ) async {
      answerWith([_at(const Duration(hours: 10), 25)]);
      await mount(tester, [_temperature(value: null)]);
      await update(tester, [
        _temperature(value: 30, age: const Duration(hours: 5)),
      ]);
      await tester.pump(SensorDetailMetrics.reloadInterval);
      await tester.pump();

      expect(asked, hasLength(2));
      expect(inRow('sensor-avg', '30.0°'), findsOneWidget);
    });

    testWidgets('that got old or is missing warns', (tester) async {
      await mount(tester, [_temperature(age: const Duration(hours: 3))]);
      expect(find.text('Last update 3 h ago'), findsOneWidget);

      await update(tester, [_temperature(value: null)]);
      expect(find.text('No data'), findsOneWidget);
      expect(inHero('–'), findsWidgets);
    });

    testWidgets('above its limit says so', (tester) async {
      await mount(tester, [_co2(detected: true)]);

      expect(inHero('1,600'), findsWidgets);
      expect(inHero('High Level'), findsOneWidget);
      expect(
        tester
            .widget<HeroFeedback>(find.byKey(const ValueKey('sensor-feedback')))
            .warning,
        isTrue,
      );
    });
  });

  group('a battery', () {
    testWidgets('never gets old', (tester) async {
      await mount(tester, [_battery('ok', age: const Duration(days: 3))]);

      expect(find.text('Reporting · 3 d ago'), findsOneWidget);
    });

    testWidgets('says that it is low or charging', (tester) async {
      await mount(tester, [_battery('low')]);
      expect(inHero('Low Battery'), findsOneWidget);

      await update(tester, [_battery('charging')]);
      expect(inHero('Charging'), findsOneWidget);
      expect(find.textContaining('Reporting'), findsOneWidget);
    });
  });

  group('a state', () {
    testWidgets('shows since when, and its events', (tester) async {
      answerWith([
        _at(const Duration(hours: 5), 0),
        _at(const Duration(hours: 3), 1),
      ]);
      await mount(tester, [_contact(true)]);

      expect(inHero('Open'), findsWidgets);
      expect(inHero('Since '), findsOneWidget);
      expect(find.byType(SensorHistoryChart), findsNothing);
      expect(find.text('EVENT LOG'), findsOneWidget);
      expect(find.widgetWithText(AppListRow, 'Closed'), findsOneWidget);
      expect(find.widgetWithText(AppListRow, 'Open'), findsOneWidget);
      // States ask for short buckets, so none of their changes are lost.
      expect(asked, [('contact-detected', TimeRange.oneDay, true)]);
    });

    testWidgets('tells no history from no change', (tester) async {
      answerWith([]);
      await mount(tester, [_contact(false)]);
      expect(find.text('No history for this period'), findsOneWidget);

      answerWith([_at(const Duration(days: 2), 0)]);
      await tester.tap(find.text('1H'));
      await tester.pump();
      await tester.pump();
      expect(find.text('No changes in this period'), findsOneWidget);
    });

    testWidgets('sent as 0 and 1 reads as a state', (tester) async {
      answerWith([]);
      await mount(tester, [_contact(1)]);

      expect(inHero('Open'), findsWidgets);
    });

    testWidgets('without a value is not read as Closed', (tester) async {
      answerWith([]);
      await mount(tester, [_contact(null)]);

      expect(inHero('Closed'), findsNothing);
      expect(find.text('No data'), findsOneWidget);
    });

    testWidgets('named "true" is one state in the history and live', (
      tester,
    ) async {
      answerWith([_at(const Duration(hours: 5), 1, text: 'true')]);
      await mount(tester, [
        _channel('air', DevicesModuleChannelCategory.airQuality, [
          _property(
            'air',
            DevicesModulePropertyCategory.level,
            // As the panel reads the gateway's "true".
            ValueType.fromJson('true'),
            dataType: DevicesModuleDataType.string,
          ),
        ], name: 'Air'),
      ]);

      expect(find.byKey(const ValueKey('sensor-events-all')), findsNothing);
      expect(
        find.descendant(
          of: find.byType(AppListRow),
          matching: find.textContaining(':'),
        ),
        findsOneWidget,
        reason: 'one event, with its time',
      );
    });

    testWidgets('named "01" is one state in the history and live', (
      tester,
    ) async {
      answerWith([_at(const Duration(hours: 5), 1, text: '01')]);
      await mount(tester, [
        _channel('air', DevicesModuleChannelCategory.airQuality, [
          _property(
            'air',
            DevicesModulePropertyCategory.level,
            // As the panel reads the gateway's "01".
            ValueType.fromJson('01'),
            dataType: DevicesModuleDataType.string,
          ),
        ], name: 'Air'),
      ]);

      expect(inHero('01'), findsWidgets);
      expect(
        find.descendant(
          of: find.byType(AppListRow),
          matching: find.textContaining(':'),
        ),
        findsOneWidget,
        reason: 'one event, with its time',
      );
    });

    testWidgets('keeps the case of its name', (tester) async {
      answerWith([
        _at(const Duration(hours: 5), 1, text: 'true'),
        _at(const Duration(hours: 3), 1, text: 'True'),
      ]);
      await mount(tester, [
        _channel('air', DevicesModuleChannelCategory.airQuality, [
          _property(
            'air',
            DevicesModulePropertyCategory.level,
            ValueType.fromJson('True'),
            dataType: DevicesModuleDataType.string,
          ),
        ], name: 'Air'),
      ]);

      expect(
        find.descendant(
          of: find.byType(AppListRow),
          matching: find.textContaining(':'),
        ),
        findsNWidgets(2),
        reason: 'two events, each with its time',
      );
    });

    testWidgets('sent without a name is one state in the history and live', (
      tester,
    ) async {
      for (final sent in <Object>[1, 1.0, true, false]) {
        answerWith([
          TimeseriesPoint.fromJson({
            'time': _start.subtract(const Duration(hours: 5)).toIso8601String(),
            'value': sent,
          })!,
        ]);
        await mount(tester, [
          _channel('air', DevicesModuleChannelCategory.airQuality, [
            _property(
              'air',
              DevicesModulePropertyCategory.level,
              ValueType.fromJson(sent),
              dataType: DevicesModuleDataType.valueEnum,
            ),
          ], name: 'Air'),
        ]);

        expect(
          find.descendant(
            of: find.byType(AppListRow),
            matching: find.textContaining(':'),
          ),
          findsOneWidget,
          reason: '$sent is one event, with its time',
        );
        await tester.pumpWidget(const SizedBox());
        locator.unregister<ScreenService>();
      }
    });

    testWidgets('without one before it is no change', (tester) async {
      answerWith([_at(const Duration(hours: 5), 1)]);
      await mount(tester, [_contact(true)]);
      expect(inHero('Since '), findsNothing);
      expect(
        find.widgetWithText(AppListRow, 'First known reading'),
        findsOneWidget,
      );

      answerWith([
        _at(const Duration(hours: 30), 0),
        _at(const Duration(hours: 5), 1),
      ]);
      await tester.pump(SensorDetailMetrics.reloadInterval);
      await tester.pump();
      expect(inHero('Since '), findsOneWidget);
      expect(find.text('First known reading'), findsNothing);
    });

    testWidgets('that the page missed is in the log', (tester) async {
      answerWith([_at(const Duration(hours: 5), 0)]);
      await mount(tester, [_contact(false)]);
      await update(tester, [_contact(true, age: const Duration(minutes: 3))]);
      expect(find.widgetWithText(AppListRow, 'Closed'), findsOneWidget);

      // The minute ended on closed, which did not reach the page.
      final points = [
        _at(const Duration(hours: 5), 0),
        _at(const Duration(minutes: 3, seconds: 30), 0),
      ];
      answerWith(points);
      await tester.pump(SensorDetailMetrics.reloadInterval);
      await tester.pump();
      expect(find.widgetWithText(AppListRow, 'Open'), findsOneWidget);
      expect(find.widgetWithText(AppListRow, 'Closed'), findsNWidgets(2));
    });

    testWidgets('keeps the list of all events up to date', (tester) async {
      answerWith([
        for (var i = 8; i > 0; i--) _at(Duration(hours: i), i.isOdd ? 1 : 0),
      ]);
      await mount(tester, [_contact(true, age: const Duration(hours: 1))]);
      final all = find.byKey(const ValueKey('sensor-events-all'));
      await tester.ensureVisible(all);
      await tester.tap(all);
      await tester.pumpAndSettle();

      final list = find.byType(VerticalScrollWithGradient).last;
      final rows = find.descendant(of: list, matching: find.byType(AppListRow));
      Finder inTop(String text) =>
          find.descendant(of: rows.first, matching: find.text(text));
      expect(rows, findsNWidgets(8));
      expect(inTop('Open'), findsOneWidget);

      await update(tester, [_contact(false, age: const Duration(minutes: 3))]);
      expect(rows, findsNWidgets(9));
      expect(inTop('Closed'), findsOneWidget);
    });

    testWidgets('lists five events and opens the others', (tester) async {
      answerWith([
        for (var i = 8; i > 0; i--) _at(Duration(hours: i), i.isOdd ? 1 : 0),
      ]);
      await mount(tester, [_contact(true)]);

      final all = find.byKey(const ValueKey('sensor-events-all'));
      expect(find.widgetWithText(AppListRow, 'Open'), findsNWidgets(3));
      expect(inRow('sensor-events-all', '8'), findsOneWidget);

      await tester.ensureVisible(all);
      await tester.tap(all);
      await tester.pumpAndSettle();
      expect(find.widgetWithText(AppListRow, 'Open'), findsNWidgets(3 + 4));
    });

    testWidgets('that changes there and back lists both', (tester) async {
      answerWith([_at(const Duration(hours: 5), 0)]);
      await mount(tester, [_contact(false)]);
      expect(find.widgetWithText(AppListRow, 'Open'), findsNothing);

      await update(tester, [_contact(true, age: const Duration(minutes: 3))]);
      expect(find.widgetWithText(AppListRow, 'Open'), findsOneWidget);
      await update(tester, [_contact(false, age: const Duration(minutes: 1))]);
      expect(find.widgetWithText(AppListRow, 'Open'), findsOneWidget);
      expect(find.widgetWithText(AppListRow, 'Closed'), findsNWidgets(2));

      // Also when the history does not load again, and once when it does.
      for (final history in [
        null,
        PropertyTimeseries(
          points: [
            _at(const Duration(hours: 5), 0),
            _at(const Duration(minutes: 3), 1),
            _at(const Duration(minutes: 1), 0),
          ],
        ),
      ]) {
        answer = (_, _) async => history;
        await tester.pump(SensorDetailMetrics.reloadInterval);
        await tester.pump();
        expect(find.widgetWithText(AppListRow, 'Open'), findsOneWidget);
        expect(find.widgetWithText(AppListRow, 'Closed'), findsNWidgets(2));
      }
      expect(asked, hasLength(3));
    });

    testWidgets('keeps each state it had, a named one too', (tester) async {
      ChannelView air(String level, int minutes) =>
          _channel('air', DevicesModuleChannelCategory.airQuality, [
            _property(
              'air',
              DevicesModulePropertyCategory.level,
              StringValueType(level),
              dataType: DevicesModuleDataType.string,
              age: Duration(minutes: minutes),
            ),
          ], name: 'Air');
      ChannelView contact(bool open, int minutes) =>
          _contact(open, age: Duration(minutes: minutes));

      answerWith([_at(const Duration(hours: 5), 0)]);
      await mount(tester, [contact(false, 9)]);
      for (final (open, minutes) in [(true, 7), (false, 5), (true, 3)]) {
        await update(tester, [contact(open, minutes)]);
      }
      expect(find.widgetWithText(AppListRow, 'Open'), findsNWidgets(2));
      expect(find.widgetWithText(AppListRow, 'Closed'), findsNWidgets(2));

      await tester.pumpWidget(const SizedBox());
      locator.unregister<ScreenService>();
      answerWith([_at(const Duration(hours: 5), 0, text: 'x1')]);
      await mount(tester, [air('x1', 9)]);
      for (final (level, minutes) in [('x2', 7), ('x3', 5), ('x4', 3)]) {
        await update(tester, [air(level, minutes)]);
      }
      for (final level in ['x1', 'x2', 'x3', 'x4']) {
        expect(find.widgetWithText(AppListRow, level), findsOneWidget);
      }
    });

    testWidgets('has buckets of a minute in every period', (tester) async {
      for (final (label, range) in [
        ('24H', TimeRange.oneDay),
        ('7D', TimeRange.sevenDays),
        ('30D', TimeRange.thirtyDays),
      ]) {
        asked.clear();
        answerWith([_at(const Duration(minutes: 6), 1)]);
        await mount(tester, [_contact(false, age: const Duration(minutes: 4))]);
        await tester.tap(find.text(label));
        await tester.pump();
        expect(asked.last, ('contact-detected', range, true));
        await update(tester, [_contact(true, age: const Duration(minutes: 3))]);

        // The change is in another minute than the point, so that stays.
        expect(find.widgetWithText(AppListRow, 'Open'), findsOneWidget);
        expect(find.widgetWithText(AppListRow, 'Closed'), findsNothing);
        await tester.pumpWidget(const SizedBox());
        locator.unregister<ScreenService>();
      }
    });

    testWidgets('that comes first is in the log at once', (tester) async {
      answerWith([]);
      await mount(tester, [_contact(null)]);
      answerWith([_at(Duration.zero, 1)]);
      await update(tester, [_contact(true)]);
      await tester.pump();

      expect(asked, hasLength(2));
      expect(find.widgetWithText(AppListRow, 'Open'), findsOneWidget);
      expect(inHero('Since '), findsNothing);

      // The history has it now, so a gap does not load it again.
      await update(tester, [_contact(null)]);
      await update(tester, [_contact(true)]);
      await tester.pump();
      expect(asked, hasLength(2));
    });

    testWidgets('that comes first while the history loads is in the log', (
      tester,
    ) async {
      final empty = PropertyTimeseries(points: []);
      final found = PropertyTimeseries(points: [_at(Duration.zero, 1)]);
      // The request under way may have missed it, or not.
      for (final (first, requests) in [(empty, 2), (found, 1)]) {
        asked.clear();
        final loading = Completer<PropertyTimeseries?>();
        answer = (_, _) => loading.future;
        await mount(tester, [_contact(null)]);
        await update(tester, [_contact(true)]);
        expect(asked, hasLength(1));

        answer = (_, _) async => found;
        loading.complete(first);
        await tester.pump();
        await tester.pump();
        expect(asked, hasLength(requests));
        expect(find.widgetWithText(AppListRow, 'Open'), findsOneWidget);
        await tester.pumpWidget(const SizedBox());
        locator.unregister<ScreenService>();
      }
    });

    testWidgets('without any history asks for it once more only', (
      tester,
    ) async {
      final loading = Completer<PropertyTimeseries?>();
      answer = (_, _) => loading.future;
      await mount(tester, [_contact(null)]);
      await update(tester, [_contact(true)]);
      answerWith([]);
      loading.complete(PropertyTimeseries(points: []));
      for (var i = 0; i < 5; i++) {
        await tester.pump();
      }

      expect(asked, hasLength(2));
    });

    testWidgets('that changes while its history loads is listed', (
      tester,
    ) async {
      final loading = Completer<PropertyTimeseries?>();
      answer = (_, _) => loading.future;
      await mount(tester, [_contact(false)]);
      await update(tester, [_contact(true, age: const Duration(minutes: 3))]);
      await update(tester, [_contact(false, age: const Duration(minutes: 1))]);
      loading.complete(
        PropertyTimeseries(points: [_at(const Duration(hours: 5), 0)]),
      );
      await tester.pump();
      await tester.pump();

      expect(asked, hasLength(1));
      expect(find.widgetWithText(AppListRow, 'Open'), findsOneWidget);
      expect(find.widgetWithText(AppListRow, 'Closed'), findsNWidgets(2));
    });

    testWidgets('in alert warns in the header and the list', (tester) async {
      answerWith([]);
      await mount(tester, [_temperature(), _leak(true)]);

      final row = tester.widget<AppListRow>(
        find.byKey(const ValueKey('sensor-channel-leak')),
      );
      expect(row.warning, isTrue);

      await tester.tap(find.byKey(const ValueKey('sensor-channel-leak')));
      await tester.pump();
      await tester.pump();
      expect(inHero('Leak detected'), findsWidgets);
      expect(
        find.text('Leak detected'),
        findsAtLeastNWidgets(2),
        reason: 'the header says it too',
      );
    });
  });

  group('the channels', () {
    testWidgets('open on the one asked for, also a second of its kind', (
      tester,
    ) async {
      await mount(tester, [
        _temperature(),
        _temperature(id: 'temp-2', name: 'Floor', value: 24.2),
      ], initialChannelId: 'temp-2');

      expect(inHero('Floor'), findsOneWidget);
      expect(inHero('24.2'), findsWidgets);
      expect(asked.single.$1, 'temp-2-temperature');
    });

    testWidgets('switch the hero and start at 24 hours', (tester) async {
      await mount(tester, [_temperature(), _battery('ok')]);
      await tester.tap(find.text('7D'));
      await tester.pump();

      await tester.tap(find.byKey(const ValueKey('sensor-channel-battery')));
      await tester.pump();
      await tester.pump();
      expect(inHero('Battery'), findsOneWidget);
      expect(asked.last, ('battery-percentage', TimeRange.oneDay, false));
      expect(find.text('LAST 24 HOURS'), findsOneWidget);
    });

    testWidgets('keep the times of their changes apart', (tester) async {
      const tenHours = Duration(hours: 10);
      answerWith([_at(tenHours, 20)]);
      await mount(tester, [
        _temperature(value: 20, age: tenHours),
        _temperature(id: 'other', value: 30),
      ]);
      await update(tester, [
        _temperature(value: 30, age: const Duration(hours: 5)),
        _temperature(id: 'other', value: 30),
      ]);

      // The other one has read 30 since the bucket ten hours ago.
      await tester.tap(find.byKey(const ValueKey('sensor-channel-other')));
      await tester.pump();
      await tester.pump();
      expect(asked.last.$1, 'other-temperature');
      expect(inRow('sensor-avg', '30.0°'), findsOneWidget);
    });

    testWidgets('have no list when there is one', (tester) async {
      await mount(tester, [_temperature()]);

      expect(find.text('CHANNELS'), findsNothing);
    });

    testWidgets('sit in a sheet on the square', (tester) async {
      await mount(tester, [
        _temperature(),
        _battery('ok'),
      ], size: const Size(240, 240));
      expect(find.text('CHANNELS'), findsNothing);

      await tester.tap(find.byKey(const ValueKey('sensor-list')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('sensor-channel-battery')));
      await tester.pumpAndSettle();

      expect(find.text('CHANNELS'), findsNothing);
      expect(inHero('Battery'), findsOneWidget);
    });

    testWidgets('stay in reach on the square without the header', (
      tester,
    ) async {
      await mount(
        tester,
        [_temperature(), _battery('ok')],
        size: const Size(240, 240),
        config: const DeviceDetailConfig(showHeader: false),
      );

      await tester.tap(find.byKey(const ValueKey('sensor-feedback')));
      await tester.pumpAndSettle();
      expect(
        find.byKey(const ValueKey('sensor-channel-battery')),
        findsOneWidget,
      );
    });
  });

  testWidgets('offline keeps the value and says when it was last seen', (
    tester,
  ) async {
    current = _device(
      [_temperature()],
      isOnline: false,
      lastSeen: _start.subtract(const Duration(minutes: 10)),
    );
    await mountWidget(
      tester,
      SensorDeviceDetail(device: current),
      const Size(1280, 800),
    );

    expect(find.byType(DeviceOfflineState), findsOneWidget);
    expect(find.text('Offline · last seen 10 min ago'), findsOneWidget);
    expect(inHero('21.4'), findsWidgets);
    expect(find.textContaining('in the last hour'), findsNothing);
  });

  testWidgets('the time since it was last seen moves on', (tester) async {
    final lastSeen = DateTime.utc(2026, 12, 15, 12);
    var now = lastSeen.add(const Duration(seconds: 40));
    await mountWidget(
      tester,
      SensorDetailView(
        title: 'Room sensor',
        icon: Icons.sensors,
        sensors: const [],
        isOnline: false,
        lastSeen: lastSeen,
        now: () => now,
      ),
      const Size(1280, 800),
    );
    expect(find.text('Offline · last seen just now'), findsOneWidget);

    now = now.add(SensorDetailMetrics.ageInterval);
    await tester.pump(SensorDetailMetrics.ageInterval);
    expect(find.text('Offline · last seen 1 min ago'), findsOneWidget);
    expect(find.textContaining('just now'), findsNothing);
  });

  testWidgets('an old reading warns by the clock of its age', (tester) async {
    // The clock of the page is far from that of the machine.
    final read = DateTime.utc(2020, 1, 1, 12);
    var now = read.add(const Duration(minutes: 10));
    final property = ChannelPropertyView(
      id: 'temp-temperature',
      type: 'test',
      channel: 'temp',
      category: DevicesModulePropertyCategory.temperature,
      dataType: DevicesModuleDataType.float,
      unit: '°C',
      permission: const [DevicesModulePermissionType.ro],
      valueState: PropertyValueState(
        value: NumberValueType(21),
        lastUpdated: read,
      ),
    );
    await mountWidget(
      tester,
      SensorDetailView(
        title: 'Room sensor',
        icon: Icons.sensors,
        sensors: [
          SensorData(
            label: 'Temperature',
            icon: Icons.thermostat,
            channel: _channel(
              'temp',
              DevicesModuleChannelCategory.temperature,
              [property],
            ),
            property: property,
          ),
        ],
        now: () => now,
      ),
      const Size(1280, 800),
    );
    expect(find.text('Reporting · 10 min ago'), findsOneWidget);

    now = read.add(const Duration(hours: 3));
    await tester.pump(SensorDetailMetrics.ageInterval);
    expect(find.text('Last update 3 h ago'), findsOneWidget);
  });

  testWidgets('a device without sensors shows the empty state', (tester) async {
    await mount(tester, []);

    expect(find.byKey(const ValueKey('sensor-empty')), findsOneWidget);
    expect(find.text('Room sensor'), findsOneWidget);
  });

  testWidgets('a sheet closes with its detail', (tester) async {
    current = _device([_temperature()]);
    final shown = ValueNotifier(true);
    addTearDown(shown.dispose);
    await mountWidget(
      tester,
      // The device page shows "not found" once the device is removed.
      ValueListenableBuilder<bool>(
        valueListenable: shown,
        builder: (_, isShown, _) => isShown
            ? SensorDeviceDetail(device: current)
            : const Text('Device not found'),
      ),
      const Size(240, 240),
    );
    await tester.tap(find.byKey(const ValueKey('sensor-list')));
    await tester.pumpAndSettle();
    expect(find.text('LAST 24 HOURS'), findsOneWidget);

    shown.value = false;
    await tester.pumpAndSettle();
    expect(find.text('LAST 24 HOURS'), findsNothing);
    expect(find.text('Device not found'), findsOneWidget);
  });

  testWidgets('a gas alarm shows while the level has no value', (tester) async {
    answerWith([]);
    await mount(tester, [
      _channel('gas', DevicesModuleChannelCategory.gas, [
        _property(
          'gas',
          DevicesModulePropertyCategory.concentration,
          null,
          unit: 'ppm',
        ),
        _property(
          'gas',
          DevicesModulePropertyCategory.status,
          StringValueType('alarm'),
          dataType: DevicesModuleDataType.valueEnum,
        ),
      ], name: 'Gas'),
    ]);

    // In the header and under the value; only the chart has no data.
    expect(find.text('Gas detected'), findsNWidgets(2));
    expect(find.text('No data'), findsOneWidget);
    expect(inHero('–'), findsWidgets);
  });

  testWidgets('an input without a value shows no other property', (
    tester,
  ) async {
    await mount(tester, [
      _channel('input', DevicesModuleChannelCategory.analogInput, [
        _property(
          'input',
          DevicesModulePropertyCategory.active,
          BooleanValueType(true),
          dataType: DevicesModuleDataType.valueBool,
        ),
      ], name: 'Tank'),
    ]);

    expect(inHero('Tank'), findsOneWidget);
    expect(inHero('–'), findsWidgets);
    expect(find.text('No data'), findsOneWidget);
    expect(asked, isEmpty);
  });

  testWidgets('a channel without a name shows what it measures', (
    tester,
  ) async {
    await mount(tester, [
      _channel('co2', DevicesModuleChannelCategory.carbonDioxide, [
        _property(
          'co2',
          DevicesModulePropertyCategory.concentration,
          NumberValueType(600),
          unit: 'ppm',
        ),
      ]),
    ]);

    expect(inHero('Carbon Dioxide'), findsOneWidget);
    expect(find.text('carbon_dioxide'), findsNothing);
  });

  testWidgets('a gas alarm is an alert', (tester) async {
    answerWith([]);
    await mount(tester, [
      _channel('gas', DevicesModuleChannelCategory.gas, [
        _property(
          'gas',
          DevicesModulePropertyCategory.status,
          StringValueType('alarm'),
          dataType: DevicesModuleDataType.valueEnum,
        ),
      ], name: 'Gas'),
    ]);

    expect(inHero('Gas Alarm'), findsWidgets);
    expect(find.text('Gas detected'), findsOneWidget);
  });

  for (final (name, size) in [
    ('208 px', Size(208, 400)),
    ('the square', Size(240, 240)),
    ('a small landscape', Size(400, 240)),
    ('a portrait', Size(360, 640)),
    ('a large screen', Size(960, 540)),
  ]) {
    testWidgets('fits on $name', (tester) async {
      await mount(tester, [
        _temperature(),
        _contact(true),
        _co2(detected: true),
        _battery('low'),
      ], size: size);
      expect(tester.takeException(), isNull);

      await update(tester, [_contact(true)]);
      expect(tester.takeException(), isNull);
    });
  }

  group('the page of one channel', () {
    Future<void> open(WidgetTester tester, ChannelView channel) async {
      current = _device([channel]);
      final localizations = await AppLocalizations.delegate.load(
        const Locale('en'),
      );
      await mountWidget(
        tester,
        SensorChannelDetailPage(
          sensor: SensorUtils.buildSensorData(
            channel,
            localizations: localizations,
          ),
          deviceName: 'Air conditioner',
          isDeviceOnline: true,
        ),
        const Size(1280, 800),
      );
    }

    testWidgets('names the sensor and its device', (tester) async {
      await open(tester, _temperature());

      expect(
        find.text('Air conditioner · Reporting · just now'),
        findsOneWidget,
      );
      expect(inHero('21.4'), findsWidgets);
    });

    testWidgets('empties when its channel is removed, until it returns', (
      tester,
    ) async {
      await open(tester, _temperature(value: 23));
      await update(tester, [_temperature(value: 27)]);
      expect(inHero('27.0'), findsWidgets);

      await update(tester, []);
      expect(find.byKey(const ValueKey('sensor-empty')), findsOneWidget);
      expect(find.textContaining('23.0', findRichText: true), findsNothing);

      await update(tester, [_temperature(value: 26)]);
      expect(inHero('26.0'), findsWidgets);
    });

    testWidgets('keeps the reading it opened with until it knows the channel', (
      tester,
    ) async {
      when(() => devices.getChannel(any())).thenReturn(null);
      await open(tester, _temperature(value: 23));

      expect(inHero('23.0'), findsWidgets);
    });

    testWidgets('follows the value, the alert and the device', (tester) async {
      await open(tester, _co2());
      expect(inHero('High Level'), findsNothing);

      await update(tester, [_co2(detected: true)]);
      expect(inHero('High Level'), findsOneWidget);

      await update(tester, [_co2()], isOnline: false);
      expect(find.byType(DeviceOfflineState), findsOneWidget);
    });
  });
}
