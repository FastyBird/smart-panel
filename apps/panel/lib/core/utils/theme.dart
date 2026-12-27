import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:flutter/material.dart';

/// Fade transition builder — lighter on GPU than the default slide transition.
/// Avoids compositing two full pages with clipping during navigation.
/// Uses a fast curve to feel snappier than a linear 300ms fade.
class _FadePageTransitionsBuilder extends PageTransitionsBuilder {
  const _FadePageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    return FadeTransition(
      opacity: CurvedAnimation(
        parent: animation,
        curve: Curves.easeOut,
      ),
      child: child,
    );
  }
}

class AppTheme {
  static final ScreenService _screenService = locator<ScreenService>();
  static final VisualDensityService _visualDensityService =
      locator<VisualDensityService>();

  /// Fade transition for all platforms — lighter on GPU than slide.
  static const _pageTransitionsTheme = PageTransitionsTheme(
    builders: {
      TargetPlatform.android: _FadePageTransitionsBuilder(),
      TargetPlatform.iOS: _FadePageTransitionsBuilder(),
      TargetPlatform.linux: _FadePageTransitionsBuilder(),
      TargetPlatform.macOS: _FadePageTransitionsBuilder(),
      TargetPlatform.windows: _FadePageTransitionsBuilder(),
      TargetPlatform.fuchsia: _FadePageTransitionsBuilder(),
    },
  );

  static ColorScheme _colorScheme(Brightness brightness, AppAccent selected) {
    final n = AppNeutralPalette.of(brightness);
    final danger = AppStatusPalette.of(brightness, AppStatus.danger);
    final accent = AppAccentPalette.of(selected, brightness);
    final isDark = brightness == Brightness.dark;

    return (isDark ? const ColorScheme.dark() : const ColorScheme.light())
        .copyWith(
      primary: accent.fill,
      onPrimary: accent.onFill,
      primaryContainer: accent.soft,
      onPrimaryContainer: accent.text,
      error: danger.text,
      // White on the dark-theme danger shade is 2.8:1.
      onError: isDark ? n.surfacePage : AppColors.white,
      surface: n.surfaceCard,
      onSurface: n.textPrimary,
      onSurfaceVariant: n.textSecondary,
      surfaceContainerHighest: n.fillBase,
      outline: n.borderBase,
      outlineVariant: n.borderLight,
    );
  }

