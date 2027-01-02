import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/api/devices_module/devices_module_client.dart';
import 'package:fastybird_smart_panel/core/services/command_dispatch.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/devices/constants.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/property.dart';
import 'package:fastybird_smart_panel/modules/devices/models/properties/properties.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channel_properties.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channels.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_command_order.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/models/property.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeSocketService extends SocketService {
  final bool connected;
  _FakeSocketService({this.connected = true});
  String? lastEvent;
  dynamic lastData;
  String? lastHandler;
  int callCount = 0;

  @override
  bool get isConnected => connected;

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) async {
    callCount++;
    lastEvent = event;
    lastData = data;
    lastHandler = handler;
    onAck?.call(SocketCommandResponseModel(status: true, message: 'ok'));
  }
}

/// A socket that answers when told to. As the real one, it is done with a
/// command only once the answer is there.
class _HoldingSocketService extends SocketService {
  final List<(Object?, void Function(bool))> sent = [];

  @override
  bool get isConnected => true;

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) {
    final done = Completer<void>();
    sent.add((
      ((data as Map)['properties'] as List).first['value'],
      (status) {
        onAck?.call(SocketCommandResponseModel(status: status, message: ''));
        done.complete();
      },
    ));

    return done.future;
  }
}

/// A socket that answers every command with the next of [answers].
class _AnsweringSocketService extends SocketService {
  final List<SocketCommandResponseModel> answers;
  final List<Map<String, dynamic>> sent = [];

  /// How long the gateway takes to answer each command.
  final Duration delay;

  _AnsweringSocketService(this.answers, {this.delay = Duration.zero});

  @override
  bool get isConnected => true;

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) async {
    sent.add(Map.of(data as Map<String, dynamic>));
    final answer = answers.length > 1 ? answers.removeAt(0) : answers.first;
    if (delay > Duration.zero) {
      Timer(delay, () => onAck?.call(answer));
    } else {
      onAck?.call(answer);
    }
  }
}

class _RecordingChannelPropertiesRepository
    extends ChannelPropertiesRepository {
  final List<ChannelPropertyModel> replacements = [];

  _RecordingChannelPropertiesRepository({
    required super.apiClient,
    required super.commandDispatch,
  });

  @override
  bool replaceItem(ChannelPropertyModel item) {
    replacements.add(item);
    return super.replaceItem(item);
  }
}

