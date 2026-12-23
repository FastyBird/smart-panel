import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:flutter/foundation.dart';

/// How long a command waits for its answer. It is longer than the gateway may
/// work on one command (30 seconds), so a slow device is not reported as failed.
const Duration kWebSocketCommandTimeout = Duration(seconds: 35);

/// Result of a command dispatch operation
class CommandDispatchResult {
  final bool success;
  final String? reason;
  final Map<String, dynamic>? data;
  final CommandDispatchChannel channel;

  /// False when the command was sent and no usable answer came back. The
  /// gateway may have run it, so it must not be sent again.
  final bool answered;

  /// False when the command certainly never reached the gateway.
  final bool sent;

  CommandDispatchResult({
    required this.success,
    this.reason,
    this.data,
    required this.channel,
    this.answered = true,
    this.sent = true,
  });
}

/// Channel used for command dispatch
enum CommandDispatchChannel {
  websocket,
  api,
}

/// Callback type for API fallback execution
typedef ApiFallbackCallback<T> = Future<T?> Function();

/// Whether the server may have run a request that ended with [error].
///
/// It may when the connection was open and no answer of the server itself came
/// back. A connection that could not be opened carried nothing.
bool mayHaveReachedServer(Object error) {
  if (error is! DioException) return false;

  return switch (error.type) {
    DioExceptionType.connectionTimeout => false,
    // Dio uses this type with a socket error only while it opens the connection.
    DioExceptionType.connectionError => error.error is! SocketException,
    // A proxy in front of the server may have lost it after passing the request.
    DioExceptionType.badResponse =>
      (error.response?.statusCode ?? 0) >= HttpStatus.internalServerError &&
          !_isServerAnswer(error.response?.data),
    // Dio does not name a connection that was lost after the request was sent.
    DioExceptionType.unknown => error.error is! HandshakeException,
    _ => true,
  };
}

/// Whether an error body was written by the server itself and not by a proxy.
bool _isServerAnswer(Object? body) =>
    body is Map && body['status'] == 'error' && body['request_id'] is String;

/// Service for dispatching commands with WebSocket primary and API fallback.
///
/// This service provides a unified interface for sending commands to the backend,
/// automatically routing through WebSocket when available and falling back to
/// REST API when WebSocket is disconnected. A command the gateway has received is
/// never repeated through the API, whatever its answer says: a failed one may
/// have changed some of its devices already.
///
/// Usage example:
/// ```dart
/// final result = await commandDispatch.dispatch(
///   event: 'SpacesModule.LightingIntent',
///   handler: 'SpacesModule.LightingIntentHandler',
///   payload: {'spaceId': 'abc', 'intent': {...}},
///   apiFallback: () => apiClient.executeLightingIntent(...),
/// );
/// ```
class CommandDispatchService {
  final SocketService _socketService;

  CommandDispatchService({
    required SocketService socketService,
  }) : _socketService = socketService;

  /// Check if WebSocket is currently connected
  bool get isWebSocketConnected => _socketService.isConnected;

  /// Dispatch a command through WebSocket if connected, otherwise use API fallback.
  ///
  /// [event] - The WebSocket event name to emit
  /// [handler] - The expected handler name for acknowledgment validation
  /// [payload] - The command payload data
  /// [apiFallback] - Function to call for API fallback when WebSocket is unavailable
  ///
  /// Returns [CommandDispatchResult] with success status and response data.
  Future<CommandDispatchResult> dispatch<T>({
    required String event,
    required String handler,
    required Map<String, dynamic> payload,
    required ApiFallbackCallback<T> apiFallback,
    T Function(Map<String, dynamic>)? parseResponse,
  }) async {
    // Try WebSocket first if connected
    if (_socketService.isConnected) {
      try {
        final result = await _dispatchViaWebSocket(
          event: event,
          handler: handler,
          payload: payload,
        );

        if (result.sent) {
          return result;
        }

        if (kDebugMode) {
          debugPrint(
            '[COMMAND DISPATCH] WebSocket command not sent (${result.reason}), trying API fallback',
          );
        }
      } catch (e) {
        if (kDebugMode) {
          debugPrint('[COMMAND DISPATCH] WebSocket error: $e');
        }

        // The error does not tell whether the command was sent.
        return CommandDispatchResult(
          success: false,
          reason: e.toString(),
          channel: CommandDispatchChannel.websocket,
          answered: false,
        );
      }
    } else {
      if (kDebugMode) {
        debugPrint(
          '[COMMAND DISPATCH] WebSocket not connected, using API fallback',
        );
      }
    }

    // Fall back to API
    return _dispatchViaApi(apiFallback);
  }