  /// Cards are flat: surface colour and a hairline outline, no shadow.
  static CardThemeData _cardTheme(Brightness brightness) {
    final n = AppNeutralPalette.of(brightness);

    return CardThemeData(
      color: n.surfaceCard,
      surfaceTintColor: AppColors.blank,
      shadowColor: AppColors.blank,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppBorderRadius.base),
        side: BorderSide(
          color: n.borderLight,
          width: _screenService.scale(
            1,
          ),
        ),
      ),
    );
  }

  static DialogThemeData _dialogTheme(Brightness brightness) {
    final n = AppNeutralPalette.of(brightness);

    return DialogThemeData(
      backgroundColor: n.surfaceRaised,
      surfaceTintColor: AppColors.blank,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppBorderRadius.medium),
      ),
    );
  }

  static BottomSheetThemeData _bottomSheetTheme(Brightness brightness) {
    final n = AppNeutralPalette.of(brightness);

    return BottomSheetThemeData(
      backgroundColor: n.surfaceRaised,
      surfaceTintColor: AppColors.blank,
      modalBackgroundColor: n.surfaceRaised,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(AppBorderRadius.medium),
        ),
      ),
    );
  }

  static List<ThemeExtension<dynamic>> _extensions(Brightness brightness, AppAccent selected) => [
        AppAccentTheme.of(selected, brightness),
      ];

  /// Switches: white thumb on the accent fill when on.
  static SwitchThemeData _switchTheme(Brightness brightness, AppAccent selected) {
    final accent = AppAccentPalette.of(selected, brightness);
    final n = AppNeutralPalette.of(brightness);

    return SwitchThemeData(
      thumbColor: const WidgetStatePropertyAll(AppColors.white),
      trackColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected)
            ? accent.fill
            : n.borderBase,
      ),
      trackOutlineColor: const WidgetStatePropertyAll(AppColors.blank),
    );
  }

  static TextSelectionThemeData _textSelectionTheme(Brightness brightness, AppAccent selected) {
    final accent = AppAccentPalette.of(selected, brightness);

    return TextSelectionThemeData(
      cursorColor: accent.fill,
      selectionColor: accent.fill.withValues(alpha: 0.3),
      selectionHandleColor: accent.fill,
    );
  }

  /// The default button: secondary text and a border on no fill, the accent
  /// while pressed.
  static ButtonStyle _plainButton(Brightness brightness, AppAccent selected) {
    final neutrals = AppNeutralPalette.of(brightness);
    final accent = AppAccentPalette.of(selected, brightness).fill;
    // White on the light page, no fill on the dark one.
    final fill = brightness == Brightness.light
        ? neutrals.surfaceCard
        : AppColors.blank;

    return createButtonTheme(
      color: neutrals.textSecondary,
      pressedColor: accent,
      hoveredColor: accent,
      disabledColor: neutrals.textDisabled,
      bgColor: fill,
      pressedBgColor: fill,
      hoveredBgColor: fill,
      disabledBgColor: fill,
      borderColor: neutrals.borderBase,
      pressedBorderColor: accent,
      hoveredBorderColor: accent,
      disabledBorderColor: neutrals.borderLight,
    );
  }

  static ThemeData get startThemeLight {
    return ThemeData(
      fontFamily: 'Roboto',
      brightness: Brightness.light,
      primaryColor: AppAccentPalette.of(AppAccent.blue, Brightness.light).fill,
      primaryColorLight: AppAccentPalette.of(AppAccent.blue, Brightness.light).fill,
      primaryColorDark: AppAccentPalette.of(AppAccent.blue, Brightness.dark).fill,
      scaffoldBackgroundColor: AppNeutralPalette.light.surfacePage,
      progressIndicatorTheme: const ProgressIndicatorThemeData(
        color: AppBrandColors.app,
        linearTrackColor: AppColors.white,
      ),
      colorScheme: _colorScheme(Brightness.light, AppAccents.current),
      extensions: _extensions(Brightness.light, AppAccents.current),
      visualDensity: _visualDensityService.visualDensity,
    );
  }

  static ThemeData get startThemeDark {
    return ThemeData(
      fontFamily: 'Roboto',
      brightness: Brightness.dark,
      primaryColor: AppAccentPalette.of(AppAccent.blue, Brightness.dark).fill,
      primaryColorLight: AppAccentPalette.of(AppAccent.blue, Brightness.light).fill,
      primaryColorDark: AppAccentPalette.of(AppAccent.blue, Brightness.dark).fill,
      scaffoldBackgroundColor: AppNeutralPalette.dark.surfacePage,
      progressIndicatorTheme: const ProgressIndicatorThemeData(
        color: AppBrandColors.app,
        linearTrackColor: AppColors.white,
      ),
      colorScheme: _colorScheme(Brightness.dark, AppAccents.current),
      extensions: _extensions(Brightness.dark, AppAccents.current),
      visualDensity: _visualDensityService.visualDensity,
    );
  }

  /// The light theme in the current accent ([AppAccents.current]).
  static ThemeData get lightTheme => lightThemeFor(AppAccents.current);

  /// The light theme in [accent]. The component gallery previews accents
  /// with it without changing the panel's own accent.
  static ThemeData lightThemeFor(AppAccent accent) {
    return ThemeData(
      fontFamily: 'Roboto',
      brightness: Brightness.light,
      primaryColor: AppAccentPalette.of(accent, Brightness.light).fill,
      primaryColorLight: AppAccentPalette.of(accent, Brightness.light).fill,
      primaryColorDark: AppAccentPalette.of(accent, Brightness.dark).fill,
      scaffoldBackgroundColor: AppNeutralPalette.light.surfacePage,
      textTheme: AppTextThemes.light,
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: _plainButton(Brightness.light, accent),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: _plainButton(Brightness.light, accent),
      ),
      colorScheme: _colorScheme(Brightness.light, accent),
      extensions: _extensions(Brightness.light, accent),
      switchTheme: _switchTheme(Brightness.light, accent),
      textSelectionTheme: _textSelectionTheme(Brightness.light, accent),
      cardTheme: _cardTheme(Brightness.light),
      dialogTheme: _dialogTheme(Brightness.light),
      bottomSheetTheme: _bottomSheetTheme(Brightness.light),
      dividerTheme: DividerThemeData(color: AppNeutralPalette.light.borderLight),
      pageTransitionsTheme: _pageTransitionsTheme,
      visualDensity: _visualDensityService.visualDensity,
      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
      scrollbarTheme: const ScrollbarThemeData(
        thumbVisibility: WidgetStatePropertyAll(false),
        trackVisibility: WidgetStatePropertyAll(false),
        thickness: WidgetStatePropertyAll(0),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(
        color: AppAccentPalette.of(accent, Brightness.light).fill,
        linearTrackColor: AppColors.white,
      ),
      sliderTheme: SliderThemeData(
        activeTrackColor: AppAccentPalette.of(accent, Brightness.light).fill,
        thumbColor: AppAccentPalette.of(accent, Brightness.light).fill,
        inactiveTrackColor: AppNeutralPalette.light.borderLight,
        disabledActiveTrackColor: AppNeutralPalette.light.textDisabled,
      ),
      tabBarTheme: TabBarThemeData(
        dividerColor: AppNeutralPalette.light.borderLight,
        labelStyle: TextStyle(fontSize: AppFontSize.base),
      ),
      listTileTheme: ListTileThemeData(
        dense: true,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppBorderRadius.base),
          side: BorderSide(
            color: AppNeutralPalette.light.borderBase,
            width: _screenService.scale(
              1,
            ),
          ),
        ),
        contentPadding: EdgeInsets.symmetric(horizontal: AppSpacings.pMd),
        horizontalTitleGap: AppSpacings.pSm,
        textColor: AppNeutralPalette.light.textSecondary,
        titleAlignment: ListTileTitleAlignment.center,
        minVerticalPadding: AppSpacings.pSm,
      ),
      dropdownMenuTheme: DropdownMenuThemeData(
        menuStyle: MenuStyle(
          visualDensity: VisualDensity(horizontal: 0, vertical: 0),
          padding: WidgetStatePropertyAll(EdgeInsets.all(0)),
        ),
      ),
    );
  }

  /// The dark theme in the current accent ([AppAccents.current]).
  static ThemeData get darkTheme => darkThemeFor(AppAccents.current);

  /// The dark theme in [accent].
  static ThemeData darkThemeFor(AppAccent accent) {
    return ThemeData(
      fontFamily: 'Roboto',
      brightness: Brightness.dark,
      primaryColor: AppAccentPalette.of(accent, Brightness.dark).fill,
      primaryColorLight: AppAccentPalette.of(accent, Brightness.light).fill,
      primaryColorDark: AppAccentPalette.of(accent, Brightness.dark).fill,
      scaffoldBackgroundColor: AppNeutralPalette.dark.surfacePage,
      textTheme: AppTextThemes.dark,
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: _plainButton(Brightness.dark, accent),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: _plainButton(Brightness.dark, accent),
      ),
      colorScheme: _colorScheme(Brightness.dark, accent),
      extensions: _extensions(Brightness.dark, accent),
      switchTheme: _switchTheme(Brightness.dark, accent),
      textSelectionTheme: _textSelectionTheme(Brightness.dark, accent),
      cardTheme: _cardTheme(Brightness.dark),
      dialogTheme: _dialogTheme(Brightness.dark),
      bottomSheetTheme: _bottomSheetTheme(Brightness.dark),
      dividerTheme: DividerThemeData(color: AppNeutralPalette.dark.borderLight),
      pageTransitionsTheme: _pageTransitionsTheme,
      visualDensity: _visualDensityService.visualDensity,
      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
      scrollbarTheme: const ScrollbarThemeData(
        thumbVisibility: WidgetStatePropertyAll(false),
        trackVisibility: WidgetStatePropertyAll(false),
        thickness: WidgetStatePropertyAll(0),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(
        color: AppAccentPalette.of(accent, Brightness.dark).fill,
        linearTrackColor: AppColors.white,
      ),
      sliderTheme: SliderThemeData(
        activeTrackColor: AppAccentPalette.of(accent, Brightness.dark).fill,
        thumbColor: AppAccentPalette.of(accent, Brightness.dark).fill,
        inactiveTrackColor: AppNeutralPalette.dark.borderLight,
        disabledActiveTrackColor: AppNeutralPalette.dark.textDisabled,
      ),
      tabBarTheme: TabBarThemeData(
        dividerColor: AppNeutralPalette.dark.borderLight,
        labelStyle: TextStyle(fontSize: AppFontSize.base),
      ),
      listTileTheme: ListTileThemeData(
        dense: true,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppBorderRadius.base),
          side: BorderSide(
            color: AppNeutralPalette.dark.borderLight,
            width: _screenService.scale(
              1,
            ),
          ),
        ),
        contentPadding: EdgeInsets.symmetric(horizontal: AppSpacings.pMd),
        horizontalTitleGap: AppSpacings.pSm,
        textColor: AppNeutralPalette.dark.textSecondary,
        titleAlignment: ListTileTitleAlignment.center,
        minVerticalPadding: AppSpacings.pSm,
      ),
    );
  }
}

