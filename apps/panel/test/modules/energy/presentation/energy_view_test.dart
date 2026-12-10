import 'dart:async';

import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_breakdown.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_summary.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_timeseries.dart';
import 'package:fastybird_smart_panel/modules/energy/presentation/energy_screen.dart';
import 'package:fastybird_smart_panel/modules/energy/presentation/widgets/energy_view.dart';
import 'package:fastybird_smart_panel/modules/energy/repositories/energy_repository.dart';
import 'package:fastybird_smart_panel/modules/energy/services/energy_service.dart';
import 'package:fastybird_smart_panel/modules/energy/utils/energy_format.dart';
import 'package:fastybird_smart_panel/modules/energy/utils/energy_meters.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/energy_domain_view.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

class _EnergyService extends Mock implements EnergyService {}

/// The devices the pages look for meters in: [meter] in any room.
class _Devices extends ChangeNotifier with Fake implements DevicesService {
  List<DeviceView> _list = const [];

  @override
  List<DeviceView> get devicesList => _list;

  @override
  List<DeviceView> getDevicesForRoom(String roomId) => _list;

  /// A consumption meter; [reading] null is one that has not reported yet.
  void meter({num? reading}) {
    _list = [
      DeviceView(
        id: 'meter',
        type: 'test',
        name: 'Meter',
        channels: [
          ChannelView(
            id: 'energy',
            type: 'test',
            category: DevicesModuleChannelCategory.electricalEnergy,
            device: 'meter',
            properties: [
              ChannelPropertyView(
                id: 'consumption',
                type: 'test',
                channel: 'energy',
                category: DevicesModulePropertyCategory.consumption,
                valueState: reading == null
                    ? null
                    : PropertyValueState(value: NumberValueType(reading)),
              ),
            ],
          ),
        ],
      ),
    ];
    notifyListeners();
  }
}

/// What the gateway sends for a range nothing moved in.
EnergyTimeseries _zeros() => EnergyTimeseries(
  range: 'today',
  interval: '1h',
  points: [
    for (var i = 0; i < 24; i++)
      EnergyTimeseriesPoint(
        timestamp: DateTime(2026, 12, 9, i),
        consumption: 0,
        production: 0,
      ),
  ],
);

EnergyViewData _zeroRange(EnergyMeters meters) => EnergyViewData(
  range: EnergyRange.today,
  summary: const EnergySummary(consumption: 0, range: 'today'),
  timeseries: _zeros(),
  meters: meters,
);

/// A moment on a panel set to [timeZoneOffset], whatever zone the test
/// runner is in.
class _ZonedTime extends Fake implements DateTime {
  _ZonedTime(this._utc, this.timeZoneOffset);

  final DateTime _utc;

  @override
  final Duration timeZoneOffset;

  DateTime get _local => _utc.add(timeZoneOffset);

  @override
  DateTime toUtc() => _utc;

  @override
  DateTime toLocal() => this;

  @override
  int get hour => _local.hour;

  @override
  int get minute => _local.minute;
}

/// Holds a range chip whose owner keeps the range in its own state, the way
/// the room page does, and can drop the owner while the dialog is open.
class _ChipHost extends StatefulWidget {
  const _ChipHost({super.key});

  @override
  State<_ChipHost> createState() => _ChipHostState();
}

class _ChipHostState extends State<_ChipHost> {
  bool show = true;

  void hide() => setState(() => show = false);

  @override
  Widget build(BuildContext context) =>
      show ? const _ChipOwner() : const SizedBox.shrink();
}

class _ChipOwner extends StatefulWidget {
  const _ChipOwner();

  @override
  State<_ChipOwner> createState() => _ChipOwnerState();
}

class _ChipOwnerState extends State<_ChipOwner> {
  EnergyRange range = EnergyRange.today;

  @override
  Widget build(BuildContext context) => EnergyRangeChip(
    range: range,
    onChanged: (picked) => setState(() => range = picked),
  );
}