  /// Dispatch command via WebSocket with acknowledgment
  Future<CommandDispatchResult> _dispatchViaWebSocket({
    required String event,
    required String handler,
    required Map<String, dynamic> payload,
  }) {
    final completer = Completer<CommandDispatchResult>();

    // Not awaited: the call returns only with the acknowledgement, which never
    // comes when the connection drops. The time limit has to run meanwhile.
    final sending = _socketService.sendCommand(
      event,
      payload,
      handler,
      onAck: (SocketCommandResponseModel? response) {
        if (completer.isCompleted) return;
        if (response == null) {
          completer.complete(CommandDispatchResult(
            success: false,
            reason: 'No response received',
            channel: CommandDispatchChannel.websocket,
            answered: false,
          ));
        } else if (response.status == false) {
          completer.complete(CommandDispatchResult(
            success: false,
            reason: response.message,
            data: response.data,
            channel: CommandDispatchChannel.websocket,
            sent: response.sent,
          ));
        } else {
          completer.complete(CommandDispatchResult(
            success: true,
            reason: response.message,
            data: response.data,
            channel: CommandDispatchChannel.websocket,
          ));
        }
      },
    );

    unawaited(
      sending.catchError((Object error, StackTrace stackTrace) {
        if (!completer.isCompleted) completer.completeError(error, stackTrace);
      }),
    );

    // Add timeout for WebSocket response
    return completer.future.timeout(
      kWebSocketCommandTimeout,
      onTimeout: () {
        if (kDebugMode) {
          debugPrint('[COMMAND DISPATCH] WebSocket command timed out');
        }
        return CommandDispatchResult(
          success: false,
          reason: 'WebSocket command timed out',
          channel: CommandDispatchChannel.websocket,
          answered: false,
        );
      },
    );
  }

  /// Composite execution can consume the backend's full 30-second parent budget.
  /// A failed or timed-out socket acknowledgement cannot be safely replayed.
  Future<CommandDispatchResult> dispatchComposite({
    required String event,
    required String handler,
    required Map<String, dynamic> payload,
    required ApiFallbackCallback<Map<String, dynamic>> apiFallback,
  }) async {
    if (_socketService.isConnected) {
      try {
        final result = await _dispatchViaWebSocket(
          event: event,
          handler: handler,
          payload: payload,
        );

        // The connection was lost before sending, so nothing is replayed.
        if (result.sent) {
          return result;
        }
      } catch (error) {
        return CommandDispatchResult(
          success: false,
          reason: error.toString(),
          channel: CommandDispatchChannel.websocket,
          answered: false,
        );
      }
    }
    try {
      return await _dispatchViaApi(apiFallback)
          .timeout(const Duration(seconds: 35));
    } catch (error) {
      return CommandDispatchResult(
        success: false,
        reason: error.toString(),
        channel: CommandDispatchChannel.api,
        answered: false,
      );
    }
  }

  /// Dispatch command via API fallback
  Future<CommandDispatchResult> _dispatchViaApi<T>(
    ApiFallbackCallback<T> apiFallback,
  ) async {
    try {
      final result = await apiFallback();

      if (result != null) {
        return CommandDispatchResult(
          success: true,
          data: result is Map<String, dynamic> ? result : null,
          channel: CommandDispatchChannel.api,
        );
      } else {
        return CommandDispatchResult(
          success: false,
          reason: 'API call returned null',
          channel: CommandDispatchChannel.api,
        );
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[COMMAND DISPATCH] API fallback error: $e');
      }
      return CommandDispatchResult(
        success: false,
        reason: e.toString(),
        channel: CommandDispatchChannel.api,
        answered: !mayHaveReachedServer(e),
      );
    }
  }

  /// Dispatch a command exclusively via WebSocket (no API fallback).
  ///
  /// Use this when you only want to use WebSocket and don't have an API fallback.
  /// Returns null if WebSocket is not connected.
  Future<CommandDispatchResult?> dispatchWebSocketOnly({
    required String event,
    required String handler,
    required Map<String, dynamic> payload,
  }) async {
    if (!_socketService.isConnected) {
      if (kDebugMode) {
        debugPrint(
          '[COMMAND DISPATCH] WebSocket not connected, command not sent',
        );
      }
      return null;
    }

    return _dispatchViaWebSocket(
      event: event,
      handler: handler,
      payload: payload,
    );
  }
}
