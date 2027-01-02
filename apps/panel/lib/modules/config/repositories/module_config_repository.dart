import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/modules/config/models/model.dart';
import 'package:flutter/foundation.dart';

class ModuleConfigRepository<T extends Model> extends ChangeNotifier {
  final String _moduleName;
  final ApiClient _apiClient;
  final Dio _dio;
  final T Function(Map<String, dynamic>) _fromJson;
  final Future<bool> Function(String name, Map<String, dynamic> data)? _updateHandler;

  T? _data;
  int _revision = 0;
  int _accepted = 0;
  int _changedAt = 0;
  T Function(T)? _latestChange;

  ModuleConfigRepository({
    required String moduleName,
    required ApiClient apiClient,
    required Dio dio,
    required T Function(Map<String, dynamic>) fromJson,
    Future<bool> Function(String name, Map<String, dynamic> data)? updateHandler,
  })  : _moduleName = moduleName,
        _apiClient = apiClient,
        _dio = dio,
        _fromJson = fromJson,
        _updateHandler = updateHandler;

  T? get data => _data;

  T? getItem() => _data;

  Future<void> fetchConfiguration() async {
    final revision = ++_revision;
    return _handleApiCall(() async {
      final response = await _apiClient.configurationModule.getConfigModuleConfigModule(
        module: _moduleName,
      );
      // Only a successful newer read or mutation can supersede this response.
      if (_data != null && revision <= _accepted) return;

      // Extract the actual config data from the response
      final rawResponse = response.response.data;
      if (rawResponse is Map<String, dynamic> &&
          rawResponse['data'] is Map<String, dynamic>) {
        final configData = rawResponse['data'] as Map<String, dynamic>;
        _accept(configData, revision);
      }
    }, 'fetch configuration');
  }

  void applyChange(T Function(T) update) {
    // Protocol 1 sends an absolute mode. Keep only the latest assignment
    // so an older PATCH can still contribute its other settings.
    _latestChange = update;
    _changedAt = ++_revision;
    final current = _data;
    if (current == null) return;
    _data = update(current);
    notifyListeners();
  }

  void insertConfiguration(Map<String, dynamic> json) {
    // A first seed has no request start time. Preserve any buffered delta.
    _accept(json, _data == null ? 0 : ++_revision);
  }

  void _accept(Map<String, dynamic> json, int revision) {
    try {
      final model = _fromJson(json);
      final change = _latestChange;
      final newData = change != null && revision < _changedAt
          ? change(model)
          : model;
      if (revision >= _changedAt) _latestChange = null;
      if (revision > _accepted) _accepted = revision;

      if (_data != newData) {
        if (kDebugMode) {
          debugPrint(
            '[CONFIG MODULE] Configuration for $_moduleName was successfully updated',
          );
        }

        _data = newData;
        notifyListeners();
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[CONFIG MODULE] Configuration model for $_moduleName could not be created: ${e.toString()}',
        );
      }

      rethrow;
    }
  }

  Future<bool> updateConfiguration(Map<String, dynamic> data) async {
    if (_updateHandler != null) {
      try {
        return await _updateHandler(_moduleName, data);
      } catch (e) {
        rethrow;
      }
    }

    // Default update logic using API
    return await _updateConfigurationRaw(data);
  }

  /// Updates configuration directly via API, bypassing the update handler.
  /// This should be used by update handlers to avoid infinite recursion.
  Future<bool> updateConfigurationRaw(Map<String, dynamic> requestBody) async {
    return await _updateConfigurationRaw(requestBody);
  }

  Future<bool> _updateConfigurationRaw(Map<String, dynamic> requestBody) async {
    return await _handleApiCall(() async {
      // Create request body with data field
      final body = <String, dynamic>{
        'data': requestBody,
      };

      // Build the URL
      final url = '/modules/config/config/module/$_moduleName';

      try {
        final revision = ++_revision;
        final response = await _dio.patch<Map<String, dynamic>>(
          url,
          data: body,
          options: Options(
            headers: {'Content-Type': 'application/json'},
          ),
        );

        // Extract the actual config data from the response
        final rawResponse = response.data;
        if (rawResponse is Map<String, dynamic> &&
            rawResponse['data'] is Map<String, dynamic>) {
          final configData = rawResponse['data'] as Map<String, dynamic>;
          if (revision > _accepted) _accept(configData, revision);
        }

        return true;
      } catch (e) {
        if (kDebugMode) {
          debugPrint(
            '[CONFIG MODULE][UPDATE CONFIGURATION] Error making PATCH request for $_moduleName: ${e.toString()}',
          );
        }
        rethrow;
      }
    }, 'update configuration');
  }

  Future<TResult> _handleApiCall<TResult>(
    Future<TResult> Function() apiCall,
    String operation,
  ) async {
    try {
      return await apiCall();
    } on DioException catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[CONFIG MODULE][${operation.toUpperCase()}] API error for $_moduleName: ${e.response?.statusCode} - ${e.message}',
        );
      }

      throw Exception('Failed to call backend service');
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[CONFIG MODULE][${operation.toUpperCase()}] Unexpected error for $_moduleName: ${e.toString()}',
        );
      }

      throw Exception('Unexpected error when calling backend service');
    }
  }
}
