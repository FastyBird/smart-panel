import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// Shows [child] on a [canvas] of design px (DPR 2, so one design px is
/// one logical px) with a screen service for that canvas.
Future<void> pumpStartup(
  WidgetTester tester,
  Widget child, {
  Size canvas = const Size(640, 400),
  bool dark = false,
}) async {
  if (locator.isRegistered<ScreenService>()) {
    locator.unregister<ScreenService>();
  }
  if (!locator.isRegistered<VisualDensityService>()) {
    locator.registerSingleton(VisualDensityService(pixelRatio: 2));
  }
  locator.registerSingleton(
    ScreenService(
      screenWidth: canvas.width * 2,
      screenHeight: canvas.height * 2,
      pixelRatio: 2,
    ),
  );

  tester.view.physicalSize = canvas * 2;
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);

  await tester.pumpWidget(
    MaterialApp(
      theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      locale: const Locale('en'),
      home: child,
    ),
  );
  await tester.pump();
}
