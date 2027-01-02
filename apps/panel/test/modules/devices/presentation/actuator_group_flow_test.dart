import 'dart:async';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/composite_command.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/services/actuator_group_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/covers_state/covers_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/intent_result/intent_result.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/grouped_covers_room_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/devices/services/composite_command_service.dart';
import 'package:mocktail/mocktail.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../../helpers/screen_service.dart';
import 'device_details/actuator_group_fixtures.dart';

class BatchDevicesRepo extends Mock implements DevicesRepository {}

class BatchDeviceControls extends Mock implements DeviceControlsRepository {}

class BatchChannels extends Mock implements ChannelsRepository {}

class BatchProperties extends Mock implements ChannelPropertiesRepository {}

class BatchChannelControls extends Mock implements ChannelControlsRepository {}

class BatchValidation extends Mock implements DeviceValidationRepository {}

class BatchComposite extends Mock implements CompositeCommandService {}

class GroupSocket extends SocketService {
  bool online = true;
  void Function(bool)? connection;
  void Function(String, Map<String, dynamic>)? handler;
  @override
  bool get isConnected => online;
  @override
  void addConnectionListener(void Function(bool) listener) =>
      connection = listener;
  @override
  void removeConnectionListener(void Function(bool) listener) =>
      connection = null;
  @override
  void registerEventHandler(
    String event,
    void Function(String, Map<String, dynamic>) listener,
  ) => handler = listener;
  @override
  void unregisterEventHandler(
    String event,
    void Function(String, Map<String, dynamic>) listener,
  ) => handler = null;
  void connect(bool value) {
    online = value;
    connection?.call(value);
  }
}

ActuatorGroupConfiguration config({int revision = 1}) =>
    coverGroup.copyWith(revision: revision).configuration;

Widget localized(Widget child) => MaterialApp(
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  supportedLocales: AppLocalizations.supportedLocales,
  home: child,
);

/// Whether the grouped covers' [operation] button can be tapped.
bool coverButtonEnabled(WidgetTester tester, String operation) =>
    tester
        .widget<InkWell>(
          find.descendant(
            of: find.byKey(ValueKey('room-cover-$operation')),
            matching: find.byType(InkWell),
          ),
        )
        .onTap !=
    null;

