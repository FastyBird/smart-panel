import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/intents/constants.dart';
import 'package:fastybird_smart_panel/modules/intents/module.dart';
import 'package:fastybird_smart_panel/modules/intents/repositories/intents.dart';
import 'package:flutter_test/flutter_test.dart';

class _Socket extends SocketService {
  final handlers = <String, void Function(String, Map<String, dynamic>)>{};
  final connections = <void Function(bool)>[];

  @override
  void registerEventHandler(
    String name,
    void Function(String, Map<String, dynamic>) callback,
  ) {
    handlers[name] = callback;
  }

  @override
  void unregisterEventHandler(
    String name,
    void Function(String, Map<String, dynamic>) callback,
  ) {
    handlers.remove(name);
  }

  @override
  void addConnectionListener(void Function(bool) listener) =>
      connections.add(listener);

  @override
  void removeConnectionListener(void Function(bool) listener) =>
      connections.remove(listener);
}

void main() {
  test(
    'expired and delayed creations cannot replace a local overlay or a newer lock',
    () async {
      await locator.reset();
      addTearDown(locator.reset);
      final socket = _Socket();
      addTearDown(socket.dispose);
      final module = IntentsModuleService(socketService: socket);
      addTearDown(module.dispose);
      await module.initialize(scoped: true);
      final repository = locator<IntentsRepository>();
      const device = '00002059-0000-4000-8000-000000000001';
      const channel = '00002059-0000-4000-8000-000000000002';
      const property = '00002059-0000-4000-8000-000000000003';
      const older = '00002059-0000-4000-8000-000000000004';
      const newer = '00002059-0000-4000-8000-000000000005';
      const event = IntentsModuleConstants.intentCreatedEvent;
      void created(String id, Duration remaining) {
        final expires = DateTime.now().toUtc().add(remaining);
        socket.handlers[event]!(event, {
          'intent_id': id,
          'type': 'device.setProperty',
          'status': 'pending',
          'targets': [
            {
              'device_id': device,
              'channel_id': channel,
              'property_id': property,
            },
          ],
          'created_at': expires
              .subtract(const Duration(seconds: 10))
              .toIso8601String(),
          'expires_at': expires.toIso8601String(),
          'ttl_ms': 10000,
        });
      }

      final local = repository.createLocalIntent(
        deviceId: device,
        channelId: channel,
        propertyId: property,
        value: 42,
      );
      var changes = 0;
      repository.addListener(() => changes++);
      created(older, const Duration(milliseconds: -1));
      created(older, const Duration(seconds: 5));
      expect(changes, 0);
      expect(repository.getIntent(local.id), same(local));
      expect(
        repository.getIntentIdForProperty(device, channel, property),
        local.id,
      );

      created(newer, const Duration(seconds: 10));
      expect(repository.getIntent(local.id), isNull);
      changes = 0;
      created(older, const Duration(seconds: -5));
      created(older, const Duration(seconds: 4));
      repository.remove(older);
      expect(changes, 0);
      expect(
        repository.getIntentIdForProperty(device, channel, property),
        newer,
      );
      expect(repository.activeCount, 1);
    },
  );

  test(
    'private outcomes follow the display across a disconnect until completion or expiry',
    () async {
      await locator.reset();
      addTearDown(locator.reset);
      final socket = _Socket();
      final module = IntentsModuleService(socketService: socket);
      await module.initialize(scoped: true);
      expect(
        socket.handlers.keys,
        unorderedEquals([
          IntentsModuleConstants.intentCreatedEvent,
          IntentsModuleConstants.intentCompletedEvent,
          IntentsModuleConstants.intentExpiredEvent,
        ]),
      );
      final repository = locator<IntentsRepository>();
      final now = DateTime.now().toUtc();
      const device = '00002059-0000-4000-8000-000000000001';
      const channel = '00002059-0000-4000-8000-000000000002';
      const property = '00002059-0000-4000-8000-000000000003';
      const intent = '00002059-0000-4000-8000-000000000004';
      const request = '00002059-0000-4000-8000-000000000005';
      final target = {
        'device_id': device,
        'channel_id': channel,
        'property_id': property,
      };
      final payload = {
        'intent_id': intent,
        'request_id': request,
        'type': 'device.setProperty',
        'status': 'pending',
        'targets': [target],
        'created_at': now.toIso8601String(),
        'expires_at': now.add(const Duration(seconds: 10)).toIso8601String(),
        'ttl_ms': 10000,
      };
      void deliver(String event, Map<String, dynamic> body) =>
          socket.handlers[event]!(event, body);
      deliver(IntentsModuleConstants.intentCreatedEvent, payload);
      for (final notify in socket.connections) {
        notify(false);
        notify(true);
      }
      expect(repository.getIntent(intent)?.requestId, request);
      deliver(IntentsModuleConstants.intentCompletedEvent, {
        'intent_id': intent,
        'request_id': request,
        'results': [
          {...target, 'status': 'failed'},
        ],
      });
      expect(repository.activeCount, 0);
      expect(
        repository.getFailureResultForProperty(device, channel, property),
        isNotNull,
      );
      deliver(IntentsModuleConstants.intentCreatedEvent, {
        ...payload,
        'expires_at': now
            .subtract(const Duration(seconds: 5))
            .toIso8601String(),
      });
      expect(repository.activeCount, 0);
      module.dispose();
      expect(socket.handlers, isEmpty);
      expect(socket.connections, isEmpty);
      socket.dispose();
    },
  );
}
