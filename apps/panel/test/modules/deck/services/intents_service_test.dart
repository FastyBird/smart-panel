import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/deck/services/intents_service.dart';
import 'package:fastybird_smart_panel/modules/scenes/export.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class _Scenes extends Mock implements ScenesService {}

void main() {
  test('tells a scene without an answer from a failed one', () async {
    final localizations = AppLocalizationsEn();
    final scenes = _Scenes();
    final service = IntentsService(
      eventBus: EventBus(),
      scenesService: scenes,
    );
    addTearDown(service.dispose);

    when(
      () => scenes.triggerScene('scene'),
    ).thenAnswer((_) async => TriggerSceneResult.unconfirmed());
    final unconfirmed = await service.activateScene(
      'scene',
      localizations: localizations,
    );
    expect(unconfirmed.isUnconfirmed, isTrue);
    expect(unconfirmed.isFailure, isFalse);
    expect(unconfirmed.message, localizations.space_scene_unconfirmed);

    when(
      () => scenes.triggerScene('scene'),
    ).thenAnswer((_) async => TriggerSceneResult.error('no'));
    final failed = await service.activateScene(
      'scene',
      localizations: localizations,
    );
    expect(failed.isFailure, isTrue);
    expect(failed.message, 'no');
  });
}