// Centralized colors
class AppColors {
  static const Color white = Color(0xFFFFFFFF);
  static const Color black = Color(0xFF000000);
  static const Color blank = Colors.transparent;
}

// ---------------------------------------------------------------------------
// Design tokens (docs/display-ui-design-spec.md §2)
// ---------------------------------------------------------------------------

/// FastyBird red. Identity only: the logo, the wordmark and the loading
/// spinner. Never on a control, a status or a navigation tab.
class AppBrandColors {
  static const Color app = Color(0xFFD9230F);
}

/// Surfaces, fills, borders and text roles for one theme.
@immutable
class AppNeutralPalette {
  const AppNeutralPalette({
    required this.surfacePage,
    required this.surfaceCard,
    required this.surfaceRaised,
    required this.fillBase,
    required this.fillLight,
    required this.borderBase,
    required this.borderLight,
    required this.textPrimary,
    required this.textSecondary,
    required this.textMuted,
    required this.textDisabled,
  });

  /// Behind cards.
  final Color surfacePage;

  /// Cards, tiles, deck bar and dock.
  final Color surfaceCard;

  /// Sheets, drawers, popups, overlay cards.
  final Color surfaceRaised;

  /// Slider track, skeletons, unselected segments.
  final Color fillBase;

  /// Buttons inside a card.
  final Color fillLight;

  /// Outlined controls, dividers that must be seen.
  final Color borderBase;

  /// Card outline.
  final Color borderLight;

  /// Values, titles, numerals.
  final Color textPrimary;

  /// Live-state line, units.
  final Color textSecondary;

  /// Captions, timestamps.
  final Color textMuted;

  /// Disabled, read-only and offline labels, always with an icon.
  final Color textDisabled;

  static const AppNeutralPalette light = AppNeutralPalette(
    surfacePage: Color(0xFFF3F4F6),
    surfaceCard: Color(0xFFFFFFFF),
    surfaceRaised: Color(0xFFFFFFFF),
    fillBase: Color(0xFFECEEF1),
    fillLight: Color(0xFFF6F7F9),
    borderBase: Color(0xFFDCDFE5),
    borderLight: Color(0xFFE8EAEE),
    textPrimary: Color(0xFF1B1F26),
    textSecondary: Color(0xFF5B6270),
    textMuted: Color(0xFF676E7A),
    textDisabled: Color(0xFF8B919B),
  );

  static const AppNeutralPalette dark = AppNeutralPalette(
    surfacePage: Color(0xFF121315),
    surfaceCard: Color(0xFF1B1C1F),
    surfaceRaised: Color(0xFF232428),
    fillBase: Color(0xFF2A2B30),
    fillLight: Color(0xFF222327),
    borderBase: Color(0xFF33353A),
    borderLight: Color(0xFF2A2C30),
    textPrimary: Color(0xFFE9EAEC),
    textSecondary: Color(0xFFA2A7AF),
    textMuted: Color(0xFF8A9099),
    textDisabled: Color(0xFF6B7079),
  );

  static AppNeutralPalette of(Brightness brightness) =>
      brightness == Brightness.dark ? dark : light;
}

/// Status roles. Status never takes the accent and always comes with an icon
/// and a label.
enum AppStatus { ok, warning, danger, info }

/// One status in one theme: [fill] takes white text and is the same in both
/// themes; [text] is for text and icons on a surface; [soft] and [border] are
/// the tinted background and its outline.
@immutable
class AppStatusPalette {
  const AppStatusPalette({
    required this.fill,
    required this.text,
    required this.soft,
    required this.border,
  });

  final Color fill;
  final Color text;
  final Color soft;
  final Color border;

  static const Map<AppStatus, AppStatusPalette> _light = {
    AppStatus.ok: AppStatusPalette(
      fill: Color(0xFF2E7D32),
      text: Color(0xFF2E7D32),
      soft: Color(0xFFECF6ED),
      border: Color(0xFFC5E1C7),
    ),
    AppStatus.warning: AppStatusPalette(
      fill: Color(0xFFB25E00),
      text: Color(0xFFA35600),
      soft: Color(0xFFFDF1E2),
      border: Color(0xFFF3D3A8),
    ),
    AppStatus.danger: AppStatusPalette(
      fill: Color(0xFFC62828),
      text: Color(0xFFC62828),
      soft: Color(0xFFFBEAEA),
      border: Color(0xFFF0BCBC),
    ),
    AppStatus.info: AppStatusPalette(
      fill: Color(0xFF5B6675),
      text: Color(0xFF5B6675),
      soft: Color(0xFFEEF0F3),
      border: Color(0xFFD6DAE0),
    ),
  };

  static const Map<AppStatus, AppStatusPalette> _dark = {
    AppStatus.ok: AppStatusPalette(
      fill: Color(0xFF2E7D32),
      text: Color(0xFF6CC070),
      soft: Color(0xFF1D2E1F),
      border: Color(0xFF2C4A2F),
    ),
    AppStatus.warning: AppStatusPalette(
      fill: Color(0xFFB25E00),
      text: Color(0xFFF0A742),
      soft: Color(0xFF33261A),
      border: Color(0xFF5A4223),
    ),
    AppStatus.danger: AppStatusPalette(
      fill: Color(0xFFC62828),
      text: Color(0xFFF2706B),
      soft: Color(0xFF3A1F1F),
      border: Color(0xFF5E2C2C),
    ),
    AppStatus.info: AppStatusPalette(
      fill: Color(0xFF5B6675),
      text: Color(0xFFA3ACB9),
      soft: Color(0xFF272A2F),
      border: Color(0xFF3A3E45),
    ),
  };

  static AppStatusPalette of(Brightness brightness, AppStatus status) =>
      (brightness == Brightness.dark ? _dark : _light)[status]!;
}

/// The colour a component takes (spec §2): the accent, the plain grey, a
/// status or a domain.
enum AppTone {
  /// The panel accent ([AppAccentTheme]).
  accent,

  /// Plain grey for an idle or off control; the info status colours.
  neutral,

  ok,
  warning,
  danger,
  info,

  lights,
  climate,
  shading,
  media,
  sensors,
  energy,
  cameras,
}

/// One [AppTone] in one theme: [fill] takes white text, [text] is for text,
/// icons and tracks on a surface, [soft] is the tinted background.
@immutable
class AppTonePalette {
  const AppTonePalette({
    required this.fill,
    required this.text,
    required this.soft,
  });

  final Color fill;
  final Color text;
  final Color soft;

  /// The pressed shade of [fill]: 20 % toward black (spec §2).
  Color get pressed => Color.lerp(fill, AppColors.black, 0.2)!;

