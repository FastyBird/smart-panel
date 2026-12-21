import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/fixed_grid_size_grid.dart';
import 'package:fastybird_smart_panel/core/widgets/fixed_tile_size_grid.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/dashboard/export.dart';
import 'package:fastybird_smart_panel/modules/dashboard/mappers/tile.dart';
import 'package:fastybird_smart_panel/modules/dashboard/presentation/widgets/page_frame.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/plugins/pages-tiles/views/view.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

/// A dashboard page of tiles on one grid (design canvas, "Tiles page").
class TilesPage extends StatelessWidget {
  final TilesPageView page;

  const TilesPage({super.key, required this.page});

  @override
  Widget build(BuildContext context) => Consumer<DashboardService>(
    builder: (context, dashboardService, _) {
      final freshPage = dashboardService.getPage(page.id);

      if (freshPage is! TilesPageView) {
        return DashboardPageFrame(
          page: page,
          icon: MdiIcons.viewDashboardVariant,
          body: DashboardPageState.missing(context),
        );
      }

      return DashboardPageFrame(
        page: freshPage,
        icon: MdiIcons.viewDashboardVariant,
        body: freshPage.tiles.isEmpty ? _empty(context) : _grid(freshPage),
      );
    },
  );

  Widget _empty(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    return DashboardPageState(
      state: AppScreenState.notConfigured,
      icon: MdiIcons.viewDashboardVariant,
      title: localizations.dashboard_empty_title,
      message: localizations.dashboard_empty_message,
    );
  }

  Widget _grid(TilesPageView page) {
    final gap = AppSpacings.scale(
      DashboardPageMetrics.gapFor(locator<ScreenService>().sizeClass),
    );
    final tileSize = page.tileSize;

    return tileSize != null
        ? FixedTileSizeGrid(
            unitSize: tileSize,
            spacing: gap,
            children: [
              for (final tile in page.tiles)
                FixedTileSizeGridItem(
                  mainAxisIndex: tile.row,
                  crossAxisIndex: tile.col,
                  mainAxisCellCount: tile.rowSpan,
                  crossAxisCellCount: tile.colSpan,
                  child: buildTileWidget(tile),
                ),
            ],
          )
        : FixedGridSizeGrid(
            mainAxisSize: page.rows,
            crossAxisSize: page.cols,
            spacing: gap,
            children: [
              for (final tile in page.tiles)
                FixedGridSizeGridItem(
                  mainAxisIndex: tile.row,
                  crossAxisIndex: tile.col,
                  mainAxisCellCount: tile.rowSpan,
                  crossAxisCellCount: tile.colSpan,
                  child: buildTileWidget(tile),
                ),
            ],
          );
  }
}
