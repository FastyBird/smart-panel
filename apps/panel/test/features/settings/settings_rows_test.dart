import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/accent_swatch_picker.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_page.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  tearDown(() async => locator.reset());

  /// Shows [home] on a [size] screen; one design px is one logical px.
  Future<void> mount(WidgetTester tester, Size size, Widget home) async {
    if (locator.isRegistered<ScreenService>()) {
      await locator.unregister<ScreenService>();
    }
    locator.registerSingleton<ScreenService>(
      ScreenService(
        screenWidth: size.width * 2,
        screenHeight: size.height * 2,
        pixelRatio: 2,
      ),
    );
    if (!locator.isRegistered<VisualDensityService>()) {
      locator.registerSingleton(VisualDensityService(pixelRatio: 2));
    }
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        key: UniqueKey(),
        theme: AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: home,
      ),
    );
    await tester.pump();
  }

  SettingsPage page(List<SettingsEntry> entries) =>
      SettingsPage(title: 'Display', entries: entries);

  group('subtitles', () {
    final entries = [
      const SettingsItem(
        SettingsSwitchRow(
          label: 'Screen saver',
          value: true,
          subtitle: 'Flip clock after the lock delay',
        ),
      ),
      const SettingsItem(
        SettingsSwitchRow(
          label: 'Wake word',
          value: false,
          subtitle: 'This panel has no microphone',
          essentialSubtitle: true,
        ),
      ),
      SettingsItem(
        SettingsRadioRow(
          label: 'System default',
          subtitle: 'Prague',
          selected: true,
          onTap: () {},
        ),
      ),
    ];

    testWidgets('Compact keeps only the ones that explain a row', (
      tester,
    ) async {
      await mount(tester, const Size(400, 240), page(entries));

      expect(locator<ScreenService>().sizeClass, ScreenSizeClass.compact);
      expect(find.text('Flip clock after the lock delay'), findsNothing);
      expect(find.text('This panel has no microphone'), findsOneWidget);
      expect(find.text('Prague'), findsOneWidget);
    });

    testWidgets('larger panels show them all', (tester) async {
      await mount(tester, const Size(640, 400), page(entries));

      expect(find.text('Flip clock after the lock delay'), findsOneWidget);
      expect(find.text('This panel has no microphone'), findsOneWidget);
      expect(find.text('Prague'), findsOneWidget);
    });

    testWidgets('a mounted page follows a change of size class', (
      tester,
    ) async {
      await mount(tester, const Size(640, 400), page(entries));
      expect(find.text('Flip clock after the lock delay'), findsOneWidget);

      // The window shrinks to Compact while the page is open.
      tester.view.physicalSize = const Size(400, 240) * 2;
      locator<ScreenService>().didChangeMetrics();
      await tester.pump();

      expect(locator<ScreenService>().sizeClass, ScreenSizeClass.compact);
      expect(find.text('Flip clock after the lock delay'), findsNothing);
      expect(find.text('This panel has no microphone'), findsOneWidget);
    });

    testWidgets('a mounted page follows a change of size class in one column', (
      tester,
    ) async {
      // Portrait keeps one column, so only the class changes; the rows are
      // the same instances.
      await mount(tester, const Size(400, 640), page(entries));
      expect(locator<ScreenService>().sizeClass, ScreenSizeClass.regular);
      expect(find.text('Flip clock after the lock delay'), findsOneWidget);

      tester.view.physicalSize = const Size(330, 640) * 2;
      locator<ScreenService>().didChangeMetrics();
      await tester.pump();

      expect(locator<ScreenService>().sizeClass, ScreenSizeClass.compact);
      expect(find.text('Flip clock after the lock delay'), findsNothing);
      expect(find.text('This panel has no microphone'), findsOneWidget);

      // And back.
      tester.view.physicalSize = const Size(400, 640) * 2;
      locator<ScreenService>().didChangeMetrics();
      await tester.pump();

      expect(find.text('Flip clock after the lock delay'), findsOneWidget);
    });

    testWidgets('a row drawn for another size class follows that class', (
      tester,
    ) async {
      // The gallery draws Regular rows on a Compact screen, and back.
      await mount(
        tester,
        const Size(400, 240),
        page([
          const SettingsItem(
            SettingsSwitchRow(
              label: 'Screen saver',
              value: true,
              subtitle: 'Flip clock after the lock delay',
              sizeClass: ScreenSizeClass.regular,
            ),
          ),
          SettingsItem(
            SettingsButtonRow(
              label: 'Factory reset',
              subtitle: 'Leaves the gateway',
              buttonLabel: 'Reset',
              sizeClass: ScreenSizeClass.regular,
              onTap: () {},
            ),
          ),
        ]),
      );
      expect(find.text('Flip clock after the lock delay'), findsOneWidget);
      expect(find.text('Leaves the gateway'), findsOneWidget);
      // A Compact row is 40 high.
      expect(
        tester.getSize(find.byType(AppListRow).first).height,
        greaterThanOrEqualTo(
          AppListRowMetrics.heightFor(ScreenSizeClass.regular),
        ),
      );

      await mount(
        tester,
        const Size(640, 400),
        page([
          const SettingsItem(
            SettingsSwitchRow(
              label: 'Screen saver',
              value: true,
              subtitle: 'Flip clock after the lock delay',
              sizeClass: ScreenSizeClass.compact,
            ),
          ),
        ]),
      );
      expect(find.text('Flip clock after the lock delay'), findsNothing);
    });
  });

  group('columns', () {
    final entries = [
      const SettingsSection('Units'),
      SettingsItem(
        SettingsValueRow(label: 'Temperature', value: 'Celsius', onTap: () {}),
      ),
      SettingsItem(
        SettingsValueRow(label: 'Wind', value: 'km/h', onTap: () {}),
      ),
    ];

    for (final (size, columns) in const [
      (Size(640, 400), 2),
      (Size(960, 540), 2),
      // The page is measured, not the rows inside its padding.
      (Size(560, 340), 2),
      (Size(556, 340), 1),
      // Landscape, but narrower than 560.
      (Size(480, 320), 1),
      (Size(360, 640), 1),
    ]) {
      testWidgets('${size.width.toInt()} × ${size.height.toInt()} has '
          '$columns column(s)', (tester) async {
        await mount(tester, size, page(entries));

        final temperature = tester.getRect(
          find.widgetWithText(SettingsValueRow, 'Temperature'),
        );
        final wind = tester.getRect(
          find.widgetWithText(SettingsValueRow, 'Wind'),
        );
        if (columns == 2) {
          expect(wind.top, temperature.top);
          expect(wind.left, greaterThan(temperature.right));
        } else {
          expect(wind.top, greaterThan(temperature.bottom));
          expect(wind.left, temperature.left);
        }

        // The section head spans the page above the rows.
        expect(
          tester.getTopLeft(find.text('UNITS')).dy,
          lessThan(temperature.top),
        );
      });
    }
  });

  testWidgets('a radio row is one choice of a group', (tester) async {
    final handle = tester.ensureSemantics();
    await mount(
      tester,
      const Size(640, 400),
      page([
        SettingsItem(
          SettingsRadioRow(label: 'Prague', selected: true, onTap: () {}),
        ),
        SettingsItem(
          SettingsRadioRow(label: 'Brno', selected: false, onTap: () {}),
        ),
      ]),
    );

    expect(
      tester.getSemantics(find.widgetWithText(SettingsRadioRow, 'Prague')),
      isSemantics(
        isInMutuallyExclusiveGroup: true,
        hasCheckedState: true,
        isChecked: true,
      ),
    );
    expect(
      tester.getSemantics(find.widgetWithText(SettingsRadioRow, 'Brno')),
      isSemantics(
        isInMutuallyExclusiveGroup: true,
        hasCheckedState: true,
        isChecked: false,
      ),
    );
    handle.dispose();
  });

  testWidgets('a panel puts its value at the far end', (tester) async {
    await mount(
      tester,
      const Size(640, 400),
      page([
        const SettingsItem(
          SettingsPanel(
            title: 'Accent color',
            value: 'Blue',
            child: SizedBox(height: 40),
          ),
          wide: true,
        ),
      ]),
    );

    final panel = tester.getRect(find.byType(SettingsPanel));
    final value = tester.getRect(find.text('Blue'));
    // Inside the 12 px padding, not halfway across.
    expect(panel.right - value.right, lessThanOrEqualTo(14));
  });

  for (final width in [208.0, 240.0]) {
    testWidgets('the accent preview wraps at ${width.toInt()} wide', (
      tester,
    ) async {
      await mount(
        tester,
        Size(width, 400),
        page([
          SettingsItem(
            SettingsPanel(
              title: 'Accent color',
              child: AccentSwatchPicker(
                value: AppAccent.blue,
                onChanged: (_) {},
              ),
            ),
          ),
        ]),
      );

      // An overflow is reported as an exception.
      expect(tester.takeException(), isNull);
      final panel = tester.getRect(find.byType(SettingsPanel));
      for (final key in [
        'accent-preview-button',
        'accent-preview-chip',
        'accent-preview-switch',
      ]) {
        expect(
          tester.getRect(find.byKey(ValueKey(key))).right,
          lessThanOrEqualTo(panel.right),
          reason: key,
        );
      }
      // The button is as wide as its label, not the whole line.
      expect(
        tester
            .getSize(find.byKey(const ValueKey('accent-preview-button')))
            .width,
        lessThan(panel.width * 0.7),
      );
    });
  }

  testWidgets('the header has the grab handle in the middle', (tester) async {
    await mount(tester, const Size(640, 400), page(const []));

    final handle = find.descendant(
      of: find.byType(PageHeader),
      matching: find.byWidgetPredicate(
        (widget) =>
            widget is Container &&
            widget.constraints ==
                BoxConstraints.tightFor(
                  width: PageHeader.handleWidth,
                  height: PageHeader.handleHeight,
                ),
      ),
    );
    expect(handle, findsOneWidget);
    expect(tester.getCenter(handle).dx, closeTo(320, 0.5));
  });

  testWidgets('a narrow header gives a long title the empty half', (
    tester,
  ) async {
    await mount(
      tester,
      const Size(208, 400),
      const SettingsPage(title: 'Voice activation'),
    );

    final handle = find.descendant(
      of: find.byType(PageHeader),
      matching: find.byWidgetPredicate(
        (widget) =>
            widget is Container &&
            widget.constraints ==
                BoxConstraints.tightFor(
                  width: PageHeader.handleWidth,
                  height: PageHeader.handleHeight,
                ),
      ),
    );
    final title = tester.getRect(find.text('Voice activation'));
    // Centred, the title would have about 30 px.
    expect(title.width, greaterThan(80));
    expect(tester.getCenter(handle).dx, greaterThan(title.right));
  });

  testWidgets('a state template sits in the middle of the page', (
    tester,
  ) async {
    await mount(
      tester,
      const Size(640, 400),
      const SettingsPage(
        title: 'Weather',
        body: SettingsStateBody(child: Text('No weather locations')),
      ),
    );

    final text = tester.getCenter(find.text('No weather locations'));
    final header = tester.getRect(find.byType(PageHeader));
    expect(text.dx, closeTo(320, 1));
    // Halfway down the space under the header.
    expect(text.dy, closeTo((header.bottom + 400) / 2, 10));
  });

  testWidgets('the skeleton is announced once as loading', (tester) async {
    final handle = tester.ensureSemantics();
    await mount(
      tester,
      const Size(640, 400),
      const SettingsPage(title: 'About', body: SettingsSkeleton()),
    );

    expect(find.bySemanticsLabel('Loading'), findsOneWidget);
    expect(
      tester
          .renderObjectList<RenderBox>(find.byType(SettingsSkeleton))
          .single
          .size
          .height,
      greaterThan(0),
    );
    handle.dispose();
  });
}