EnergyTimeseries _day({bool production = false, String range = 'today'}) =>
    EnergyTimeseries(
      range: range,
      interval: '2h',
      points: [
        for (var i = 0; i < 12; i++)
          EnergyTimeseriesPoint(
            timestamp: DateTime(2026, 12, 9, i * 2),
            consumption: 0.1 + i * 0.05,
            production: production && i > 2 && i < 10 ? 0.4 : 0,
          ),
      ],
    );

const _breakdown = EnergyBreakdown(
  range: 'today',
  devices: [
    EnergyBreakdownDevice(
      deviceId: 'oven',
      deviceName: 'Kitchen Oven',
      roomName: 'Kitchen',
      consumption: 1.42,
    ),
  ],
);

EnergyViewData _used({EnergyRange range = EnergyRange.today}) => EnergyViewData(
  range: range,
  summary: const EnergySummary(
    consumption: 4.82,
    range: 'today',
    consumptionChangePercent: -4.1,
  ),
  timeseries: _day(),
  breakdown: _breakdown,
);

/// [grid] is the grid exchange when grid meters report; without it only the
/// production balance [net] is known.
EnergyViewData _production({
  required double net,
  double production = 6.1,
  double? grid,
}) => EnergyViewData(
  range: EnergyRange.today,
  summary: EnergySummary(
    consumption: 4.82,
    production: production,
    net: net,
    netGrid: grid ?? 0,
    hasGridMetrics: grid != null,
    range: 'today',
  ),
  timeseries: _day(production: true),
  breakdown: _breakdown,
);

/// Only grid meters report: 2 kWh imported over the first 8 hours, and the
/// gateway's 0 for consumption that no meter measured.
EnergyViewData _gridOnly() => EnergyViewData(
  range: EnergyRange.today,
  summary: const EnergySummary(
    consumption: 0,
    gridImport: 2,
    netGrid: 2,
    hasGridMetrics: true,
    range: 'today',
  ),
  timeseries: EnergyTimeseries(
    range: 'today',
    interval: '1h',
    points: [
      for (var i = 0; i < 24; i++)
        EnergyTimeseriesPoint(
          timestamp: DateTime(2026, 12, 9, i),
          consumption: 0,
          production: 0,
          gridImport: i < 8 ? 0.25 : 0,
        ),
    ],
  ),
);