void main() {
  setUpAll(registerTestScreenService);

  setUpAll(
    () => registerFallbackValue(const PropertyCommandContext(origin: 'test')),
  );
  test(
    'connection generation fences old HTTP and disposal; metadata drift requires explicit reload',
    () async {
      final socket = GroupSocket();
      final first = Completer<ActuatorGroupConfiguration>();
      var calls = 0;
      final state = ActuatorGroupState(
        channelId: 'group-channel',
        socket: socket,
        loader: () =>
            ++calls == 1 ? first.future : Future.value(config(revision: calls)),
      );
      final old = state.refresh();
      socket.connect(false);
      first.complete(config());
      await old;
      expect(state.configuration, isNull);
      expect(state.commandable, isFalse);
      socket.connect(true);
      await Future<void>.delayed(Duration.zero);
      expect(state.commandable, isTrue);
      await state.refresh();
      expect(state.needsReload, isTrue);
      expect(state.commandable, isFalse);
      await state.refresh(explicit: true);
      expect(state.commandable, isTrue);
      state.dispose();
      expect(socket.handler, isNull);
      expect(socket.connection, isNull);
    },
  );
  testWidgets(
    'a gateway slower than its own updates still gets its answers shown',
    (tester) async {
      final socket = GroupSocket();
      final reads = <Completer<ActuatorGroupConfiguration>>[];
      final state = ActuatorGroupState(
        channelId: 'group-channel',
        socket: socket,
        loader: () {
          reads.add(Completer());

          return reads.last.future;
        },
      );
      void changed() => socket.handler!(
        'DevicesVirtual.LightGroup.ReportedStateChanged',
        {'groupChannelId': 'group-channel'},
      );
      unawaited(state.refresh());
      changed();
      await tester.pump(const Duration(seconds: 1));
      expect(reads, hasLength(1));

      reads.single.complete(config());
      await tester.pump();
      expect(state.configuration, isNotNull);
      // The change is read once the answer before it is in.
      await tester.pump(const Duration(milliseconds: 200));
      expect(reads, hasLength(2));
      expect(state.commandable, isTrue);
      reads.last.complete(config());
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(reads, hasLength(2));
      state.dispose();
    },
  );
  test(
    'after a reconnect the group takes no commands before it is read again',
    () async {
      final socket = GroupSocket();
      final again = Completer<ActuatorGroupConfiguration>();
      var calls = 0;
      final state = ActuatorGroupState(
        channelId: 'group-channel',
        socket: socket,
        loader: () => ++calls == 1 ? Future.value(config()) : again.future,
      );
      await state.refresh();
      expect(state.commandable, isTrue);
      socket.connect(false);
      socket.connect(true);
      expect(state.commandable, isFalse);
      again.complete(config());
      await Future<void>.delayed(Duration.zero);
      expect(state.commandable, isTrue);
      state.dispose();
    },
  );
  for (final lost in [false, true]) {
    test(
      'a refresh asked for that ${lost ? 'lost its connection' : 'failed'} '
      'does not accept what a later read brings',
      () async {
        final socket = GroupSocket();
        final asked = Completer<ActuatorGroupConfiguration>();
        var calls = 0;
        final state = ActuatorGroupState(
          channelId: 'group-channel',
          socket: socket,
          loader: () => ++calls == 2
              ? asked.future
              : Future.value(config(revision: calls == 1 ? 1 : 2)),
        );
        await state.refresh();
        final refresh = state.refresh(explicit: true);
        if (lost) {
          socket.connect(false);
          asked.complete(config());
        } else {
          asked.completeError(StateError('gone'));
        }
        await refresh;
        expect(state.commandable, isFalse);

        if (lost) {
          socket.connect(true);
          await Future<void>.delayed(Duration.zero);
        } else {
          await state.refresh();
        }
        expect(state.configuration!.revision, 2);
        expect(state.needsReload, isTrue);
        expect(state.commandable, isFalse);
        state.dispose();
      },
    );
  }
  test(
    'a refresh asked for counts when another read overtakes it',
    () async {
      final asked = Completer<ActuatorGroupConfiguration>();
      var calls = 0;
      final state = ActuatorGroupState(
        channelId: 'group-channel',
        loader: () => ++calls == 3
            ? asked.future
            : Future.value(config(revision: calls == 1 ? 1 : 2)),
      );
      await state.refresh();
      await state.refresh();
      expect(state.needsReload, isTrue);
      unawaited(state.refresh(explicit: true));
      await state.refresh();
      expect(state.needsReload, isFalse);
      asked.complete(config());
      await Future<void>.delayed(Duration.zero);
      expect(state.configuration!.revision, 2);
      state.dispose();
    },
  );
  test(
    'actual DevicesService rejects mixed/multiple groups before dispatch and preserves valid batches',
    () async {
      final raw = BatchProperties(), commands = BatchComposite();
      final devices = DevicesService(
        devicesRepository: BatchDevicesRepo(),
        devicesControlsRepository: BatchDeviceControls(),
        channelsRepository: BatchChannels(),
        channelPropertiesRepository: raw,
        channelControlsRepository: BatchChannelControls(),
        validationRepository: BatchValidation(),
        compositeCommands: commands,
      );
      devices.devices.addAll({
        for (final id in ['a', 'b', 'raw'])
          id: DeviceView(
            id: id,
            type: 'virtual',
            name: id,
            channels: [],
            isCompositeGroup: id != 'raw',
          ),
      });
      when(
        () => commands.send(
          deviceId: any(named: 'deviceId'),
          properties: any(named: 'properties'),
          context: any(named: 'context'),
        ),
      ).thenAnswer(
        (_) async => const CompositeCommandOutcome(
          id: 'parent',
          requestId: 'request',
          status: 'confirmed',
          children: [],
        ),
      );
      when(
        () => raw.setMultipleValues(
          properties: any(named: 'properties'),
          context: any(named: 'context'),
          requireAtomicBatch: any(named: 'requireAtomicBatch'),
        ),
      ).thenAnswer((_) async => true);
      PropertyCommandItem target(String id) => PropertyCommandItem(
        deviceId: id,
        channelId: 'channel',
        propertyId: 'command',
        value: true,
      );
      expect(
        await devices.setMultiplePropertyValues(
          properties: [target('a'), target('b')],
        ),
        isFalse,
      );
      expect(
        await devices.setMultiplePropertyValues(
          properties: [target('a'), target('raw')],
        ),
        isFalse,
      );
      verifyNever(
        () => commands.send(
          deviceId: any(named: 'deviceId'),
          properties: any(named: 'properties'),
          context: any(named: 'context'),
        ),
      );
      verifyNever(
        () => raw.setMultipleValues(
          properties: any(named: 'properties'),
          context: any(named: 'context'),
          requireAtomicBatch: any(named: 'requireAtomicBatch'),
        ),
      );
      expect(
        await devices.setMultiplePropertyValues(
          properties: [target('a'), target('a')],
        ),
        isTrue,
      );
      verify(
        () => commands.send(
          deviceId: 'a',
          properties: any(named: 'properties'),
          context: any(named: 'context'),
        ),
      ).called(1);
      expect(
        await devices.setMultiplePropertyValues(properties: [target('raw')]),
        isTrue,
      );
      devices.dispose();
    },
  );
  testWidgets(
    'resume waits for fresh room controls after a pending cover read',
    (tester) async {
      final state = CoversStateModel.fromJson({
        'has_covers': true,
        'group_operations': [
          {'operation': 'open', 'commandable': true, 'reasons': <String>[]},
        ],
      }, spaceId: 'room');
      final reads = <Completer<CoversStateModel?>>[];
      final view = localized(
        Scaffold(
          body: GroupedCoversRoomControls(
            state: state,
            reload: () {
              reads.add(Completer());
              return reads.last.future;
            },
            send: (_) async => null,
          ),
        ),
      );
      Future<void> show(bool enabled) =>
          tester.pumpWidget(TickerMode(enabled: enabled, child: view));

      await show(true);
      reads.single.complete(state);
      await tester.pumpAndSettle();
      expect(coverButtonEnabled(tester, 'open'), isTrue);
      await tester.pump(const Duration(seconds: 5));
      await show(false);
      await show(true);
      expect(reads, hasLength(2));
      reads.last.complete(state);
      await tester.pumpAndSettle();
      expect(reads, hasLength(3));
      expect(coverButtonEnabled(tester, 'open'), isFalse);
      // The next poll must not supersede a slow, fresh read.
      await tester.pump(const Duration(seconds: 5));
      reads.last.complete(state);
      await tester.pumpAndSettle();
      expect(reads, hasLength(3));
      expect(coverButtonEnabled(tester, 'open'), isTrue);

      await tester.pump(const Duration(seconds: 5));
      await show(false);
      await show(true);
      await show(false);
      reads.last.complete(state);
      await tester.pump(const Duration(seconds: 10));
      expect(reads, hasLength(4));
      await show(true);
      expect(reads, hasLength(5));
      expect(coverButtonEnabled(tester, 'open'), isFalse);
      await tester.pumpWidget(const SizedBox());
      reads.last.complete(state);
      await tester.pump();
    },
  );
  testWidgets(
    'queues a fresh post-command room read behind an in-flight periodic read',
    (tester) async {
      CoversStateModel state(bool enabled) => CoversStateModel.fromJson({
        'has_covers': true,
        'group_operations': [
          {
            'operation': 'open',
            'commandable': enabled,
            'reasons': enabled
                ? <String>[]
                : ['position_unavailable_uncalibrated'],
          },
        ],
      }, spaceId: 'room');
      final periodic = Completer<CoversStateModel?>(),
          after = Completer<CoversStateModel?>(),
          command = Completer<CoversIntentResult?>();
      var reads = 0;
      await tester.pumpWidget(
        localized(
          Scaffold(
            body: GroupedCoversRoomControls(
              state: state(true),
              reload: () {
                reads++;
                return reads == 1
                    ? Future.value(state(true))
                    : reads == 2
                    ? periodic.future
                    : after.future;
              },
              send: (_) => command.future,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('room-cover-open')));
      await tester.pump();
      await tester.pump(const Duration(seconds: 5));
      expect(reads, 2);
      command.complete(
        CoversIntentResult.fromJson({
          'success': true,
          'affected_devices': 1,
          'failed_devices': 0,
        }),
      );
      await tester.pump();
      expect(reads, 2);
      periodic.complete(state(true));
      await tester.pump();
      expect(reads, 3);
      after.complete(state(false));
      await tester.pumpAndSettle();
      expect(coverButtonEnabled(tester, 'open'), isFalse);
      // The command just sent keeps its confirmation; the refusal reason of
      // the now disabled Open sits in its details layer (spec §8).
      expect(find.textContaining('Command readiness unavailable'), findsNothing);
      await tester.tap(find.textContaining('Completed'));
      await tester.pumpAndSettle();
      expect(
        find.textContaining('position_unavailable_uncalibrated'),
        findsOneWidget,
      );
      await tester.pumpWidget(const SizedBox());
    },
  );
  testWidgets(
    'room cover controls retain unknown actual position, per-operation refusal and member outcomes',
    (tester) async {
      final state = CoversStateModel.fromJson({
        'has_covers': true,
        'average_position': null,
        'all_closed': false,
        'group_operations': [
          {'operation': 'open', 'commandable': true, 'reasons': <String>[]},
          {
            'operation': 'stop',
            'commandable': false,
            'reasons': ['b: tag_unavailable'],
          },
        ],
      }, spaceId: 'room');
      final pending = Completer<CoversIntentResult?>();
      var sends = 0;
      await tester.pumpWidget(
        localized(
          Scaffold(
            body: GroupedCoversRoomControls(
              state: state,
              reload: () async => state,
              send: (operation) {
                sends++;
                expect(operation, 'open');
                return pending.future;
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Unknown'), findsOneWidget);
      expect(coverButtonEnabled(tester, 'stop'), isFalse);
      await tester.tap(find.textContaining('Command readiness unavailable'));
      await tester.pumpAndSettle();
      expect(find.textContaining('tag_unavailable'), findsOneWidget);
      await tester.tapAt(const Offset(4, 4));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const ValueKey('room-cover-open')));
      await tester.pump();
      expect(find.text('Pending'), findsOneWidget);
      pending.complete(
        CoversIntentResult.fromJson({
          'success': false,
          'affected_devices': 0,
          'failed_devices': 1,
          'new_position': null,
          'composites': [
            {
              'id': 'parent',
              'status': 'partial',
              'children': [
                {'member_id': 'a', 'status': 'confirmed'},
                {
                  'member_id': 'b',
                  'status': 'unavailable',
                  'reason': 'tag_unavailable',
                },
              ],
            },
          ],
        }),
      );
      await tester.pumpAndSettle();
      expect(sends, 1);
      expect(find.text('Unknown'), findsOneWidget);
      // No device moved, so the command failed; the member outcomes sit
      // behind its pill.
      await tester.tap(find.textContaining('Failed'));
      await tester.pumpAndSettle();
      expect(find.textContaining('b: Unavailable'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    },
  );
}