  /// Domain colours: the light value, its soft, the dark value, its soft.
  static const Map<AppTone, (Color, Color, Color, Color)> _domains = {
    AppTone.lights: (
      Color(0xFFA35600),
      Color(0xFFFDF1E2),
      Color(0xFFF0A742),
      Color(0xFF33261A),
    ),
    AppTone.climate: (
      Color(0xFF0272A1),
      Color(0xFFE3F2FA),
      Color(0xFF4FB3E8),
      Color(0xFF16293A),
    ),
    AppTone.shading: (
      Color(0xFF00796B),
      Color(0xFFE0F2F1),
      Color(0xFF4DB6AC),
      Color(0xFF14302D),
    ),
    AppTone.media: (
      Color(0xFFC2185B),
      Color(0xFFFCE4EC),
      Color(0xFFF06292),
      Color(0xFF3A1A28),
    ),
    AppTone.sensors: (
      Color(0xFF007984),
      Color(0xFFE0F7FA),
      Color(0xFF4DD0E1),
      Color(0xFF133236),
    ),
    AppTone.energy: (
      Color(0xFF2E7D32),
      Color(0xFFECF6ED),
      Color(0xFF6CC070),
      Color(0xFF1D2E1F),
    ),
    AppTone.cameras: (
      Color(0xFF3949AB),
      Color(0xFFE8EAF6),
      Color(0xFF8390D2),
      Color(0xFF1F2340),
    ),
  };

  static AppTonePalette _status(Brightness brightness, AppStatus status) {
    final palette = AppStatusPalette.of(brightness, status);

    return AppTonePalette(
      fill: palette.fill,
      text: palette.text,
      soft: palette.soft,
    );
  }

  /// The palette of [tone] in [theme]; the accent comes from the theme's
  /// [AppAccentTheme].
  static AppTonePalette of(ThemeData theme, AppTone tone) {
    final brightness = theme.brightness;

    switch (tone) {
      case AppTone.accent:
        final accent = theme.accent;

        return AppTonePalette(
          fill: accent.fill,
          text: accent.text,
          soft: accent.soft,
        );
      case AppTone.neutral:
      case AppTone.info:
        return _status(brightness, AppStatus.info);
      case AppTone.ok:
        return _status(brightness, AppStatus.ok);
      case AppTone.warning:
        return _status(brightness, AppStatus.warning);
      case AppTone.danger:
        return _status(brightness, AppStatus.danger);
      default:
        final (light, softLight, dark, softDark) = _domains[tone]!;
        final isDark = brightness == Brightness.dark;

        return AppTonePalette(
          // A filled Lights control uses the warning fill (spec §2).
          fill: tone == AppTone.lights
              ? AppStatusPalette.of(brightness, AppStatus.warning).fill
              : light,
          text: isDark ? dark : light,
          soft: isDark ? softDark : softLight,
        );
    }
  }
}

/// Climate colours that are not a domain colour.
class AppClimateColors {
  /// Heating on the thermostat dial. Cooling uses the Climate domain colour.
  static const Color heatingLight = Color(0xFFC2571A);
  static const Color heatingDark = Color(0xFFF0915A);

  static Color heating(Brightness brightness) =>
      brightness == Brightness.dark ? heatingDark : heatingLight;
}

/// The hero slider tracks of the domain views (design canvas, "3 · Domain
/// views"). Each runs from the slider's start to its end; the stops are
/// spread evenly.
class AppHeroTracks {
  AppHeroTracks._();

  /// Brightness: dim amber to the Lights colour to pale amber.
  static List<Color> brightness(Brightness brightness) => [
    brightness == Brightness.dark
        ? const Color(0xFF4A3D26)
        : const Color(0xFF6B5A3A),
    const Color(0xFFF0A742),
    const Color(0xFFFFE2A8),
  ];

  /// Colour temperature: warm to cool.
  static const List<Color> colorTemperature = [
    Color(0xFFFFB45E),
    Color(0xFFFFF1DC),
    Color(0xFFCFE3FF),
  ];

  /// Colour: the hue wheel, red back to red.
  static const List<Color> hue = [
    Color(0xFFFF4D4D),
    Color(0xFFFFD24D),
    Color(0xFF5FE35F),
    Color(0xFF4DD9E3),
    Color(0xFF5A78FF),
    Color(0xFFD35AFF),
    Color(0xFFFF4D4D),
  ];

  /// Saturation: white to the light's own hue.
  static List<Color> saturation(Color hue) => [AppColors.white, hue];

  /// The white channel: dark grey to warm white.
  static const List<Color> white = [Color(0xFF4A4A4A), Color(0xFFFFFAF0)];

  /// A day's range on the weather detail: cool to warm.
  static const List<Color> weatherRange = [
    Color(0xFF4FB3E8),
    Color(0xFFE9C46A),
  ];

  /// The climate target: cool to warm.
  static const List<Color> climate = [
    Color(0xFF4FB3E8),
    Color(0xFFE9D9A6),
    Color(0xFFE8703A),
  ];

  /// The colour at [t] (0–1) along [colors].
  static Color sample(List<Color> colors, double t) {
    final clamped = t.clamp(0.0, 1.0);
    if (colors.length == 1) return colors.first;
    final segments = colors.length - 1;
    final segment = (clamped * segments).floor().clamp(0, segments - 1);
    final local = (clamped * segments - segment).clamp(0.0, 1.0);

    return Color.lerp(colors[segment], colors[segment + 1], local)!;
  }
}

/// Control colours that are not a neutral, status, domain or accent token.
class AppControlColors {
  /// The track of a switch that is off (design canvas, Settings and the
  /// domain views).
  static const Color switchOffLight = Color(0xFFA9AFB9);
  static const Color switchOffDark = Color(0xFF44474E);

  /// The thumb of a slider and a switch.
  static const Color thumb = AppColors.white;

  static Color switchOff(Brightness brightness) =>
      brightness == Brightness.dark ? switchOffDark : switchOffLight;

  /// The grab handle of a bottom sheet (design canvas, overlays).
  static const Color handleLight = Color(0xFFC3C8D0);
  static const Color handleDark = Color(0xFF44474E);

  static Color handle(Brightness brightness) =>
      brightness == Brightness.dark ? handleDark : handleLight;
}

/// One day part of the sky panel (docs/display-ui-design-spec.md §2, Sky):
/// a clear and an overcast three-stop gradient (top, 62 %, bottom), the text
/// colour for each, and the weather card's flat fill and outline.
///
/// A condition mixes the two gradients and the two text colours by its cover
/// factor; see `SkyLook` in the deck's sky widgets.
@immutable
class AppSkyPart {
  const AppSkyPart({
    required this.clear,
    required this.overcast,
    required this.text,
    required this.overcastText,
    required this.light,
    required this.glass,
    required this.glassLine,
  });

