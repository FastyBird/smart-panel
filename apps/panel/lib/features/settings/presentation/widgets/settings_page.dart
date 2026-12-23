import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/section_heading.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// The settings pages' sizes (design canvas, "Settings").
class SettingsPageMetrics {
  SettingsPageMetrics._();

  /// Around the page: the header's padding (6 / 8 / 12).
  static double paddingFor(ScreenSizeClass sizeClass) =>
      PageHeaderMetrics.of(sizeClass).padding;

  /// Between rows and tiles.
  static double gapFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 4,
    ScreenSizeClass.regular => 6,
    ScreenSizeClass.expanded => 8,
  };

  /// A landscape page at least this wide lays its rows in two columns. The
  /// page itself is measured, not the rows inside its padding (design
  /// canvas: `listCols = land && W >= 560 ? 2 : 1`).
  static const double twoColumnWidth = 560;

  /// The skeleton's rows while a page loads; the last one is shorter.
  static const int skeletonRows = 4;
  static const double skeletonLastShare = 0.6;
}

/// One line of a settings page: a section label or a row.
sealed class SettingsEntry {
  const SettingsEntry();
}

/// A section label over the rows after it; it spans both columns.
class SettingsSection extends SettingsEntry {
  const SettingsSection(this.label);

  final String label;
}

/// A row: one of the settings rows, or a card such as the accent picker.
class SettingsItem extends SettingsEntry {
  const SettingsItem(this.child, {this.wide = false});

  final Widget child;

  /// Whether it spans both columns.
  final bool wide;
}

/// A settings page (design canvas, "Settings"): the header with the back
/// button (the close button on the landing page), the grab handle that says
/// a swipe up closes Settings, and the rows under it.
///
/// Rows sit in one column, or in two on a landscape page at least
/// [SettingsPageMetrics.twoColumnWidth] wide; a section label spans both.
/// [body] takes the place of the rows: a loading skeleton or a state
/// template.
class SettingsPage extends StatelessWidget {
  const SettingsPage({
    super.key,
    required this.title,
    this.entries = const [],
    this.body,
    this.isLanding = false,
  });

  final String title;
  final List<SettingsEntry> entries;
  final Widget? body;

  /// The landing page: a close button instead of the back button.
  final bool isLanding;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final screen = locator<ScreenService>();

    return ListenableBuilder(
      listenable: screen,
      builder: (context, _) {
        final sizeClass = screen.sizeClass;
        final padding = AppSpacings.scale(
          SettingsPageMetrics.paddingFor(sizeClass),
        );

        return Scaffold(
          backgroundColor: Theme.of(context).neutrals.surfacePage,
          body: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              PageHeader(
                title: title,
                showHandle: true,
                leading: isLanding
                    ? HeaderIconButton(
                        icon: MdiIcons.close,
                        semanticLabel: localizations.settings_close,
                        onTap: () =>
                            Navigator.of(context, rootNavigator: true).pop(),
                      )
                    : HeaderBackButton(
                        onTap: () => Navigator.of(context).pop(),
                      ),
              ),
              Expanded(
                child: SettingsSizeClass(
                  sizeClass: sizeClass,
                  child: LayoutBuilder(
                    builder: (context, constraints) => Padding(
                      padding: EdgeInsets.only(
                        left: padding,
                        right: padding,
                        bottom: padding,
                      ),
                      child:
                          body ??
                          SettingsRows(
                            entries: entries,
                            sizeClass: sizeClass,
                            twoColumns:
                                screen.isLandscape &&
                                AppSpacings.unscale(constraints.maxWidth) >=
                                    SettingsPageMetrics.twoColumnWidth,
                          ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

/// The rows of a settings page, scrolling when they do not fit.
class SettingsRows extends StatelessWidget {
  const SettingsRows({
    super.key,
    required this.entries,
    required this.sizeClass,
    required this.twoColumns,
  });

  final List<SettingsEntry> entries;
  final ScreenSizeClass sizeClass;

  /// Two columns of rows; a section label and a wide item span both.
  final bool twoColumns;

  @override
  Widget build(BuildContext context) {
    final gap = AppSpacings.scale(SettingsPageMetrics.gapFor(sizeClass));

    final lines = <Widget>[];
    final pending = <Widget>[];

    void flush() {
      if (!twoColumns) {
        lines.addAll(pending);
      } else {
        for (var i = 0; i < pending.length; i += 2) {
          lines.add(
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: gap,
              children: [
                Expanded(child: pending[i]),
                Expanded(
                  child: i + 1 < pending.length
                      ? pending[i + 1]
                      : const SizedBox.shrink(),
                ),
              ],
            ),
          );
        }
      }
      pending.clear();
    }

    for (final entry in entries) {
      switch (entry) {
        case SettingsSection(:final label):
          flush();
          lines.add(SectionLabel(label: label));
        case SettingsItem(:final child, wide: true):
          flush();
          lines.add(child);
        case SettingsItem(:final child):
          pending.add(child);
      }
    }
    flush();

    return ListView.separated(
      padding: EdgeInsets.zero,
      itemCount: lines.length,
      separatorBuilder: (_, _) => SizedBox(height: gap),
      itemBuilder: (_, index) => lines[index],
    );
  }
}

/// A state template (empty, error, not configured) in the middle of a
/// settings page, scrolling when it does not fit.
class SettingsStateBody extends StatelessWidget {
  const SettingsStateBody({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) =>
      Center(child: SingleChildScrollView(child: child));
}

/// The loading state of a settings page: grey rows where the rows will be,
/// announced once as loading.
class SettingsSkeleton extends StatelessWidget {
  const SettingsSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    final sizeClass = locator<ScreenService>().sizeClass;
    final gap = AppSpacings.scale(SettingsPageMetrics.gapFor(sizeClass));
    final height = AppSpacings.scale(AppListRowMetrics.heightFor(sizeClass));
    final localizations = AppLocalizations.of(context)!;

    return Semantics(
      container: true,
      liveRegion: true,
      label: localizations.state_loading,
      child: LayoutBuilder(
        // Clipped, never scrolled, on a page too short for every row.
        builder: (context, constraints) => SingleChildScrollView(
          physics: const NeverScrollableScrollPhysics(),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: gap,
            children: [
              for (var i = 0; i < SettingsPageMetrics.skeletonRows; i++)
                SkeletonBlock(
                  height: height,
                  width: i == SettingsPageMetrics.skeletonRows - 1
                      ? constraints.maxWidth *
                            SettingsPageMetrics.skeletonLastShare
                      : constraints.maxWidth,
                ),
            ],
          ),
        ),
      ),
    );
  }
}
