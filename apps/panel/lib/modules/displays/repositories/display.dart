import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_display_home_mode.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_req_update_display.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_update_display.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_update_display_distance_unit.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_update_display_home_mode.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_update_display_number_format.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_update_display_precipitation_unit.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_update_display_pressure_unit.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_update_display_temperature_unit.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_update_display_wind_speed_unit.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/core/utils/jwt.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:flutter/foundation.dart';

/// Result of fetching current display
enum FetchDisplayResult {
  /// Display fetched successfully
  success,
  /// Authentication failed (token invalid/expired)
  authenticationFailed,
  /// Display not found
  notFound,
  /// Network or other error
  error,
}

/// Result of token refresh
enum TokenRefreshResult {
  /// Token refreshed successfully
  success,
  /// Token refresh failed, or its answer did not arrive in time
  failed,
}

/// Callback type for persisting the refreshed token
typedef TokenPersistCallback = Future<void> Function(String newToken);

/// Callback type for getting the current token
typedef GetCurrentTokenCallback = String? Function();

class DisplayRepository extends ChangeNotifier {
  /// How long before its expiry the token is replaced. An expired one can not
  /// be refreshed any more, the display would have to be paired again.
  static const Duration tokenRefreshWindow = Duration(days: 30);

  /// The backend repeats the answer to a refresh for 60 seconds. All attempts
  /// fit into that time, so a lost answer does not cost the pairing.
  static const int _tokenRefreshAttempts = 3;
  static const Duration _tokenRefreshTimeout = Duration(seconds: 10);
  static const Duration _tokenRefreshRetryDelay = Duration(seconds: 5);

  /// The pause between further attempts for a token that was refused
  static const Duration _refusedTokenRetryDelay = Duration(minutes: 1);

  /// The least time between two refreshes ahead of the expiry. When the clock
  /// of the display is wrong, a new token can look like an expiring one too.
  static const Duration _tokenRefreshPause = Duration(days: 1);

  final ApiClient _apiClient;
  final Dio _dio;
  TokenPersistCallback? _tokenPersistCallback;
  GetCurrentTokenCallback? _getCurrentTokenCallback;

  // Expose for interceptor access
  Dio get dio => _dio;

  /// Get the current token using the callback (for interceptor use)
  String? getCurrentToken() => _getCurrentTokenCallback?.call();

  DisplayModel? _display;
  bool _isLoading = false;
  Future<TokenRefreshResult>? _tokenRefresh;
  Stopwatch? _sinceTokenRefresh;

  /// The token the socket was refused with, the one that replaced it, and the
  /// one the backend refused to replace
  String? _refusedToken;
  String? _refusedTokenReplacement;
  String? _irreplaceableToken;

  /// How long a doorbell overlay save may take. Nothing else limits it.
  static const _doorbellOverlayPatience = Duration(seconds: 10);

  /// The doorbell overlay save that the next one waits for; it never fails.
  Future<bool> _doorbellOverlaySave = Future.value(true);

  /// Counts the displays received from the backend.
  int _received = 0;

  DisplayRepository({
    required ApiClient apiClient,
    required Dio dio,
  })  : _apiClient = apiClient,
        _dio = dio;

  /// Set callbacks for token management
  void setTokenCallbacks({
    required TokenPersistCallback onTokenRefreshed,
    required GetCurrentTokenCallback getCurrentToken,
  }) {
    _tokenPersistCallback = onTokenRefreshed;
    _getCurrentTokenCallback = getCurrentToken;
  }

  DisplayModel? get display => _display;

  bool get isLoading => _isLoading;

  bool get hasDisplay => _display != null;

  // Display settings getters
  bool get hasDarkMode => _display?.darkMode ?? false;

  int get brightness => _display?.brightness ?? 100;

  int get screenLockDuration => _display?.screenLockDuration ?? 30;

  bool get hasScreenSaver => _display?.screenSaver ?? true;

  /// Whether a doorbell's ring wakes this display and shows on it.
  bool get hasDoorbellOverlay => _display?.doorbellOverlay ?? true;