  /// Top, middle (at 62 %) and bottom.
  final List<Color> clear;
  final List<Color> overcast;

  final Color text;
  final Color overcastText;

  /// Whether the sky is light, so its layers are white on it.
  final bool light;

  /// The weather card and the scene pills on the sky.
  final Color glass;
  final Color glassLine;
}

/// The sky panel's colours (docs/display-ui-design-spec.md §2, Sky; every
/// value is in `Sky.dc.html` on the design canvas). The sky is the same in
/// the light and the dark theme.
class AppSkyColors {
  AppSkyColors._();

  static const Color _lightGlass = Color.fromRGBO(255, 255, 255, 0.62);
  static const Color _lightGlassLine = Color.fromRGBO(255, 255, 255, 0.85);
  static const Color _darkGlassLine = Color.fromRGBO(255, 255, 255, 0.18);

  static const AppSkyPart morning = AppSkyPart(
    clear: [Color(0xFF8FB6E0), Color(0xFFF0C9B8), Color(0xFFFBE6D2)],
    overcast: [Color(0xFF9AA5B1), Color(0xFFC3CAD2), Color(0xFFDDE1E6)],
    text: Color(0xFF10263F),
    overcastText: Color(0xFF1B2430),
    light: true,
    glass: _lightGlass,
    glassLine: _lightGlassLine,
  );

  static const AppSkyPart day = AppSkyPart(
    clear: [Color(0xFF7FB4EA), Color(0xFFB9D9F5), Color(0xFFE4F1FB)],
    overcast: [Color(0xFF9AA5B1), Color(0xFFC3CAD2), Color(0xFFDDE1E6)],
    text: Color(0xFF10263F),
    overcastText: Color(0xFF1B2430),
    light: true,
    glass: _lightGlass,
    glassLine: _lightGlassLine,
  );

  static const AppSkyPart evening = AppSkyPart(
    clear: [Color(0xFF252B55), Color(0xFF5A3D6E), Color(0xFFA85A55)],
    overcast: [Color(0xFF2B2F3D), Color(0xFF454A5A), Color(0xFF6B6670)],
    text: Color(0xFFFFFFFF),
    overcastText: Color(0xFFFFFFFF),
    light: false,
    glass: Color.fromRGBO(20, 16, 40, 0.55),
    glassLine: _darkGlassLine,
  );

  static const AppSkyPart night = AppSkyPart(
    clear: [Color(0xFF0B1026), Color(0xFF141C3D), Color(0xFF1D2850)],
    overcast: [Color(0xFF0D0F14), Color(0xFF191C24), Color(0xFF252A35)],
    text: Color(0xFFEEF1F8),
    overcastText: Color(0xFFEEF1F8),
    light: false,
    glass: Color.fromRGBO(255, 255, 255, 0.10),
    glassLine: _darkGlassLine,
  );

  /// The sun: a radial glow from its core to transparent at 70 %.
  static const List<Color> sunDay = [
    Color(0xFFFFFBE0),
    Color(0xFFFFE9A0),
    Color.fromRGBO(255, 233, 160, 0),
  ];
  static const List<Color> sunMorning = [
    Color(0xFFFFF3D0),
    Color(0xFFFFCF8F),
    Color.fromRGBO(255, 207, 143, 0),
  ];
  static const List<Color> sunEvening = [
    Color(0xFFFFD9A0),
    Color(0xFFF0A070),
    Color.fromRGBO(240, 160, 112, 0),
  ];

  /// The sky without a weather report (the weather detail's "No weather
  /// data"): grey, with no sun. Its text and glass are the day's.
  static const List<Color> unknown = [
    Color(0xFFCFD5DC),
    Color(0xFFDFE3E8),
    Color(0xFFECEEF1),
  ];

  static const Color moon = Color(0xFFF3EED8);
  static const Color star = Color.fromRGBO(255, 255, 255, 0.75);
  static const Color lightning = Color(0xFFFFE27A);

  /// Cloud bars, fog bands, rain lines and snow dots, on a light sky and on a
  /// dark one.
  static const Color cloudOnLight = Color.fromRGBO(255, 255, 255, 0.5);
  static const Color cloudOnDark = Color.fromRGBO(255, 255, 255, 0.10);
  static const Color fogOnLight = Color.fromRGBO(255, 255, 255, 0.4);
  static const Color fogOnDark = Color.fromRGBO(255, 255, 255, 0.08);
  static const Color rainOnLight = Color.fromRGBO(27, 36, 48, 0.14);
  static const Color rainOnDark = Color.fromRGBO(255, 255, 255, 0.13);
  static const Color snowOnLight = Color(0xFFFFFFFF);
  static const Color snowOnDark = Color.fromRGBO(255, 255, 255, 0.85);
}

/// The scrim behind sheets, drawers and dialogs (design canvas, overlays).
class AppScrim {
  AppScrim._();

  static const Color color = Color.fromRGBO(8, 9, 10, 0.55);
}

/// The one soft shadow under sheets, drawers, popups and toasts
/// (docs/display-ui-design-spec.md §3): in light only. Dark steps up the
/// surface instead, so it has none.
class AppRaisedShadow {
  AppRaisedShadow._();

  static const Color color = Color.fromRGBO(0, 0, 0, 0.16);

  /// The shadow for [brightness], falling away from the edge [offset]
  /// points to (design px, scaled here), or null in dark.
  static List<BoxShadow>? of(
    Brightness brightness, {
    Offset offset = const Offset(0, 4),
    double blur = 20,
  }) => brightness == Brightness.dark
      ? null
      : [
          BoxShadow(
            color: color,
            blurRadius: AppSpacings.scale(blur),
            offset: Offset(
              AppSpacings.scale(offset.dx),
              AppSpacings.scale(offset.dy),
            ),
          ),
        ];
}

/// The eight accents a panel can take (docs/display-ui-design-spec.md §2).
/// Amber and red are left out because they are warning and danger.
enum AppAccent {
  blue,
  teal,
  sage,
  terracotta,
  rose,
  violet,
  sand,
  graphite;

  /// The accent stored under [value], or blue.
  static AppAccent fromValue(String? value) => AppAccent.values.firstWhere(
        (accent) => accent.name == value,
        orElse: () => AppAccent.blue,
      );
}

/// One accent in one theme: [fill] takes white text, [text] is for text and
/// icons on a surface, [soft] is the tinted background and [pressed] is the
/// fill's pressed shade.
@immutable
class AppAccentPalette {
  const AppAccentPalette({
    required this.fill,
    required this.text,
    required this.soft,
    required this.pressed,
  });