const _noData = EnergyViewData(
  range: EnergyRange.today,
  summary: EnergySummary(consumption: 0, range: 'today'),
);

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

  EnergyView view({
    EnergyViewStatus status = EnergyViewStatus.ready,
    EnergyViewData? data,
    EnergyRange selectedRange = EnergyRange.today,
    bool reloading = false,
    ValueChanged<EnergyRange>? onRangeChanged,
    VoidCallback? onRetry,
  }) => EnergyView(
    title: 'Energy',
    status: status,
    data: data,
    selectedRange: selectedRange,
    reloading: reloading,
    onRangeChanged: onRangeChanged ?? (_) {},
    onRetry: onRetry ?? () {},
  );

  group('EnergyView', () {
    testWidgets('shows the used energy, the comparison and the picker', (
      tester,
    ) async {
      await mount(tester, view(data: _used()));

      expect(find.text('4.82 kWh used'), findsOneWidget);
      expect(find.text('Used today'), findsOneWidget);
      expect(find.textContaining('4.82'), findsWidgets);
      expect(find.text('vs yesterday'), findsOneWidget);
      expect(find.text('−4.1 %'), findsOneWidget);
      expect(find.text('Top consumers'), findsOneWidget);
      for (final label in ['Today', 'Week', 'Month']) {
        expect(find.text(label), findsOneWidget);
      }
      // No production: no legend.
      expect(find.text('Produced'), findsNothing);
    });

    testWidgets('grid export and import read as a plain sentence', (
      tester,
    ) async {
      await mount(tester, view(data: _production(net: -1.28, grid: -1.28)));

      expect(find.text('1.28 kWh exported'), findsNWidgets(2));
      expect(find.text('6.10 kWh'), findsOneWidget);
      // The row and the legend.
      expect(find.text('Produced'), findsNWidgets(2));
      expect(find.text('Used'), findsOneWidget);

      await mount(
        tester,
        view(data: _production(net: 0.9, production: 3.92, grid: 0.9)),
      );

      expect(find.text('0.90 kWh imported'), findsNWidgets(2));
    });

    testWidgets('the grid line comes from the grid meters, not the balance', (
      tester,
    ) async {
      // More produced than used, but a battery took the surplus and the
      // grid still supplied 0.40 kWh.
      await mount(tester, view(data: _production(net: -1.28, grid: 0.4)));

      expect(find.text('0.40 kWh imported'), findsNWidgets(2));
      expect(find.textContaining('exported'), findsNothing);
    });

    testWidgets('grid meters show the exchange even without production', (
      tester,
    ) async {
      await mount(
        tester,
        view(
          data: EnergyViewData(
            range: EnergyRange.today,
            summary: const EnergySummary(
              consumption: 4.82,
              gridImport: 4.82,
              netGrid: 4.82,
              hasGridMetrics: true,
              range: 'today',
            ),
            timeseries: _day(),
          ),
        ),
      );

      // The header and the Net row; no Produced row.
      expect(find.text('4.82 kWh imported'), findsNWidgets(2));
      expect(find.text('Net'), findsOneWidget);
      expect(find.text('Produced'), findsNothing);
    });

    testWidgets('grid-only readings are data, not the no-data state', (
      tester,
    ) async {
      await mount(tester, view(data: _gridOnly()));

      expect(find.text('No data for today'), findsNothing);
      expect(find.text('No energy data yet'), findsNothing);
      expect(find.text('2.00 kWh imported'), findsNWidgets(2));

      // The chart draws the grid import, named as such, not flat zeros.
      final heights = tester
          .widgetList<FractionallySizedBox>(
            find.descendant(
              of: find.byType(EnergyBarChart),
              matching: find.byType(FractionallySizedBox),
            ),
          )
          .map((box) => box.heightFactor ?? 0);
      expect(heights.where((h) => h > 0), hasLength(8));
      expect(find.text('Imported'), findsOneWidget);
      expect(find.text('Used'), findsNothing);
      // Nothing measured the use: a dash, not 0 kWh.
      expect(find.text('Used today'), findsOneWidget);
      expect(find.text('– kWh'), findsOneWidget);
      expect(find.textContaining('0.00'), findsNothing);
    });

    testWidgets('grid bars are named on compact and square too', (
      tester,
    ) async {
      await mount(
        tester,
        view(data: _gridOnly()),
        screen: const Size(208, 400),
        view: const Size(208, 356),
      );
      expect(find.text('Imported'), findsOneWidget);

      await mount(
        tester,
        view(data: _gridOnly()),
        screen: const Size(240, 240),
        view: const Size(240, 200),
      );
      expect(find.text('Imported'), findsOneWidget);
    });

    testWidgets('without grid meters the balance is not called an export', (
      tester,
    ) async {
      await mount(tester, view(data: _production(net: -1.28)));

      expect(find.text('1.28 kWh surplus'), findsNWidgets(2));
      expect(find.textContaining('exported'), findsNothing);

      await mount(tester, view(data: _production(net: 0.9, production: 3.92)));

      expect(find.text('0.90 kWh deficit'), findsNWidgets(2));
      expect(find.textContaining('imported'), findsNothing);
    });

    testWidgets('a range picked in the chart card reaches the caller', (
      tester,
    ) async {
      EnergyRange? picked;
      await mount(
        tester,
        view(data: _used(), onRangeChanged: (range) => picked = range),
      );

      await tester.tap(find.text('Week'));
      await tester.pump();

      expect(picked, EnergyRange.week);
    });

    testWidgets(
      'while a range reloads the picker stays and the old numbers keep '
      'their own label',
      (tester) async {
        await mount(
          tester,
          view(data: _used(), selectedRange: EnergyRange.week, reloading: true),
        );

        expect(find.text('Loading this week'), findsOneWidget);
        // The data is still today's.
        expect(find.text('Used today'), findsOneWidget);
        expect(find.text('Week'), findsOneWidget);
        expect(find.text('Top consumers'), findsOneWidget);
        // The picked range shows it is on its way.
        expect(find.byIcon(MdiIcons.refresh), findsOneWidget);
      },
    );

    testWidgets('while a range reloads the production bars grey out too', (
      tester,
    ) async {
      await mount(
        tester,
        view(
          data: _production(net: -1.28, grid: -1.28),
          selectedRange: EnergyRange.week,
          reloading: true,
        ),
      );

      final neutrals = Theme.of(
        tester.element(find.byType(EnergyBarChart)),
      ).neutrals;
      // The produced bars: open at the bottom, unlike the legend swatch.
      final produced = tester
          .widgetList<DecoratedBox>(
            find.descendant(
              of: find.byType(EnergyBarChart),
              matching: find.byType(DecoratedBox),
            ),
          )
          .map((box) => box.decoration)
          .whereType<BoxDecoration>()
          .where(
            (d) =>
                d.border is Border && (d.border! as Border).bottom.width == 0,
          )
          .toList();

      expect(produced, isNotEmpty);
      for (final bar in produced) {
        expect(bar.color, neutrals.fillLight);
        expect((bar.border! as Border).top.color, neutrals.borderBase);
      }
    });

    testWidgets('no data is a resting state, not an error', (tester) async {
      await mount(tester, view(data: _noData));

      expect(find.text('No data for today'), findsOneWidget);
      expect(find.text('No energy data yet'), findsOneWidget);
      expect(find.text('–'), findsNothing);
      expect(find.textContaining('–'), findsOneWidget);
      expect(find.text('Top consumers'), findsNothing);
      expect(find.text('Energy did not load'), findsNothing);
      // The picker stays, to try another range.
      expect(find.text('Month'), findsOneWidget);
    });

    testWidgets('a zero range after one with readings is 0 kWh, not no data', (
      tester,
    ) async {
      // The gateway drops zero deltas and zero-fills the buckets, so the
      // period before is what shows a meter is there.
      await mount(
        tester,
        view(
          data: EnergyViewData(
            range: EnergyRange.today,
            summary: const EnergySummary(
              consumption: 0,
              range: 'today',
              previousConsumption: 3.1,
              consumptionChangePercent: -100,
            ),
            timeseries: EnergyTimeseries(
              range: 'today',
              interval: '1h',
              points: [
                for (var i = 0; i < 24; i++)
                  EnergyTimeseriesPoint(
                    timestamp: DateTime(2026, 12, 9, i),
                    consumption: 0,
                    production: 0,
                  ),
              ],
            ),
          ),
        ),
      );

      expect(find.text('No data for today'), findsNothing);
      expect(find.text('No energy data yet'), findsNothing);
      expect(find.text('Used today'), findsOneWidget);
      expect(find.text('0.00 kWh'), findsOneWidget);
      expect(find.text('vs yesterday'), findsOneWidget);
    });

    testWidgets('a zero use with grid export and use before is 0 kWh', (
      tester,
    ) async {
      // The consumption meter read yesterday, so today's 0 is measured,
      // even though only the grid export moved.
      await mount(
        tester,
        view(
          data: EnergyViewData(
            range: EnergyRange.today,
            summary: const EnergySummary(
              consumption: 0,
              range: 'today',
              gridExport: 2,
              netGrid: -2,
              hasGridMetrics: true,
              previousConsumption: 3.1,
              consumptionChangePercent: -100,
            ),
            timeseries: EnergyTimeseries(
              range: 'today',
              interval: '1h',
              points: [
                for (var i = 0; i < 24; i++)
                  EnergyTimeseriesPoint(
                    timestamp: DateTime(2026, 12, 9, i),
                    consumption: 0,
                    production: 0,
                    gridExport: i < 8 ? 0.25 : 0,
                  ),
              ],
            ),
          ),
        ),
      );

      expect(find.text('Used today'), findsOneWidget);
      expect(find.text('0.00 kWh'), findsOneWidget);
      expect(find.textContaining('–'), findsNothing);
      expect(find.text('2.00 kWh exported'), findsNWidgets(2));
      expect(find.text('vs yesterday'), findsOneWidget);
    });

    testWidgets('a zero range with a consumption meter is 0 kWh', (
      tester,
    ) async {
      // Nothing to see in the gateway's data, not even the period before.
      await mount(
        tester,
        view(data: _zeroRange((consumption: true, any: true))),
      );

      expect(find.text('No energy data yet'), findsNothing);
      expect(find.text('0.00 kWh used'), findsOneWidget);
      expect(find.text('0.00 kWh'), findsOneWidget);
    });

    testWidgets('a zero range with only other meters leaves the use unknown', (
      tester,
    ) async {
      await mount(
        tester,
        view(data: _zeroRange((consumption: false, any: true))),
      );

      expect(find.text('No energy data yet'), findsNothing);
      expect(find.text('– kWh used'), findsOneWidget);
      expect(find.text('– kWh'), findsOneWidget);
    });

    testWidgets('a zero range with no meter is no data', (tester) async {
      await mount(tester, view(data: _zeroRange(noEnergyMeters)));

      expect(find.text('No data for today'), findsOneWidget);
      expect(find.text('No energy data yet'), findsOneWidget);
    });

    testWidgets('a missing summary is also no data', (tester) async {
      await mount(
        tester,
        view(data: const EnergyViewData(range: EnergyRange.week)),
      );

      expect(find.text('No data for this week'), findsOneWidget);
      expect(find.text('No energy data yet'), findsOneWidget);
    });

    testWidgets('the first load is the skeleton under the header', (
      tester,
    ) async {
      await mount(tester, view(status: EnergyViewStatus.loading));

      expect(find.text('Energy'), findsOneWidget);
      expect(find.text('Loading'), findsOneWidget);
      expect(find.text('Today'), findsNothing);
    });

    testWidgets('a failed load shows the error card with Try again', (
      tester,
    ) async {
      var retries = 0;
      await mount(
        tester,
        view(status: EnergyViewStatus.failed, onRetry: () => retries++),
      );

      expect(find.text('Could not load'), findsOneWidget);
      expect(find.text('Energy did not load'), findsOneWidget);
      expect(find.text('Check the connection and try again.'), findsOneWidget);

      await tester.tap(find.text('Try again'));
      expect(retries, 1);
    });

    testWidgets('on the square the range is a header chip and the rows go', (
      tester,
    ) async {
      EnergyRange? picked;
      await mount(
        tester,
        view(
          data: _production(net: -1.28, grid: -1.28),
          onRangeChanged: (range) => picked = range,
        ),
        screen: const Size(240, 240),
        view: const Size(240, 200),
      );

      expect(find.text('Week'), findsNothing);
      expect(find.text('Produced'), findsNothing);
      expect(find.text('Top consumers'), findsNothing);
      expect(find.text('Used today · 1.28 kWh exported'), findsOneWidget);
      expect(find.bySemanticsLabel('Range: today. Change'), findsOneWidget);
      expect(find.bySemanticsLabel('Top consumers'), findsOneWidget);

      await tester.tap(find.byType(EnergyRangeChip));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Month'));
      await tester.pumpAndSettle();

      expect(picked, EnergyRange.month);
    });

    testWidgets('a range picked after the page went is dropped', (
      tester,
    ) async {
      final host = GlobalKey<_ChipHostState>();
      await mount(tester, _ChipHost(key: host));

      await tester.tap(find.byType(EnergyRangeChip));
      await tester.pumpAndSettle();
      // The page goes while the dialog is open.
      host.currentState!.hide();
      await tester.pump();
      await tester.tap(find.text('Month'));
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      expect(find.byType(EnergyRangeChip), findsNothing);
    });

    testWidgets('Top consumers opens the list', (tester) async {
      await mount(tester, view(data: _used()));

      await tester.tap(find.text('Top consumers'));
      await tester.pumpAndSettle();

      expect(find.text('Oven'), findsOneWidget);
      expect(find.text('Kitchen'), findsOneWidget);
      expect(find.text('1.42 kWh'), findsOneWidget);
    });

    testWidgets('the list opened during a reload names its own range', (
      tester,
    ) async {
      // Week is on its way; the rankings on screen are still today's.
      await mount(
        tester,
        view(data: _used(), selectedRange: EnergyRange.week, reloading: true),
      );
      final todayBefore = find.text('Today').evaluate().length;

      await tester.tap(find.text('Top consumers'));
      await tester.pumpAndSettle();

      expect(find.text('Oven'), findsOneWidget);
      expect(find.text('Today'), findsNWidgets(todayBefore + 1));
      expect(find.text('Week'), findsOneWidget);
    });

    for (final entry in _sizes.entries) {
      for (final dark in [false, true]) {
        testWidgets(
          'fits ${entry.key} ${dark ? 'dark' : 'light'} in every state',
          (tester) async {
            final size = entry.value;
            final square = entry.key == 'square';
            final screen = square
                ? const Size(240, 240)
                : size.width > size.height
                ? Size(size.width + 44, size.height)
                : Size(size.width, size.height + 44);

            for (final state in <EnergyView>[
              view(data: _used()),
              view(data: _production(net: -1.28)),
              view(data: _gridOnly()),
              view(
                data: _used(),
                selectedRange: EnergyRange.week,
                reloading: true,
              ),
              view(data: _noData),
              view(status: EnergyViewStatus.loading),
              view(status: EnergyViewStatus.failed),
            ]) {
              await mount(
                tester,
                state,
                screen: screen,
                view: size,
                dark: dark,
              );
              expect(tester.takeException(), isNull);
            }
          },
        );
      }
    }
  });

  group('EnergyBarChart scale', () {
    test('rounds the peak up to 1, 2, 2.5 or 5 times a power of ten', () {
      expect(EnergyBarChart.scaleMax(0), 1);
      expect(EnergyBarChart.scaleMax(0.88), 1);
      expect(EnergyBarChart.scaleMax(1.2), 2);
      expect(EnergyBarChart.scaleMax(2.1), 2.5);
      expect(EnergyBarChart.scaleMax(3.4), 5);
      expect(EnergyBarChart.scaleMax(7), 10);
      expect(EnergyBarChart.scaleMax(42), 50);
    });

    test('labels read exactly with as few decimals as they need', () {
      expect(EnergyBarChart.scaleDecimals(1), 1);
      expect(EnergyBarChart.scaleDecimals(0.5), 1);
      expect(EnergyBarChart.scaleDecimals(1.25), 2);
      expect(EnergyBarChart.scaleDecimals(0.125), 3);
      expect(EnergyBarChart.scaleDecimals(50), 0);
    });

    // The offset is passed in, so these run the conversion the same way on a
    // runner set to UTC.
    test('hour labels read in the panel\'s time, not UTC', () {
      final l = lookupAppLocalizations(const Locale('en'));
      String? label(DateTime utc, Duration offset) => EnergyBarChart.axisLabel(
        l,
        EnergyRange.today,
        utc,
        utcOffset: offset,
      );

      // 05:00 UTC is 06:00 in Prague and 00:00 in New York.
      expect(
        label(DateTime.utc(2026, 12, 9, 5), const Duration(hours: 1)),
        '6',
      );
      expect(
        label(DateTime.utc(2026, 12, 9, 5), const Duration(hours: -5)),
        '0',
      );
      // 06:00 UTC is 07:00 in Prague: no label there.
      expect(
        label(DateTime.utc(2026, 12, 9, 6), const Duration(hours: 1)),
        isNull,
      );
    });

    test('a half-hour zone keeps its hour labels, with the minutes', () {
      final l = lookupAppLocalizations(const Locale('en'));

      // A UTC hour bucket in a +5:30 zone starts at :30 local.
      expect(
        EnergyBarChart.axisLabel(
          l,
          EnergyRange.today,
          DateTime.utc(2026, 12, 9, 1),
          utcOffset: const Duration(hours: 5, minutes: 30),
        ),
        '6:30',
      );
    });

    test('without an offset the panel\'s own zone applies', () {
      final l = lookupAppLocalizations(const Locale('en'));
      // The zone is the time's own, so a runner set to UTC checks it too.
      String? label(int hour, Duration zone) => EnergyBarChart.axisLabel(
        l,
        EnergyRange.today,
        _ZonedTime(DateTime.utc(2026, 12, 9, hour), zone),
      );

      expect(label(5, const Duration(hours: 1)), '6');
      expect(label(5, const Duration(hours: -5)), '0');
      expect(label(6, const Duration(hours: 1)), isNull);
    });

    test('day buckets are named by their own day in any panel zone', () {
      final l = lookupAppLocalizations(const Locale('en'));
      // The gateway's day buckets start at Prague midnight (UTC+1 in
      // December): the evening before in UTC and anywhere west of it.
      final monday7th = DateTime.utc(2026, 12, 6, 23);
      final saturday5th = DateTime.utc(2026, 12, 4, 23);

      // Summer time: Prague is UTC+2, midnight is 22:00 UTC the day before.
      final first1stJuly = DateTime.utc(2026, 6, 30, 22);

      expect(
        EnergyBarChart.axisLabel(l, EnergyRange.week, monday7th),
        getShortDayName(l, DateTime.monday),
      );
      expect(EnergyBarChart.axisLabel(l, EnergyRange.month, saturday5th), '5');
      expect(EnergyBarChart.axisLabel(l, EnergyRange.month, first1stJuly), '1');
    });

    test('large scales read in MWh', () {
      expect(EnergyBarChart.scaleUnit(2500), (1e3, 'MWh'));
      expect(EnergyBarChart.scaleUnit(5), (1.0, 'kWh'));
    });
  });

  group('EnergyDomainViewPage', () {
    late _EnergyService service;

    const room = 'room-1';
    final item = DomainViewItem(
      id: 'energy',
      domainType: DomainType.energy,
      roomId: room,
      title: 'Energy',
      deviceCount: 1,
    );

    EnergySummary summary(double kWh, String range) =>
        EnergySummary(consumption: kWh, range: range);

    setUpAll(() => registerFallbackValue(EnergyRange.today));

    setUp(() {
      service = _EnergyService();
      locator.registerSingleton<EnergyService>(service);
      when(
        () => service.fetchTimeseries(room, any()),
      ).thenAnswer((_) async => _day());
      when(
        () => service.fetchBreakdown(room, any(), limit: any(named: 'limit')),
      ).thenAnswer((_) async => _breakdown);
    });

    testWidgets('the last range picked wins over a slower earlier one', (
      tester,
    ) async {
      final week = Completer<EnergySummary?>();
      final month = Completer<EnergySummary?>();
      when(
        () => service.fetchSummary(room, EnergyRange.today),
      ).thenAnswer((_) async => summary(4.82, 'today'));
      when(
        () => service.fetchSummary(room, EnergyRange.week),
      ).thenAnswer((_) => week.future);
      when(
        () => service.fetchSummary(room, EnergyRange.month),
      ).thenAnswer((_) => month.future);

      await mount(tester, EnergyDomainViewPage(viewItem: item));
      await tester.pump();
      expect(find.text('4.82 kWh used'), findsOneWidget);

      await tester.tap(find.text('Week'));
      await tester.pump();
      expect(find.text('Loading this week'), findsOneWidget);
      // Today's numbers stay while the week loads.
      expect(find.text('Used today'), findsOneWidget);

      await tester.tap(find.text('Month'));
      await tester.pump();
      expect(find.text('Loading this month'), findsOneWidget);

      month.complete(summary(120, 'month'));
      await tester.pump();
      expect(find.text('120 kWh used'), findsOneWidget);
      expect(find.text('Used this month'), findsOneWidget);

      // The week answers late: dropped.
      week.complete(summary(30, 'week'));
      await tester.pump();
      expect(find.text('120 kWh used'), findsOneWidget);
      expect(find.text('Used this week'), findsNothing);
    });

    testWidgets('a failed load shows the error and Try again refetches', (
      tester,
    ) async {
      var calls = 0;
      when(() => service.fetchSummary(room, EnergyRange.today)).thenAnswer((
        _,
      ) async {
        calls++;
        if (calls == 1) throw Exception('gateway');
        return summary(4.82, 'today');
      });

      await mount(tester, EnergyDomainViewPage(viewItem: item));
      await tester.pump();
      expect(find.text('Energy did not load'), findsOneWidget);

      await tester.tap(find.text('Try again'));
      await tester.pump();
      await tester.pump();
      expect(find.text('4.82 kWh used'), findsOneWidget);
      expect(calls, 2);
    });

    testWidgets('a meter\'s first reading, of 0, makes a zero range data', (
      tester,
    ) async {
      final devices = _Devices()..meter();
      addTearDown(devices.dispose);
      locator.registerSingleton<DevicesService>(devices);
      var calls = 0;
      when(() => service.fetchSummary(room, EnergyRange.today)).thenAnswer((
        _,
      ) async {
        calls++;
        return summary(0, 'today');
      });
      when(
        () => service.fetchTimeseries(room, any()),
      ).thenAnswer((_) async => _zeros());

      await mount(tester, EnergyDomainViewPage(viewItem: item));
      await tester.pump();
      expect(find.text('No energy data yet'), findsOneWidget);

      devices.meter(reading: 0);
      await tester.pump();
      await tester.pump();
      expect(find.text('No energy data yet'), findsNothing);
      expect(find.text('0.00 kWh used'), findsOneWidget);
      // The room has the same devices: nothing to fetch again.
      expect(calls, 1);
    });
  });

  group('EnergyScreen', () {
    testWidgets('a meter that reads 0 makes a zero range data', (tester) async {
      final service = _EnergyService();
      final devices = _Devices()..meter(reading: 0);
      final repository = EnergyRepository(service: service);
      addTearDown(devices.dispose);
      addTearDown(repository.dispose);
      registerFallbackValue(EnergyRange.today);
      when(() => service.fetchSummary('home', any())).thenAnswer(
        (_) async => const EnergySummary(consumption: 0, range: 'today'),
      );
      when(
        () => service.fetchTimeseries('home', any()),
      ).thenAnswer((_) async => _zeros());
      when(
        () => service.fetchBreakdown('home', any(), limit: any(named: 'limit')),
      ).thenAnswer((_) async => null);

      await mount(
        tester,
        MultiProvider(
          providers: [
            ChangeNotifierProvider<DevicesService>.value(value: devices),
            ChangeNotifierProvider<EnergyRepository>.value(value: repository),
          ],
          child: const EnergyScreen(embedded: true),
        ),
      );
      await tester.pump();

      expect(find.text('No energy data yet'), findsNothing);
      expect(find.text('0.00 kWh used'), findsOneWidget);
    });
  });
}