  // Audio settings getters
  bool get audioOutputSupported => _display?.audioOutputSupported ?? false;

  bool get audioInputSupported => _display?.audioInputSupported ?? false;

  bool get hasSpeakerEnabled => _display?.speaker ?? false;

  int get speakerVolume => _display?.speakerVolume ?? 50;

  bool get hasMicrophoneEnabled => _display?.microphone ?? false;

  int get microphoneVolume => _display?.microphoneVolume ?? 50;

  // Grid settings getters
  int get rows => _display?.rows ?? 12;

  int get cols => _display?.cols ?? 24;

  double get unitSize => _display?.unitSize ?? 120.0;

  // Home page settings getters
  HomeMode get homeMode => _display?.homeMode ?? HomeMode.autoSpace;

  String? get homePageId => _display?.homePageId;

  String? get resolvedHomePageId => _display?.resolvedHomePageId;

  // Unit override getters (null = use system default)
  NumberFormatSetting? get numberFormat => _display?.numberFormat;

  TemperatureUnit? get temperatureUnit => _display?.temperatureUnit;

  WindSpeedUnit? get windSpeedUnit => _display?.windSpeedUnit;

  PressureUnit? get pressureUnit => _display?.pressureUnit;

  PrecipitationUnit? get precipitationUnit => _display?.precipitationUnit;

  DistanceUnit? get distanceUnit => _display?.distanceUnit;

  // Weather location override (null = use primary from weather config)
  String? get weatherLocationId => _display?.weatherLocationId;

  /// Set display data from registration response
  /// Pass null to clear the display model
  void setDisplay(DisplayModel? display) {
    _display = display;
    _received++;
    notifyListeners();
  }