  final Color fill;
  final Color text;
  final Color soft;
  final Color pressed;

  /// Content colour on [fill] and [pressed].
  Color get onFill => AppColors.white;

  // (fill, soft); text is the fill in the light theme.
  static const Map<AppAccent, (Color, Color)> _light = {
    AppAccent.blue: (Color(0xFF2563C9), Color(0xFFE9EFFA)),
    AppAccent.teal: (Color(0xFF0F766E), Color(0xFFE7F1F0)),
    AppAccent.sage: (Color(0xFF55702F), Color(0xFFEEF1EA)),
    AppAccent.terracotta: (Color(0xFFB04A26), Color(0xFFF7EDE9)),
    AppAccent.rose: (Color(0xFFA3476F), Color(0xFFF6EDF1)),
    AppAccent.violet: (Color(0xFF6247C4), Color(0xFFEFEDF9)),
    AppAccent.sand: (Color(0xFF7A6248), Color(0xFFF2EFED)),
    AppAccent.graphite: (Color(0xFF4A5261), Color(0xFFEDEEEF)),
  };

  // (fill, text, soft)
  static const Map<AppAccent, (Color, Color, Color)> _dark = {
    AppAccent.blue: (Color(0xFF3570D8), Color(0xFF8AB4F8), Color(0xFF212E48)),
    AppAccent.teal: (Color(0xFF11827A), Color(0xFF5FD0C5), Color(0xFF193333)),
    AppAccent.sage: (Color(0xFF5F7D36), Color(0xFFB3CF85), Color(0xFF2A3124)),
    AppAccent.terracotta: (Color(0xFFB85230), Color(0xFFF2A685), Color(0xFF3E2823)),
    AppAccent.rose: (Color(0xFFAD4F78), Color(0xFFF0A3C2), Color(0xFF3B2733)),
    AppAccent.violet: (Color(0xFF6E54D0), Color(0xFFB9A8F7), Color(0xFF2D2846)),
    AppAccent.sand: (Color(0xFF846B50), Color(0xFFD9BF9F), Color(0xFF322D2A)),
    AppAccent.graphite: (Color(0xFF5A6375), Color(0xFFB6BFCD), Color(0xFF292C32)),
  };

  /// The pressed shade: the fill 20 % toward black, so white stays readable.
  static Color _pressed(Color fill) =>
      Color.lerp(fill, const Color(0xFF000000), 0.2)!;

  static AppAccentPalette of(AppAccent accent, Brightness brightness) {
    if (brightness == Brightness.dark) {
      final (fill, text, soft) = _dark[accent]!;

      return AppAccentPalette(
        fill: fill,
        text: text,
        soft: soft,
        pressed: _pressed(fill),
      );
    }

    final (fill, soft) = _light[accent]!;

    return AppAccentPalette(
      fill: fill,
      text: fill,
      soft: soft,
      pressed: _pressed(fill),
    );
  }

  static AppAccentPalette lerp(AppAccentPalette a, AppAccentPalette b, double t) {
    return AppAccentPalette(
      fill: Color.lerp(a.fill, b.fill, t)!,
      text: Color.lerp(a.text, b.text, t)!,
      soft: Color.lerp(a.soft, b.soft, t)!,
      pressed: Color.lerp(a.pressed, b.pressed, t)!,
    );
  }

  @override
  bool operator ==(Object other) =>
      other is AppAccentPalette &&
      other.fill == fill &&
      other.text == text &&
      other.soft == soft &&
      other.pressed == pressed;

  @override
  int get hashCode => Object.hash(fill, text, soft, pressed);
}

/// The panel's current accent.
///
/// Set by [LocalPreferencesService] when the stored choice loads or changes.
/// [AppTheme] builds its themes from it; widgets read the accent from their
/// theme ([AppDesignTokens.accent]) and fall back to this outside one.
class AppAccents {
  AppAccents._();

  static AppAccent current = AppAccent.blue;

  static AppAccentPalette palette(Brightness brightness) =>
      AppAccentPalette.of(current, brightness);
}

/// The accent scope: carries the current accent palette in a [ThemeData].
///
/// The accent colours primary buttons, the active deck tab and dock item,
/// selection, switches and slider thumbs outside domain views. It never
/// colours status, domain colours, alert overlays, alarm screens or the logo.
@immutable
class AppAccentTheme extends ThemeExtension<AppAccentTheme> {
  const AppAccentTheme({required this.accent, required this.palette});

  factory AppAccentTheme.of(AppAccent accent, Brightness brightness) =>
      AppAccentTheme(
        accent: accent,
        palette: AppAccentPalette.of(accent, brightness),
      );

  final AppAccent accent;
  final AppAccentPalette palette;

  @override
  AppAccentTheme copyWith({AppAccent? accent, AppAccentPalette? palette}) =>
      AppAccentTheme(
        accent: accent ?? this.accent,
        palette: palette ?? this.palette,
      );

  @override
  AppAccentTheme lerp(covariant AppAccentTheme? other, double t) {
    if (other == null) return this;

    return AppAccentTheme(
      accent: t < 0.5 ? accent : other.accent,
      palette: AppAccentPalette.lerp(palette, other.palette, t),
    );
  }

  @override
  bool operator ==(Object other) =>
      other is AppAccentTheme &&
      other.accent == accent &&
      other.palette == palette;

  @override
  int get hashCode => Object.hash(accent, palette);
}

/// Token access from a [ThemeData].
extension AppDesignTokens on ThemeData {
  /// The current accent palette (see [AppAccentTheme]).
  AppAccentPalette get accent =>
      extension<AppAccentTheme>()?.palette ?? AppAccents.palette(brightness);

  AppNeutralPalette get neutrals => AppNeutralPalette.of(brightness);

  AppStatusPalette status(AppStatus status) =>
      AppStatusPalette.of(brightness, status);

  /// The palette of [tone] (see [AppTonePalette]).
  AppTonePalette tone(AppTone tone) => AppTonePalette.of(this, tone);
}

class AppBorderRadius {
  static final ScreenService _screenService = locator<ScreenService>();

  /// Dock, sheets, drawers, overlays.
  static double get medium =>
      _screenService.scale(12.0);

  /// Cards, tiles, chips, controls.
  static double get base =>
      _screenService.scale(8.0);

  /// Buttons inside a card, icon tiles.
  static double get inner =>
      _screenService.scale(6.0);

  /// Badges.
  static double get small =>
      _screenService.scale(4.0);

  static double get round =>
      _screenService.scale(20.0);

  /// Scene and status pills.
  static const double pill = 999.0;
}

class AppFontSize {
  static final ScreenService _screenService = locator<ScreenService>();

  static double get extraLarge =>
      _screenService.scale(18.0);

  static double get large =>
      _screenService.scale(16.0);

