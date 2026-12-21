import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/base_card.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/dashboard/mappers/data_source.dart';
import 'package:fastybird_smart_panel/modules/dashboard/presentation/widgets/data_sources/value.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/data_sources/view.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/pages/view.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:flutter/material.dart';

/// Sizes of the dashboard pages (design canvas, "Pages"), in design px.
class DashboardPageMetrics {
  DashboardPageMetrics._();

  static double _byClass(
    ScreenSizeClass sizeClass,
    double compact,
    double regular,
    double expanded,
  ) => switch (sizeClass) {
    ScreenSizeClass.compact => compact,
    ScreenSizeClass.regular => regular,
    ScreenSizeClass.expanded => expanded,
  };

  /// Around the page and inside a card: 6 / 8 / 12.
  static double padFor(ScreenSizeClass c) => _byClass(c, 6, 8, 12);

  /// Between tiles, and between cards: 4 / 8 / 12.
  static double gapFor(ScreenSizeClass c) => _byClass(c, 4, 8, 12);

  /// A tile row inside a card: 44 / 64 / 84.
  static double cardRowFor(ScreenSizeClass c) => _byClass(c, 44, 64, 84);

  /// The header pills take at most this share of the screen's width.
  static const double chipsShare = 0.5;
}

/// A dashboard page: the header with the page's data sources, when the admin
/// left it on, and [body] below it.
class DashboardPageFrame extends StatelessWidget {
  const DashboardPageFrame({
    super.key,
    required this.page,
    required this.icon,
    required this.body,
    this.padded = true,
  });

  final DashboardPageView page;

  /// Shown for a page without its own icon.
  final IconData icon;
  final Widget body;

  /// False for a body that scrolls to the page's edges.
  final bool padded;

  @override
  Widget build(BuildContext context) {
    final pad = AppSpacings.scale(
      DashboardPageMetrics.padFor(locator<ScreenService>().sizeClass),
    );

    return Scaffold(
      backgroundColor: Theme.of(context).neutrals.surfacePage,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (page.showTopBar)
              PageHeader(
                title: page.title,
                icon: page.icon ?? icon,
                trailing: page.dataSources.isEmpty
                    ? null
                    : _HeaderValues(page.dataSources),
              ),
            Expanded(
              child: padded
                  ? Padding(
                      // The header brings its own space above.
                      padding: EdgeInsets.fromLTRB(
                        pad,
                        page.showTopBar ? 0 : pad,
                        pad,
                        pad,
                      ),
                      child: body,
                    )
                  : body,
            ),
          ],
        ),
      ),
    );
  }
}

/// The page's data sources as pills. Those that do not fit are left out
/// whole, from the last one.
class _HeaderValues extends StatelessWidget {
  const _HeaderValues(this.dataSources);

  final List<DataSourceView> dataSources;

  @override
  Widget build(BuildContext context) => DataSourceChips(
    child: ConstrainedBox(
      constraints: BoxConstraints(
        maxWidth:
            MediaQuery.sizeOf(context).width * DashboardPageMetrics.chipsShare,
        maxHeight: AppSpacings.scale(DataSourceValue.chipHeight),
      ),
      child: Wrap(
        clipBehavior: Clip.hardEdge,
        spacing: AppSpacings.pSm,
        children: [
          for (final source in dataSources) buildDataSourceWidget(source),
        ],
      ),
    ),
  );
}

/// A dashboard page that has nothing to show: removed, or not filled yet.
class DashboardPageState extends StatelessWidget {
  const DashboardPageState({
    super.key,
    required this.state,
    required this.title,
    required this.message,
    this.icon,
  });

  /// The page was removed while it was open.
  factory DashboardPageState.missing(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    return DashboardPageState(
      state: AppScreenState.error,
      title: localizations.dashboard_missing_title,
      message: localizations.dashboard_missing_message,
    );
  }

  final AppScreenState state;
  final String title;
  final String message;
  final IconData? icon;

  @override
  Widget build(BuildContext context) => BaseCard(
    width: double.infinity,
    child: Center(
      child: SingleChildScrollView(
        child: StateTemplate(
          state: state,
          title: title,
          message: message,
          icon: icon,
        ),
      ),
    ),
  );
}
