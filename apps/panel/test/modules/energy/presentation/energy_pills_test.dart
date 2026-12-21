import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_summary.dart';
import 'package:fastybird_smart_panel/modules/energy/presentation/widgets/energy_summary_pill.dart';
import 'package:fastybird_smart_panel/modules/energy/repositories/energy_repository.dart';
import 'package:fastybird_smart_panel/modules/energy/services/energy_service.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/room_overview_pills.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

class _Service extends Mock implements EnergyService {}

void main() {
  late _Service service;
  late EnergyRepository repository;

  setUp(() {
    service = _Service();
    repository = EnergyRepository(service: service);
    locator
      ..registerSingleton<ScreenService>(
        ScreenService(screenWidth: 1280, screenHeight: 800, pixelRatio: 2),
      )
      ..registerSingleton<VisualDensityService>(
        VisualDensityService(pixelRatio: 2),
      );
    when(() => service.fetchSummary('room', EnergyRange.week)).thenAnswer(
      (_) async => const EnergySummary(consumption: 2.5, range: 'week'),
    );
  });

  tearDown(() async {
    repository.dispose();
    await locator.reset();
  });

  for (final (name, pill) in const [
    ('the room pill', RoomEnergyPill(spaceId: 'room', range: EnergyRange.week)),
    (
      'the summary pill',
      EnergySummaryPill(spaceId: 'room', range: EnergyRange.week),
    ),
  ]) {
    Future<void> mount(WidgetTester tester) => tester.pumpWidget(
      ChangeNotifierProvider<EnergyRepository>.value(
        value: repository,
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(body: Center(child: pill)),
        ),
      ),
    );

    testWidgets('$name loads its own figure when support is found later', (
      tester,
    ) async {
      final probe = Completer<EnergySummary?>();
      when(
        () => service.fetchSummary('home', EnergyRange.today),
      ).thenAnswer((_) => probe.future);

      unawaited(repository.checkSupport('home'));
      await mount(tester);
      verifyNever(() => service.fetchSummary('room', EnergyRange.week));

      probe.complete(const EnergySummary(consumption: 12.4, range: 'today'));
      await tester.pumpAndSettle();

      expect(find.textContaining('2.50 kWh'), findsOneWidget);
      expect(find.textContaining('12.4'), findsNothing);
      verify(() => service.fetchSummary('room', EnergyRange.week)).called(1);
    });

    testWidgets('$name loads once when support is known', (tester) async {
      when(() => service.fetchSummary('home', EnergyRange.today)).thenAnswer(
        (_) async => const EnergySummary(consumption: 12.4, range: 'today'),
      );
      await repository.checkSupport('home');

      await mount(tester);
      await tester.pumpAndSettle();

      expect(find.textContaining('2.50 kWh'), findsOneWidget);
      verify(() => service.fetchSummary('room', EnergyRange.week)).called(1);
    });
  }
}