  static double get base =>
      _screenService.scale(14.0);

  static double get small =>
      _screenService.scale(12.0);

  /// Caption, status line, unit. The smallest size.
  static double get extraSmall =>
      _screenService.scale(10.0);

  /// The 8 px step is retired (under the 2.5 mm caption floor); it now
  /// renders at the caption size.
  static double get extraExtraSmall => extraSmall;
}

/// The numeral face: numerals of 18 px and larger (values, clocks, heroes).
/// Everything with letters in it, and every number below 18 px, is Roboto.
class AppNumeralFont {
  static const String family = 'BarlowSemiCondensed';

  /// Card values.
  static const FontWeight value = FontWeight.w500;

  /// Hero numerals and clocks.
  static const FontWeight display = FontWeight.w300;
}

/// The screen saver's flip cards on black (design canvas "Ambient"): the
/// upper half, the hinge line and the lower half. The digits are the
/// accent's dark text colour, whatever the theme.
class AppFlipClockColors {
  static const Color upper = Color(0xFF1D1E21);
  static const Color hinge = Color(0xFF08090A);
  static const Color lower = Color(0xFF17181B);
}

// Centralized spacing
class AppSpacings {
  static final ScreenService _screenService = locator<ScreenService>();

  static double scale(double value) =>
      _screenService.scale(value);

  static double unscale(double value) =>
      _screenService.unscale(value);

  static double get pXxs =>
      _screenService.scale(1.0);

  static double get pXs =>
      _screenService.scale(2.0);

  static double get pSm =>
      _screenService.scale(4.0);

  static double get pSmMd =>
      _screenService.scale(6.0);

  static double get pMd =>
      _screenService.scale(8.0);

  static double get pMdLg =>
      _screenService.scale(12.0);

  static double get pLg =>
      _screenService.scale(16.0);

  static double get pLgXl =>
      _screenService.scale(24.0);

  static double get pXl =>
      _screenService.scale(32.0);

  static EdgeInsets get paddingXSs => EdgeInsets.all(pXxs);

  static EdgeInsets get paddingXs => EdgeInsets.all(pXs);

  static EdgeInsets get paddingSm => EdgeInsets.all(pSm);

  static EdgeInsets get paddingMd => EdgeInsets.all(pMd);

  static EdgeInsets get paddingLg => EdgeInsets.all(pLg);

  static EdgeInsets get paddingXl => EdgeInsets.all(pXl);

  static SizedBox get spacingXxsVertical => SizedBox(height: pXxs);

  static SizedBox get spacingXsVertical => SizedBox(height: pXs);

  static SizedBox get spacingSmVertical => SizedBox(height: pSm);

  static SizedBox get spacingMdVertical => SizedBox(height: pMd);

  static SizedBox get spacingLgVertical => SizedBox(height: pLg);

  static SizedBox get spacingXlVertical => SizedBox(height: pXl);

  static SizedBox get spacingXxsHorizontal => SizedBox(width: pXxs);

  static SizedBox get spacingXsHorizontal => SizedBox(width: pXs);

  static SizedBox get spacingSmHorizontal => SizedBox(width: pSm);

  static SizedBox get spacingMdHorizontal => SizedBox(width: pMd);

  static SizedBox get spacingLgHorizontal => SizedBox(width: pLg);

  static SizedBox get spacingXlHorizontal => SizedBox(width: pXl);
}

// Standard animation durations
class AppAnimation {
  /// Standard duration for UI state changes (200ms)
  /// Used for: button states, tile selection, color transitions
  static const Duration standard = Duration(milliseconds: 200);

  /// Fast duration for micro-interactions (100ms)
  /// Used for: icon changes, small feedback animations
  static const Duration fast = Duration(milliseconds: 100);

  /// Slow duration for complex animations (300ms)
  /// Used for: page transitions, modal appearances
  static const Duration slow = Duration(milliseconds: 300);
}

/// Standard aspect ratios for tiles across the app.
/// Aspect ratio = width / height (higher value = shorter tile)
class AppTileAspectRatio {
  /// Square tiles (1:1)
  /// Used for: sensor tiles, settings buttons, main device tiles
  static const double square = 1.0;

  /// Standard horizontal tiles (2:1)
  /// Used for: basic horizontal layouts
  static const double horizontal = 2.0;

  /// Wide horizontal tiles (2.5:1)
  /// Used for: device tiles in domain views, preset tiles
  static const double wide = 2.5;

  /// Extra wide horizontal tiles (3:1)
  /// Used for: auxiliary tiles, secondary info tiles
  static const double extraWide = 3.0;
}

/// Standard tile widths for fixed-width tile layouts.
/// Use with AppTileAspectRatio to calculate tile heights.
class AppTileWidth {
  // Horizontal layout tiles (wider than tall, aspect ratio > 1)
  static const double horizontalSmall = 100.0;
  static const double horizontalMedium = 140.0;
  static const double horizontalLarge = 180.0;

  // Vertical layout tiles (taller than wide, aspect ratio < 1)
  static const double verticalSmall = 80.0;
  static const double verticalMedium = 100.0;
  static const double verticalLarge = 120.0;
}

/// Standard tile heights for consistent tile sizing.
/// Use for horizontal tiles where height should be fixed regardless of width.
class AppTileHeight {
  /// Standard height for horizontal tiles (status, info, presets)
  static const double horizontal = 50.0;
}

/// There is no hover state on a touch panel, so hover keeps the fill: the
/// lighter Element Plus hover shade fails AA under white labels.
class AppTextThemes {
  static final ScreenService _screenService = locator<ScreenService>();

  static TextTheme getBaseTextTheme(Color textColor) {
    return TextTheme(
      headlineLarge: TextStyle(
        fontSize: _screenService.scale(
          20.0,
        ),
        fontWeight: FontWeight.w400,
        color: textColor,
      ),
      headlineMedium: TextStyle(
        fontSize: _screenService.scale(
          18.0,
        ),
        fontWeight: FontWeight.w400,
        color: textColor,
      ),
      headlineSmall: TextStyle(
        fontSize: _screenService.scale(
          16.0,
        ),
        fontWeight: FontWeight.w400,
        color: textColor,
      ),
      bodyLarge: TextStyle(
        fontSize: _screenService.scale(
          16.0,
        ),
        color: textColor,
      ),
      bodyMedium: TextStyle(
        fontSize: _screenService.scale(
          14.0,
        ),
        color: textColor,
      ),
      bodySmall: TextStyle(
        fontSize: _screenService.scale(
          12.0,
        ),
        color: textColor,
      ),
    );
  }

  static TextTheme get light => getBaseTextTheme(AppNeutralPalette.light.textSecondary);