void main() {
  test(
    'quality-only virtual snapshots replace metadata and unavailable clears value',
    () async {
      registerChannelPropertyModelMapper(
        'virtual',
        VirtualChannelPropertyModel.fromJson,
      );
      addTearDown(() => channelPropertyModelMappers.remove('virtual'));
      final repo = _RecordingChannelPropertiesRepository(
        apiClient: DevicesModuleClient(Dio(), baseUrl: 'http://localhost'),
        commandDispatch: CommandDispatchService(
          socketService: _FakeSocketService(),
        ),
      );
      addTearDown(repo.dispose);
      const id = 'ce557266-3554-49f9-bd41-56f7c84b1691';
      Map<String, dynamic> snapshot(
        String quality,
        dynamic value,
        int revision,
      ) => {
        'id': id,
        'channel': 'ce557266-3554-49f9-bd41-56f7c84b1692',
        'type': 'virtual',
        'category': 'generic',
        'data_type': 'float',
        'value_origin': 'local',
        'value': {
          'value': value,
          'producer': {
            'quality': quality,
            'reasons': [],
            'sampled_at': null,
            'evaluated_at': '2026-10-13T10:00:00Z',
            'expires_at': null,
            'revision': revision,
          },
        },
      };
      repo.insert([snapshot('good', 21, 1)]);
      repo.insert([snapshot('degraded', 21, 2)]);
      expect(repo.getItem(id), isA<VirtualChannelPropertyModel>());
      expect(repo.getItem(id)?.value?.value, 21);
      expect(
        repo.getItem(id)?.valueState?.producer?.quality,
        PropertyProducerQuality.degraded,
      );
      await repo.setValue(id, 22);
      expect(repo.replacements.first.value?.value, 22);
      expect(repo.replacements.first.valueState?.producer?.revision, 2);
      expect(repo.getItem(id)?.valueState?.producer?.revision, 2);
      repo.insert([snapshot('unavailable', null, 3)]);
      expect(repo.getItem(id)?.value, isNull);
      expect(repo.getItem(id)?.valueState?.producer?.revision, 3);
    },
  );

  group('ChannelPropertiesRepository.setValue', () {
    const id = 'ce557266-3554-49f9-bd41-56f7c84b1691';
    const channel = 'ce557266-3554-49f9-bd41-56f7c84b1692';
    const wait = Duration(milliseconds: 301);
    late _HoldingSocketService socket;
    late ChannelPropertiesRepository repo;

    setUp(() {
      socket = _HoldingSocketService();
      final client = DevicesModuleClient(Dio(), baseUrl: 'http://localhost');
      repo = ChannelPropertiesRepository(
        apiClient: client,
        commandDispatch: CommandDispatchService(socketService: socket),
      );
      final channels = ChannelsRepository(
        apiClient: client,
        channelPropertiesRepository: repo,
      );
      repo.setChannelsRepository(channels);
      channels.insert([
        {
          'id': channel,
          'type': 'generic',
          'category': 'switcher',
          'device': 'ce557266-3554-49f9-bd41-56f7c84b1693',
          'properties': <Map<String, dynamic>>[],
        },
      ]);
      repo.insert([
        {
          'id': id,
          'channel': channel,
          'type': 'generic',
          'category': 'on',
          'data_type': 'bool',
          'value': {'value': true},
        },
      ]);
    });

    /// Sends [value]; the list gets the answer.
    List<bool> set(FakeAsync async, Object value) {
      final answer = <bool>[];
      repo.setValue(id, value).then(answer.add);
      async.elapse(wait);

      return answer;
    }

    void insertSlider() {
      repo.insert([
        {
          'id': id,
          'channel': channel,
          'type': 'generic',
          'category': 'brightness',
          'data_type': 'float',
          'value': {'value': 10},
        },
      ]);
    }

    test('suspending the selection cancels only unsent writes', () {
      fakeAsync((async) {
        final first = <bool>[];
        repo.setValue(id, false).then(first.add);
        repo.pauseWrites();
        async.elapse(wait);
        expect(first, [false]);
        expect(socket.sent, isEmpty);
        expect(repo.getItem(id)?.value?.value, isTrue);
        final second = set(async, false);
        repo.pauseWrites();
        final batch = SnapshotBatch();
        repo.stageSnapshot(batch, {});
        batch.commit();
        socket.sent.single.$2(true);
        async.flushMicrotasks();
        expect(second, [true]);
        expect(repo.getItem(id), isNull);
        repo.canWrite = () => false;
        expect(set(async, true), [false]);
        expect(socket.sent, hasLength(1));
      });
    });

    for (final accepted in [true, false]) {
      test('pausing a queued slider keeps the submitted write until its '
          '${accepted ? 'success' : 'failure'}', () {
        fakeAsync((async) {
          insertSlider();
          final original = repo.getItem(id)!;
          final first = set(async, 20);
          final queued = set(async, 30);
          expect(repo.getItem(id)?.value?.value, 30);
          repo.pauseWrites();
          repo.pauseWrites();
          async.flushMicrotasks();
          expect(queued, [false]);
          expect(first, isEmpty);
          expect(repo.getItem(id)?.value?.value, 20);

          // A refresh of the same selection is not an ACK.
          final batch = SnapshotBatch();
          repo.stageSnapshot(batch, {id: original});
          batch.commit();
          expect(repo.getItem(id)?.value?.value, 20);
          socket.sent.single.$2(accepted);
          async.elapse(wait);
          expect(first, [accepted]);
          expect(socket.sent.map((s) => s.$1), [20]);
          expect(repo.getItem(id)?.value?.value, accepted ? 20 : 10);
        });
      });
    }

    for (final accepted in [true, false]) {
      test(
        'a pre-dispatch report preserves the slider preview until ACK $accepted',
        () {
          fakeAsync((async) {
            insertSlider();
            final result = <bool>[];
            repo.setValue(id, 30).then(result.add);
            final batch = SnapshotBatch();
            repo.stageReport(batch, id, PropertyValueState.fromRaw(25));
            batch.commit();
            expect(socket.sent, isEmpty);
            expect(repo.getItem(id)?.value?.value, 30);
            async.elapse(wait);
            expect(socket.sent.single.$1, 30);
            socket.sent.single.$2(accepted);
            async.flushMicrotasks();
            expect(result, [accepted]);
            expect(repo.getItem(id)?.value?.value, accepted ? 30 : 25);
          });
        },
      );
    }

    test(
      'pausing a debounce keeps a report newer than the submitted write',
      () {
        fakeAsync((async) {
          insertSlider();
          final first = set(async, 20);
          final report = PropertyValueState.fromRaw(25);
          final batch = SnapshotBatch();
          repo.stageReport(batch, id, report);
          batch.commit();
          final queued = <bool>[];
          repo.setValue(id, 30).then(queued.add);
          repo.pauseWrites();
          expect(repo.getItem(id)?.valueState, same(report));
          socket.sent.single.$2(true);
          async.elapse(wait);
          expect(first, [true]);
          expect(queued, [false]);
          expect(socket.sent, hasLength(1));
          expect(repo.getItem(id)?.valueState, same(report));
        });
      },
    );

    for (final value in [25, null]) {
      test('a queued failure rolls back to a live report of $value '
          'received before the first ACK', () {
        fakeAsync((async) {
          insertSlider();
          final first = set(async, 20);
          final queued = set(async, 30);
          final report = PropertyValueState.fromRaw(value);
          final batch = SnapshotBatch();
          repo.stageReport(batch, id, report);
          batch.commit();
          socket.sent.single.$2(true);
          async.flushMicrotasks();
          expect(first, [true]);
          expect(socket.sent.map((s) => s.$1), [20, 30]);
          socket.sent.last.$2(false);
          async.flushMicrotasks();
          expect(queued, [false]);
          expect(repo.getItem(id)?.valueState, same(report));
        });
      });
    }

    test('pausing a restored slider cannot reinstate a retired write', () {
      fakeAsync((async) {
        insertSlider();
        final original = repo.getItem(id)!;
        final first = set(async, 20);
        final remove = SnapshotBatch();
        repo.stageSnapshot(remove, {});
        remove.commit();
        final restore = SnapshotBatch();
        repo.stageSnapshot(restore, {id: original});
        restore.commit();
        final queued = set(async, 30);
        repo.pauseWrites();
        socket.sent.single.$2(true);
        async.elapse(wait);
        expect(first, [true]);
        expect(queued, [false]);
        expect(socket.sent, hasLength(1));
        expect(repo.getItem(id)?.value?.value, 10);
      });
    });

    test('a write waits for the one before it, and only the last one goes', () {
      fakeAsync((async) {
        final first = set(async, false);
        final second = set(async, true);
        final third = set(async, false);
        expect(socket.sent.map((s) => s.$1), [false]);
        expect(first, isEmpty);
        expect(second, [false]);

        socket.sent.first.$2(true);
        async.flushMicrotasks();
        expect(first, [true]);
        expect(socket.sent.map((s) => s.$1), [false, false]);
        expect(third, isEmpty);

        socket.sent.last.$2(true);
        async.flushMicrotasks();
        expect(third, [true]);

        // Nothing is on its way any more: the next one goes right away.
        set(async, true);
        expect(socket.sent, hasLength(3));
      });
    });

    test('a slow answer is waited for, and nothing is sent twice', () {
      fakeAsync((async) {
        final first = set(async, false);
        // Longer than a UniFi Protect command may take.
        async.elapse(const Duration(seconds: 30));
        expect(first, isEmpty);
        expect(repo.getItem(id)?.value?.value, isFalse);
        expect(socket.sent, hasLength(1));

        socket.sent.first.$2(true);
        async.flushMicrotasks();
        expect(first, [true]);
      });
    });

    test('a write that is never answered fails and holds nothing up', () {
      fakeAsync((async) {
        final first = set(async, false);
        async.elapse(ChannelPropertiesRepository.writeTimeout);
        expect(first, [false]);
        expect(repo.getItem(id)?.value?.value, isTrue);

        set(async, false);
        final third = set(async, true);
        expect(socket.sent, hasLength(2));
        async.elapse(ChannelPropertiesRepository.writeTimeout);
        expect(socket.sent.map((s) => s.$1), [false, false, true]);
        socket.sent.last.$2(true);
        async.flushMicrotasks();
        expect(third, [true]);

        // An answer after the time is up does no harm.
        socket.sent.first.$2(true);
        async.flushMicrotasks();
        expect(repo.getItem(id)?.value?.value, isTrue);
      });
    });

    for (final (accepted, value) in [(true, false), (false, true)]) {
      test('a failed write goes back to the value the gateway has: '
          '${accepted ? 'the one accepted before' : 'the first'}', () {
        fakeAsync((async) {
          set(async, false);
          final second = set(async, true);
          socket.sent.first.$2(accepted);
          async.flushMicrotasks();
          // The newer value stays in place meanwhile.
          expect(repo.getItem(id)?.value?.value, isTrue);

          socket.sent.last.$2(false);
          async.flushMicrotasks();
          expect(second, [false]);
          expect(repo.getItem(id)?.value?.value, value);
        });
      });
    }

    test('an answer from before a property was removed is not its value', () {
      fakeAsync((async) {
        final json = {
          'id': id,
          'channel': channel,
          'type': 'generic',
          'category': 'on',
          'data_type': 'bool',
          'value': {'value': true},
        };
        set(async, false);
        repo.delete(id);
        repo.insert([json]);
        final next = set(async, true);
        socket.sent.first.$2(true);
        async.flushMicrotasks();
        socket.sent.last.$2(false);
        async.flushMicrotasks();
        expect(next, [false]);
        expect(repo.getItem(id)?.value?.value, isTrue);
      });
    });

    test('a property removed while its write waits is not written', () {
      fakeAsync((async) {
        set(async, false);
        set(async, true);
        repo.delete(id);
        socket.sent.first.$2(true);
        async.flushMicrotasks();
        expect(socket.sent, hasLength(1));
      });
    });
  });

  group('ChannelPropertiesRepository.setMultipleValues', () {
    test(
      'atomic climate batch does not fall back to sequential REST writes',
      () async {
        final socket = _FakeSocketService(connected: false);
        final repo = ChannelPropertiesRepository(
          apiClient: DevicesModuleClient(Dio(), baseUrl: 'http://localhost'),
          commandDispatch: CommandDispatchService(socketService: socket),
        );
        addTearDown(repo.dispose);

        final success = await repo.setMultipleValues(
          properties: const [
            PropertyCommandItem(
              deviceId: 'thermostat',
              channelId: 'heat',
              propertyId: 'on',
              value: true,
            ),
            PropertyCommandItem(
              deviceId: 'thermostat',
              channelId: 'cool',
              propertyId: 'on',
              value: false,
            ),
          ],
          requireAtomicBatch: true,
        );

        expect(success, isFalse);
        expect(socket.callCount, 0);
      },
    );

    test('builds payload with request_id, properties and context', () async {
      final apiClient = DevicesModuleClient(Dio(), baseUrl: 'http://localhost');
      final socket = _FakeSocketService();
      final repo = ChannelPropertiesRepository(
        apiClient: apiClient,
        commandDispatch: CommandDispatchService(socketService: socket),
      );

      final success = await repo.setMultipleValues(
        properties: const [
          PropertyCommandItem(
            deviceId: 'dev-1',
            channelId: 'ch-1',
            propertyId: 'prop-1',
            value: 10,
          ),
          PropertyCommandItem(
            deviceId: 'dev-2',
            channelId: 'ch-2',
            propertyId: 'prop-2',
            value: true,
          ),
        ],
        context: const PropertyCommandContext(
          origin: 'panel.system.room',
          displayId: 'display-1',
          spaceId: 'room-1',
          roleKey: 'main',
          extra: {'source': 'test'},
        ),
      );

      expect(success, isTrue);
      expect(socket.callCount, 1);
      expect(socket.lastEvent, DevicesModuleConstants.setPropertyEvent);
      expect(socket.lastHandler, DevicesModuleEventHandlerName.setProperty);

      final data = socket.lastData as Map<String, dynamic>;
      expect(data['request_id'], isA<String>());
      expect((data['request_id'] as String).isNotEmpty, isTrue);

      final properties = data['properties'] as List;
      expect(properties, hasLength(2));
      expect(properties[0], {
        'device': 'dev-1',
        'channel': 'ch-1',
        'property': 'prop-1',
        'value': 10,
      });
      expect(properties[1], {
        'device': 'dev-2',
        'channel': 'ch-2',
        'property': 'prop-2',
        'value': true,
      });

      expect(data['context'], {
        'origin': 'panel.system.room',
        'display_id': 'display-1',
        'space_id': 'room-1',
        'role_key': 'main',
        'extra': {'source': 'test'},
      });
    });

    test('omits context when not provided', () async {
      final apiClient = DevicesModuleClient(Dio(), baseUrl: 'http://localhost');
      final socket = _FakeSocketService();
      final repo = ChannelPropertiesRepository(
        apiClient: apiClient,
        commandDispatch: CommandDispatchService(socketService: socket),
      );

      final success = await repo.setMultipleValues(
        properties: const [
          PropertyCommandItem(
            deviceId: 'dev-1',
            channelId: 'ch-1',
            propertyId: 'prop-1',
            value: 10,
          ),
        ],
      );

      expect(success, isTrue);
      final data = socket.lastData as Map<String, dynamic>;
      expect(data.containsKey('context'), isFalse);
    });

    test(
      'returns true and does not send when properties list is empty',
      () async {
        final apiClient = DevicesModuleClient(
          Dio(),
          baseUrl: 'http://localhost',
        );
        final socket = _FakeSocketService();
        final repo = ChannelPropertiesRepository(
          apiClient: apiClient,
          commandDispatch: CommandDispatchService(socketService: socket),
        );

        final success = await repo.setMultipleValues(properties: const []);
        expect(success, isTrue);
        expect(socket.callCount, 0);
        expect(socket.lastEvent, isNull);
      },
    );
  });
  group('ChannelPropertiesRepository command order', () {
    const items = [
      PropertyCommandItem(
        deviceId: 'dev-1',
        channelId: 'ch-1',
        propertyId: 'prop-1',
        value: 10,
      ),
      PropertyCommandItem(
        deviceId: 'dev-2',
        channelId: 'ch-2',
        propertyId: 'prop-2',
        value: true,
      ),
    ];

    ChannelPropertiesRepository repoFor(SocketService socket) =>
        ChannelPropertiesRepository(
          apiClient: DevicesModuleClient(Dio(), baseUrl: 'http://localhost'),
          commandDispatch: CommandDispatchService(socketService: socket),
          commandOrder: PropertyCommandOrder(session: 'session'),
        );

    test('a batch carries the order', () async {
      final socket = _AnsweringSocketService([
        SocketCommandResponseModel(status: true, message: 'ok'),
      ]);

      await repoFor(socket).setMultipleValues(properties: items);

      expect(socket.sent.first['order'], {'session': 'session', 'sequence': 1});
    });

    test('a batch partly replaced by a newer command is no failure', () async {
      final socket = _AnsweringSocketService([
        SocketCommandResponseModel(
          status: false,
          message: 'Unknown error',
          data: {
            'results': [
              {
                'device': 'dev-1',
                'success': true,
                'superseded': ['prop-1'],
              },
              {'device': 'dev-2', 'success': true},
            ],
          },
        ),
      ]);

      expect(
        await repoFor(socket).setMultipleValues(properties: items),
        isTrue,
      );
    });

    test('a batch with a real failure still fails', () async {
      final socket = _AnsweringSocketService([
        SocketCommandResponseModel(
          status: false,
          message: 'Unknown error',
          data: {
            'results': [
              {
                'device': 'dev-1',
                'success': true,
                'superseded': ['prop-1'],
              },
              {'device': 'dev-2', 'success': false, 'reason': 'Offline'},
            ],
          },
        ),
      ]);

      expect(
        await repoFor(socket).setMultipleValues(properties: items),
        isFalse,
      );
    });

    test(
      'an older gateway gets the atomic batch again without the order',
      () async {
        final socket = _AnsweringSocketService([
          SocketCommandResponseModel(
            status: false,
            message: invalidPayloadReason,
          ),
          SocketCommandResponseModel(status: true, message: 'ok'),
        ]);

        final success = await repoFor(
          socket,
        ).setMultipleValues(properties: items, requireAtomicBatch: true);

        expect(success, isTrue);
        expect(socket.sent, hasLength(2));
        expect(socket.sent.first.containsKey('order'), isTrue);
        expect(socket.sent.last.containsKey('order'), isFalse);
        expect(socket.sent.last['properties'], socket.sent.first['properties']);
      },
    );

    const id = 'ce557266-3554-49f9-bd41-56f7c84b1691';
    const channel = 'ce557266-3554-49f9-bd41-56f7c84b1692';

    ChannelPropertiesRepository switchFor(SocketService socket) {
      final repo = repoFor(socket);
      final channels = ChannelsRepository(
        apiClient: DevicesModuleClient(Dio(), baseUrl: 'http://localhost'),
        channelPropertiesRepository: repo,
      );
      repo.setChannelsRepository(channels);
      channels.insert([
        {
          'id': channel,
          'type': 'generic',
          'category': 'switcher',
          'device': 'ce557266-3554-49f9-bd41-56f7c84b1693',
          'properties': <Map<String, dynamic>>[],
        },
      ]);
      repo.insert([
        {
          'id': id,
          'channel': channel,
          'type': 'generic',
          'category': 'on',
          'data_type': 'bool',
          'value': {'value': true},
        },
      ]);

      return repo;
    }

    test(
      'a write replaced by a newer batch goes back without a failure',
      () async {
        final socket = _AnsweringSocketService([
          SocketCommandResponseModel(
            status: false,
            message: supersededCommandReason,
          ),
        ]);
        final repo = switchFor(socket);

        final answer = await repo.setValue(id, false);

        expect(socket.sent.single['order'], isNotNull);
        expect(answer, isTrue);
        // The batch keeps its own pending value; the write was not applied.
        expect(repo.getItem(id)?.value?.value, isTrue);
      },
    );

    test('a superseded write restores the latest snapshot value', () {
      fakeAsync((async) {
        final socket = _AnsweringSocketService([
          SocketCommandResponseModel(
            status: false,
            message: supersededCommandReason,
          ),
        ], delay: const Duration(seconds: 1));
        final repo = switchFor(socket);
        repo.setValue(id, false);
        async.elapse(const Duration(milliseconds: 500));
        final batch = SnapshotBatch();
        repo.stageSnapshot(batch, {id: repo.getItem(id)!});
        batch.commit();
        async.elapse(const Duration(seconds: 2));
        expect(repo.getItem(id)?.value?.value, isFalse);
      });
    });

    test('a superseded write keeps a value the gateway reported since', () {
      fakeAsync((async) {
        final socket = _AnsweringSocketService([
          SocketCommandResponseModel(
            status: false,
            message: supersededCommandReason,
          ),
        ], delay: const Duration(seconds: 1));
        final repo = switchFor(socket);
        bool? answer;

        repo.setValue(id, false).then((value) => answer = value);
        // The debounce sends the write; the newer batch's value is reported
        // before the superseded answer comes back.
        async.elapse(const Duration(milliseconds: 500));
        repo.insert([
          {
            'id': id,
            'channel': channel,
            'type': 'generic',
            'category': 'on',
            'data_type': 'bool',
            'value': {'value': false},
          },
        ]);
        async.elapse(const Duration(seconds: 2));

        expect(answer, isTrue);
        expect(repo.getItem(id)?.value?.value, isFalse);
      });
    });

    test('each send to an older gateway gets its own deadline', () {
      fakeAsync((async) {
        final socket = _AnsweringSocketService([
          SocketCommandResponseModel(
            status: false,
            message: invalidPayloadReason,
          ),
          SocketCommandResponseModel(status: true, message: 'ok'),
        ], delay: const Duration(seconds: 20));
        final repo = switchFor(socket);
        bool? answer;

        repo.setValue(id, false).then((value) => answer = value);
        async.elapse(const Duration(seconds: 45));

        expect(socket.sent, hasLength(2));
        expect(answer, isTrue);
        expect(repo.getItem(id)?.value?.value, isFalse);
      });
    });
  });
}
