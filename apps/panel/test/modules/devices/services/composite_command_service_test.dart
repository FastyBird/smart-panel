import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/command_dispatch.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/services/composite_command_service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_command_order.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class RecordingSocket extends SocketService {
  bool connected = true;
  int sent = 0;
  Map<String, dynamic>? sentPayload;
  Function(SocketCommandResponseModel?)? ack;
  final Map<String, void Function(String, Map<String, dynamic>)> handlers = {};
  void Function(bool)? connection;

  @override
  bool get isConnected => connected;

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) async {
    sent++;
    sentPayload = data as Map<String, dynamic>;
    ack = onAck;
  }

  @override
  void registerEventHandler(
    String event,
    void Function(String, Map<String, dynamic>) callback,
  ) {
    handlers[event] = callback;
  }

  @override
  void unregisterEventHandler(
    String event,
    void Function(String, Map<String, dynamic>) callback,
  ) {
    handlers.remove(event);
  }

  @override
  void addConnectionListener(void Function(bool) listener) =>
      connection = listener;

  @override
  void removeConnectionListener(void Function(bool) listener) =>
      connection = null;

  void emit(String event, Map<String, dynamic> payload) =>
      handlers[event]?.call(event, payload);
}

class RecordingDio extends Mock implements Dio {
  int calls = 0;
  Future<void>? gate;
  Map<String, dynamic>? sentRequest;
  Options? requestOptions;
  Map<String, dynamic> response = {};
  void Function(Map<String, dynamic>)? onRequest;

  @override
  Future<Response<T>> post<T>(
    String path, {
    Object? data,
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
    ProgressCallback? onSendProgress,
    ProgressCallback? onReceiveProgress,
  }) async {
    calls++;
    sentRequest = data as Map<String, dynamic>;
    onRequest?.call(sentRequest!);
    if (gate != null) await gate;
    requestOptions = options;
    return Response<T>(
      requestOptions: RequestOptions(path: path),
      data: response as T,
      statusCode: 200,
    );
  }
}

