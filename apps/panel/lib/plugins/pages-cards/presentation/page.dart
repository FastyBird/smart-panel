import 'dart:math' as math;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/button_tile.dart';
import 'package:fastybird_smart_panel/core/widgets/fixed_grid_size_grid.dart';
import 'package:fastybird_smart_panel/core/widgets/section_heading.dart';
import 'package:fastybird_smart_panel/core/widgets/vertical_scroll_with_gradient.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/dashboard/mappers/tile.dart';
import 'package:fastybird_smart_panel/modules/dashboard/presentation/widgets/page_frame.dart';
import 'package:fastybird_smart_panel/modules/dashboard/service.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/cards/view.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/plugins/pages-cards/views/view.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

/// A dashboard page of titled cards with tiles, one under another (design
/// canvas, "Cards page").
class CardsPage extends StatelessWidget {
  final CardsPageView page;

  const CardsPage({super.key, required this.page});

  @override
  Widget build(BuildContext context) => Consumer<DashboardService>(
    builder: (context, dashboardService, _) {
      final freshPage = dashboardService.getPage(page.id);

      if (freshPage is! CardsPageView) {
        return DashboardPageFrame(
          page: page,
          icon: MdiIcons.cardText,
          body: DashboardPageState.missing(context),
        );
      }

      if (freshPage.cards.isEmpty) {
        final localizations = AppLocalizations.of(context)!;

        return DashboardPageFrame(
          page: freshPage,
          icon: MdiIcons.cardText,
          body: DashboardPageState(
            state: AppScreenState.notConfigured,
            icon: MdiIcons.cardText,
            title: localizations.dashboard_cards_empty_title,
            message: localizations.dashboard_cards_empty_message,
          ),
        );
      }

      final sizeClass = locator<ScreenService>().sizeClass;
      final pad = AppSpacings.scale(DashboardPageMetrics.padFor(sizeClass));

      return DashboardPageFrame(
        page: freshPage,
        icon: MdiIcons.cardText,
        padded: false,
        body: VerticalScrollWithGradient(
          padding: EdgeInsets.fromLTRB(
            pad,
            freshPage.showTopBar ? 0 : pad,
            pad,
            pad,
          ),
          separatorHeight: AppSpacings.scale(
            DashboardPageMetrics.gapFor(sizeClass),
          ),
          itemCount: freshPage.cards.length,
          itemBuilder: (context, index) =>
              _DashboardCard(card: freshPage.cards[index]),
        ),
      );
    },
  );
}

class _DashboardCard extends StatelessWidget {
  const _DashboardCard({required this.card});

  final CardView card;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final sizeClass = locator<ScreenService>().sizeClass;
    final pad = AppSpacings.scale(DashboardPageMetrics.padFor(sizeClass));
    final gap = AppSpacings.scale(DashboardPageMetrics.gapFor(sizeClass));
    final rowHeight = AppSpacings.scale(
      DashboardPageMetrics.cardRowFor(sizeClass),
    );
    // Without its own row count a card is as high as its tiles need.
    final rows =
        card.rows ??
        card.tiles.fold<int>(
          0,
          (rows, tile) => math.max(rows, tile.row + tile.rowSpan - 1),
        );

    return Container(
      padding: EdgeInsets.all(pad),
      decoration: BoxDecoration(
        color: neutrals.surfaceCard,
        borderRadius: BorderRadius.circular(AppBorderRadius.medium),
        border: Border.all(
          color: neutrals.borderLight,
          width: AppSpacings.scale(1),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpacings.pSm,
        children: [
          if (card.title.isNotEmpty)
            SectionTitle(
              title: card.title,
              icon: card.icon ?? MdiIcons.cardText,
            ),
          if (rows > 0)
            SizedBox(
              height: rows * rowHeight + (rows - 1) * gap,
              child: TilesInCard(
                child: FixedGridSizeGrid(
                  mainAxisSize: rows,
                  crossAxisSize: card.cols,
                  spacing: gap,
                  children: [
                    for (final tile in card.tiles)
                      FixedGridSizeGridItem(
                        mainAxisIndex: tile.row,
                        crossAxisIndex: tile.col,
                        mainAxisCellCount: tile.rowSpan,
                        crossAxisCellCount: tile.colSpan,
                        child: buildTileWidget(tile),
                      ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
