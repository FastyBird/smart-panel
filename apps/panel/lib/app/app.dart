import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/app/body.dart';
import 'package:fastybird_smart_panel/app/app/error.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/models/discovered_backend.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/services/local_preferences.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/startup_manager.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/discovery.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/room_selection.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/widgets/startup_layout.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/android_home.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/foundation.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:fastybird_smart_panel/modules/dashboard/export.dart'
    as dashboard_module;
import 'package:fastybird_smart_panel/modules/deck/export.dart' as deck_module;
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/suggestions/services/suggestion_notification_service.dart';
import 'package:fastybird_smart_panel/modules/buddy/export.dart'
    as buddy_module;
import 'package:fastybird_smart_panel/modules/security/export.dart'
    as security_module;
import 'package:fastybird_smart_panel/modules/devices/export.dart'
    as devices_module;
import 'package:fastybird_smart_panel/modules/displays/export.dart'
    as displays_module;
import 'package:fastybird_smart_panel/modules/intents/export.dart'
    as intents_module;
import 'package:fastybird_smart_panel/modules/system/export.dart'
    as system_module;
import 'package:fastybird_smart_panel/modules/energy/export.dart'
    as energy_module;
import 'package:fastybird_smart_panel/plugins/spaces-home-control/export.dart'
    as spaces_home_control_plugin;
import 'package:fastybird_smart_panel/modules/weather/export.dart'
    as weather_module;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

/// Structured error information for app initialization failures.
///
/// Stores error type and context data so the UI can localize messages
/// at display time using [AppLocalizations] from a widget context.
sealed class AppErrorInfo {
  const AppErrorInfo();

  /// Resolves this error to a localized message for display.
  String toLocalizedMessage(AppLocalizations l) {
    return switch (this) {
      AppErrorConnectionFailedStored() => l.app_error_connection_failed_stored,
      AppErrorConnectionFailedBackend(:final name, :final address) =>
        l.app_error_connection_failed_backend(name, address),
      AppErrorConnectionFailedUrl(:final url) =>
        l.app_error_connection_failed_url(url),
      AppErrorSnapshotUnsupported() => l.app_error_snapshot_unsupported,
      AppErrorInitializationFailed() => l.app_error_initialization_failed,
      AppErrorException(:final message) => message,
    };
  }
}

class AppErrorConnectionFailedStored extends AppErrorInfo {
  const AppErrorConnectionFailedStored();
}

class AppErrorConnectionFailedBackend extends AppErrorInfo {
  final String name;
  final String address;
  const AppErrorConnectionFailedBackend(this.name, this.address);
}

class AppErrorConnectionFailedUrl extends AppErrorInfo {
  final String url;
  const AppErrorConnectionFailedUrl(this.url);
}

class AppErrorSnapshotUnsupported extends AppErrorInfo {
  const AppErrorSnapshotUnsupported();
}

class AppErrorInitializationFailed extends AppErrorInfo {
  const AppErrorInitializationFailed();
}

class AppErrorException extends AppErrorInfo {
  final String message;
  const AppErrorException(this.message);
}

/// Application state during startup
enum AppState {
  /// Initial loading state
  loading,

  /// Backend discovery needed
  discovery,

  /// The gateway is unavailable. Retry the same URL until setup is requested.
  connectionFailed,

  /// Setup needs local confirmation or another attempt at clearing the pairing.
  gatewayChanged,
  gatewayResetFailed,

  /// The gateway is reachable but registration needs administrator action.
  registrationClosed,
  registrationConflict,

  /// Room selection needed (display has no room assigned)
  roomSelection,

  /// Initialization successful
  ready,

  /// Initialization error
  error,
}

class MyApp extends StatefulWidget {
  const MyApp({super.key, this.startupManager});

  final StartupManagerService? startupManager;

  @override
  State<MyApp> createState() => _MyAppState();
}

class _MyAppState extends State<MyApp> with WidgetsBindingObserver {
  late StartupManagerService _startupManager;
  late ValueNotifier<AppState> _appState;
  AppErrorInfo? _errorInfo;