void main() {
  const targets = [
    PropertyCommandItem(
      deviceId: 'group',
      channelId: 'light',
      propertyId: 'on',
      value: true,
    ),
  ];

  test('accepts only matching parent, epoch and increasing sequence', () async {
    final socket = RecordingSocket();
    final dio = RecordingDio();
    final service = CompositeCommandService(
      socketService: socket,
      dispatch: CommandDispatchService(socketService: socket),
      dio: dio,
    );
    final resultFuture = service.send(deviceId: 'group', properties: targets);
    await Future<void>.delayed(Duration.zero);
    final requestId = socket.sentPayload!['request_id'] as String;
    final event = {
      'id': 'parent',
      'requestId': requestId,
      'epoch': 'server-1',
      'sequence': 1,
      'targets': [
        {'deviceId': 'group', 'channelId': 'light', 'propertyId': 'on'},
      ],
      'children': [
        {
          'member_id': 'member',
          'member_identity': 'Kitchen',
          'property_id': 'physical-on',
          'status': 'accepted',
        },
      ],
    };
    socket.emit('DevicesModule.CompositeCommand.Progress', event);
    expect(service.latestFor('group')?.children.single.status, 'accepted');
    socket.emit('DevicesModule.CompositeCommand.Completed', {
      ...event,
      'sequence': 1,
      'status': 'confirmed',
    });
    expect(service.latestFor('group')?.terminal, false);
    socket.emit('DevicesModule.CompositeCommand.Completed', {
      ...event,
      'epoch': 'server-2',
      'sequence': 2,
      'status': 'confirmed',
    });
    expect(service.latestFor('group')?.terminal, false);
    socket.emit('DevicesModule.CompositeCommand.Completed', {
      ...event,
      'sequence': 2,
      'status': 'partial',
      'children': [
        {
          'member_id': 'member',
          'member_identity': 'Kitchen',
          'status': 'confirmed',
        },
        {
          'member_id': 'offline',
          'member_identity': 'Hall',
          'status': 'unavailable',
          'reason': 'Offline',
        },
      ],
    });
    socket.ack!(SocketCommandResponseModel(status: false, message: 'Partial'));
    final outcome = await resultFuture;
    expect(outcome.status, 'partial');
    expect(outcome.children.last.reason, 'Offline');
    expect(socket.sent, 1);
    expect(
      dio.calls,
      0,
    ); // No replay after an unsuccessful WebSocket acknowledgment.
    service.dispose();
  });

  test(
    'disposal detaches handlers and fences an acknowledgment already in flight',
    () async {
      final socket = RecordingSocket();
      final service = CompositeCommandService(
        socketService: socket,
        dispatch: CommandDispatchService(socketService: socket),
      );
      final result = service.send(deviceId: 'group', properties: targets);
      await Future<void>.delayed(Duration.zero);
      service.dispose();
      expect(socket.handlers, isEmpty);
      expect(socket.connection, isNull);
      socket.ack!(
        SocketCommandResponseModel(status: true, message: 'Accepted'),
      );
      expect((await result).status, 'unknown');
      expect(socket.sent, 1);
    },
  );

  test(
    'uses one bounded REST batch only when socket is disconnected',
    () async {
      final socket = RecordingSocket()..connected = false;
      final dio = RecordingDio();
      final service = CompositeCommandService(
        socketService: socket,
        dispatch: CommandDispatchService(socketService: socket),
        dio: dio,
      );
      dio.response = {
        'data': {
          'request_id': '',
          'composites': [
            {
              'id': 'parent',
              'status': 'partial',
              'children': [
                {'member_id': 'member', 'status': 'timed_out'},
              ],
            },
          ],
        },
      };
      // Match the generated request identifier without retrying the request.
      dio.onRequest = (request) =>
          (dio.response['data'] as Map<String, dynamic>)['request_id'] =
              request['request_id'];
      final outcome = await service.send(
        deviceId: 'group',
        properties: targets,
      );
      expect(outcome.status, 'partial');
      expect(dio.calls, 1);
      expect(socket.sent, 0);
      expect(dio.requestOptions?.receiveTimeout, const Duration(seconds: 35));
      expect(dio.requestOptions?.extra?['retryExhausted'], true);
      service.dispose();
    },
  );

  test(
    'a reconnect does not discard a correlated authoritative REST result or replay the request',
    () async {
      final socket = RecordingSocket()..connected = false;
      final gate = Completer<void>();
      final dio = RecordingDio()..gate = gate.future;
      dio.response = {
        'data': {
          'request_id': '',
          'composites': [
            {
              'id': 'rest-parent',
              'status': 'partial',
              'children': [
                {'member_id': 'member', 'status': 'confirmed'},
                {'member_id': 'offline', 'status': 'unavailable'},
              ],
            },
          ],
        },
      };
      dio.onRequest = (request) =>
          (dio.response['data'] as Map<String, dynamic>)['request_id'] =
              request['request_id'];
      final service = CompositeCommandService(
        socketService: socket,
        dispatch: CommandDispatchService(socketService: socket),
        dio: dio,
      );
      final result = service.send(deviceId: 'group', properties: targets);
      await Future<void>.delayed(Duration.zero);
      socket.connected = true;
      socket.connection?.call(true);
      socket.emit('DevicesModule.CompositeCommand.Completed', {
        'id': 'obsolete-socket-parent',
        'requestId': dio.sentRequest!['request_id'],
        'epoch': 'server',
        'sequence': 1,
        'status': 'confirmed',
        'targets': [
          {'deviceId': 'group', 'channelId': 'light', 'propertyId': 'on'},
        ],
        'children': [],
      });
      expect(service.latestFor('group')?.status, 'pending');
      gate.complete();
      expect((await result).status, 'partial');
      expect(service.latestFor('group')?.id, 'rest-parent');
      expect(service.latestFor('group')?.children.last.status, 'unavailable');
      expect(dio.calls, 1);
      expect(socket.sent, 0);
      service.dispose();
    },
  );

  test(
    'reconnect fences an in-flight parent and its late acknowledgement',
    () async {
      final socket = RecordingSocket();
      final service = CompositeCommandService(
        socketService: socket,
        dispatch: CommandDispatchService(socketService: socket),
      );
      final resultFuture = service.send(deviceId: 'group', properties: targets);
      await Future<void>.delayed(Duration.zero);
      final requestId = socket.sentPayload!['request_id'] as String;
      final acknowledge = socket.ack!;
      socket.connection?.call(false);
      socket.emit('DevicesModule.CompositeCommand.Completed', {
        'id': 'old-parent',
        'requestId': requestId,
        'epoch': 'old-server',
        'sequence': 1,
        'status': 'confirmed',
        'targets': [
          {'deviceId': 'group', 'channelId': 'light', 'propertyId': 'on'},
        ],
      });
      acknowledge(
        SocketCommandResponseModel(
          status: true,
          message: 'OK',
          data: {
            'request_id': requestId,
            'composites': [
              {'id': 'old-parent', 'status': 'confirmed', 'children': []},
            ],
          },
        ),
      );
      final outcome = await resultFuture;
      expect(outcome.status, 'unknown');
      expect(service.latestFor('group')?.status, 'unknown');
      service.dispose();
    },
  );

  for (final rest in [false, true]) {
    test(
      'private completion wins before a late ${rest ? "REST" : "socket"} answer',
      () async {
        final socket = RecordingSocket()..connected = !rest;
        final gate = Completer<void>();
        final dio = RecordingDio()..gate = gate.future;
        final service = CompositeCommandService(
          socketService: socket,
          dispatch: CommandDispatchService(socketService: socket),
          dio: dio,
        )..listenForPrivateResults();
        addTearDown(service.dispose);
        final answer = service.send(deviceId: 'group', properties: targets);
        await Future<void>.delayed(Duration.zero);
        final request = (rest
            ? dio.sentRequest
            : socket.sentPayload)!['request_id'];
        Map<String, dynamic> completion(String status) => {
          'request_id': request,
          'composites': [
            {'id': 'parent', 'status': status, 'children': []},
          ],
        };
        socket.emit('IntentsModule.Intent.Completed', completion('partial'));
        final accepted = service.latestFor('group');
        expect(accepted?.status, 'partial');
        if (rest) {
          dio.response = {'data': completion('confirmed')};
          gate.complete();
        } else {
          socket.ack!(
            SocketCommandResponseModel(
              status: true,
              message: 'OK',
              data: completion('confirmed'),
            ),
          );
        }
        expect(await answer, same(accepted));
        expect(service.latestFor('group'), same(accepted));
      },
    );
  }

  for (final removed in [false, true]) {
    test('private completion after disconnect reaches the caller before a '
        'stale ACK for a ${removed ? 'removed' : 'retained'} group', () async {
      final socket = RecordingSocket();
      final service = CompositeCommandService(
        socketService: socket,
        dispatch: CommandDispatchService(socketService: socket),
      )..listenForPrivateResults();
      addTearDown(service.dispose);
      final answer = service.send(deviceId: 'group', properties: targets);
      await Future<void>.delayed(Duration.zero);
      final request = socket.sentPayload!['request_id'];
      socket.emit('DevicesModule.CompositeCommand.Progress', {
        'id': 'parent',
        'requestId': request,
        'epoch': 'previous',
        'sequence': 1,
        'targets': [
          {'deviceId': 'group', 'channelId': 'light', 'propertyId': 'on'},
        ],
      });
      socket.connection!(false);
      socket.connection!(true);
      expect(service.latestFor('group')?.status, 'unknown');
      if (removed) {
        final batch = SnapshotBatch();
        service.stageMembership(batch, {});
        batch.commit();
      }

      Map<String, dynamic> completion(String id, String status) => {
        'request_id': request,
        'composites': [
          {
            'id': id,
            'status': status,
            'children': [
              {'status': 'unavailable'},
            ],
          },
        ],
      };
      socket.emit(
        'IntentsModule.Intent.Completed',
        completion('other', 'failed'),
      );
      expect(service.latestFor('group')?.status, removed ? null : 'unknown');
      socket.emit(
        'IntentsModule.Intent.Completed',
        completion('parent', 'partial'),
      );
      expect(service.latestFor('group')?.status, removed ? null : 'partial');
      socket.ack!(
        SocketCommandResponseModel(
          status: true,
          message: 'OK',
          data: completion('parent', 'confirmed'),
        ),
      );
      final result = await answer;
      expect(result.status, 'partial');
      expect(result.children.single.status, 'unavailable');
      // The completed ticket no longer accepts duplicate private results.
      socket.emit(
        'IntentsModule.Intent.Completed',
        completion('parent', 'failed'),
      );
      expect(service.latestFor('group')?.status, removed ? null : 'partial');
      expect(socket.sent, 1);
    });
  }

  test(
    'private completion survives a lost ACK only until dispatch times out',
    () {
      fakeAsync((async) {
        final socket = RecordingSocket();
        final service = CompositeCommandService(
          socketService: socket,
          dispatch: CommandDispatchService(socketService: socket),
        )..listenForPrivateResults();
        final answers = <String>[];
        service
            .send(deviceId: 'group', properties: targets)
            .then((outcome) => answers.add(outcome.status));
        async.flushMicrotasks();
        final request = socket.sentPayload!['request_id'];
        socket.connection!(false);
        void complete(String status) {
          socket.emit('IntentsModule.Intent.Completed', {
            'request_id': request,
            'composites': [
              {'id': 'parent', 'status': status},
            ],
          });
        }

        complete('confirmed');
        async.elapse(kWebSocketCommandTimeout);
        expect(answers, ['confirmed']);
        complete('failed');
        expect(service.latestFor('group')?.status, 'confirmed');
        expect(socket.sent, 1);
        service.dispose();
      });
    },
  );

  test(
    'private partial result survives removal without restoring a group',
    () async {
      final socket = RecordingSocket();
      final service = CompositeCommandService(
        socketService: socket,
        dispatch: CommandDispatchService(socketService: socket),
      )..listenForPrivateResults();
      addTearDown(service.dispose);
      final answer = service.send(deviceId: 'group', properties: targets);
      await Future<void>.delayed(Duration.zero);
      final request = socket.sentPayload!['request_id'];
      final batch = SnapshotBatch();
      service.stageMembership(batch, {});
      batch.commit();
      socket.emit('IntentsModule.Intent.Completed', {
        'request_id': request,
        'composites': [
          {
            'id': 'parent',
            'status': 'partial',
            'children': [
              {'status': 'confirmed'},
              {'status': 'unavailable'},
            ],
          },
        ],
      });
      socket.ack!(
        SocketCommandResponseModel(status: false, message: 'Partial'),
      );
      final result = await answer;
      expect(result.status, 'partial');
      expect(result.children.last.status, 'unavailable');
      expect(service.latestFor('group'), isNull);
      expect(socket.sent, 1);
    },
  );

  test(
    'an older parent cannot replace the latest command for a group',
    () async {
      final socket = RecordingSocket();
      final service = CompositeCommandService(
        socketService: socket,
        dispatch: CommandDispatchService(socketService: socket),
      );
      final first = service.send(deviceId: 'group', properties: targets);
      await Future<void>.delayed(Duration.zero);
      final firstRequest = socket.sentPayload!['request_id'] as String;
      final firstAck = socket.ack!;
      final second = service.send(deviceId: 'group', properties: targets);
      await Future<void>.delayed(Duration.zero);
      final secondRequest = socket.sentPayload!['request_id'] as String;
      final secondAck = socket.ack!;
      firstAck(
        SocketCommandResponseModel(
          status: true,
          message: 'OK',
          data: {
            'request_id': firstRequest,
            'composites': [
              {'id': 'first-parent', 'status': 'confirmed', 'children': []},
            ],
          },
        ),
      );
      await first;
      expect(service.latestFor('group')?.requestId, secondRequest);
      secondAck(
        SocketCommandResponseModel(
          status: true,
          message: 'OK',
          data: {
            'request_id': secondRequest,
            'composites': [
              {'id': 'second-parent', 'status': 'partial', 'children': []},
            ],
          },
        ),
      );
      await second;
      expect(service.latestFor('group')?.status, 'partial');
      service.dispose();
    },
  );
  group('command order', () {
    test(
      'the socket command carries the order, and so does REST once known',
      () async {
        final socket = RecordingSocket();
        final dio = RecordingDio();
        final service = CompositeCommandService(
          socketService: socket,
          dispatch: CommandDispatchService(socketService: socket),
          dio: dio,
          commandOrder: PropertyCommandOrder(session: 'session'),
        );
        unawaited(service.send(deviceId: 'group', properties: targets));
        await Future<void>.delayed(Duration.zero);
        expect(socket.sentPayload?['order'], {
          'session': 'session',
          'sequence': 1,
        });
        socket.ack!(SocketCommandResponseModel(status: true, message: 'ok'));
        await Future<void>.delayed(Duration.zero);

        // The gateway reads the order, so REST keeps it.
        socket.connected = false;
        await service.send(deviceId: 'group', properties: targets);
        expect(dio.calls, 1);
        expect(dio.sentRequest?['order'], {
          'session': 'session',
          'sequence': 2,
        });
        service.dispose();
      },
    );

    test('REST leaves the order out for a gateway not known yet', () async {
      final socket = RecordingSocket()..connected = false;
      final dio = RecordingDio();
      final service = CompositeCommandService(
        socketService: socket,
        dispatch: CommandDispatchService(socketService: socket),
        dio: dio,
        commandOrder: PropertyCommandOrder(session: 'session'),
      );

      await service.send(deviceId: 'group', properties: targets);

      expect(dio.calls, 1);
      expect(dio.sentRequest?.containsKey('order'), isFalse);
      expect(dio.sentRequest?['properties'], isNotEmpty);
      service.dispose();
    });

    test('an older gateway gets the command again without the order', () async {
      final socket = RecordingSocket();
      final service = CompositeCommandService(
        socketService: socket,
        dispatch: CommandDispatchService(socketService: socket),
        dio: RecordingDio(),
        commandOrder: PropertyCommandOrder(session: 'session'),
      );
      final sending = service.send(deviceId: 'group', properties: targets);
      await Future<void>.delayed(Duration.zero);
      final first = socket.sentPayload!;
      socket.ack!(
        SocketCommandResponseModel(
          status: false,
          message: invalidPayloadReason,
        ),
      );
      await Future<void>.delayed(Duration.zero);

      expect(socket.sent, 2);
      expect(first.containsKey('order'), isTrue);
      expect(socket.sentPayload?.containsKey('order'), isFalse);
      expect(socket.sentPayload?['request_id'], first['request_id']);
      socket.ack!(SocketCommandResponseModel(status: true, message: 'ok'));
      await sending;
      service.dispose();
    });
  });
}
