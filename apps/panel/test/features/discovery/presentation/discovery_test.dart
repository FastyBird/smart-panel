import 'dart:async';
import 'dart:ui' show Tristate;

import 'package:fastybird_smart_panel/api/models/spaces_module_data_space_type.dart';
import 'package:fastybird_smart_panel/app/app.dart';
import 'package:fastybird_smart_panel/app/app/error.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/models/discovered_backend.dart';
import 'package:fastybird_smart_panel/core/services/mdns_discovery.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/discovery.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/room_selection.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/spaces/models/spaces/space.dart';
import 'package:fastybird_smart_panel/modules/spaces/repositories/spaces.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'startup_test_utils.dart';

/// An mDNS search that answers with [result], or never when it is null.
class _Mdns implements MdnsDiscoveryService {
  _Mdns(this.result);

  final Future<List<DiscoveredBackend>> Function()? result;

  @override
  Future<List<DiscoveredBackend>> discover({
    void Function(DiscoveredBackend)? onBackendFound,
    Duration? timeoutDuration,
  }) => result?.call() ?? Completer<List<DiscoveredBackend>>().future;

  @override
  Future<void> stop() async {}

  @override
  void dispose() {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Spaces extends ChangeNotifier implements SpacesRepository {
  _Spaces(this.rooms);

  @override
  List<SpaceModel> rooms;

  int fetches = 0;

  /// What the next fetches answer.
  bool loads = true;

  @override
  Future<bool> fetchAll() async {
    fetches++;

    return loads;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Display implements DisplayRepository {
  _Display(this.answer);

  final Future<bool> Function() answer;

  final List<String?> saved = [];

  @override
  Future<bool> setDisplaySpace(String? spaceId) {
    saved.add(spaceId);

    return answer();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const _home = DiscoveredBackend(
  name: 'Home gateway',
  host: '192.168.1.20',
  port: 3000,
);
const _cottage = DiscoveredBackend(
  name: 'Cottage',
  host: '192.168.1.41',
  port: 3000,
);

SpaceModel _room(int index, String name) => SpaceModel(
  id: '00000000-0000-4000-8000-00000000000$index',
  type: SpacesModuleDataSpaceType.room,
  name: name,
  displayOrder: index,
  suggestionsEnabled: false,
);

Widget _discovery(
  Future<List<DiscoveredBackend>> Function()? result, {
  void Function(DiscoveredBackend)? onSelected,
  AppErrorInfo? errorInfo,
}) => DiscoveryScreen(
  onBackendSelected: onSelected ?? (_) {},
  onManualUrlEntered: (_) {},
  errorInfo: errorInfo,
  isRetry: errorInfo != null,
  discoveryService: _Mdns(result),
);

/// Whether the startup button labelled [label] reacts to a tap.
bool _enabled(WidgetTester tester, String label) =>
    tester
        .getSemantics(find.bySemanticsLabel(label))
        .flagsCollection
        .isEnabled ==
    Tristate.isTrue;

void main() {
  tearDown(() async => locator.reset());

  group('DiscoveryScreen', () {
    testWidgets('shows the search while it runs', (tester) async {
      await pumpStartup(tester, _discovery(null));

      expect(find.text('Looking for your gateway'), findsOneWidget);
      expect(find.text('0 found so far'), findsOneWidget);
      expect(find.text('Cancel'), findsOneWidget);
    });

    testWidgets('connects to the chosen gateway only', (tester) async {
      final semantics = tester.ensureSemantics();
      DiscoveredBackend? chosen;
      await pumpStartup(
        tester,
        _discovery(
          () => Future.value([_home, _cottage]),
          onSelected: (backend) => chosen = backend,
        ),
        canvas: const Size(960, 540),
      );

      expect(find.text('Choose your gateway'), findsOneWidget);
      expect(_enabled(tester, 'Connect'), isFalse);

      await tester.tap(find.text('Cottage'));
      await tester.pump();
      expect(_enabled(tester, 'Connect'), isTrue);

      await tester.tap(find.text('Connect'));
      await tester.pump();

      expect(chosen, _cottage);
      expect(find.text('Connecting'), findsOneWidget);
      expect(find.text('Cottage · 192.168.1.41:3000'), findsOneWidget);
      semantics.dispose();
    });

    testWidgets('says when nothing was found', (tester) async {
      await pumpStartup(tester, _discovery(() => Future.value([])));

      expect(find.text('No gateway found'), findsOneWidget);
      expect(find.text('Enter address'), findsOneWidget);
      expect(find.text('Try again'), findsOneWidget);
    });

    testWidgets('says when the search failed', (tester) async {
      await pumpStartup(
        tester,
        _discovery(() => Future.error(StateError('no network'))),
      );

      expect(find.text('The search did not finish'), findsOneWidget);
    });

    testWidgets('fits the address field over the keyboard at 208 wide', (
      tester,
    ) async {
      await pumpStartup(
        tester,
        _discovery(() => Future.value([])),
        canvas: const Size(208, 348),
      );
      tester.view.viewInsets = const FakeViewPadding(bottom: 320);
      addTearDown(tester.view.resetViewInsets);

      await tester.tap(find.text('Enter address'));
      await tester.pump();

      expect(tester.takeException(), isNull);
      expect(find.byType(TextField), findsOneWidget);
      expect(find.text('Connect'), findsOneWidget);
    });

    testWidgets('fits the address field over the keyboard at 240 wide', (
      tester,
    ) async {
      await pumpStartup(
        tester,
        _discovery(() => Future.value([])),
        canvas: const Size(240, 400),
      );
      tester.view.viewInsets = const FakeViewPadding(bottom: 340);
      addTearDown(tester.view.resetViewInsets);

      await tester.tap(find.text('Enter address'));
      await tester.pump();

      expect(tester.takeException(), isNull);
      expect(find.byType(TextField), findsOneWidget);
    });

    for (final (name, canvas, inset) in [
      ('240 wide', const Size(240, 400), 340.0),
      ('L', const Size(960, 540), 600.0),
    ]) {
      testWidgets(
        'fits the address field and a retry banner over the keyboard at $name',
        (tester) async {
          await pumpStartup(
            tester,
            _discovery(
              () => Future.value([]),
              errorInfo: const AppErrorConnectionFailedBackend(
                'Home gateway with a long name',
                '192.168.1.20:3000',
              ),
            ),
            canvas: canvas,
          );
          tester.view.viewInsets = FakeViewPadding(bottom: inset);
          addTearDown(tester.view.resetViewInsets);

          await tester.tap(find.text('Enter address'));
          await tester.pump();

          expect(tester.takeException(), isNull);
          expect(find.byType(TextField), findsOneWidget);
          expect(find.textContaining('Could not connect'), findsOneWidget);
        },
      );
    }

    testWidgets(
      'keeps the address field focused when the keyboard changes the layout',
      (tester) async {
        await pumpStartup(
          tester,
          _discovery(() => Future.value([])),
          canvas: const Size(640, 400),
        );

        await tester.tap(find.text('Enter address'));
        await tester.pump();
        await tester.showKeyboard(find.byType(TextField));
        final field = tester.state<EditableTextState>(
          find.byType(EditableText),
        );

        tester.view.viewInsets = const FakeViewPadding(bottom: 400);
        addTearDown(tester.view.resetViewInsets);
        await tester.pump();

        expect(tester.takeException(), isNull);
        expect(
          tester.state<EditableTextState>(find.byType(EditableText)),
          same(field),
        );
        expect(field.widget.focusNode.hasFocus, isTrue);
      },
    );

    testWidgets('opens the address field', (tester) async {
      await pumpStartup(tester, _discovery(() => Future.value([])));

      await tester.tap(find.text('Enter address'));
      await tester.pump();

      expect(find.text('Enter the gateway address'), findsOneWidget);
      expect(find.byType(TextField), findsOneWidget);
      expect(find.text('Back'), findsOneWidget);
    });

    testWidgets('names the gateway that did not connect in a banner', (
      tester,
    ) async {
      await pumpStartup(
        tester,
        _discovery(
          () => Future.value([_home]),
          errorInfo: const AppErrorConnectionFailedBackend(
            'Home gateway',
            '192.168.1.20:3000',
          ),
        ),
      );

      expect(
        find.text('Could not connect to Home gateway at 192.168.1.20:3000'),
        findsOneWidget,
      );
      expect(find.text('Choose your gateway'), findsOneWidget);
    });
  });

  group('RoomSelectionScreen', () {
    void register(_Spaces spaces, _Display display) {
      locator
        ..registerSingleton<SpacesRepository>(spaces)
        ..registerSingleton<DisplayRepository>(display);
    }

    testWidgets('saves the chosen room', (tester) async {
      final display = _Display(() => Future.value(true));
      register(
        _Spaces([_room(1, 'Living room'), _room(2, 'Kitchen')]),
        display,
      );
      String? saved;
      await pumpStartup(
        tester,
        RoomSelectionScreen(onRoomSelected: (id) => saved = id),
      );

      await tester.tap(find.text('Kitchen'));
      await tester.pump();
      await tester.tap(find.text('Confirm'));
      await tester.pump();

      expect(display.saved, [_room(2, 'Kitchen').id]);
      expect(saved, _room(2, 'Kitchen').id);
    });

    testWidgets('shows Saving while the room is saved', (tester) async {
      final answer = Completer<bool>();
      register(
        _Spaces([_room(1, 'Living room')]),
        _Display(() => answer.future),
      );
      await pumpStartup(tester, RoomSelectionScreen(onRoomSelected: (_) {}));

      await tester.tap(find.text('Confirm'));
      await tester.pump();

      expect(find.text('Saving'), findsOneWidget);
      expect(find.text('Confirm'), findsNothing);

      answer.complete(true);
      await tester.pump();
    });

    testWidgets('says in a banner that the room was not saved', (tester) async {
      register(
        _Spaces([_room(1, 'Living room')]),
        _Display(() => Future.value(false)),
      );
      await pumpStartup(tester, RoomSelectionScreen(onRoomSelected: (_) {}));

      await tester.tap(find.text('Confirm'));
      await tester.pump();

      expect(find.text('The room was not saved. Try again.'), findsOneWidget);
      expect(find.text('Confirm'), findsOneWidget);
    });

    testWidgets('clears the banner when the save is tried again', (
      tester,
    ) async {
      var answers = [false, true];
      register(
        _Spaces([_room(1, 'Living room')]),
        _Display(() async => answers.removeAt(0)),
      );
      await pumpStartup(tester, RoomSelectionScreen(onRoomSelected: (_) {}));

      await tester.tap(find.text('Confirm'));
      await tester.pump();
      await tester.tap(find.text('Confirm'));
      await tester.pump();

      expect(find.text('The room was not saved. Try again.'), findsNothing);
      answers = [];
    });

    testWidgets('finishes a save even when the rooms changed meanwhile', (
      tester,
    ) async {
      final answer = Completer<bool>();
      final spaces = _Spaces([_room(1, 'Living room'), _room(2, 'Kitchen')]);
      register(spaces, _Display(() => answer.future));
      String? saved;
      await pumpStartup(
        tester,
        RoomSelectionScreen(onRoomSelected: (id) => saved = id),
      );

      await tester.tap(find.text('Kitchen'));
      await tester.pump();
      await tester.tap(find.text('Confirm'));
      await tester.pump();
      spaces
        ..rooms = [_room(1, 'Living room')]
        ..notifyListeners();
      answer.complete(true);
      await tester.pump();

      expect(saved, _room(2, 'Kitchen').id);
      expect(find.text('The room was not saved. Try again.'), findsNothing);
    });

    testWidgets('says the save failed when the last room went away meanwhile', (
      tester,
    ) async {
      final answer = Completer<bool>();
      final spaces = _Spaces([_room(1, 'Living room')]);
      register(spaces, _Display(() => answer.future));
      await pumpStartup(tester, RoomSelectionScreen(onRoomSelected: (_) {}));

      await tester.tap(find.text('Confirm'));
      await tester.pump();
      spaces
        ..rooms = []
        ..notifyListeners();
      answer.complete(false);
      await tester.pump();

      expect(find.text('No rooms yet'), findsOneWidget);
      expect(find.text('The room was not saved. Try again.'), findsOneWidget);
      expect(find.text('Check again'), findsOneWidget);
    });

    testWidgets('shows a room that replaced another one', (tester) async {
      final spaces = _Spaces([_room(1, 'Living room'), _room(2, 'Kitchen')]);
      register(spaces, _Display(() => Future.value(true)));
      await pumpStartup(tester, RoomSelectionScreen(onRoomSelected: (_) {}));

      spaces
        ..rooms = [_room(1, 'Living room'), _room(3, 'Office')]
        ..notifyListeners();
      await tester.pump();

      expect(find.text('Kitchen'), findsNothing);
      expect(find.text('Office'), findsOneWidget);
    });

    testWidgets('keeps the only room deselected across a refresh', (
      tester,
    ) async {
      final spaces = _Spaces([_room(1, 'Living room')]);
      final display = _Display(() => Future.value(true));
      register(spaces, display);
      await pumpStartup(tester, RoomSelectionScreen(onRoomSelected: (_) {}));

      await tester.tap(find.text('Living room'));
      await tester.pump();
      spaces
        ..rooms = [_room(1, 'Living room')]
        ..notifyListeners();
      await tester.pump();
      await tester.tap(find.text('Confirm'));
      await tester.pump();

      expect(display.saved, isEmpty);
    });

    testWidgets('fetches the rooms again when there are none', (tester) async {
      final spaces = _Spaces([]);
      register(spaces, _Display(() => Future.value(true)));
      await pumpStartup(tester, RoomSelectionScreen(onRoomSelected: (_) {}));

      expect(find.text('No rooms yet'), findsOneWidget);

      await tester.tap(find.text('Check again'));
      await tester.pump();

      expect(spaces.fetches, 1);
      expect(find.text('The rooms did not load. Try again.'), findsNothing);
    });

    testWidgets('says when Check again did not load the rooms', (tester) async {
      final spaces = _Spaces([])..loads = false;
      register(spaces, _Display(() => Future.value(true)));
      await pumpStartup(tester, RoomSelectionScreen(onRoomSelected: (_) {}));

      await tester.tap(find.text('Check again'));
      await tester.pump();

      expect(find.text('The rooms did not load. Try again.'), findsOneWidget);
      expect(find.text('Check again'), findsOneWidget);

      spaces.loads = true;
      await tester.tap(find.text('Check again'));
      await tester.pump();

      expect(find.text('The rooms did not load. Try again.'), findsNothing);
    });
  });

  group('AppError', () {
    Future<void> pumpError(
      WidgetTester tester,
      String message,
      VoidCallback onRestart,
    ) async {
      if (!locator.isRegistered<VisualDensityService>()) {
        locator.registerSingleton(VisualDensityService(pixelRatio: 2));
      }
      locator.registerSingleton(
        ScreenService(screenWidth: 1280, screenHeight: 800, pixelRatio: 2),
      );
      tester.view.physicalSize = const Size(1280, 800);
      tester.view.devicePixelRatio = 2;
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        AppError(onRestart: onRestart, errorInfo: AppErrorException(message)),
      );
      await tester.pump();
    }

    testWidgets('shows the error and restarts', (tester) async {
      var restarts = 0;
      await pumpError(
        tester,
        'SocketException: Connection refused',
        () => restarts++,
      );

      expect(find.text('The panel could not start'), findsOneWidget);
      expect(find.text('SocketException: Connection refused'), findsOneWidget);

      await tester.tap(find.text('Restart'));
      expect(restarts, 1);
    });

    testWidgets('asks for Permit join when the gateway refused the panel', (
      tester,
    ) async {
      await pumpError(
        tester,
        'Registration refused: permit join is not active',
        () {},
      );

      expect(
        find.text(
          'Ask the administrator to turn on "Permit join" in the admin app, then restart the panel.',
        ),
        findsOneWidget,
      );
    });
  });
}