  Language _cachedLanguage = Language.english;
  bool _cachedDarkMode = false;

  StreamSubscription<PairingResetEvent>? _resetEventSubscription;
  bool _resetFailed = false;

  Timer? _backendRetryTimer;
  String? _retryBackendUrl;
  bool _initializing = false;
  int _generation = 0;

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Returning from Android's picker, a permission dialog or another app
    // must not restart pairing, navigate, dismiss a lock or reconnect.
    if (state == AppLifecycleState.resumed && AndroidHome.isAndroid) {
      SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersive);
    }
  }

  @override
  void initState() {
    super.initState();

    _appState = ValueNotifier<AppState>(AppState.loading);

    final view = WidgetsBinding.instance.platformDispatcher.views.first;
    final physicalSize = view.physicalSize;

    WidgetsBinding.instance.addObserver(this);
    AndroidHome.setLaunchHandler(() {
      // A warm launch can bring a scheduled retry forward, but cannot
      // interrupt a configuration dialog or duplicate a running attempt.
      if (_backendRetryTimer?.isActive == true) {
        _initializeApp(
          url: _retryBackendUrl,
          failure: _errorInfo,
          background: true,
        );
      }
    });
    _startupManager =
        widget.startupManager ??
        StartupManagerService(
          screenHeight: physicalSize.height,
          screenWidth: physicalSize.width,
          pixelRatio: view.devicePixelRatio,
        );

    locator.registerSingleton(_startupManager);

    final eventBus = locator.get<EventBus>();
    _resetEventSubscription = eventBus.on<PairingResetEvent>().listen(_onReset);

    _initializeApp();
  }

  void _onReset(PairingResetEvent event) {
    if (!mounted) return;
    _generation++;
    _resetFailed = event is PairingResetFailedEvent;
    _backendRetryTimer?.cancel();
    _retryBackendUrl = null;
    _errorInfo = null;
    // The running attempt still owns the shared client, socket and modules.
    // Its finally block will handle the reset once it releases them.
    if (!_initializing) _finishReset();
  }

  void _finishReset() {
    _startupManager.dispose();
    if (_resetFailed) {
      // Stop sockets and refreshes even if only one pairing key was deleted.
      _appState.value = AppState.gatewayResetFailed;
      return;
    }
    unawaited(_initializeApp());
  }

  void _finishAttempt(int generation) {
    if (!mounted) {
      _startupManager.dispose();
      return;
    }
    setState(() => _initializing = false);
    if (generation != _generation) _finishReset();
  }

  /// Check if space selection is needed and transition to the appropriate state.
  ///
  /// Phase 5: displays no longer carry a `DisplayRole`. An unassigned
  /// display (`spaceId == null`) is the signal to open the space picker.
  bool _needsRoomSelection() {
    try {
      final displayRepo = locator<DisplayRepository>();
      final display = displayRepo.display;

      if (display != null && display.spaceId == null) {
        return true;
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[APP] Could not check space selection: $e');
      }
    }

    return false;
  }

  /// Transition to ready or room selection based on display state
  void _transitionToReadyOrRoomSelection() {
    if (_needsRoomSelection()) {
      _appState.value = AppState.roomSelection;
    } else {
      _appState.value = AppState.ready;
    }
  }

  void _onRoomSelected(String roomId) {
    if (kDebugMode) {
      debugPrint('[APP] Room selected: $roomId');
    }

    _appState.value = AppState.ready;
  }

  // A one-shot timer starts only after the previous attempt finishes.
  // Leave the recovery screen in place while the gateway is unavailable.
  void _scheduleRetry() {
    if (_appState.value != AppState.connectionFailed) return;
    _backendRetryTimer?.cancel();
    _backendRetryTimer = Timer(const Duration(seconds: 5), () {
      _initializeApp(
        url: _retryBackendUrl,
        failure: _errorInfo,
        background: true,
      );
    });
  }

  Future<void> _initializeApp({
    String? url,
    AppErrorInfo? failure,
    bool background = false,
  }) async {
    if (_initializing || !mounted) return;
    _backendRetryTimer?.cancel();
    final generation = ++_generation;
    _initializing = true;

    if (!background) _appState.value = AppState.loading;
    try {
      final prefs = locator<LocalPreferencesService>();
      if (!prefs.isLoaded) await prefs.load();
      if (!mounted || generation != _generation) return;
      setState(() {
        _cachedLanguage = prefs.language;
        _cachedDarkMode = prefs.darkMode;
      });

      final target = url ?? await _startupManager.getEffectiveBackendUrl();
      if (!mounted || generation != _generation) return;
      if (target == null) {
        _appState.value = AppState.discovery;
        return;
      }

      final result = await _startupManager.initializeWithUrl(target);
      if (!mounted || generation != _generation) return;
      switch (result) {
        case InitializationResult.success:
          _retryBackendUrl = null;
          _errorInfo = null;
          _transitionToReadyOrRoomSelection();
        case InitializationResult.needsDiscovery:
          _appState.value = AppState.discovery;
        case InitializationResult.gatewayChanged:
          _retryBackendUrl = null;
          _errorInfo = null;
          _appState.value = AppState.gatewayChanged;
        case InitializationResult.registrationClosed:
        case InitializationResult.registrationConflict:
          _retryBackendUrl = target;
          _errorInfo = null;
          _appState.value = result == InitializationResult.registrationClosed
              ? AppState.registrationClosed
              : AppState.registrationConflict;
        case InitializationResult.connectionFailed:
          _retryBackendUrl = target;
          _errorInfo = failure ?? const AppErrorConnectionFailedStored();
          _appState.value = AppState.connectionFailed;
          _scheduleRetry();
        case InitializationResult.error:
          _errorInfo = const AppErrorInitializationFailed();
          _appState.value = AppState.error;
      }
    } catch (_) {
      if (!mounted || generation != _generation) return;
      _errorInfo = const AppErrorInitializationFailed();
      _appState.value = AppState.error;
    } finally {
      _finishAttempt(generation);
    }
  }

  Future<void> _setupGateway(BuildContext context) async {
    if (_initializing) return;
    _backendRetryTimer?.cancel();
    final generation = _generation;
    final l = AppLocalizations.of(context)!;
    setState(() => _initializing = true);
    try {
      final paired = await _startupManager.hasStoredPairing();
      if (!context.mounted || generation != _generation) return;
      if (paired) {
        final confirmed = await showAppConfirmDialog(
          context: context,
          title: l.connection_gateway_setup,
          message: l.startup_forget_gateway,
          confirmLabel: l.connection_auth_setup,
          danger: true,
        );
        if (!context.mounted || generation != _generation) return;
        if (!confirmed) {
          _scheduleRetry();
          return;
        }
        await _startupManager.resetToDiscovery();
      } else {
        _retryBackendUrl = null;
        _errorInfo = null;
        _appState.value = AppState.discovery;
      }
    } catch (_) {
      if (!mounted || generation != _generation) return;
      // One of the pairing keys may already be gone. Never retry a network
      // request until the user can finish setup.
      _retryBackendUrl = null;
      _errorInfo = null;
      _appState.value = AppState.gatewayResetFailed;
    } finally {
      _finishAttempt(generation);
    }
  }

  Future<void> _onBackendSelected(DiscoveredBackend backend) => _initializeApp(
    url: backend.baseUrl,
    failure: AppErrorConnectionFailedBackend(
      backend.name,
      backend.displayAddress,
    ),
  );

  Future<void> _onManualUrlEntered(String url) async {
    // Normalize URL - ensure it has protocol and API path
    String normalizedUrl = url.trim();

    // Normalize protocol to lowercase for case-insensitive check
    final lowerUrl = normalizedUrl.toLowerCase();

    // Add protocol if missing (default to http://)
    if (!lowerUrl.startsWith('http://') && !lowerUrl.startsWith('https://')) {
      normalizedUrl = 'http://$normalizedUrl';
    } else {
      // Normalize the protocol to lowercase if present
      if (lowerUrl.startsWith('https://')) {
        normalizedUrl = 'https://${normalizedUrl.substring(8)}';
      } else if (lowerUrl.startsWith('http://')) {
        normalizedUrl = 'http://${normalizedUrl.substring(7)}';
      }
    }

    // Ensure it has the API path (case-insensitive check)
    if (!lowerUrl.contains('/api/')) {
      // Remove trailing slash if present
      if (normalizedUrl.endsWith('/')) {
        normalizedUrl = normalizedUrl.substring(0, normalizedUrl.length - 1);
      }
      normalizedUrl = '$normalizedUrl/api/v1';
    }

    await _initializeApp(
      url: normalizedUrl,
      failure: AppErrorConnectionFailedUrl(url),
    );
  }

  @override
  void dispose() {
    AndroidHome.setLaunchHandler(null);
    WidgetsBinding.instance.removeObserver(this);
    _backendRetryTimer?.cancel();
    _resetEventSubscription?.cancel();
    if (!_initializing) _startupManager.dispose();
    _appState.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<AppState>(
      valueListenable: _appState,
      builder: (context, appState, child) {
        switch (appState) {
          case AppState.loading:
            return _buildLoadingApp();

          case AppState.discovery:
            return _buildDiscoveryApp(isRetry: false);

          case AppState.connectionFailed:
          case AppState.gatewayChanged:
          case AppState.gatewayResetFailed:
          case AppState.registrationClosed:
          case AppState.registrationConflict:
            return _buildDiscoveryApp(isRetry: true);

          case AppState.roomSelection:
            return _buildRoomSelectionApp();

          case AppState.error:
            return AppError(
              onRestart: () => _initializeApp(url: _retryBackendUrl),
              errorInfo:
                  _startupManager.snapshotResult ==
                      DisplaySnapshotResult.unsupported
                  ? const AppErrorSnapshotUnsupported()
                  : _errorInfo ?? const AppErrorInitializationFailed(),
            );

          case AppState.ready:
            final snapshots = locator<DisplaySnapshotService>();
            return ListenableBuilder(
              listenable: snapshots,
              builder: (context, child) {
                if (snapshots.assignmentChanged && snapshots.result == null) {
                  return _buildLoadingApp();
                }
                if (!snapshots.isCurrent) {
                  return AppError(
                    onRestart: () => _initializeApp(url: _retryBackendUrl),
                    errorInfo: const AppErrorInitializationFailed(),
                  );
                }
                if (snapshots.current?.spaceId == null) {
                  return _buildRoomSelectionApp();
                }
                return child!;
              },
              child: _buildMainApp(),
            );
        }
      },
    );
  }

  Widget _buildLoadingApp() {
    return MaterialApp(
      theme: AppTheme.startThemeLight,
      darkTheme: AppTheme.startThemeDark,
      themeMode: _cachedDarkMode ? ThemeMode.dark : ThemeMode.light,
      debugShowCheckedModeBanner: false,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: Language.values.map(
        (item) => Locale(item.value.split('_')[0], item.value.split('_')[1]),
      ),
      locale: Locale(
        _cachedLanguage.value.split('_')[0],
        _cachedLanguage.value.split('_')[1],
      ),
      home: Builder(
        builder: (context) => Scaffold(
          backgroundColor: Theme.of(context).neutrals.surfacePage,
          body: StartupLayout(
            title: AppLocalizations.of(context)!.startup_loading_title,
            visual: StartupVisual(
              icon: MdiIcons.homeOutline,
              spinner: StartupSpinner.brand,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildDiscoveryApp({required bool isRetry}) {
    return MaterialApp(
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: _cachedDarkMode ? ThemeMode.dark : ThemeMode.light,
      debugShowCheckedModeBanner: false,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: Language.values.map(
        (item) => Locale(item.value.split('_')[0], item.value.split('_')[1]),
      ),
      locale: Locale(
        _cachedLanguage.value.split('_')[0],
        _cachedLanguage.value.split('_')[1],
      ),
      home: isRetry
          ? Builder(builder: _buildRecovery)
          : DiscoveryScreen(
              onBackendSelected: _onBackendSelected,
              onManualUrlEntered: _onManualUrlEntered,
            ),
    );
  }

  Widget _buildRecovery(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final state = _appState.value;
    final setupOnly =
        state == AppState.gatewayChanged ||
        state == AppState.gatewayResetFailed;
    final offline = state == AppState.connectionFailed;
    return Scaffold(
      backgroundColor: Theme.of(context).neutrals.surfacePage,
      body: StartupLayout(
        title: offline
            ? l.connection_offline_title
            : l.connection_gateway_setup,
        text: switch (state) {
          AppState.gatewayChanged => l.startup_gateway_changed,
          AppState.gatewayResetFailed => l.startup_forget_failed,
          AppState.registrationClosed => l.startup_registration_closed,
          AppState.registrationConflict => l.startup_registration_conflict,
          _ => l.startup_retry_message,
        },
        visual: StartupVisual(
          icon: offline ? MdiIcons.wifiOff : MdiIcons.linkVariantOff,
          tone: StartupTone.warning,
        ),
        banner:
            _errorInfo is AppErrorConnectionFailedStored || _errorInfo == null
            ? null
            : StartupBanner(text: _errorInfo!.toLocalizedMessage(l)),
        actions: [
          if (!setupOnly)
            StartupAction(
              label: _initializing ? l.overlay_trying : l.overlay_try_again,
              primary: true,
              busy: _initializing,
              onPressed: () =>
                  _initializeApp(url: _retryBackendUrl, failure: _errorInfo),
            ),
          StartupAction(
            label: offline
                ? l.connection_gateway_setup
                : l.connection_auth_setup,
            primary: setupOnly,
            busy: _initializing,
            onPressed: () => _setupGateway(context),
          ),
          if (AndroidHome.isAndroid) AndroidHome.recovery(context),
        ],
      ),
    );
  }

  Widget _buildRoomSelectionApp() {
    return MaterialApp(
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: _cachedDarkMode ? ThemeMode.dark : ThemeMode.light,
      debugShowCheckedModeBanner: false,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: Language.values.map(
        (item) => Locale(item.value.split('_')[0], item.value.split('_')[1]),
      ),
      locale: Locale(
        _cachedLanguage.value.split('_')[0],
        _cachedLanguage.value.split('_')[1],
      ),
      home: RoomSelectionScreen(onRoomSelected: _onRoomSelected),
    );
  }

  Widget _buildMainApp() {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: locator<ScreenService>()),
        ChangeNotifierProvider.value(
          value: locator<displays_module.DisplayRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<weather_module.CurrentWeatherRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<weather_module.ForecastWeatherRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<weather_module.WeatherService>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<system_module.SystemInfoRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<system_module.ThrottleStatusRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<system_module.SystemService>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<devices_module.DevicesRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<devices_module.DeviceControlsRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<devices_module.ChannelsRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<devices_module.ChannelControlsRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<devices_module.ChannelPropertiesRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<devices_module.DevicesService>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<intents_module.IntentOverlayService>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<dashboard_module.PagesRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<dashboard_module.CardsRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<dashboard_module.TilesRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<dashboard_module.DataSourcesRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<dashboard_module.DashboardService>(),
        ),
        ChangeNotifierProvider.value(value: locator<deck_module.DeckService>()),
        ChangeNotifierProvider.value(
          value: locator<deck_module.IntentsService>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<deck_module.BottomNavModeNotifier>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<spaces_home_control_plugin.MediaActivityRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<security_module.SecurityStatusRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<security_module.SecurityOverlayController>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<security_module.SecurityEventsRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<spaces_home_control_plugin.MediaActivityService>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<energy_module.EnergyRepository>(),
        ),
        ChangeNotifierProvider.value(value: locator<OverlayManager>()),
        ChangeNotifierProvider.value(
          value: locator<buddy_module.BuddyRepository>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<buddy_module.BuddyService>(),
        ),
        ChangeNotifierProvider.value(
          value: locator<SuggestionNotificationService>(),
        ),
      ],
      child: AppBody(),
    );
  }
}
