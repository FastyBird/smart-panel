import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_detail_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_landscape_layout.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

const _hero = ValueKey('hero');

List<DeviceSideSection> _sections(int rows) => [
  DeviceSideSection(
    label: 'Channels',
    rows: [
      for (var i = 0; i < rows; i++)
        SizedBox(key: ValueKey('row-$i'), height: 40),
    ],
  ),
];

void main() {
  setUp(() {
    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
  });

  tearDown(() => locator.reset());

  /// One design px is one logical px at DPR 2 and density 1.0.
  Future<void> mount(
    WidgetTester tester,
    Size size,
    List<DeviceSideSection> sections,
  ) async {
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
        home: Scaffold(
          body: DeviceDetailLayout(
            hero: const SizedBox.expand(key: _hero),
            sections: sections,
          ),
        ),
      ),
    );
  }

  test('the page padding follows the size class', () {
    expect(DeviceLayoutMetrics.padFor(ScreenSizeClass.compact), 6);
    expect(DeviceLayoutMetrics.padFor(ScreenSizeClass.regular), 8);
    expect(DeviceLayoutMetrics.padFor(ScreenSizeClass.expanded), 12);
  });

  testWidgets('landscape puts the list beside the hero, three to two', (
    tester,
  ) async {
    await mount(tester, const Size(1280, 800), _sections(3));

    final hero = tester.getRect(find.byKey(_hero));
    final row = tester.getRect(find.byKey(const ValueKey('row-0')));
    expect(row.left, greaterThan(hero.right));
    expect(hero.width / row.width, closeTo(1.5, 0.1));
    expect(find.text('CHANNELS'), findsOneWidget);
  });

  testWidgets('portrait puts the list under the hero, two to a line', (
    tester,
  ) async {
    await mount(tester, const Size(540, 960), _sections(4));

    final hero = tester.getRect(find.byKey(_hero));
    final first = tester.getRect(find.byKey(const ValueKey('row-0')));
    final second = tester.getRect(find.byKey(const ValueKey('row-1')));
    expect(first.top, greaterThan(hero.bottom));
    expect(second.top, first.top);
    expect(second.left, greaterThan(first.right));
  });

  testWidgets('a narrow portrait keeps one row to a line', (tester) async {
    await mount(tester, const Size(208, 348), _sections(2));

    final first = tester.getRect(find.byKey(const ValueKey('row-0')));
    final second = tester.getRect(find.byKey(const ValueKey('row-1')));
    expect(second.top, greaterThan(first.bottom));
  });

  testWidgets('a long portrait list scrolls and the hero keeps its height', (
    tester,
  ) async {
    await mount(tester, const Size(240, 400), _sections(20));

    expect(tester.takeException(), isNull);
    expect(
      tester.getSize(find.byKey(_hero)).height,
      greaterThanOrEqualTo(DeviceDetailLayoutMetrics.minHeroHeight),
    );
  });

  testWidgets('the square shows the hero alone', (tester) async {
    await mount(tester, const Size(240, 240), _sections(3));

    expect(find.byKey(_hero), findsOneWidget);
    expect(find.byKey(const ValueKey('row-0')), findsNothing);
    expect(DeviceDetailLayout.showsSections(), isFalse);
  });

  testWidgets('no rows leave the hero alone', (tester) async {
    await mount(tester, const Size(1280, 800), _sections(0));

    expect(find.text('CHANNELS'), findsNothing);
    expect(tester.getSize(find.byKey(_hero)).width, 1280 - 2 * 12);
  });
}
