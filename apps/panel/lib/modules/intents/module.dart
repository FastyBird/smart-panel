import 'package:flutter/foundation.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/intents/constants.dart';
import 'package:fastybird_smart_panel/modules/intents/models/intents/intent.dart';
import 'package:fastybird_smart_panel/modules/intents/repositories/intents.dart';
import 'package:fastybird_smart_panel/modules/intents/service.dart';

class IntentsModuleService {
  final SocketService _socketService;

  late IntentsRepository _intentsRepository;
  late IntentOverlayService _intentOverlayService;

  bool _isLoading = true;
  List<String> _events = const [];

  IntentsModuleService({required SocketService socketService})
    : _socketService = socketService {
    _intentsRepository = IntentsRepository();

    _intentOverlayService = IntentOverlayService(
      intentsRepository: _intentsRepository,
    );

    locator.registerSingleton<IntentsRepository>(_intentsRepository);
    locator.registerSingleton<IntentOverlayService>(_intentOverlayService);
  }

  Future<void> initialize({bool scoped = false}) async {
    _isLoading = true;

    await _intentOverlayService.initialize();

    _isLoading = false;

    _events = scoped
        ? const [
            IntentsModuleConstants.intentCreatedEvent,
            IntentsModuleConstants.intentCompletedEvent,
            IntentsModuleConstants.intentExpiredEvent,
          ]
        : const [IntentsModuleConstants.moduleWildcardEvent];
    for (final event in _events) {
      _socketService.registerEventHandler(event, _socketEventHandler);
    }

    // Scoped results follow this display across assignments. Keep pending
    // intents until their own completion or bounded local expiration.
    if (!scoped) {
      _socketService.addConnectionListener(_handleConnectionChange);
    }

    if (kDebugMode) {
      debugPrint('[INTENTS MODULE] Module was successfully initialized');
    }
  }

  bool get isLoading => _isLoading;

  void dispose() {
    for (final event in _events) {
      _socketService.unregisterEventHandler(event, _socketEventHandler);
    }
    _socketService.removeConnectionListener(_handleConnectionChange);

    if (locator.isRegistered<IntentOverlayService>()) {
      _intentOverlayService.dispose();
      locator.unregister<IntentOverlayService>();
    }
    if (locator.isRegistered<IntentsRepository>()) {
      _intentsRepository.dispose();
      locator.unregister<IntentsRepository>();
    }
  }

  /// Handle socket connection state changes
  void _handleConnectionChange(bool isConnected) {
    if (!isConnected) {
      // Socket disconnected - clear all intents to prevent stale locks
      if (kDebugMode) {
        debugPrint(
          '[INTENTS MODULE] Socket disconnected, clearing all intents',
        );
      }
      _intentsRepository.clearAll();
    }
  }

  /// ////////////////
  /// SOCKET HANDLERS
  /// ////////////////

  void _socketEventHandler(String event, Map<String, dynamic> payload) {
    /// Intent CREATED
    if (event == IntentsModuleConstants.intentCreatedEvent) {
      _handleIntentCreated(payload);

      /// Intent COMPLETED
    } else if (event == IntentsModuleConstants.intentCompletedEvent) {
      _handleIntentCompleted(payload);

      /// Intent EXPIRED
    } else if (event == IntentsModuleConstants.intentExpiredEvent) {
      _handleIntentExpired(payload);
    }
  }

  /// Handle intent.created event
  void _handleIntentCreated(Map<String, dynamic> payload) {
    try {
      final intent = IntentModel.fromJson(payload);
      final remaining = intent.expiresAt.difference(DateTime.now());
      // Insertion replaces local overlays and the target index. A delayed
      // creation must not displace a newer command, even momentarily.
      if (!intent.isPending || remaining <= Duration.zero) return;

      if (!_intentsRepository.insert(intent)) return;
      // Give a live intent's completion time to arrive before local cleanup.
      _intentsRepository.scheduleExpiration(
        intent.id,
        remaining + const Duration(milliseconds: 500),
      );

      if (kDebugMode) {
        debugPrint('[INTENTS MODULE] Intent created: ${intent.id}');
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[INTENTS MODULE] Failed to parse intent.created: $e');
      }
    }
  }

  /// Handle intent.completed event
  void _handleIntentCompleted(Map<String, dynamic> payload) {
    try {
      final intentId = payload['intent_id'] as String;

      // Store results for failure indicators
      _intentsRepository.storeResultsFromJson(payload);

      _intentsRepository.remove(intentId);

      if (kDebugMode) {
        debugPrint('[INTENTS MODULE] Intent completed: $intentId');
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[INTENTS MODULE] Failed to parse intent.completed: $e');
      }
    }
  }

  /// Handle intent.expired event
  void _handleIntentExpired(Map<String, dynamic> payload) {
    try {
      final intentId = payload['intent_id'] as String;

      _intentsRepository.remove(intentId);

      if (kDebugMode) {
        debugPrint('[INTENTS MODULE] Intent expired: $intentId');
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[INTENTS MODULE] Failed to parse intent.expired: $e');
      }
    }
  }
}