  static TextTheme get dark => getBaseTextTheme(AppNeutralPalette.dark.textSecondary);
}

/// Filled and tinted buttons in a tone: the accent outside domain views, the
/// domain colour inside one, a status colour for a status action.
class AppButtons {
  AppButtons._();

  /// [color] mixed [t] toward the card surface, for disabled shapes.
  static Color _faded(ThemeData theme, Color color, double t) =>
      Color.lerp(color, theme.neutrals.surfaceCard, t)!;

  /// A filled button: white on the tone's fill. Hover keeps the fill (touch
  /// panels have no hover).
  static FilledButtonThemeData filled(
    ThemeData theme, [
    AppTone tone = AppTone.accent,
  ]) {
    final p = theme.tone(tone);
    final disabled = _faded(theme, p.fill, 0.5);

    return FilledButtonThemeData(
      style: createButtonTheme(
        color: AppColors.white,
        pressedColor: AppColors.white,
        hoveredColor: AppColors.white,
        disabledColor: AppColors.white,
        bgColor: p.fill,
        pressedBgColor: p.pressed,
        hoveredBgColor: p.fill,
        disabledBgColor: disabled,
        borderColor: p.fill,
        pressedBorderColor: p.pressed,
        hoveredBorderColor: p.fill,
        disabledBorderColor: disabled,
      ),
    );
  }

  /// A tinted secondary button: the tone's text on its soft background,
  /// white on the pressed shade while pressed.
  static OutlinedButtonThemeData outlined(
    ThemeData theme, [
    AppTone tone = AppTone.accent,
  ]) {
    final p = theme.tone(tone);
    final faded = _faded(theme, p.fill, 0.5);

    return OutlinedButtonThemeData(
      style: createButtonTheme(
        color: p.text,
        pressedColor: AppColors.white,
        hoveredColor: p.text,
        disabledColor: faded,
        bgColor: p.soft,
        pressedBgColor: p.pressed,
        hoveredBgColor: p.soft,
        disabledBgColor: p.soft,
        borderColor: faded,
        pressedBorderColor: p.pressed,
        hoveredBorderColor: faded,
        disabledBorderColor: _faded(theme, p.fill, 0.8),
      ),
    );
  }

  /// Text and icon colour inside [filled].
  static Color filledForeground(ThemeData theme) => AppColors.white;

  /// Text and icon colour inside [outlined].
  static Color outlinedForeground(
    ThemeData theme, [
    AppTone tone = AppTone.accent,
  ]) => theme.tone(tone).text;
}

ButtonStyle createButtonTheme({
  required Color color,
  required Color pressedColor,
  required Color hoveredColor,
  required Color disabledColor,
  required Color bgColor,
  required Color pressedBgColor,
  required Color hoveredBgColor,
  required Color disabledBgColor,
  required Color borderColor,
  required Color pressedBorderColor,
  required Color hoveredBorderColor,
  required Color disabledBorderColor,
}) {
  final ScreenService screenService = locator<ScreenService>();
  final VisualDensityService visualDensityService =
      locator<VisualDensityService>();

  const verticalPaddingBase = 8.0;
  const fontSizeBase = 14.0;

  return ButtonStyle(
    foregroundColor: WidgetStateProperty.resolveWith<Color>((states) {
      if (states.contains(WidgetState.pressed)) {
        return pressedColor;
      } else if (states.contains(WidgetState.hovered)) {
        return hoveredColor;
      } else if (states.contains(WidgetState.disabled)) {
        return disabledColor;
      }
      return color; // Default text color
    }),
    backgroundColor: WidgetStateProperty.resolveWith<Color>((states) {
      if (states.contains(WidgetState.pressed)) {
        return pressedBgColor;
      } else if (states.contains(WidgetState.hovered)) {
        return hoveredBgColor;
      } else if (states.contains(WidgetState.disabled)) {
        return disabledBgColor;
      }
      return bgColor;
    }),
    side: WidgetStateProperty.resolveWith<BorderSide>((states) {
      if (states.contains(WidgetState.pressed)) {
        return BorderSide(
          color: pressedBorderColor,
          width: screenService.scale(1),
        );
      } else if (states.contains(WidgetState.hovered)) {
        return BorderSide(
          color: hoveredBorderColor,
          width: screenService.scale(1),
        );
      } else if (states.contains(WidgetState.disabled)) {
        return BorderSide(
          color: disabledBorderColor,
          width: screenService.scale(1),
        );
      }
      return BorderSide(
        color: borderColor,
        width: screenService.scale(1),
      );
    }),
    padding: WidgetStateProperty.all(
      EdgeInsets.symmetric(
        horizontal: screenService.scale(
          49,
        ),
        vertical: screenService.scale(verticalPaddingBase),
      ),
    ),
    minimumSize: WidgetStateProperty.all(
      Size(0, verticalPaddingBase * 2 + fontSizeBase),
    ),
    textStyle: WidgetStateProperty.all(
      TextStyle(
        fontSize: screenService.scale(
          fontSizeBase,
        ),
        fontWeight: FontWeight.w500,
      ),
    ),
    shape: WidgetStateProperty.all(
      RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppBorderRadius.base),
      ),
    ),
    visualDensity: visualDensityService.visualDensity,
  );
}

ButtonStyle createIconButtonTheme({
  required Color color,
  required Color pressedColor,
  required Color hoveredColor,
  required Color disabledColor,
  required Color bgColor,
  required Color pressedBgColor,
  required Color hoveredBgColor,
  required Color disabledBgColor,
  required Color borderColor,
  required Color pressedBorderColor,
  required Color hoveredBorderColor,
  required Color disabledBorderColor,
}) {
  final ScreenService screenService = locator<ScreenService>();

  final baseStyle = createButtonTheme(
    color: color,
    pressedColor: pressedColor,
    hoveredColor: hoveredColor,
    disabledColor: disabledColor,
    bgColor: bgColor,
    pressedBgColor: pressedBgColor,
    hoveredBgColor: hoveredBgColor,
    disabledBgColor: disabledBgColor,
    borderColor: borderColor,
    pressedBorderColor: pressedBorderColor,
    hoveredBorderColor: hoveredBorderColor,
    disabledBorderColor: disabledBorderColor,
  );

  const iconPaddingBase = 8.0;
  const iconSizeBase = 18.0;

  return baseStyle.copyWith(
    padding: WidgetStateProperty.all(
      EdgeInsets.symmetric(
        horizontal: screenService.scale(
          iconPaddingBase,
        ),
        vertical: screenService.scale(iconPaddingBase),
      ),
    ),
    shape: WidgetStateProperty.all(const CircleBorder()),
    minimumSize: WidgetStateProperty.all(
      Size(0, iconPaddingBase * 2 + iconSizeBase),
    ),
    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
  );
}
