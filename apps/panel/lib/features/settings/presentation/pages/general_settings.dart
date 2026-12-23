import 'dart:math' as math;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/app/routes.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_page.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_tile.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// The landing grid's sizes (design canvas, "Settings").
class SettingsGridMetrics {
  SettingsGridMetrics._();

  /// The shortest tile; below the tiles fill the page, above it they scroll.
  static const double minTileHeight = 40;

  /// The tallest tile: 96, or 130 on Expanded.
  static double maxTileHeightFor(ScreenSizeClass sizeClass) =>
      sizeClass == ScreenSizeClass.expanded ? 130 : 96;

  static int columnsFor({required bool landscape}) => landscape ? 3 : 2;
}

/// The Settings landing page: one tile per settings page, filling the page
/// (design canvas, "Settings").
class GeneralSettingsPage extends StatelessWidget {
  final DisplayRepository _displayRepository = locator<DisplayRepository>();

  GeneralSettingsPage({super.key});

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    final hasAudioSupport =
        _displayRepository.audioOutputSupported ||
        _displayRepository.audioInputSupported;

    final tiles = <_TileData>[
      _TileData(
        label: localizations.settings_general_settings_button_display_settings,
        icon: MdiIcons.weatherSunny,
        route: 'display-settings',
      ),
      _TileData(
        label: localizations.settings_general_settings_button_language_settings,
        icon: MdiIcons.translate,
        route: 'language-settings',
      ),
      if (hasAudioSupport)
        _TileData(
          label: localizations.settings_general_settings_button_audio_settings,
          icon: MdiIcons.volumeHigh,
          route: 'audio-settings',
        ),
      if (hasAudioSupport)
        _TileData(
          label:
              localizations.settings_general_settings_button_voice_activation,
          icon: MdiIcons.microphoneOutline,
          route: 'voice-activation-settings',
        ),
      _TileData(
        label: localizations.settings_general_settings_button_weather_settings,
        icon: MdiIcons.weatherPartlyCloudy,
        route: 'weather-settings',
      ),
      _TileData(
        label: localizations.settings_general_settings_button_about,
        icon: MdiIcons.informationOutline,
        route: 'about',
      ),
      _TileData(
        label: localizations.settings_general_settings_button_maintenance,
        icon: MdiIcons.cogOutline,
        route: 'maintenance',
        neutral: true,
      ),
      // Developer tool; release builds have neither this entry nor the route.
      if (kDebugMode)
        _TileData(
          label: 'Component gallery',
          icon: MdiIcons.palette,
          route: AppRouteNames.gallery,
          rootRoute: true,
          neutral: true,
        ),
    ];

    return SettingsPage(
      title: localizations.settings_general_settings_title,
      isLanding: true,
      body: _SettingsGrid(tiles: tiles),
    );
  }
}

class _SettingsGrid extends StatelessWidget {
  const _SettingsGrid({required this.tiles});

  final List<_TileData> tiles;

  @override
  Widget build(BuildContext context) {
    final screen = locator<ScreenService>();
    final theme = Theme.of(context);

    return LayoutBuilder(
      // Read in here: a turned screen brings new constraints, not a new grid.
      builder: (context, constraints) {
        final sizeClass = screen.sizeClass;
        // A square panel counts as upright: three columns leave no room for
        // the labels.
        final columns = SettingsGridMetrics.columnsFor(
          landscape: screen.isLandscape && !screen.isSquare,
        );
        final gap = AppSpacings.scale(SettingsPageMetrics.gapFor(sizeClass));
        final rowCount = (tiles.length / columns).ceil();

        // The tiles share the page's height, within the shortest and the
        // tallest tile; when they reach the shortest, the page scrolls.
        final fit = (constraints.maxHeight - (rowCount - 1) * gap) / rowCount;
        final tileHeight = math.min(
          AppSpacings.scale(SettingsGridMetrics.maxTileHeightFor(sizeClass)),
          math.max(AppSpacings.scale(SettingsGridMetrics.minTileHeight), fit),
        );

        return ListView.separated(
          padding: EdgeInsets.zero,
          itemCount: rowCount,
          separatorBuilder: (_, _) => SizedBox(height: gap),
          itemBuilder: (context, row) {
            final start = row * columns;

            return SizedBox(
              height: tileHeight,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: gap,
                children: [
                  for (var i = start; i < start + columns; i++)
                    Expanded(
                      child: i < tiles.length
                          ? _tile(context, theme, tiles[i])
                          : const SizedBox.shrink(),
                    ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  Widget _tile(BuildContext context, ThemeData theme, _TileData tile) =>
      SettingsTile(
        label: tile.label,
        icon: tile.icon,
        // The accent marks the pages; Maintenance stays neutral.
        iconColor: tile.neutral
            ? theme.neutrals.textSecondary
            : theme.accent.text,
        iconBgColor: tile.neutral ? theme.neutrals.fillBase : theme.accent.soft,
        onTap: () => Navigator.of(
          context,
          rootNavigator: tile.rootRoute,
        ).pushNamed(tile.route),
      );
}

class _TileData {
  final String label;
  final IconData icon;
  final String route;

  /// Whether [route] is an app route rather than a settings page.
  final bool rootRoute;

  /// A neutral icon tile instead of the accent.
  final bool neutral;

  const _TileData({
    required this.label,
    required this.icon,
    required this.route,
    this.rootRoute = false,
    this.neutral = false,
  });
}
