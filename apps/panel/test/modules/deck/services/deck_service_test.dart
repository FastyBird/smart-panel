import 'package:fastybird_smart_panel/api/models/spaces_module_data_space_type.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/modules/dashboard/service.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/pages/view.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/services/deck_service.dart';
import 'package:fastybird_smart_panel/modules/deck/services/intents_service.dart';
import 'package:fastybird_smart_panel/modules/deck/services/system_views_builder.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/spaces/models/spaces/space.dart';
import 'package:fastybird_smart_panel/modules/spaces/views/spaces/view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/spaces_service.dart';
import 'package:fastybird_smart_panel/plugins/spaces-signage-info-panel/services/space_view_builder.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

const _spaceId = 'b0000000-0000-4000-8000-000000000004';

class _Dashboard extends ChangeNotifier implements DashboardService {
  @override
  Map<String, DashboardPageView> get pages => const {};

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Intents extends Mock implements IntentsService {}

/// The spaces cache: the assigned space is not known at first.
class _Spaces extends ChangeNotifier implements SpacesService {
  SpaceView? space;

  @override
  SpaceView? getSpace(String id) => id == space?.id ? space : null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

DisplayModel _display() => DisplayModel(
  id: 'display',
  macAddress: '00:11:22:33:44:55',
  version: '1.0.0',
  screenWidth: 800,
  screenHeight: 480,
  pixelRatio: 1.0,
  unitSize: 80.0,
  rows: 3,
  cols: 5,
  darkMode: false,
  brightness: 100,
  screenLockDuration: 30,
  screenSaver: true,
  audioOutputSupported: false,
  audioInputSupported: false,
  speaker: false,
  speakerVolume: 50,
  microphone: false,
  microphoneVolume: 50,
  spaceId: _spaceId,
  createdAt: DateTime.now(),
);

void main() {
  late _Spaces spaces;

  setUp(() async {
    await locator.reset();
    spaces = _Spaces();
    locator.registerSingleton<SpacesService>(spaces);
    spaceViewBuilders[SpacesModuleDataSpaceType.signageInfoPanel] =
        SignageInfoPanelSpaceViewBuilder();
  });

  tearDown(() async {
    spaceViewBuilders.clear();
    await locator.reset();
  });

  test('builds the signage board once the space turns out to be one', () {
    final service = DeckService(
      dashboardService: _Dashboard(),
      intentsService: _Intents(),
    )..initialize(_display());
    addTearDown(service.dispose);

    // Built before the space was known: the deck has its Security view.
    expect(service.isSignage, isFalse);
    expect(service.items.whereType<SecurityViewItem>(), isNotEmpty);

    var notified = 0;
    service.addListener(() => notified++);

    spaces
      ..space = SpaceView(
        model: SpaceModel(
          id: _spaceId,
          type: SpacesModuleDataSpaceType.signageInfoPanel,
          name: 'Lobby',
          displayOrder: 0,
          suggestionsEnabled: false,
          parentId: null,
        ),
      )
      ..notifyListeners();

    // The role and its deck change together.
    expect(service.isSignage, isTrue);
    expect(service.items, hasLength(1));
    expect(service.items.single, isA<SystemViewItem>());
    expect(notified, greaterThan(0));
  });
}
