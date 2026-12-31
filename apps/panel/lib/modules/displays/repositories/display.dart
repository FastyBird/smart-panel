import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_display_home_mode.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/core/services/local_preferences.dart';
import 'package:fastybird_smart_panel/core/utils/jwt.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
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

typedef LocalMicrophoneMute = Future<bool> Function(
  bool Function() current, {
  required bool explicit,
});

/// A setting on its way to the backend
class _Save {
  _Save(this.apply);

  final DisplayModel Function(DisplayModel display) apply;
  final CancelToken cancelToken = CancelToken();

  /// Whether a display with this setting was received meanwhile
  bool isReceived = false;
}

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

  /// How long saving a setting may take. Nothing else limits it.
  static const _savePatience = Duration(seconds: 10);

  /// For each setting the save that its next one waits for; it never fails.
  final Map<String, Future<bool>> _saves = {};

  /// The saves on their way, and the count of pairings they belong to
  final Set<_Save> _saving = {};
  int _pairing = 0;
  int _socketUpdates = 0;

  /// The choices on the settings pages that are not stored yet
  final SettingChoices choices = SettingChoices();

  final LocalPreferencesService _privacy;
  final LocalMicrophoneMute? _muteLocally;
  int _microphoneChoice = 0;
  Future<bool>? _enablingMicrophone;

  /// Execute can precede the HTTP response that releases a local mute.
  Future<bool>? get enablingMicrophone => _enablingMicrophone;

  DisplayRepository({
    required ApiClient apiClient,
    required Dio dio,
    LocalPreferencesService? preferences,
    LocalMicrophoneMute? muteLocally,
  })  : _privacy = preferences ?? LocalPreferencesService(),
        _muteLocally = muteLocally,
        _apiClient = apiClient,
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

  bool get hasMicrophoneEnabled =>
      !_privacy.microphoneBlocked && _display?.microphone == true;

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

  /// Input may still be open from a previous app instance. The local queue
  /// and consent outlive socket sessions, including an offline startup.
  void enforceMicrophoneBlock() {
    if (!_privacy.microphoneBlocked) return;
    final revision = _privacy.microphoneRevision;
    unawaited(_muteLocally?.call(
      () => _privacy.microphoneBlocked && revision == _privacy.microphoneRevision,
      explicit: false,
    ));
  }

  void _resetMicrophoneConsent() {
    _privacy.blockMicrophone(true);
    enforceMicrophoneBlock();
  }

  /// Set display data from registration response
  /// Pass null to clear the display model
  void setDisplay(DisplayModel? display) {
    // A setting chosen before a reset must not reach the next pairing.
    _pairing++;
    _microphoneChoice++;
    _enablingMicrophone = null;
    if (display == null || (_display != null && _display!.id != display.id)) {
      _resetMicrophoneConsent();
    }
    choices.clear();
    _saves.clear();
    for (final save in _saving.toList()) {
      save.cancelToken.cancel();
    }

    _display = display;
    notifyListeners();
  }

  /// Insert display configuration from JSON (e.g., from socket event)
  void insertDisplay(Map<String, dynamic> json) {
    try {
      final newDisplay = DisplayModel.fromJson(json);

      _socketUpdates++;
      _markReceived(newDisplay);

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

        final display = _displayModelFromApiData(data);
        _markReceived(display);
        _display = display;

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

  /// Refresh preferences missed while disconnected without applying them.
  /// A later socket update, PATCH, pairing or capability refresh takes priority.
  Future<bool> refreshSettings(bool Function() current) async {
    final snapshot = _display;
    final pairing = _pairing;
    final updates = _socketUpdates;
    if (snapshot == null) return false;
    try {
      final result = await _apiClient.displaysModule
          .getDisplaysModuleDisplayMe()
          .timeout(const Duration(seconds: 5));
      if (!current() || pairing != _pairing) return false;
      // Even an identical socket snapshot supersedes this GET. Retrying
      // it could replace a newer snapshot after a successful reconnect.
      if (updates != _socketUpdates) return true;
      if (!identical(snapshot, _display) ||
          result.response.statusCode != 200 ||
          result.data.data.id != snapshot.id) {
        return false;
      }
      final updated = _displayModelFromApiData(result.data.data);
      _markReceived(updated);
      if (updated != snapshot) {
        _display = updated;
        notifyListeners();
      }
      return true;
    } catch (_) {
      return current() && pairing == _pairing && updates != _socketUpdates;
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

        final display = _displayModelFromApiData(data);
        _markReceived(display);
        _display = display;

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

        // A 401 on /me followed by a timeout or 5xx during refresh says
        // nothing about whether the server will still accept the pairing.
        final token = getCurrentToken();
        if (token != null && _irreplaceableToken != token) {
          _isLoading = false;
          notifyListeners();
          return FetchDisplayResult.error;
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

  /// Remember which saves on their way a received display already holds
  void _markReceived(DisplayModel display) {
    if (_display != null && display.id != _display!.id) {
      _resetMicrophoneConsent();
    }
    for (final save in _saving) {
      if (save.apply(display) == display) {
        save.isReceived = true;
      }
    }
  }

  /// Save one setting of this display
  ///
  /// The saves of a setting go out one at a time, in the order asked for:
  /// requests sent side by side could finish the other way round and leave an
  /// earlier choice stored.
  Future<bool> _save(
    String setting,
    Object? value,
    DisplayModel Function(DisplayModel display) apply,
  ) {
    final previous = _saves[setting] ?? Future.value(true);
    final pairing = _pairing;

    return _saves[setting] = previous.then(
      (_) async => pairing == _pairing && await _send(setting, value, apply),
    );
  }

  Future<bool> _send(
    String setting,
    Object? value,
    DisplayModel Function(DisplayModel display) apply,
  ) async {
    if (_display == null) return false;

    // The next save waits for this one, so it must not wait forever.
    final save = _Save(apply);
    final patience = Timer(_savePatience, save.cancelToken.cancel);
    _saving.add(save);

    try {
      // Not through the generated client: its update always names every setting,
      // and could put back one that was changed meanwhile, here or in the admin.
      final response = await _dio.patch<dynamic>(
        '/modules/displays/displays/me',
        data: {
          'data': {setting: value},
        },
        cancelToken: save.cancelToken,
        // Sent again later, it could undo what the admin chose in the meantime.
        options: Options(extra: {RetryInterceptor.noRetryKey: true}),
      );

      if (response.statusCode == 200) {
        // After a display with this save, the admin may have changed it again.
        // One without it was sent earlier, and no other may follow.
        if (!save.isReceived && !save.cancelToken.isCancelled) {
          _display = apply(_display!);
          notifyListeners();
        }
        return true;
      }

      return false;
    } on DioException catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Failed to save $setting: '
          '${e.response?.statusCode} - ${e.message}',
        );
        debugPrint('Response data: ${e.response?.data}');
      }
      return false;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DISPLAYS MODULE] Failed to save $setting: $e');
      }
      return false;
    } finally {
      patience.cancel();
      _saving.remove(save);
    }
  }

  /// Update display dark mode
  Future<bool> setDisplayDarkMode(bool darkMode) => _save(
    'dark_mode',
    darkMode,
    (display) => display.copyWith(darkMode: darkMode),
  );

  /// Update display brightness
  Future<bool> setDisplayBrightness(int brightness) => _save(
    'brightness',
    brightness,
    (display) => display.copyWith(brightness: brightness),
  );

  /// Update screen lock duration
  Future<bool> setDisplayScreenLockDuration(int duration) => _save(
    'screen_lock_duration',
    duration,
    (display) => display.copyWith(screenLockDuration: duration),
  );

  /// Update screen saver enabled state
  Future<bool> setDisplayScreenSaver(bool enabled) => _save(
    'screen_saver',
    enabled,
    (display) => display.copyWith(screenSaver: enabled),
  );

  /// Update whether a doorbell ring shows on this display
  Future<bool> setDisplayDoorbellOverlay(bool enabled) => _save(
    'doorbell_overlay',
    enabled,
    (display) => display.copyWith(doorbellOverlay: enabled),
  );

  /// Update speaker enabled state
  Future<bool> setSpeakerState(bool enabled) => _save(
    'speaker',
    enabled,
    (display) => display.copyWith(speaker: enabled),
  );

  /// Update speaker volume
  Future<bool> setSpeakerVolume(int volume) => _save(
    'speaker_volume',
    volume,
    (display) => display.copyWith(speakerVolume: volume),
  );

  /// Update microphone enabled state
  Future<bool> setMicrophoneState(bool enabled) async {
    final choice = ++_microphoneChoice;
    final saving = _saveMicrophone(enabled, choice);
    _enablingMicrophone = enabled ? saving : null;
    try {
      return await saving;
    } finally {
      if (choice == _microphoneChoice) _enablingMicrophone = null;
    }
  }

  Future<bool> _saveMicrophone(bool enabled, int choice) async {
    // Stop access synchronously, including while offline or saving. A failed
    // PATCH or a later server snapshot cannot undo local privacy.
    final revision = _privacy.microphoneRevision;
    if (!enabled) {
      _privacy.blockMicrophone(true);
      if (choices.usesHardwareCommands && audioInputSupported) {
        final pairing = _pairing;
        unawaited(_muteLocally?.call(
          () => pairing == _pairing && _privacy.microphoneBlocked,
          explicit: true,
        ));
      }
      notifyListeners();
    }
    final saved = await _save(
      'microphone',
      enabled,
      (display) => display.copyWith(microphone: enabled),
    );
    if (enabled &&
        saved &&
        choice == _microphoneChoice &&
        revision == _privacy.microphoneRevision &&
        _privacy.microphoneBlocked) {
      _privacy.blockMicrophone(false);
      notifyListeners();
    }
    return saved;
  }

  /// Update microphone volume
  Future<bool> setMicrophoneVolume(int volume) => _save(
    'microphone_volume',
    volume,
    (display) => display.copyWith(microphoneVolume: volume),
  );

  /// Update number format override (null = system default)
  Future<bool> setNumberFormat(NumberFormatSetting? format) => _save(
    'number_format',
    format?.value,
    (display) => display.copyWith(numberFormat: format),
  );

  /// Update temperature unit override (null = system default)
  Future<bool> setTemperatureUnit(TemperatureUnit? unit) => _save(
    'temperature_unit',
    unit?.value,
    (display) => display.copyWith(temperatureUnit: unit),
  );

  /// Update wind speed unit override (null = system default)
  Future<bool> setWindSpeedUnit(WindSpeedUnit? unit) => _save(
    'wind_speed_unit',
    unit?.value,
    (display) => display.copyWith(windSpeedUnit: unit),
  );

  /// Update pressure unit override (null = system default)
  Future<bool> setPressureUnit(PressureUnit? unit) => _save(
    'pressure_unit',
    unit?.value,
    (display) => display.copyWith(pressureUnit: unit),
  );

  /// Update precipitation unit override (null = system default)
  Future<bool> setPrecipitationUnit(PrecipitationUnit? unit) => _save(
    'precipitation_unit',
    unit?.value,
    (display) => display.copyWith(precipitationUnit: unit),
  );

  /// Update distance unit override (null = system default)
  Future<bool> setDistanceUnit(DistanceUnit? unit) => _save(
    'distance_unit',
    unit?.value,
    (display) => display.copyWith(distanceUnit: unit),
  );

  /// Update weather location ID override (null = use primary from weather config)
  Future<bool> setWeatherLocationId(String? locationId) => _save(
    'weather_location_id',
    locationId,
    (display) => display.copyWith(weatherLocationId: locationId),
  );

  /// Update the space assignment for this display
  Future<bool> setDisplaySpace(String? spaceId) => _save(
    'space_id',
    spaceId,
    (display) => display.copyWith(spaceId: spaceId),
  );
}
