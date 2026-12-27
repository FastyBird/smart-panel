import 'dart:math' as math;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

double _luminance(Color c) {
  double channel(double v) =>
      v <= 0.03928 ? v / 12.92 : math.pow((v + 0.055) / 1.055, 2.4).toDouble();

  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

double _contrast(Color a, Color b) {
  final la = _luminance(a);
  final lb = _luminance(b);

  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    await locator.reset();
    // DPR 2 gives a scale factor of 1, so design px equal logical px.
    locator.registerSingleton<ScreenService>(
      ScreenService(screenWidth: 1280, screenHeight: 800, pixelRatio: 2),
    );
    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
  });

  tearDownAll(() async {
    await locator.reset();
  });

  group('neutral tokens', () {
    test('match the design spec', () {
      expect(AppNeutralPalette.light.surfacePage, const Color(0xFFF3F4F6));
      expect(AppNeutralPalette.light.surfaceCard, const Color(0xFFFFFFFF));
      expect(AppNeutralPalette.light.textPrimary, const Color(0xFF1B1F26));
      expect(AppNeutralPalette.dark.surfacePage, const Color(0xFF121315));
      expect(AppNeutralPalette.dark.surfaceCard, const Color(0xFF1B1C1F));
      expect(AppNeutralPalette.dark.surfaceRaised, const Color(0xFF232428));
      expect(AppBrandColors.app, const Color(0xFFD9230F));
    });

    test('secondary text passes AA on every surface', () {
      for (final n in [AppNeutralPalette.light, AppNeutralPalette.dark]) {
        for (final surface in [n.surfaceCard, n.surfaceRaised, n.surfacePage]) {
          expect(_contrast(n.textSecondary, surface), greaterThanOrEqualTo(4.5));
        }
      }
    });

    test('muted text passes AA on every surface', () {
      for (final n in [AppNeutralPalette.light, AppNeutralPalette.dark]) {
        for (final surface in [n.surfaceCard, n.surfaceRaised, n.surfacePage]) {
          expect(_contrast(n.textMuted, surface), greaterThanOrEqualTo(4.5));
        }
      }
    });
  });

  group('status tokens', () {
    for (final brightness in Brightness.values) {
      for (final status in AppStatus.values) {
        test('$status in $brightness passes AA', () {
          final p = AppStatusPalette.of(brightness, status);
          final n = AppNeutralPalette.of(brightness);

          expect(_contrast(p.text, n.surfaceCard), greaterThanOrEqualTo(4.5));
          expect(_contrast(AppColors.white, p.fill), greaterThanOrEqualTo(4.5));
          // Pressed: the fill 20 % toward black.
          expect(
            _contrast(AppColors.white, Color.lerp(p.fill, const Color(0xFF000000), 0.2)!),
            greaterThanOrEqualTo(4.5),
          );
          expect(_contrast(p.text, p.soft), greaterThanOrEqualTo(4.5));
        });
      }
    }

    test('danger is not the brand red', () {
      expect(
        AppStatusPalette.of(Brightness.light, AppStatus.danger).fill,
        isNot(AppBrandColors.app),
      );
    });
  });

  group('tones', () {
    const domains = [
      AppTone.lights,
      AppTone.climate,
      AppTone.shading,
      AppTone.media,
      AppTone.sensors,
      AppTone.energy,
      AppTone.cameras,
    ];

    AppTonePalette tone(Brightness brightness, AppTone tone) =>
        ThemeData(brightness: brightness).tone(tone);

    test('match the handoff round 2 values', () {
      expect(tone(Brightness.light, AppTone.climate).text, const Color(0xFF0272A1));
      expect(tone(Brightness.light, AppTone.sensors).text, const Color(0xFF007984));
      expect(tone(Brightness.dark, AppTone.cameras).text, const Color(0xFF8390D2));
      expect(tone(Brightness.light, AppTone.energy).soft, const Color(0xFFECF6ED));
      expect(AppStatusPalette.of(Brightness.light, AppStatus.ok).soft, const Color(0xFFECF6ED));
      expect(AppNeutralPalette.light.textMuted, const Color(0xFF676E7A));
    });

    for (final brightness in Brightness.values) {
      test('domain text passes AA on the card, the page and its soft in $brightness', () {
        final failures = <String>[];
        final n = AppNeutralPalette.of(brightness);

        for (final domain in domains) {
          final f = tone(brightness, domain);

          for (final (name, surface) in [('card', n.surfaceCard), ('page', n.surfacePage), ('soft', f.soft)]) {
            final ratio = _contrast(f.text, surface);
            if (ratio < 4.5) failures.add('${domain.name} on $name ${ratio.toStringAsFixed(2)}');
          }
        }

        expect(failures, isEmpty);
      });
    }

    test('filled warning and Lights controls use the warning fill in both themes', () {
      for (final brightness in Brightness.values) {
        for (final key in [AppTone.lights, AppTone.warning]) {
          final style = AppButtons.filled(ThemeData(brightness: brightness), key).style!;

          expect(style.backgroundColor!.resolve({}), const Color(0xFFB25E00));
          // The fill 20 % toward black, to 8-bit precision.
          expect(style.backgroundColor!.resolve({WidgetState.pressed})!.toARGB32(), 0xFF8E4B00);
        }
      }
    });

    for (final brightness in Brightness.values) {
      test('status tones are the status colours in $brightness', () {
        for (final (key, status) in [
          (AppTone.ok, AppStatus.ok),
          (AppTone.warning, AppStatus.warning),
          (AppTone.danger, AppStatus.danger),
          (AppTone.info, AppStatus.info),
          (AppTone.neutral, AppStatus.info),
        ]) {
          final t = tone(brightness, key);
          final p = AppStatusPalette.of(brightness, status);

          expect((t.fill, t.text, t.soft), (p.fill, p.text, p.soft), reason: '$key');
        }
      });

      test('a domain fill is its light value in $brightness', () {
        for (final domain in domains) {
          if (domain == AppTone.lights) continue;

          expect(tone(brightness, domain).fill, tone(Brightness.light, domain).text, reason: '$domain');
        }
      });
    }

    test('media is magenta, not red', () {
      expect(DomainType.media.themeColor, AppTone.media);
      expect(tone(Brightness.light, AppTone.media).text, const Color(0xFFC2185B));
      expect(tone(Brightness.dark, AppTone.media).text, const Color(0xFFF06292));
    });

    test('every deck domain uses its own domain key', () {
      expect(DomainType.lights.themeColor, AppTone.lights);
      expect(DomainType.climate.themeColor, AppTone.climate);
      expect(DomainType.shading.themeColor, AppTone.shading);
      expect(DomainType.sensors.themeColor, AppTone.sensors);
      expect(DomainType.energy.themeColor, AppTone.energy);
    });
  });

  group('theme', () {
    test('scaffold is the page surface and cards are flat', () {
      final light = AppTheme.lightTheme;
      final dark = AppTheme.darkTheme;

      expect(light.scaffoldBackgroundColor, AppNeutralPalette.light.surfacePage);
      expect(dark.scaffoldBackgroundColor, AppNeutralPalette.dark.surfacePage);
      expect(light.cardTheme.elevation, 0);
      expect(light.cardTheme.color, AppNeutralPalette.light.surfaceCard);
      expect(dark.dialogTheme.backgroundColor, AppNeutralPalette.dark.surfaceRaised);
      expect(light.colorScheme.primary, light.accent.fill);
    });

    test('the error role pair passes AA in both themes', () {
      for (final theme in [AppTheme.lightTheme, AppTheme.darkTheme]) {
        final scheme = theme.colorScheme;

        expect(_contrast(scheme.onError, scheme.error), greaterThanOrEqualTo(4.5));
        expect(_contrast(scheme.error, scheme.surface), greaterThanOrEqualTo(4.5));
      }
    });

    for (final dark in [false, true]) {
      test('filled buttons pass AA in ${dark ? 'dark' : 'light'}', () {
        final failures = <String>[];

        final theme = ThemeData(brightness: dark ? Brightness.dark : Brightness.light);

        for (final key in AppTone.values) {
          final style = AppButtons.filled(theme, key).style!;

          for (final states in [
            <WidgetState>{},
            {WidgetState.pressed},
            {WidgetState.hovered},
          ]) {
            final bg = style.backgroundColor!.resolve(states)!;
            final fg = style.foregroundColor!.resolve(states)!;
            final ratio = _contrast(fg, bg);

            if (ratio < 4.5) {
              failures.add('${key.name} ${states.map((s) => s.name)} ${ratio.toStringAsFixed(2)}');
            }
          }
        }

        expect(failures, isEmpty);
      });
    }

    test('the startup spinner uses the app colour', () {
      expect(AppTheme.startThemeLight.progressIndicatorTheme.color, AppBrandColors.app);
      expect(AppTheme.startThemeDark.progressIndicatorTheme.color, AppBrandColors.app);
    });
  });

  group('sizes', () {
    test('radius steps', () {
      expect(AppBorderRadius.small, 4);
      expect(AppBorderRadius.inner, 6);
      expect(AppBorderRadius.base, 8);
      expect(AppBorderRadius.medium, 12);
    });

    test('the 8 px type step renders at the caption size', () {
      expect(AppFontSize.extraSmall, 10);
      expect(AppFontSize.extraExtraSmall, AppFontSize.extraSmall);
    });

    test('new spacing steps', () {
      expect(AppSpacings.pSmMd, 6);
      expect(AppSpacings.pMdLg, 12);
      expect(AppSpacings.pLgXl, 24);
    });

    test('numerals use Barlow Semi Condensed', () {
      expect(AppNumeralFont.family, 'BarlowSemiCondensed');
      expect(AppNumeralFont.display, FontWeight.w300);
      expect(AppNumeralFont.value, FontWeight.w500);
    });
  });
}
