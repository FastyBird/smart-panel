import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/security/constants.dart';
import 'package:fastybird_smart_panel/modules/security/repositories/security_events.dart';
import 'package:fastybird_smart_panel/modules/security/repositories/security_status.dart';
import 'package:flutter/foundation.dart';

class SecurityModuleService {
	final SocketService _socketService;
	late final SecurityStatusRepository _statusRepository;
	late final SecurityEventsRepository _eventsRepository;

	SecurityModuleService({
		required Dio dio,
		required SocketService socketService,
	}) : _socketService = socketService {
		_statusRepository = SecurityStatusRepository(dio: dio);
		_eventsRepository = SecurityEventsRepository(dio: dio);
	}

	SecurityStatusRepository get statusRepository => _statusRepository;
	SecurityEventsRepository get eventsRepository => _eventsRepository;

	/// Re-fetch security status and events.
	Future<void> refresh() async {
		try {
			await _statusRepository.fetchStatus();
		} catch (_) {}

		try {
			await _eventsRepository.fetchEvents();
		} catch (_) {}
	}

	Future<void> initialize({bool scoped = false}) async {
		if (scoped) {
			_socketService.registerEventHandler(
				SecurityModuleConstants.securityStatusEvent,
				_onSecurityStatusEvent,
			);
			return;
		}
		try {
			await _statusRepository.fetchStatus();
		} catch (e) {
			if (kDebugMode) {
				debugPrint('[SECURITY MODULE] Error during initialization: $e');
			}
		}

		try {
			await _eventsRepository.fetchEvents();
		} catch (e) {
			if (kDebugMode) {
				debugPrint('[SECURITY MODULE] Error fetching security events: $e');
			}
		}

		_socketService.registerEventHandler(
			SecurityModuleConstants.securityStatusEvent,
			_onSecurityStatusEvent,
		);
	}

	void _onSecurityStatusEvent(String event, Map<String, dynamic> payload) {
		if (kDebugMode) {
			debugPrint('[SECURITY MODULE] Security status event received');
		}
		_statusRepository.updateFromJson(payload);
	}

	void dispose() {
		_socketService.unregisterEventHandler(
			SecurityModuleConstants.securityStatusEvent,
			_onSecurityStatusEvent,
		);
	}
}