  /// Insert display configuration from JSON (e.g., from socket event)
  void insertDisplay(Map<String, dynamic> json) {
    try {
      final newDisplay = DisplayModel.fromJson(json);
      _received++;

      if (_display != newDisplay) {
        if (kDebugMode) {
          debugPrint(
            '[DISPLAYS MODULE] Display configuration was successfully updated',
          );
        }

        _display = newDisplay;
        notifyListeners();
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Display model could not be created: $e',
        );
      }
    }
  }

  /// Refresh the display token once it is close to its expiry.
  ///
  /// The expiry is read from the token itself, so this also works for a token
  /// that was issued before the panel knew about it. When the refresh fails, the
  /// token is kept and the next call tries again.
  Future<void> refreshExpiringToken() async {
    for (var attempt = 1; attempt <= _tokenRefreshAttempts; attempt++) {
      final sinceRefresh = _sinceTokenRefresh;

      if (!_isTokenExpiring() ||
          (sinceRefresh != null && sinceRefresh.elapsed < _tokenRefreshPause)) {
        return;
      }

      if (await refreshToken() == TokenRefreshResult.success) {
        return;
      }

      if (attempt < _tokenRefreshAttempts) {
        await Future<void>.delayed(_tokenRefreshRetryDelay);
      }
    }
  }

  bool _isTokenExpiring() {
    final token = getCurrentToken();
    final expiry = token != null ? jwtExpiry(token) : null;

    return expiry != null &&
        expiry.difference(DateTime.now()) < tokenRefreshWindow;
  }

  /// Looks for a replacement after the backend refused the token [refused].
  ///
  /// Returns false when the pairing is lost. Only an answer of the backend tells
  /// that, so this goes on asking while there is none: a replacement may still
  /// be on its way. A replacement that is refused as well is not replaced again.
  Future<bool> replaceRefusedToken(String refused) async {
    if (refused == _refusedTokenReplacement) {
      return getCurrentToken() != refused;
    }

    _refusedToken = refused;
    _irreplaceableToken = null;

    for (var attempt = 1; getCurrentToken() == refused; attempt++) {
      await refreshToken();

      if (getCurrentToken() != refused) {
        break;
      }

      // The refusal of an earlier attempt may have arrived after its timeout
      if (_irreplaceableToken == refused) {
        return false;
      }

      await Future<void>.delayed(
        attempt < _tokenRefreshAttempts
            ? _tokenRefreshRetryDelay
            : _refusedTokenRetryDelay,
      );

      if (_irreplaceableToken == refused) {
        return getCurrentToken() != refused;
      }
    }

    return true;
  }

  /// Refresh the display token. A call made while a refresh is running waits for
  /// that one and gets its result.
  Future<TokenRefreshResult> refreshToken() {
    // An answer that arrives after the timeout is still used: the backend has
    // replaced the token by then
    return _tokenRefresh ??= _refreshToken()
        .timeout(
      _tokenRefreshTimeout,
      onTimeout: () => TokenRefreshResult.failed,
    )
        .whenComplete(() {
      _tokenRefresh = null;
    });
  }

  Future<TokenRefreshResult> _refreshToken() async {
    final currentToken = _getCurrentTokenCallback?.call();
    if (currentToken == null) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] No current token available for refresh');
      }
      return TokenRefreshResult.failed;
    }

    try {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Attempting to refresh token...');
      }

      final response = await _apiClient.displaysModule.createDisplaysModuleDisplayRefreshToken(
        authorization: 'Bearer $currentToken',
      );

      if (response.response.statusCode == 200) {
        final newToken = response.data.data.accessToken;

        // The answer to an earlier attempt already brought this token
        if (getCurrentToken() == newToken) {
          return TokenRefreshResult.success;
        }

        // The display was reset or paired again meanwhile
        if (getCurrentToken() != currentToken) {
          return TokenRefreshResult.failed;
        }

        _sinceTokenRefresh = Stopwatch()..start();
        if (currentToken == _refusedToken) {
          _refusedTokenReplacement = newToken;
        }

        // Update the Dio headers with the new token
        _dio.options.headers['Authorization'] = 'Bearer $newToken';

        // Persist the new token using the callback
        if (_tokenPersistCallback != null) {
          await _tokenPersistCallback!(newToken);
        }

        // A reset or a new pairing while it was persisted wins as well
        if (getCurrentToken() != newToken) {
          return TokenRefreshResult.failed;
        }

        if (kDebugMode) {
          debugPrint('[DISPLAYS MODULE] Token refreshed successfully');
        }

        return TokenRefreshResult.success;
      }

      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Token refresh failed with status: ${response.response.statusCode}',
        );
      }

      return TokenRefreshResult.failed;
    } on DioException catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Token refresh failed: ${e.response?.statusCode} - ${e.message}',
        );
      }

      if (const {401, 403, 404}.contains(e.response?.statusCode)) {
        _irreplaceableToken = currentToken;
      }

      return TokenRefreshResult.failed;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Token refresh error: $e');
      }

      return TokenRefreshResult.failed;
    }
  }

  /// Fetch display from backend
  Future<bool> fetchDisplay(String displayId) async {
    _isLoading = true;
    notifyListeners();

    try {
      final response =
          await _apiClient.displaysModule.getDisplaysModuleDisplay(id: displayId);

      if (response.response.statusCode == 200) {
        final data = response.data.data;

        _display = _displayModelFromApiData(data);
        _received++;

        _isLoading = false;
        notifyListeners();

        return true;
      }

      _isLoading = false;
      notifyListeners();

      return false;
    } on DioException catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Failed to fetch display: ${e.response?.statusCode} - ${e.message}',
        );
      }

      _isLoading = false;
      notifyListeners();

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Unexpected error fetching display: $e');
      }

      _isLoading = false;
      notifyListeners();

      return false;
    }
  }

  /// Fetch current display using /modules/displays/displays/me endpoint
  /// This is used when the display has a stored token and needs to fetch its own data
  /// If authentication fails (401), it will attempt to refresh the token and retry once
  Future<FetchDisplayResult> fetchCurrentDisplay({bool retryAfterRefresh = true}) async {
    _isLoading = true;
    notifyListeners();

    try {
      final response = await _apiClient.displaysModule.getDisplaysModuleDisplayMe();

      if (response.response.statusCode == 200) {
        final data = response.data.data;

        _display = _displayModelFromApiData(data);
        _received++;

        _isLoading = false;
        notifyListeners();

        if (kDebugMode) {
          debugPrint(
            '[DISPLAYS MODULE] Successfully fetched current display: ${_display!.id}',
          );
        }

        return FetchDisplayResult.success;
      }

      _isLoading = false;
      notifyListeners();

      return FetchDisplayResult.error;
    } on DioException catch (e) {
      final statusCode = e.response?.statusCode;

      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Failed to fetch current display: $statusCode - ${e.message}',
        );
      }

      // Attempt token refresh on 401 (Unauthorized)
      if (statusCode == 401 && retryAfterRefresh) {
        if (kDebugMode) {
          debugPrint(
            '[DISPLAYS MODULE] Token expired, attempting refresh...',
          );
        }

        final refreshResult = await refreshToken();

        if (refreshResult == TokenRefreshResult.success) {
          // Retry the fetch with the new token (but don't retry again if it fails)
          return fetchCurrentDisplay(retryAfterRefresh: false);
        }

        if (kDebugMode) {
          debugPrint(
            '[DISPLAYS MODULE] Token refresh failed - token may have been revoked or deleted',
          );
        }
      }

      _isLoading = false;
      notifyListeners();

      if (statusCode == 401 || statusCode == 403) {
        // 401/403: Token invalid, revoked, or deleted
        return FetchDisplayResult.authenticationFailed;
      }

      if (statusCode == 404) {
        // 404: Display not found - display may have been deleted
        return FetchDisplayResult.notFound;
      }

      return FetchDisplayResult.error;
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Unexpected error fetching current display: $e',
        );
      }

      _isLoading = false;
      notifyListeners();

      return FetchDisplayResult.error;
    }
  }

  /// Convert API home mode enum to local HomeMode
  static HomeMode _fromApiHomeMode(DisplaysModuleDataDisplayHomeMode mode) {
    switch (mode) {
      case DisplaysModuleDataDisplayHomeMode.explicit:
        return HomeMode.explicit;
      case DisplaysModuleDataDisplayHomeMode.autoSpace:
      default:
        return HomeMode.autoSpace;
    }
  }

  /// Create a DisplayModel from API response data
  static DisplayModel _displayModelFromApiData(dynamic data) {
    return DisplayModel(
      id: data.id,
      macAddress: data.macAddress,
      version: data.version,
      build: data.build,
      name: data.name,
      screenWidth: data.screenWidth,
      screenHeight: data.screenHeight,
      pixelRatio: data.pixelRatio.toDouble(),
      unitSize: data.unitSize.toDouble(),
      rows: data.rows,
      cols: data.cols,
      darkMode: data.darkMode,
      brightness: data.brightness,
      screenLockDuration: data.screenLockDuration,
      screenSaver: data.screenSaver,
      doorbellOverlay: data.doorbellOverlay,
      audioOutputSupported: data.audioOutputSupported,
      audioInputSupported: data.audioInputSupported,
      speaker: data.speaker,
      speakerVolume: data.speakerVolume,
      microphone: data.microphone,
      microphoneVolume: data.microphoneVolume,
      spaceId: data.spaceId,
      homeMode: _fromApiHomeMode(data.homeMode),
      homePageId: data.homePageId,
      resolvedHomePageId: data.resolvedHomePageId,
      numberFormat: data.numberFormat?.json != null
          ? NumberFormatSetting.fromValue(data.numberFormat!.json!)
          : null,
      temperatureUnit: data.temperatureUnit?.json != null
          ? TemperatureUnit.fromValue(data.temperatureUnit!.json!)
          : null,
      windSpeedUnit: data.windSpeedUnit?.json != null
          ? WindSpeedUnit.fromValue(data.windSpeedUnit!.json!)
          : null,
      pressureUnit: data.pressureUnit?.json != null
          ? PressureUnit.fromValue(data.pressureUnit!.json!)
          : null,
      precipitationUnit: data.precipitationUnit?.json != null
          ? PrecipitationUnit.fromValue(data.precipitationUnit!.json!)
          : null,
      distanceUnit: data.distanceUnit?.json != null
          ? DistanceUnit.fromValue(data.distanceUnit!.json!)
          : null,
      weatherLocationId: data.weatherLocationId,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    );
  }

  /// Convert local HomeMode to API DisplaysModuleUpdateDisplayHomeMode
  DisplaysModuleUpdateDisplayHomeMode _toApiHomeMode(HomeMode mode) {
    switch (mode) {
      case HomeMode.autoSpace:
        return DisplaysModuleUpdateDisplayHomeMode.autoSpace;
      case HomeMode.explicit:
        return DisplaysModuleUpdateDisplayHomeMode.explicit;
    }
  }

  /// Convert local NumberFormatSetting to API enum
  DisplaysModuleUpdateDisplayNumberFormat? _toApiNumberFormat(NumberFormatSetting? format) {
    if (format == null) return null;
    return DisplaysModuleUpdateDisplayNumberFormat.fromJson(format.value);
  }

  /// Convert local TemperatureUnit to API enum
  DisplaysModuleUpdateDisplayTemperatureUnit? _toApiTemperatureUnit(TemperatureUnit? unit) {
    if (unit == null) return null;
    return DisplaysModuleUpdateDisplayTemperatureUnit.fromJson(unit.value);
  }

  /// Convert local WindSpeedUnit to API enum
  DisplaysModuleUpdateDisplayWindSpeedUnit? _toApiWindSpeedUnit(WindSpeedUnit? unit) {
    if (unit == null) return null;
    return DisplaysModuleUpdateDisplayWindSpeedUnit.fromJson(unit.value);
  }

  /// Convert local PressureUnit to API enum
  DisplaysModuleUpdateDisplayPressureUnit? _toApiPressureUnit(PressureUnit? unit) {
    if (unit == null) return null;
    return DisplaysModuleUpdateDisplayPressureUnit.fromJson(unit.value);
  }

  /// Convert local PrecipitationUnit to API enum
  DisplaysModuleUpdateDisplayPrecipitationUnit? _toApiPrecipitationUnit(PrecipitationUnit? unit) {
    if (unit == null) return null;
    return DisplaysModuleUpdateDisplayPrecipitationUnit.fromJson(unit.value);
  }

  /// Convert local DistanceUnit to API enum
  DisplaysModuleUpdateDisplayDistanceUnit? _toApiDistanceUnit(DistanceUnit? unit) {
    if (unit == null) return null;
    return DisplaysModuleUpdateDisplayDistanceUnit.fromJson(unit.value);
  }

  /// Sentinel to distinguish "not provided" from "set to null" in _buildUpdateData
  static const _unset = Object();

  /// Build update data with all current values
  DisplaysModuleUpdateDisplay _buildUpdateData({
    bool? darkMode,
    int? brightness,
    int? screenLockDuration,
    bool? screenSaver,
    bool? speaker,
    int? speakerVolume,
    bool? microphone,
    int? microphoneVolume,
    Object? numberFormat = _unset,
    Object? temperatureUnit = _unset,
    Object? windSpeedUnit = _unset,
    Object? pressureUnit = _unset,
    Object? precipitationUnit = _unset,
    Object? distanceUnit = _unset,
    Object? weatherLocationId = _unset,
    Object? spaceId = _unset,
  }) {
    return DisplaysModuleUpdateDisplay(
      version: _display!.version,
      build: _display!.build,
      // Screen info
      screenWidth: _display!.screenWidth,
      screenHeight: _display!.screenHeight,
      pixelRatio: _display!.pixelRatio,
      unitSize: _display!.unitSize,
      rows: _display!.rows,
      cols: _display!.cols,
      // Display settings
      darkMode: darkMode ?? _display!.darkMode,
      brightness: brightness ?? _display!.brightness,
      screenLockDuration: screenLockDuration ?? _display!.screenLockDuration,
      screenSaver: screenSaver ?? _display!.screenSaver,
      // Left out of every other setting's change, see _saveDoorbellOverlay().
      doorbellOverlay: null,
      // Display configuration
      name: _display!.name,
      spaceId: identical(spaceId, _unset)
          ? _display!.spaceId
          : spaceId as String?,
      homeMode: _toApiHomeMode(_display!.homeMode),
      homePageId: _display!.homePageId,
      // Audio settings
      speaker: speaker ?? _display!.speaker,
      speakerVolume: speakerVolume ?? _display!.speakerVolume,
      microphone: microphone ?? _display!.microphone,
      microphoneVolume: microphoneVolume ?? _display!.microphoneVolume,
      // Unit overrides
      numberFormat: _toApiNumberFormat(
        identical(numberFormat, _unset)
            ? _display!.numberFormat
            : numberFormat as NumberFormatSetting?,
      ),
      temperatureUnit: _toApiTemperatureUnit(
        identical(temperatureUnit, _unset)
            ? _display!.temperatureUnit
            : temperatureUnit as TemperatureUnit?,
      ),
      windSpeedUnit: _toApiWindSpeedUnit(
        identical(windSpeedUnit, _unset)
            ? _display!.windSpeedUnit
            : windSpeedUnit as WindSpeedUnit?,
      ),
      pressureUnit: _toApiPressureUnit(
        identical(pressureUnit, _unset)
            ? _display!.pressureUnit
            : pressureUnit as PressureUnit?,
      ),
      precipitationUnit: _toApiPrecipitationUnit(
        identical(precipitationUnit, _unset)
            ? _display!.precipitationUnit
            : precipitationUnit as PrecipitationUnit?,
      ),
      distanceUnit: _toApiDistanceUnit(
        identical(distanceUnit, _unset)
            ? _display!.distanceUnit
            : distanceUnit as DistanceUnit?,
      ),
      weatherLocationId: identical(weatherLocationId, _unset)
          ? _display!.weatherLocationId
          : weatherLocationId as String?,
    );
  }

  /// Update display dark mode
  Future<bool> setDisplayDarkMode(bool darkMode) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(darkMode: darkMode),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(darkMode: darkMode);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update dark mode: $e');
      }
      return false;
    }
  }

  /// Update display brightness
  Future<bool> setDisplayBrightness(int brightness) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(brightness: brightness),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(brightness: brightness);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update brightness: $e');
      }
      return false;
    }
  }

  /// Update screen lock duration
  Future<bool> setDisplayScreenLockDuration(int duration) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(screenLockDuration: duration),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(screenLockDuration: duration);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update screen lock: $e');
      }
      return false;
    }
  }

  /// Update screen saver enabled state
  Future<bool> setDisplayScreenSaver(bool enabled) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(screenSaver: enabled),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(screenSaver: enabled);
        notifyListeners();
        return true;
      }

      return false;
    } on DioException catch (e) {
      if (kDebugMode) {
        debugPrint(
          'API error: ${e.response?.statusCode} - ${e.message}',
        );
        debugPrint('Response data: ${e.response?.data}');
      }
      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update screen saver: $e');
      }
      return false;
    }
  }

  /// Update whether a doorbell ring shows on this display
  ///
  /// One save at a time, in the order asked for: requests sent side by side
  /// could finish the other way round and leave an earlier choice stored.
  Future<bool> setDisplayDoorbellOverlay(bool enabled) =>
      _doorbellOverlaySave = _doorbellOverlaySave.then(
        (_) => _saveDoorbellOverlay(enabled),
      );

  Future<bool> _saveDoorbellOverlay(bool enabled) async {
    if (_display == null) return false;

    final received = _received;

    // The next save waits for this one, so it must not wait forever.
    final cancelToken = CancelToken();
    final patience = Timer(_doorbellOverlayPatience, cancelToken.cancel);

    try {
      // Not through the generated client: its update always names every setting,
      // and could put back one that was changed meanwhile, here or in the admin.
      final response = await _dio.patch<dynamic>(
        '/modules/displays/displays/me',
        data: {
          'data': {'doorbell_overlay': enabled},
        },
        cancelToken: cancelToken,
        // Sent again later, it could undo what the admin chose in the meantime.
        options: Options(extra: {RetryInterceptor.noRetryKey: true}),
      );

      if (response.statusCode == 200) {
        // A display received meanwhile may hold a later change from the admin.
        // If it was sent before this save, the one with this save follows.
        if (_received == received) {
          _display = _display!.copyWith(doorbellOverlay: enabled);
          notifyListeners();
        }
        return true;
      }

      return false;
    } on DioException catch (e) {
      if (kDebugMode) {
        debugPrint(
          'API error: ${e.response?.statusCode} - ${e.message}',
        );
        debugPrint('Response data: ${e.response?.data}');
      }
      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update doorbell overlay: $e');
      }
      return false;
    } finally {
      patience.cancel();
    }
  }

  /// Update speaker enabled state
  Future<bool> setSpeakerState(bool enabled) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(speaker: enabled),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(speaker: enabled);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update speaker state: $e');
      }
      return false;
    }
  }

  /// Update speaker volume
  Future<bool> setSpeakerVolume(int volume) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(speakerVolume: volume),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(speakerVolume: volume);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update speaker volume: $e');
      }
      return false;
    }
  }

  /// Update microphone enabled state
  Future<bool> setMicrophoneState(bool enabled) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(microphone: enabled),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(microphone: enabled);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update microphone state: $e');
      }
      return false;
    }
  }

  /// Update microphone volume
  Future<bool> setMicrophoneVolume(int volume) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(microphoneVolume: volume),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(microphoneVolume: volume);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update microphone volume: $e');
      }
      return false;
    }
  }

  /// Update number format override (null = system default)
  Future<bool> setNumberFormat(NumberFormatSetting? format) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(numberFormat: format),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(numberFormat: format);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update number format: $e');
      }
      return false;
    }
  }

  /// Update temperature unit override (null = system default)
  Future<bool> setTemperatureUnit(TemperatureUnit? unit) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(temperatureUnit: unit),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(temperatureUnit: unit);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update temperature unit: $e');
      }
      return false;
    }
  }

  /// Update wind speed unit override (null = system default)
  Future<bool> setWindSpeedUnit(WindSpeedUnit? unit) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(windSpeedUnit: unit),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(windSpeedUnit: unit);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update wind speed unit: $e');
      }
      return false;
    }
  }

  /// Update pressure unit override (null = system default)
  Future<bool> setPressureUnit(PressureUnit? unit) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(pressureUnit: unit),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(pressureUnit: unit);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update pressure unit: $e');
      }
      return false;
    }
  }

  /// Update precipitation unit override (null = system default)
  Future<bool> setPrecipitationUnit(PrecipitationUnit? unit) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(precipitationUnit: unit),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(precipitationUnit: unit);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update precipitation unit: $e');
      }
      return false;
    }
  }

  /// Update distance unit override (null = system default)
  Future<bool> setDistanceUnit(DistanceUnit? unit) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(distanceUnit: unit),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(distanceUnit: unit);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update distance unit: $e');
      }
      return false;
    }
  }

  /// Update weather location ID override (null = use primary from weather config)
  Future<bool> setWeatherLocationId(String? locationId) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(weatherLocationId: locationId),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(weatherLocationId: locationId);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update weather location: $e');
      }
      return false;
    }
  }

  /// Update the space assignment for this display
  Future<bool> setDisplaySpace(String? spaceId) async {
    if (_display == null) return false;

    try {
      final response = await _apiClient.displaysModule.updateDisplaysModuleDisplayMe(
        body: DisplaysModuleReqUpdateDisplay(
          data: _buildUpdateData(spaceId: spaceId),
        ),
      );

      if (response.response.statusCode == 200) {
        _display = _display!.copyWith(spaceId: spaceId);
        notifyListeners();
        return true;
      }

      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to update space assignment: $e');
      }
      return false;
    }
  }
}
