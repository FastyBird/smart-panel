import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot_source.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot_tile.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/dashboard/mappers/data_source.dart';
import 'package:fastybird_smart_panel/modules/dashboard/mappers/page.dart';
import 'package:fastybird_smart_panel/modules/dashboard/mappers/tile.dart';
import 'package:fastybird_smart_panel/modules/dashboard/models/cards/card.dart';
import 'package:fastybird_smart_panel/modules/dashboard/models/data_sources/data_source.dart';
import 'package:fastybird_smart_panel/modules/dashboard/models/pages/page.dart';
import 'package:fastybird_smart_panel/modules/dashboard/models/tiles/tile.dart';
import 'package:fastybird_smart_panel/modules/dashboard/repositories/cards.dart';
import 'package:fastybird_smart_panel/modules/dashboard/repositories/data_sources.dart';
import 'package:fastybird_smart_panel/modules/dashboard/repositories/pages.dart';
import 'package:fastybird_smart_panel/modules/dashboard/repositories/tiles.dart';
import 'package:fastybird_smart_panel/modules/dashboard/service.dart';

void stageDashboard(SnapshotBatch batch, DisplaysModuleDataSnapshot snapshot) {
  final pages = <String, PageModel>{};
  final cards = <String, CardModel>{};
  final tiles = <String, TileModel>{};
  final sources = <String, DataSourceModel>{};
  final deviceIds = snapshot.devices.map((d) => d.id).toSet();
  final sceneIds = snapshot.scenes.map((s) => s.id).toSet();
  final paths = {
    for (final device in snapshot.devices)
      for (final channel in device.channels)
        for (final property in channel.properties)
          (device.id, channel.id, property.id),
  };

  void readSources(
    String type,
    String id,
    List<DisplaysModuleDataSnapshotSource> rows,
  ) {
    for (final source in rows) {
      if (source.device != null ||
          source.channel != null ||
          source.property != null) {
        requireSnapshot(
          paths.contains((source.device, source.channel, source.property)),
          'data source path',
        );
      }
      addUnique(
        sources,
        source.id,
        buildDataSourceModel(source.type, {
          ...source.toJson(),
          'parent': {'type': type, 'id': id},
        }),
      );
    }
  }

  void readTiles(
    String type,
    String id,
    List<DisplaysModuleDataSnapshotTile> rows,
  ) {
    for (final tile in rows) {
      requireSnapshot(
        !tile.hidden &&
            (tile.device == null || deviceIds.contains(tile.device)) &&
            (tile.scene == null || sceneIds.contains(tile.scene)),
        'tile',
      );
      addUnique(
        tiles,
        tile.id,
        buildTileModel(tile.type, {
          ...tile.toJson(),
          'parent': {'type': type, 'id': id},
        }),
      );
      readSources('tile', tile.id, tile.dataSource);
    }
  }

  for (final page in snapshot.pages) {
    requireSnapshot(
      page.device == null || deviceIds.contains(page.device),
      'page',
    );
    addUnique(pages, page.id, buildPageModel(page.type, page.toJson()));
    readSources('page', page.id, page.dataSource);
    readTiles('page', page.id, page.tiles);
    for (final card in page.cards) {
      addUnique(
        cards,
        card.id,
        CardModel.fromJson({...card.toJson(), 'page': page.id}),
      );
      readSources('card', card.id, card.dataSource);
      readTiles('card', card.id, card.tiles);
    }
  }
  requireSnapshot(snapshot.home != null || pages.isEmpty, 'navigation');
  final home = snapshot.home?.pageId;
  requireSnapshot(home == null || pages.containsKey(home), 'home page');
  locator<PagesRepository>().stageSnapshot(batch, pages);
  locator<CardsRepository>().stageSnapshot(batch, cards);
  locator<TilesRepository>().stageSnapshot(batch, tiles);
  locator<DataSourcesRepository>().stageSnapshot(batch, sources);
  locator<DashboardService>().stageSnapshotViews(batch);
}
