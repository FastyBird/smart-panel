import 'package:fastybird_smart_panel/api/scenes_module/scenes_module_client.dart';
import 'package:fastybird_smart_panel/core/services/command_dispatch.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/scenes/models/scenes/scene.dart';
import 'package:fastybird_smart_panel/modules/scenes/repositories/actions.dart';
import 'package:fastybird_smart_panel/modules/scenes/repositories/scenes.dart';
import 'package:flutter_test/flutter_test.dart';

class _SceneApi extends Fake implements ScenesModuleClient {}

class _Dispatch extends Fake implements CommandDispatchService {}

void main() {
  test(
    'overlapping scene executions keep the latest trigger across batches',
    () {
      final api = _SceneApi();
      final actions = ActionsRepository(apiClient: api);
      addTearDown(actions.dispose);
      final repository = ScenesRepository(
        apiClient: api,
        actionsRepository: actions,
        commandDispatch: _Dispatch(),
      );
      addTearDown(repository.dispose);
      const id = '10000000-0000-4000-8000-000000000001';
      SceneModel scene(int second) => SceneModel.fromJson({
        'id': id,
        'name': 'Scene',
        'category': 'generic',
        'last_triggered_at': DateTime.utc(
          2026,
          12,
          31,
          0,
          0,
          second,
        ).toIso8601String(),
      });

      final snapshot = scene(1);
      final started = scene(3);
      final completed = scene(2);
      final handover = SnapshotBatch();
      repository.stageSnapshot(handover, {id: snapshot});
      repository.stageTrigger(handover, started);
      repository.stageTrigger(handover, completed);
      expect(repository.getScene(id), isNull);
      handover.commit();
      expect(repository.getScene(id)?.lastTriggeredAt, started.lastTriggeredAt);

      final live = SnapshotBatch();
      repository.stageTrigger(live, completed);
      live.commit();
      expect(repository.getScene(id)?.lastTriggeredAt, started.lastTriggeredAt);

      final removal = SnapshotBatch();
      repository.stageSnapshot(removal, {});
      repository.stageTrigger(removal, scene(4));
      removal.commit();
      expect(repository.getScene(id), isNull);
    },
  );
}
