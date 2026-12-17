import 'dart:io';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/buddy/constants.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  setUpAll(() async {
    await locator.reset();
    // DPR 2 at density 1.0: one design px is one logical px.
    locator.registerSingleton<ScreenService>(
      ScreenService(screenWidth: 1280, screenHeight: 800, pixelRatio: 2),
    );
    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
    locator.registerSingleton<EventBus>(EventBus());

    // The test font is wider than the real one
    final font = File('assets/fonts/Roboto-Medium.ttf').readAsBytesSync();
    await (FontLoader('Roboto')
          ..addFont(Future.value(ByteData.sublistView(font))))
        .load();
  });

  tearDownAll(() => locator.reset());

  // The advice to check the state is at the end, where the toast cuts
  for (final locale in AppLocalizations.supportedLocales) {
    testWidgets('the warning that actions may have run fits a compact toast in $locale', (tester) async {
      final message = lookupAppLocalizations(locale).buddy_error_actions_may_have_run;

      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(fontFamily: 'Roboto'),
          home: Scaffold(
            body: Align(
              alignment: Alignment.topLeft,
              child: SizedBox(
                width: 208,
                height: 200,
                child: Stack(
                  children: [
                    ToastView(
                      message: message,
                      type: ToastType.error,
                      brightness: Brightness.light,
                      sizeClass: ScreenSizeClass.compact,
                      portrait: false,
                      animate: false,
                      maxLines: BuddyModuleConstants.warningToastMaxLines,
                      onDismiss: () {},
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );

      final paragraph = tester.renderObject<RenderParagraph>(
        find.descendant(of: find.text(message), matching: find.byType(RichText)),
      );

      expect(paragraph.didExceedMaxLines, isFalse, reason: message);
    });
  }
}
