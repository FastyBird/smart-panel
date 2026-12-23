import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/command_dispatch.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:flutter_test/flutter_test.dart';

/// Like the real socket: the call returns only with the acknowledgement.
class _SilentSocket extends SocketService {
  int sent = 0;
  Function(SocketCommandResponseModel?)? ack;

  @override
  bool get isConnected => true;

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) {
    sent++;
    ack = onAck;

    return Completer<void>().future;
  }
}

void main() {
  late _SilentSocket socket;
  late CommandDispatchService service;
  late int apiCalls;
  CommandDispatchResult? result;

  setUp(() {
    socket = _SilentSocket();
    service = CommandDispatchService(socketService: socket);
    apiCalls = 0;
    result = null;
  });

  void dispatch() {
    service
        .dispatch<Map<String, dynamic>>(
      event: 'event',
      handler: 'handler',
      payload: const {},
      apiFallback: () async {
        apiCalls++;

        return {};
      },
    )
        .then((value) {
      result = value;
    });
  }

  test('ends without an acknowledgement and does not send the command again',
      () {
    fakeAsync((async) {
      dispatch();
      async.elapse(kWebSocketCommandTimeout - const Duration(seconds: 1));
      expect(result, isNull);

      async.elapse(const Duration(seconds: 1));

      expect(result?.success, isFalse);
      expect(result?.answered, isFalse);
      expect(socket.sent, 1);
      expect(apiCalls, 0);

      // An answer that comes too late is ignored.
      socket.ack!(SocketCommandResponseModel(status: true, message: 'ok'));
      expect(result?.success, isFalse);
    });
  });

  test('accepts the answer of a device that needs 25 seconds', () {
    fakeAsync((async) {
      dispatch();
      async.elapse(const Duration(seconds: 25));
      socket.ack!(SocketCommandResponseModel(status: true, message: 'ok'));
      async.flushMicrotasks();

      expect(result?.success, isTrue);
      expect(apiCalls, 0);
    });
  });

  test('reports a refused command and does not repeat it through the API', () {
    fakeAsync((async) {
      dispatch();
      socket.ack!(SocketCommandResponseModel(status: false, message: 'no'));
      async.flushMicrotasks();

      expect(result?.success, isFalse);
      expect(result?.reason, 'no');
      expect(result?.channel, CommandDispatchChannel.websocket);
      expect(apiCalls, 0);
    });
  });

  test('uses the API when the connection was lost before sending', () {
    fakeAsync((async) {
      dispatch();
      socket.ack!(SocketCommandResponseModel(
        status: false,
        message: 'Socket not connected',
        sent: false,
      ));
      async.flushMicrotasks();

      expect(result?.success, isTrue);
      expect(result?.channel, CommandDispatchChannel.api);
      expect(apiCalls, 1);
    });
  });

  void dispatchComposite(ApiFallbackCallback<Map<String, dynamic>> api) {
    service
        .dispatchComposite(
      event: 'event',
      handler: 'handler',
      payload: const {},
      apiFallback: () {
        apiCalls++;

        return api();
      },
    )
        .then((value) {
      result = value;
    });
  }

  final notSent = SocketCommandResponseModel(
    status: false,
    message: 'Socket not connected',
    sent: false,
  );

  test('uses the API for a group command that was not sent', () {
    fakeAsync((async) {
      dispatchComposite(() async => {});
      socket.ack!(notSent);
      async.flushMicrotasks();

      expect(result?.success, isTrue);
      expect(result?.channel, CommandDispatchChannel.api);
      expect(apiCalls, 1);
    });
  });

  test('does not repeat a refused group command through the API', () {
    fakeAsync((async) {
      dispatchComposite(() async => {});
      socket.ack!(SocketCommandResponseModel(status: false, message: 'no'));
      async.flushMicrotasks();

      expect(result?.success, isFalse);
      expect(result?.answered, isTrue);
      expect(apiCalls, 0);
    });
  });

  test('tells an API request without an answer from a failed one', () {
    const ownError = {'status': 'error', 'request_id': 'b27b7c58'};

    for (final (type, cause, status, body, answered) in [
      (DioExceptionType.receiveTimeout, null, null, null, false),
      (DioExceptionType.sendTimeout, null, null, null, false),
      (
        DioExceptionType.unknown,
        const HttpException('closed'),
        null,
        null,
        false,
      ),
      (
        DioExceptionType.unknown,
        const SocketException('reset'),
        null,
        null,
        false,
      ),
      (DioExceptionType.badResponse, null, 502, null, false),
      (DioExceptionType.badResponse, null, 503, '<html></html>', false),
      (DioExceptionType.badResponse, null, 504, null, false),
      (DioExceptionType.badResponse, null, 500, ownError, true),
      (DioExceptionType.badResponse, null, 503, ownError, true),
      (DioExceptionType.badResponse, null, 404, null, true),
      (DioExceptionType.connectionTimeout, null, null, null, true),
      (
        DioExceptionType.connectionError,
        const SocketException('refused'),
        null,
        null,
        true,
      ),
    ]) {
      fakeAsync((async) {
        dispatchComposite(
          () => throw DioException(
            requestOptions: RequestOptions(path: ''),
            type: type,
            error: cause,
            response: status == null
                ? null
                : Response(
                    requestOptions: RequestOptions(path: ''),
                    statusCode: status,
                    data: body,
                  ),
          ),
        );
        socket.ack!(notSent);
        async.flushMicrotasks();

        expect(result?.success, isFalse);
        expect(result?.answered, answered, reason: '$type $cause $status $body');
      });
    }
  });
}
