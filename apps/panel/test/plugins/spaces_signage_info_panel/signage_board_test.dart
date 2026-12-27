import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/burn_in_drift.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/sky/sky_backdrop.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/sky/sky_panel.dart';
import 'package:fastybird_smart_panel/modules/deck/types/system_view_type.dart';
import 'package:fastybird_smart_panel/modules/weather/models/current_day.dart';
import 'package:fastybird_smart_panel/modules/weather/models/weather.dart';
import 'package:fastybird_smart_panel/modules/weather/service.dart';
import 'package:fastybird_smart_panel/modules/weather/views/current_day.dart';
import 'package:fastybird_smart_panel/plugins/spaces-signage-info-panel/presentation/system_pages/signage_info_panel_overview.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:flutter_test/flutter_test.dart';

class _Weather extends ChangeNotifier implements WeatherService {
  @override
  CurrentDayView? getCurrentDayByLocation(String? id) {
    final now = DateTime.now();

    return CurrentDayView(
      weatherModel: CurrentDayModel.fromJson({
        'temperature': 6.4,
        'temperature_min': 1.2,
        'temperature_max': 8.1,
        'feels_like': 4.0,
        'pressure': 1013,
        'humidity': 71,
        'weather': {
          'code': 801,
          'main': 'Clouds',
          'description': 'x',
          'icon': '02d',
        },
        'wind': {'speed': 3.4, 'deg': 120, 'gust': null},
        'clouds': 20,
        'sunrise': DateTime(
          now.year,
          now.month,
          now.day,
          7,
        ).toUtc().toIso8601String(),
        'sunset': DateTime(
          now.year,
          now.month,
          now.day,
          16,
        ).toUtc().toIso8601String(),
        'day_time': now.toUtc().toIso8601String(),
      }),
      configModel: WeatherConfigModel(primaryLocationId: 'home'),
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUp(() async {
    await locator.reset();
    locator.registerSingleton(VisualDensityService(pixelRatio: 2));
  });

  tearDown(() => locator.reset());

  Future<void> pump(
    WidgetTester tester, {
    String title = 'Hallway board',
    Size canvas = const Size(640, 400),
    bool dark = false,
    bool weather = false,
  }) async {
    locator.registerSingleton(
      ScreenService(
        screenWidth: canvas.width * 2,
        screenHeight: canvas.height * 2,
        pixelRatio: 2,
      ),
    );
    if (weather) locator.registerSingleton<WeatherService>(_Weather());

    tester.view.physicalSize = canvas * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        locale: const Locale('en'),
        home: SignageInfoPanelOverviewPage(
          viewItem: SystemViewItem(
            id: 'signage',
            viewType: SystemViewType.signageInfoPanel,
            title: title,
          ),
        ),
      ),
    );
    await tester.pump();
  }

  testWidgets('shows the board title, the clock and the announcements', (
    tester,
  ) async {
    await pump(tester);

    expect(find.text('Hallway board'), findsOneWidget);
    expect(find.text('ANNOUNCEMENTS'), findsOneWidget);
    expect(find.text('Announcements are not set up'), findsOneWidget);
    // Nothing to tap: signage has no controls.
    expect(find.byType(InkWell), findsNothing);
    expect(find.byType(ElevatedButton), findsNothing);
  });

  testWidgets('writes the date the way its language does', (tester) async {
    await pump(tester);

    expect(
      find.text(DateFormat.MMMMEEEEd('en').format(DateTime.now())),
      findsOneWidget,
    );
  });

  testWidgets('names an unnamed board', (tester) async {
    await pump(tester, title: '');

    expect(find.text('Information board'), findsOneWidget);
  });

  testWidgets('shows the weather, but not on a square panel', (tester) async {
    await pump(tester, weather: true);
    expect(find.byType(SkyWeatherCard), findsOneWidget);
    expect(find.text('6°'), findsOneWidget);

    locator.unregister<ScreenService>();
    locator.unregister<WeatherService>();
    await pump(tester, weather: true, canvas: const Size(240, 240));
    expect(find.byType(SkyWeatherCard), findsNothing);
  });

  testWidgets('cuts a long title instead of shrinking the clock', (
    tester,
  ) async {
    final clock = find.textContaining(
      RegExp(r'^\d{1,2}:\d{2}'),
      findRichText: true,
    );

    await pump(tester);
    // The drawn size: the block is scaled, not laid out smaller.
    final short = tester.getRect(clock).size;

    locator.unregister<ScreenService>();
    await pump(
      tester,
      title: 'The information board of the north wing, ground floor lobby',
    );
    expect(tester.takeException(), isNull);
    expect(tester.getRect(clock).size, short);
  });

  testWidgets('the weather does not offer a forecast it cannot open', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    await pump(tester, weather: true);

    expect(find.bySemanticsLabel(RegExp('Open forecast')), findsNothing);
    expect(find.bySemanticsLabel(RegExp('cloud', caseSensitive: false)), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('moves its content every minute while the sky stays', (
    tester,
  ) async {
    await pump(tester);

    final titleBefore = tester.getTopLeft(find.text('Hallway board'));
    final skyBefore = tester.getTopLeft(find.byType(SkyBackdrop));

    await tester.pump(const Duration(minutes: 1));

    expect(tester.getTopLeft(find.text('Hallway board')), isNot(titleBefore));
    expect(tester.getTopLeft(find.byType(SkyBackdrop)), skyBefore);
    expect(find.byType(BurnInDrift), findsOneWidget);
  });

  for (final dark in [false, true]) {
    for (final canvas in const [
      Size(208, 400),
      Size(240, 240),
      Size(240, 400),
      Size(400, 240),
      Size(640, 400),
      Size(960, 540),
      Size(540, 960),
    ]) {
      testWidgets('fits at ${canvas.width.toInt()}×${canvas.height.toInt()} '
          '(${dark ? 'dark' : 'light'})', (tester) async {
        await pump(tester, canvas: canvas, dark: dark, weather: true);

        expect(tester.takeException(), isNull);
        expect(find.text('Hallway board'), findsOneWidget);
      });
    }
  }
}
