import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:flutter/foundation.dart';

class SecurityStatusRepository extends ChangeNotifier {
	final Dio _dio;

	Future<void> Function()? refreshSnapshot;

	SecurityStatusModel _status = SecurityStatusModel.empty;

	SecurityStatusRepository({required Dio dio}) : _dio = dio;

	// Independent alarm activation and clearance outrank an older HTTP read.
	bool _liveSinceRead = false;
	void beginRead() => _liveSinceRead = false;

	void stageSnapshot(SnapshotBatch batch, SecurityStatusModel next) {
		batch.replace(() {
			if (!_liveSinceRead) _status = next;
		}, notifyListeners);
	}

	SecurityStatusModel get status => _status;

	Map<String, dynamic> _unwrapPayload(Map<String, dynamic> json) {
		return json.containsKey('data') && json['data'] is Map<String, dynamic>
			? json['data'] as Map<String, dynamic>
			: json;
	}

	Future<void> fetchStatus() async {
		final refresh = refreshSnapshot;
		if (refresh != null) return refresh();
		try {
			final response = await _dio.get('/modules/security/status');

			if (response.statusCode == 200 && response.data != null) {
				final data = response.data is Map<String, dynamic>
					? response.data as Map<String, dynamic>
					: <String, dynamic>{};

				_status = SecurityStatusModel.fromJson(_unwrapPayload(data));
				notifyListeners();
			}
		} catch (e) {
			if (kDebugMode) {
				debugPrint('[SECURITY MODULE] Error fetching security status: $e');
			}
		}
	}

	Future<void> acknowledgeAlert(String alertId) async {
		if (alertId.startsWith('snapshot:')) {
			throw StateError('A summary has no addressable alert ID');
		}
		final response = await _dio.patch('/modules/security/alerts/$alertId/ack', data: <String, dynamic>{});

		if (response.statusCode != null && response.statusCode! >= 200 && response.statusCode! < 300) {
			await fetchStatus();
		}
	}

	Future<void> acknowledgeAllAlerts() async {
		final response = await _dio.patch('/modules/security/alerts/ack', data: <String, dynamic>{});

		if (response.statusCode != null && response.statusCode! >= 200 && response.statusCode! < 300) {
			await fetchStatus();
		}
	}

	void updateFromJson(Map<String, dynamic> json) {
		try {
			final data = _unwrapPayload(json);
			_status = SecurityStatusModel.fromJson({
				...data,
				if (data['active_alerts'] is List)
					'active_alerts': [
						for (final (index, alert) in (data['active_alerts'] as List).indexed)
							{'id': 'snapshot:${alert['timestamp']}:$index', ...alert as Map<String, dynamic>},
					],
			});
			_liveSinceRead = true;
			notifyListeners();
		} catch (e) {
			if (kDebugMode) {
				debugPrint('[SECURITY MODULE] Error parsing security status update: $e');
			}
		}
	}
}
