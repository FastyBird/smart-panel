import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_cs.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/devices/models/properties/generic_properties.dart';
import 'package:fastybird_smart_panel/modules/devices/models/properties/properties.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/export.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/sensors_domain_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/sensors_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/sensors_view_builder.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:mocktail/mocktail.dart';

class _Devices extends Mock implements DevicesService {}

class _Device extends Mock implements DeviceView {}

class _Spaces extends Mock implements SpacesService {}

class _Display extends Mock implements DisplayRepository {}

class _Properties extends Mock implements ChannelPropertiesRepository {}

class _Config extends Mock implements ConfigModuleService {}

/// The room state the page reads, set by the test.
class _States extends ChangeNotifier implements SpaceStateRepository {
  SensorStateModel? state;

  void push(SensorStateModel? value) {
    state = value;
    notifyListeners();
  }

  @override
  SensorStateModel? getSensorState(String spaceId) => state;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

final AppLocalizations _en = AppLocalizationsEn();
final DateTime _now = DateTime(2026, 12, 11, 12);

const DisplayUnits _imperial = DisplayUnits(
  numberFormat: NumberFormatSetting.commaDot,
  temperature: TemperatureUnit.fahrenheit,
  windSpeed: WindSpeedUnit.metersPerSecond,
  pressure: PressureUnit.inchesOfMercury,
  precipitation: PrecipitationUnit.millimeters,
  distance: DistanceUnit.kilometers,
);

SensorReadingModel _reading(
  String category,
  Object? value, {
  String? id,
  String? unit,
  String? name,
  String device = 'Sensor',
  String? trend,
  Duration? age = Duration.zero,
}) => SensorReadingModel(
  deviceId: 'device-${id ?? category}',
  deviceName: device,
  channelId: id ?? category,
  channelName: name ?? category,
  channelCategory: category,
  propertyId: 'property-${id ?? category}',
  value: value,
  unit: unit,
  updatedAt: age == null ? null : _now.subtract(age),
  trend: trend,
);

SensorStateModel _state(
  List<SensorReadingModel> readings, {
  List<String> alerts = const [],
  SensorEnvironmentModel? environment,
}) => SensorStateModel(
  spaceId: 'room',
  hasSensors: readings.isNotEmpty,
  totalSensors: readings.length,
  sensorsByRole: const {},
  environment: environment,
  safetyAlerts: [
    for (final id in alerts)
      SensorSafetyAlertModel(
        channelCategory: 'leak',
        deviceId: 'device-$id',
        deviceName: 'Sensor',
        channelId: id,
        triggered: true,
      ),
  ],
  hasSafetyAlert: alerts.isNotEmpty,
  motionDetected: false,
  occupancyDetected: false,
  readings: [
    SensorRoleReadingsModel(
      role: 'other',
      sensorsCount: readings.length,
      readings: readings,
    ),
  ],
);

SensorsViewData _build(
  SensorStateModel state, {
  DisplayUnits units = DisplayUnits.metric,
  bool Function(String id)? isOnline,
  String? Function(String id)? lastSeen,
  ChannelPropertyModel? Function(String id)? propertyOf,
  String? roomName,
}) => buildSensorsViewData(
  state,
  localizations: _en,
  units: units,
  isOnline: isOnline ?? (_) => true,
  lastSeen: lastSeen,
  propertyOf: propertyOf,
  roomName: roomName,
  now: _now,
);

SensorCardData _card(
  SensorReadingModel reading, {
  ChannelPropertyModel? property,
}) => _build(_state([reading]), propertyOf: (_) => property).sensors.single;

ChannelPropertyModel _property(
  DevicesModulePropertyCategory category, {
  DevicesModuleDataType dataType = DevicesModuleDataType.float,
  String? unit,
}) => GenericChannelPropertyModel(
  id: '6f1c2f0e-6a52-4a53-9d0c-0d6f5b0f2a11',
  type: 'test',
  channel: '6f1c2f0e-6a52-4a53-9d0c-0d6f5b0f2a12',
  category: category,
  dataType: dataType,
  unit: unit,
);

ChannelPropertyModel _pressure(String? unit) =>
    _property(DevicesModulePropertyCategory.pressure, unit: unit);

SensorCardData _data(
  String id,
  String value, {
  SensorFilter filter = SensorFilter.climate,
  SensorCardState state = SensorCardState.normal,
  String? note,
  String? shortNote,
  bool offline = false,
  String? alertText,
  SensorTrend? trend,
}) => SensorCardData(
  id: id,
  deviceId: id,
  filter: filter,
  icon: MdiIcons.thermometer,
  value: value,
  name: id,
  state: state,
  note: note,
  shortNote: shortNote,
  offline: offline,
  alertText: alertText,
  deviceName: alertText == null ? '' : 'Bathroom sensor',
  trend: trend,
);

List<SensorCardData> _room({bool alert = false, bool silent = false}) => [
  _data('Temperature', '21.4°', trend: SensorTrend.rising),
  _data('Humidity', '46 %', trend: SensorTrend.stable),
  _data('CO2', '612 ppm', filter: SensorFilter.airQuality),
  _data(
    'Leak',
    alert ? 'Detected' : 'Clear',
    filter: SensorFilter.safety,
    state: alert ? SensorCardState.alert : SensorCardState.normal,
    alertText: alert ? 'Leak detected' : null,
  ),
  _data('Motion', 'Clear', filter: SensorFilter.presence),
  _data(
    'Pressure',
    '1013 hPa',
    trend: SensorTrend.falling,
    state: silent ? SensorCardState.notReporting : SensorCardState.normal,
    note: silent ? '3 h ago' : null,
  ),
];

final _summary = [
  SensorSummaryData(
    icon: MdiIcons.thermometer,
    value: '21.4°',
    label: 'Average',
  ),
];

/// Canvas sizes (design px): the view's own box, beside the dock or above the
/// bar.
const _sizes = {
  'square': Size(240, 200),
  'compact 208': Size(208, 356),
  'XS portrait': Size(240, 356),
  'XS landscape': Size(356, 240),
  'M portrait': Size(360, 588),
  'M+ landscape': Size(584, 400),
  'L landscape': Size(876, 540),
};

const _screens = {
  'square': Size(240, 240),
  'compact 208': Size(208, 400),
  'XS portrait': Size(240, 400),
  'XS landscape': Size(400, 240),
  'M portrait': Size(360, 640),
  'M+ landscape': Size(640, 400),
  'L landscape': Size(960, 540),
};

void main() {
  setUp(() {
    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
  });

  tearDown(() async => locator.reset());

  /// Mounts [child] on a [screen] canvas; [view] is the child's box.
  Future<void> mount(
    WidgetTester tester,
    Widget child, {
    Size screen = const Size(640, 400),
    Size? view,
    bool dark = false,
  }) async {
    // The service observes the binding until disposed: drop the last one.
    if (locator.isRegistered<ScreenService>()) {
      await locator.unregister<ScreenService>();
    }
    locator.registerSingleton<ScreenService>(
      ScreenService(
        screenWidth: screen.width * 2,
        screenHeight: screen.height * 2,
        pixelRatio: 2,
      ),
      dispose: (screen) => screen.dispose(),
    );
    tester.view.physicalSize = screen * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        locale: const Locale('en'),
        home: Align(
          alignment: Alignment.topLeft,
          child: SizedBox.fromSize(size: view ?? screen, child: child),
        ),
      ),
    );
    await tester.pump();
  }

  SensorsView view({
    SensorsViewStatus status = SensorsViewStatus.ready,
    List<SensorCardData>? sensors,
    List<SensorSummaryData>? summary,
    SensorFilter filter = SensorFilter.all,
    ValueChanged<SensorFilter>? onFilterChanged,
    ValueChanged<SensorCardData>? onOpenSensor,
    VoidCallback? onRetry,
  }) => SensorsView(
    status: status,
    sensors: sensors ?? _room(),
    summary: summary ?? _summary,
    filter: filter,
    onFilterChanged: onFilterChanged ?? (_) {},
    onOpenSensor: onOpenSensor ?? (_) {},
    onRetry: onRetry ?? () {},
  );

  Color? colorOf(WidgetTester tester, Finder finder) =>
      tester.widget<Text>(finder).style?.color;

  Material cardOf(WidgetTester tester, String name) => tester.widget(
    find
        .descendant(
          of: find.ancestor(
            of: find.text(name),
            matching: find.byType(SensorCard),
          ),
          matching: find.byType(Material),
        )
        .first,
  );

  group('buildSensorsViewData', () {
    test('values carry their unit', () {
      expect(_card(_reading('temperature', 21.44, unit: '°C')).value, '21.4°');
      expect(_card(_reading('humidity', 46, unit: '%')).value, '46 %');
      expect(_card(_reading('illuminance', 320, unit: 'lux')).value, '320 lx');
      expect(
        _card(_reading('carbon_dioxide', 1612, unit: 'ppm')).value,
        '1,612 ppm',
      );
      expect(_card(_reading('contact', false)).value, 'Closed');
      expect(_card(_reading('leak', true)).value, 'Detected');
    });

    test('temperature follows the display units, also in the summary', () {
      final data = _build(
        _state([
          _reading('temperature', 20, unit: '°C'),
        ], environment: SensorEnvironmentModel(averageTemperature: 25)),
        units: _imperial,
      );

      expect(data.sensors.single.value, '68.0°');
      expect(data.summary.single.value, '77.0°');
    });

    test('pressure converts from the unit its property is in', () {
      String value(String? unit, double pressure, DisplayUnits units) => _build(
        _state([_reading('pressure', pressure, unit: 'hPa')]),
        units: units,
        propertyOf: (_) => _pressure(unit),
      ).sensors.single.value;

      expect(value('kPa', 101.3, DisplayUnits.metric), '1,013 hPa');
      expect(value('hPa', 1013, DisplayUnits.metric), '1,013 hPa');
      expect(value('hPa', 1013, _imperial), '29.91 inHg');
      // Not one the panel converts: as it came.
      expect(value('Pa', 101300, _imperial), '101,300.0 Pa');
    });

    test('a pressure in an unknown unit does not claim one', () {
      // The backend says hPa for every pressure, also for 101.3 kPa.
      final reading = _reading('pressure', 101.3, unit: 'hPa');

      expect(_card(reading).value, '101.3');
      expect(_card(reading, property: _pressure(null)).value, '101.3');
      expect(_card(reading, property: _pressure(' ')).value, '101.3');
    });

    test('a pressure average of mixed or unknown units is left out', () {
      SensorsViewData data(Map<String, String> units) => _build(
        _state([
          _reading('pressure', 101.3, id: 'a'),
          _reading('pressure', 1013, id: 'b'),
        ], environment: SensorEnvironmentModel(averagePressure: 557)),
        propertyOf: (id) => units[id] == null ? null : _pressure(units[id]),
      );

      expect(data({'property-a': 'kPa', 'property-b': 'hPa'}).summary, isEmpty);
      expect(data({'property-a': 'kPa'}).summary, isEmpty);
      expect(data({}).summary, isEmpty);
      expect(
        data({'property-a': 'hPa', 'property-b': 'hPa'}).summary.single.value,
        '557 hPa',
      );
    });

    test('the summary shows light or pressure, not both', () {
      final data = _build(
        _state(
          [_reading('temperature', 20)],
          environment: SensorEnvironmentModel(
            averageTemperature: 21.4,
            averageHumidity: 46,
            averageIlluminance: 320,
            averagePressure: 1013,
          ),
        ),
      );

      expect(data.summary.map((s) => (s.label, s.value)), [
        ('Temperature', '21.4°'),
        ('Humidity', '46 %'),
        ('Light', '320 lx'),
      ]);
      expect(_build(_state([_reading('temperature', 20)])).summary, isEmpty);
    });

    test('a measured value that got old is not reporting', () {
      final fresh = _card(
        _reading(
          'temperature',
          20,
          unit: '°C',
          age: const Duration(minutes: 29),
        ),
      );
      final old = _card(
        _reading('temperature', 20, unit: '°C', age: const Duration(hours: 3)),
      );

      expect(fresh.state, SensorCardState.normal);
      expect(fresh.note, isNull);
      expect(old.state, SensorCardState.notReporting);
      expect(old.note, '3 h ago');
      expect(old.offline, isFalse);
    });

    test('a state that did not change is still reporting', () {
      // A shut door has nothing new to say.
      for (final (category, value) in [
        ('contact', false),
        ('motion', false),
        ('leak', false),
        ('air_quality', 'good'),
      ]) {
        expect(
          _card(_reading(category, value, age: const Duration(days: 2))).state,
          SensorCardState.normal,
          reason: category,
        );
      }
    });

    test('a state sent as a number is still a state', () {
      // The backend makes a number of "0" and "1" too.
      for (final (category, property) in [
        ('motion', null),
        ('leak', null),
        ('motion', _property(DevicesModulePropertyCategory.detected)),
        (
          'carbon_monoxide',
          _property(
            DevicesModulePropertyCategory.generic,
            dataType: DevicesModuleDataType.valueBool,
          ),
        ),
      ]) {
        SensorCardData card(num value) => _card(
          _reading(
            category,
            value,
            age: const Duration(days: 2),
            trend: 'stable',
          ),
          property: property,
        );

        expect(card(0).state, SensorCardState.normal, reason: category);
        expect(card(0).value, 'Clear', reason: category);
        expect(card(1).value, 'Detected', reason: category);
        expect(card(1).trend, isNull, reason: category);
      }

      final level = _card(
        _reading('air_quality', 1, age: const Duration(days: 2)),
        property: _property(DevicesModulePropertyCategory.level),
      );
      expect(level.state, SensorCardState.normal);
      expect(level.value, '1');
    });

    test('a level in a safety channel gets old', () {
      for (final property in [
        null,
        _property(DevicesModulePropertyCategory.concentration),
      ]) {
        final card = _card(
          _reading(
            'carbon_monoxide',
            1,
            unit: 'ppm',
            age: const Duration(hours: 3),
          ),
          property: property,
        );

        expect(card.state, SensorCardState.notReporting);
        expect(card.value, '1.0 ppm');
      }
    });

    test('offline and no value are not reporting', () {
      final offline = _build(
        _state([_reading('contact', false)]),
        isOnline: (_) => false,
      ).sensors.single;
      final empty = _card(_reading('temperature', null));

      expect(offline.state, SensorCardState.notReporting);
      expect(offline.note, 'Offline');
      expect(offline.offline, isTrue);
      expect(empty.state, SensorCardState.notReporting);
      expect(empty.note, 'No data');
      expect(empty.value, '–');
    });

    test('an offline sensor says when it was last heard from', () {
      final card = _build(
        _state([_reading('temperature', 21.4, unit: '°C')]),
        isOnline: (_) => false,
        lastSeen: (id) => id == 'device-temperature' ? '5 min ago' : null,
      ).sensors.single;

      expect(card.note, 'Offline · last seen 5 min ago');
      expect(card.shortNote, 'Offline');
    });

    test('an alert wins over an offline device', () {
      final card = _build(
        _state(
          [_reading('leak', true, device: 'Bathroom sensor')],
          alerts: ['leak'],
        ),
        isOnline: (_) => false,
      ).sensors.single;

      expect(card.state, SensorCardState.alert);
      expect(card.alertText, 'Leak detected');
      expect(card.deviceName, 'Bathroom sensor');
      expect(card.note, 'Offline');
    });

    test('a measured level in alert reads as detected', () {
      final card = _build(
        _state(
          [_reading('carbon_monoxide', 120, unit: 'ppm')],
          alerts: ['carbon_monoxide'],
        ),
      ).sensors.single;

      expect(card.value, '120.0 ppm');
      expect(card.alertText, 'CO detected');
    });

    test('a trend only for measured values, and only a known one', () {
      expect(
        _card(_reading('temperature', 20, unit: '°C', trend: 'rising')).trend,
        SensorTrend.rising,
      );
      expect(_card(_reading('temperature', 20)).trend, isNull);
      expect(_card(_reading('contact', true, trend: 'stable')).trend, isNull);
    });

    test('sensors of one name also say their device', () {
      final data = _build(
        _state([
          _reading(
            'temperature',
            20,
            id: 'a',
            name: 'Temperature',
            device: 'Kitchen Window',
          ),
          _reading(
            'temperature',
            21,
            id: 'b',
            name: 'Temperature',
            device: 'Kitchen - Door',
          ),
          _reading('humidity', 46, name: 'Humidity', device: 'Kitchen Window'),
        ]),
        roomName: 'Kitchen',
      );

      expect(data.sensors.map((s) => s.name), [
        'Window · Temperature',
        'Door · Temperature',
        'Humidity',
      ]);
    });

    test('the room name is only dropped as a word', () {
      expect(sensorDeviceLabel('Bathroom sensor', 'Bath'), 'Bathroom sensor');
      expect(sensorDeviceLabel('Bath sensor', 'bath'), 'sensor');
      expect(sensorDeviceLabel('Bath', 'Bath'), 'Bath');
      expect(sensorDeviceLabel('Sensor', null), 'Sensor');
    });
  });

  group('state line', () {
    test('escalates from silent to alert', () {
      String line(List<SensorCardData> sensors) => sensorsStateLine(
        _en,
        status: SensorsViewStatus.ready,
        sensors: sensors,
      );

      expect(line(_room()), '6 sensors · all reporting');
      expect(line(_room(silent: true)), '6 sensors · 1 not reporting');
      expect(line(_room(alert: true, silent: true)), '1 alert · Leak detected');
      expect(line([..._room(alert: true), ..._room(alert: true)]), '2 alerts');
    });

    test('counts in the Czech plural forms', () {
      final cs = AppLocalizationsCs();

      expect(cs.sensors_state_all_reporting(1), '1 senzor · vše hlásí');
      expect(cs.sensors_state_all_reporting(3), '3 senzory · vše hlásí');
      expect(cs.sensors_state_all_reporting(8), '8 senzorů · vše hlásí');
    });
  });

  group('SensorsView', () {
    testWidgets('shows the summary, the section row and every sensor', (
      tester,
    ) async {
      await mount(tester, view());

      expect(find.text('6 sensors · all reporting'), findsOneWidget);
      expect(find.byType(SensorsSummaryRow), findsOneWidget);
      expect(find.text('SENSORS'), findsOneWidget);
      expect(find.text('All'), findsOneWidget);
      expect(find.byType(SensorCard), findsNWidgets(6));
      expect(find.byType(SensorsAlertBanner), findsNothing);
    });

    testWidgets('an alert turns the header and card red and its banner opens '
        'the sensor', (tester) async {
      final opened = <String>[];
      await mount(
        tester,
        view(
          sensors: _room(alert: true),
          onOpenSensor: (sensor) => opened.add(sensor.id),
        ),
      );

      final danger = AppTheme.lightTheme.status(AppStatus.danger);
      expect(
        colorOf(tester, find.text('1 alert · Leak detected')),
        danger.text,
      );
      expect(
        tester.widget<HeaderMainIcon>(find.byType(HeaderMainIcon)).color,
        ThemeColors.danger,
      );
      expect(cardOf(tester, 'Leak').color, danger.soft);

      await tester.tap(find.text('Leak detected · Bathroom sensor'));
      expect(opened, ['Leak']);
    });

    testWidgets('a silent sensor turns amber, with its age and no trend', (
      tester,
    ) async {
      await mount(tester, view(sensors: _room(silent: true)));

      final warning = AppTheme.lightTheme.status(AppStatus.warning);
      expect(
        colorOf(tester, find.text('6 sensors · 1 not reporting')),
        warning.text,
      );
      expect(
        tester.widget<HeaderMainIcon>(find.byType(HeaderMainIcon)).color,
        ThemeColors.sensors,
      );
      expect(cardOf(tester, 'Pressure').color, warning.soft);
      expect(colorOf(tester, find.text(' · 3 h ago')), warning.text);
      expect(find.byIcon(MdiIcons.clockOutline), findsOneWidget);
      expect(find.byIcon(MdiIcons.arrowDown), findsNothing);
    });

    testWidgets('a narrow card keeps its name whole and shortens an offline '
        'note', (tester) async {
      final semantics = tester.ensureSemantics();
      final sensor = _data(
        'Air',
        '21.4°',
        state: SensorCardState.notReporting,
        offline: true,
        note: 'Offline · last seen 5 min ago',
        shortNote: 'Offline',
      );
      Widget card(double width) => Align(
        alignment: Alignment.topLeft,
        child: SizedBox(
          width: width,
          child: Material(
            child: SensorCard(sensor: sensor, onTap: () {}),
          ),
        ),
      );

      await mount(tester, card(620));
      expect(find.text(' · Offline · last seen 5 min ago'), findsOneWidget);

      // The whole caption fits, but the note is over its share of it.
      await mount(tester, card(400));
      expect(find.text(' · Offline'), findsOneWidget);

      await mount(tester, card(260));
      expect(find.text(' · Offline'), findsOneWidget);
      expect(
        find.bySemanticsLabel('Air, 21.4°, Offline · last seen 5 min ago'),
        findsOneWidget,
      );
      semantics.dispose();
    });

    testWidgets('a card opens its sensor and says it to a screen reader', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      final opened = <String>[];
      await mount(
        tester,
        view(
          sensors: _room(silent: true),
          onOpenSensor: (sensor) => opened.add(sensor.id),
        ),
      );

      await tester.tap(find.text('Humidity'));
      expect(opened, ['Humidity']);
      expect(
        find.bySemanticsLabel('Pressure, 1013 hPa, 3 h ago'),
        findsOneWidget,
      );
      semantics.dispose();
    });

    testWidgets('the filter lists the categories the room has', (tester) async {
      SensorFilter? picked;
      await mount(tester, view(onFilterChanged: (filter) => picked = filter));

      await tester.tap(find.text('All'));
      await tester.pumpAndSettle();
      expect(find.text('Show'), findsOneWidget);
      for (final label in [
        'All sensors',
        'Climate',
        'Air quality',
        'Safety',
        'Presence',
      ]) {
        expect(find.text(label), findsOneWidget, reason: label);
      }
      // No energy sensors in the room.
      expect(find.text('Energy'), findsNothing);

      await tester.tap(find.text('Safety'));
      await tester.pumpAndSettle();
      expect(picked, SensorFilter.safety);
    });

    testWidgets('a filter keeps its category; the banner stays', (
      tester,
    ) async {
      await mount(
        tester,
        view(sensors: _room(alert: true), filter: SensorFilter.presence),
      );

      expect(find.text('Presence'), findsOneWidget);
      expect(find.byType(SensorCard), findsOneWidget);
      expect(find.text('Motion'), findsOneWidget);
      expect(find.byType(SensorsAlertBanner), findsOneWidget);
      // The header still counts them all.
      expect(find.text('1 alert · Leak detected'), findsOneWidget);
    });

    testWidgets('a category whose sensors went away shows them all', (
      tester,
    ) async {
      await mount(tester, view(filter: SensorFilter.energy));

      expect(find.text('All'), findsOneWidget);
      expect(find.byType(SensorCard), findsNWidgets(6));
    });

    testWidgets('the square drops the summary and filters from the header', (
      tester,
    ) async {
      SensorFilter? picked;
      await mount(
        tester,
        view(onFilterChanged: (filter) => picked = filter),
        screen: _screens['square']!,
        view: _sizes['square'],
      );

      expect(find.byType(SensorsSummaryRow), findsNothing);
      expect(find.text('SENSORS'), findsNothing);
      expect(
        find.descendant(
          of: find.byType(PageHeader),
          matching: find.byType(HeaderIconButton),
        ),
        findsOneWidget,
      );
      // Six cards fit.
      for (final card in tester.widgetList(find.byType(SensorCard))) {
        expect(
          tester.getRect(find.byWidget(card)).bottom,
          lessThanOrEqualTo(_sizes['square']!.height),
        );
      }
      expect(find.byType(SensorCard), findsNWidgets(6));

      await tester.tap(find.byIcon(MdiIcons.tune));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Climate'));
      await tester.pumpAndSettle();
      expect(picked, SensorFilter.climate);
    });

    testWidgets('the grid has at least two columns, more by class', (
      tester,
    ) async {
      for (final (size, columns) in [
        ('compact 208', 2),
        ('XS portrait', 2),
        ('XS landscape', 3),
        ('M portrait', 2),
        ('M+ landscape', 3),
        ('L landscape', 4),
      ]) {
        await mount(
          tester,
          view(),
          screen: _screens[size]!,
          view: _sizes[size],
        );

        final top = tester.getRect(find.byType(SensorCard).first).top;
        final first = tester
            .widgetList(find.byType(SensorCard))
            .where((c) => tester.getRect(find.byWidget(c)).top == top);
        expect(first, hasLength(columns), reason: size);
      }
    });

    testWidgets('a narrow card keeps its value whole and drops the trend', (
      tester,
    ) async {
      await mount(
        tester,
        view(
          sensors: [_data('Pressure', '1013 hPa', trend: SensorTrend.stable)],
        ),
        screen: _screens['compact 208']!,
        view: _sizes['compact 208'],
      );

      final value = tester.renderObject<RenderBox>(find.text('1013 hPa'));
      expect(
        value.size.width,
        greaterThanOrEqualTo(value.getMaxIntrinsicWidth(double.infinity)),
      );
      expect(find.byIcon(MdiIcons.minus), findsNothing);
    });

    testWidgets('loading, failed and not configured', (tester) async {
      var retried = false;
      await mount(tester, view(status: SensorsViewStatus.loading));
      expect(find.text('Loading'), findsOneWidget);
      expect(find.byType(SensorCard), findsNothing);

      await mount(
        tester,
        view(
          status: SensorsViewStatus.failed,
          sensors: const [],
          onRetry: () => retried = true,
        ),
      );
      expect(find.text('Sensors did not load'), findsOneWidget);
      expect(
        colorOf(tester, find.text('Could not load')),
        AppTheme.lightTheme.status(AppStatus.warning).text,
      );
      await tester.tap(find.text('Try again'));
      expect(retried, isTrue);

      await mount(
        tester,
        view(status: SensorsViewStatus.notConfigured, sensors: const []),
      );
      expect(find.text('Sensors Not Configured'), findsOneWidget);
    });

    for (final entry in _sizes.entries) {
      for (final dark in [false, true]) {
        testWidgets('fits ${entry.key}${dark ? ' dark' : ''}', (tester) async {
          for (final (status, sensors) in [
            (SensorsViewStatus.ready, _room()),
            (SensorsViewStatus.ready, _room(alert: true, silent: true)),
            (
              SensorsViewStatus.ready,
              [
                _data(
                  'A very long sensor name that goes on',
                  'An unusually long state of a sensor',
                  state: SensorCardState.notReporting,
                  note: 'A long while ago, maybe days',
                ),
              ],
            ),
            (SensorsViewStatus.loading, const <SensorCardData>[]),
            (SensorsViewStatus.failed, const <SensorCardData>[]),
            (SensorsViewStatus.notConfigured, const <SensorCardData>[]),
          ]) {
            await mount(
              tester,
              view(
                status: status,
                sensors: sensors,
                summary: [
                  for (final value in ['21.4°', '46 %', '30.52 inHg'])
                    SensorSummaryData(
                      icon: MdiIcons.gauge,
                      value: value,
                      label: 'A long name of an average',
                    ),
                ],
                filter: SensorFilter.all,
              ),
              screen: _screens[entry.key]!,
              view: entry.value,
              dark: dark,
            );
            expect(tester.takeException(), isNull, reason: '$status');
          }
        });
      }
    }
  });

  group('SensorsDomainViewPage', () {
    late _States states;
    late _Spaces spaces;
    late _Devices devices;
    late _Display display;

    const item = DomainViewItem(
      id: 'sensors',
      domainType: DomainType.sensors,
      roomId: 'room',
      title: 'Sensors',
      deviceCount: 1,
    );
    const page = SensorsDomainViewPage(viewItem: item);

    SensorStateModel room({double temperature = 21.4}) => _state([
      SensorReadingModel(
        deviceId: 'device',
        deviceName: 'Sensor',
        channelId: 'temperature',
        channelName: 'Temperature',
        channelCategory: 'temperature',
        value: temperature,
        updatedAt: DateTime.now(),
      ),
    ]);

    setUp(() {
      states = _States();
      spaces = _Spaces();
      devices = _Devices();
      display = _Display();
      final device = _Device();

      when(() => device.isOnline).thenReturn(true);
      when(() => devices.getDevice(any())).thenReturn(device);
      when(() => spaces.fetchSensorState(any())).thenAnswer((_) async => null);

      locator
        ..registerSingleton<SpacesService>(spaces)
        ..registerSingleton<SpaceStateRepository>(states)
        ..registerSingleton<DevicesService>(devices)
        ..registerSingleton<DisplayRepository>(display)
        ..registerSingleton<ConfigModuleService>(_Config());
    });

    testWidgets('a prefetched room shows without a fetch', (tester) async {
      states.state = room();
      await mount(tester, page);

      expect(find.text('21.4°'), findsOneWidget);
      expect(find.text('1 sensor · all reporting'), findsOneWidget);
      verifyNever(() => spaces.fetchSensorState(any()));
    });

    testWidgets('an offline device says when it was last seen', (tester) async {
      final semantics = tester.ensureSemantics();
      final device = _Device();
      when(() => device.isOnline).thenReturn(false);
      when(
        () => device.lastStateChange,
      ).thenReturn(DateTime.now().subtract(const Duration(minutes: 5)));
      when(() => devices.getDevice(any())).thenReturn(device);
      states.state = room();
      await mount(tester, page);

      expect(
        find.bySemanticsLabel(RegExp(r'Offline · last seen 5')),
        findsOneWidget,
      );
      semantics.dispose();
    });

    testWidgets('follows the display units', (tester) async {
      when(
        () => display.temperatureUnit,
      ).thenReturn(TemperatureUnit.fahrenheit);
      states.state = room(temperature: 20);
      await mount(tester, page);

      expect(find.text('68.0°'), findsOneWidget);
    });

    testWidgets('reads the property for the unit of a pressure', (
      tester,
    ) async {
      final properties = _Properties();
      when(
        () => properties.getItem('property-pressure'),
      ).thenReturn(_pressure('kPa'));
      locator.registerSingleton<ChannelPropertiesRepository>(properties);
      states.state = _state([_reading('pressure', 101.3, unit: 'hPa')]);
      await mount(tester, page);

      expect(find.textContaining('1,013'), findsOneWidget);
    });

    testWidgets('loads, fails, and Try again loads again', (tester) async {
      final first = Completer<SensorStateModel?>();
      when(
        () => spaces.fetchSensorState('room'),
      ).thenAnswer((_) => first.future);
      await mount(tester, page);
      expect(find.text('Loading'), findsOneWidget);

      // The repository answers null when the request failed.
      first.complete(null);
      await tester.pump();
      await tester.pump();
      expect(find.text('Sensors did not load'), findsOneWidget);

      when(() => spaces.fetchSensorState('room')).thenAnswer((_) async {
        states.push(room());
        return states.state;
      });
      await tester.tap(find.text('Try again'));
      await tester.pump();
      await tester.pump();
      expect(find.text('21.4°'), findsOneWidget);
    });

    testWidgets('an update after a failed load recovers the page', (
      tester,
    ) async {
      when(
        () => spaces.fetchSensorState('room'),
      ).thenThrow(Exception('gateway'));
      await mount(tester, page);
      await tester.pump();
      expect(find.text('Sensors did not load'), findsOneWidget);

      states.push(room(temperature: 19));
      await tester.pump();
      await tester.pump();
      expect(find.text('19.0°'), findsOneWidget);
    });

    testWidgets('a room without sensors is not configured, not an error', (
      tester,
    ) async {
      states.state = SensorStateModel.empty('room');
      await mount(tester, page);

      expect(find.text('Sensors Not Configured'), findsOneWidget);
      expect(find.text('Sensors did not load'), findsNothing);
    });

    testWidgets('a pick filters the grid', (tester) async {
      states.state = _state([
        _reading('contact', false, name: 'Door'),
        _reading('leak', false, name: 'Sink'),
      ]);
      await mount(tester, page);
      expect(find.byType(SensorCard), findsNWidgets(2));

      await tester.tap(find.text('All'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Safety'));
      await tester.pumpAndSettle();
      expect(find.text('Sink'), findsOneWidget);
      expect(find.text('Door'), findsNothing);
    });
  });
}
