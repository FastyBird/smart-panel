import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/app/routes.dart';
import 'package:fastybird_smart_panel/core/services/connection_state_manager.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/services/local_preferences.dart';
import 'package:fastybird_smart_panel/modules/displays/services/inactivity_overlay_provider.dart';
import 'package:fastybird_smart_panel/core/services/navigation.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/startup_manager.dart';
import 'package:fastybird_smart_panel/modules/system/services/system_actions_overlay_provider.dart';
import 'package:fastybird_smart_panel/core/types/connection_state.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_detail_page.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/channel_input_occurrences.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/room_selection.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/widgets/startup_layout.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_renderer.dart';
import 'package:fastybird_smart_panel/core/services/connection_overlay_provider.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/modules/security/services/doorbell_overlay_provider.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_provider.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/android_home.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/config/repositories/module_config_repository.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/security/repositories/security_status.dart';
import 'package:fastybird_smart_panel/modules/system/models/system.dart';
import 'package:fastybird_smart_panel/modules/system/module.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/deck/export.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

class AppBody extends StatefulWidget {
  final ValueChanged<String>? onRoomSelected;
  const AppBody({super.key, this.onRoomSelected});

  @override
  State<AppBody> createState() => _AppBodyState();
}

class _AppBodyState extends State<AppBody> {
  final DisplayRepository _displayRepository = locator<DisplayRepository>();
  final ConfigModuleService _configModule = locator<ConfigModuleService>();
  late final ModuleConfigRepository<SystemConfigModel> _systemConfigRepository =
      _configModule.getModuleRepository<SystemConfigModel>('system-module');
  final NavigationService _navigator = locator<NavigationService>();
  final DeckService _deckService = locator<DeckService>();
  final DisplaySnapshotService? _snapshots = locator.isRegistered<DisplaySnapshotService>()
      ? locator<DisplaySnapshotService>() : null;
  bool? _coherent;
  String? _revision;
  String? _masterRoom;
  int _deckGeneration = 0;
  bool _reassigned = false;
  final SocketService _socketService = locator<SocketService>();
  final SecurityOverlayController _securityOverlayController = locator<SecurityOverlayController>();
  final SecurityStatusRepository _securityStatusRepository = locator<SecurityStatusRepository>();
  final OverlayManager _overlayManager = locator<OverlayManager>();

  final LocalPreferencesService _localPrefs = locator<LocalPreferencesService>();

  late bool _hasDarkMode = _localPrefs.darkMode;
  late AppAccent _accent;
  late Language _language = _localPrefs.language;

  // Connection state management
  final ConnectionStateManager _connectionManager = ConnectionStateManager();

  // Overlay providers
  late final ConnectionOverlayProvider _connectionOverlayProvider;
  late final SecurityOverlayProvider _securityOverlayProvider;
  late final DoorbellOverlayProvider _doorbellOverlayProvider;
  late final SystemActionsOverlayProvider _systemActionsOverlayProvider;
  late final InactivityOverlayProvider _inactivityOverlayProvider;

  Offset? _swipeStartPosition;
  bool _isSwipingVertically = false;
  bool _swipeActionTriggered = false;
  bool _isSettingsOpen = false;

  @override
  void initState() {
    super.initState();

    // Initialize overlay providers early — _syncStateWithRepository uses them
    _connectionOverlayProvider = ConnectionOverlayProvider(
      overlayManager: _overlayManager,
      connectionManager: _connectionManager,
      navigationService: _navigator,
      onReconnect: _handleReconnect,
      onChangeGateway: _handleChangeGateway,
      onOpenHomeSettings: AndroidHome.isAndroid ? _openHomeSettings : null,
      useTwelveHourClock: () =>
          _systemConfigRepository.data?.timeFormat == TimeFormat.twelveHour,
    );

    _securityOverlayProvider = SecurityOverlayProvider(
      overlayManager: _overlayManager,
      securityController: _securityOverlayController,
      eventBus: locator<EventBus>(),
      devicesService: locator<DevicesService>(),
      cameras: locator<CamerasRepository>(),
      canOpenSecurity: () => !_deckService.isSignage && _displayRepository.display?.spaceId != null,
    );

    _doorbellOverlayProvider = DoorbellOverlayProvider(
      overlayManager: _overlayManager,
      occurrences: locator<ChannelInputOccurrencesService>(),
      devicesService: locator<DevicesService>(),
      settings: _displayRepository,
      isEnabled: () => _displayRepository.hasDoorbellOverlay,
      openDevice: (deviceId) => _navigator.showOnce('/device/$deviceId'),
    );

    _systemActionsOverlayProvider = SystemActionsOverlayProvider(
      overlayManager: _overlayManager,
      eventBus: locator<EventBus>(),
      onRetry: _retrySystemAction,
    );

    _inactivityOverlayProvider = InactivityOverlayProvider(
      overlayManager: _overlayManager,
      keepAwake: () => _deckService.isSignage,
      keepAwakeChanges: _deckService,
    );

    // Register overlay entries before any state sync that may start timers
    _connectionOverlayProvider.init();
    _securityOverlayProvider.init();
    _doorbellOverlayProvider.init();
    _systemActionsOverlayProvider.init();
    _inactivityOverlayProvider.init();

    _syncStateWithRepository();
    _initializeDeck();

    _displayRepository.addListener(_syncStateWithRepository);
    _displayRepository.addListener(_onDisplayChanged);
    _systemConfigRepository.addListener(_syncStateWithRepository);
    // Snapshot the accent before listening, so the first change is detected.
    _accent = _localPrefs.accent;
    _localPrefs.addListener(_onLocalPrefsChanged);

    // Wire security status to overlay controller
    _onSecurityStatusChanged();
    _securityStatusRepository.addListener(_onSecurityStatusChanged);

    // Listen for socket connection changes
    _socketService.addConnectionListener(_onSocketConnectionChanged);
    _snapshots?.addListener(_onSelection);
    _socketService.addErrorTypeListener(_onSocketErrorType);

    // Listen to connection state manager for syncing offline state to security
    _connectionManager.addListener(_onSocketConnectionStateChanged);

    // Initialize connection state based on current socket status
    _onSelection();
    if (!_socketService.isConnected) {
      // The first socket error may have arrived before AppBody mounted.
      _connectionManager.watchFirstConnection();
    }
  }

  Future<bool> _openHomeSettings() async {
    // A full-screen connection error can cover the inactivity lock.
    // Leave the lock and any higher-priority overlays in control.
    if (_overlayManager.isActive(InactivityOverlayIds.inactivity) ||
        _overlayManager.isCovered(ConnectionOverlayIds.connection)) {
      return false;
    }
    return AndroidHome.restore();
  }

  void _onSecurityStatusChanged() {
    _securityOverlayController.updateStatus(_securityStatusRepository.status);
  }

  void _onSocketConnectionChanged(bool connected) => _onSelection();

  void _closeDetails([String? room]) {
    locator<IntentsService>().setRoomContext(null);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _navigator.navigatorKey.currentState?.popUntil((route) => route.isFirst);
      // The old overview can already have been disposed by the re-key.
      if (room != null && _snapshots?.current?.master?.openRoomId == room) {
        unawaited(_snapshots!.selectMasterRoom(null));
      }
    });
  }

  void _onSelection() {
    final snapshots = _snapshots;
    final current = snapshots?.current;
    final ready = _socketService.isConnected && (snapshots?.isCurrent ?? true);
    if (!ready) {
      // IgnorePointer stops new touches but cannot cancel a drag already in progress.
      _swipeStartPosition = null;
      _isSwipingVertically = false;
    }
    if (snapshots?.assignmentChanged == true && !_reassigned) {
      _reassigned = true;
      _deckGeneration++;
      _closeDetails();
    }
    if (ready && current != null) {
      final room = current.master?.openRoomId;
      // Opening a Master room is initiated by the mounted overview itself.
      // Keep that route alive until its push completes.
      final opening = _masterRoom == null && room != null;
      if (!_reassigned && _revision != null &&
          _revision != current.revision && !opening) {
        _deckGeneration++;
        _closeDetails(room);
      }
      _reassigned = false;
      _revision = current.revision;
      _masterRoom = room;
    }
    if (!ready && snapshots?.result == DisplaySnapshotResult.unavailable) {
      _coherent = false;
      _connectionManager.onServerUnavailable();
    } else if (ready != _coherent) {
      _coherent = ready;
      if (ready) {
        _connectionManager.onConnected();
      } else {
        _connectionManager.onDisconnected();
      }
    }
  }

  void _onSocketErrorType(ConnectionErrorType errorType) {
    switch (errorType) {
      case ConnectionErrorType.auth:
        _connectionManager.onAuthError();
        break;
      case ConnectionErrorType.serverUnavailable:
        _connectionManager.onServerUnavailable();
        break;
      case ConnectionErrorType.network:
        _connectionManager.onNetworkUnavailable();
        break;
      case ConnectionErrorType.unknown:
        // For unknown errors, trigger disconnect to start escalation timer.
        // This ensures the UI shows reconnecting state instead of staying
        // stuck in initializing with no feedback to the user.
        _connectionManager.onDisconnected();
        break;
    }
  }

  void _onSocketConnectionStateChanged() {
    if (!mounted) return;

    final currentState = _connectionManager.state;

    // Sync offline state to security overlay controller
    _securityOverlayController.setConnectionOffline(
      currentState != SocketConnectionState.online &&
      currentState != SocketConnectionState.initializing,
    );
  }

  void _handleReconnect() {
    // Check if we're in a full-screen error state before reconnecting
    final wasFullScreen = _connectionManager.uiSeverity == ConnectionUISeverity.fullScreen;

    // Trigger manual reconnection attempt
    if (_socketService.isConnected && _snapshots != null) {
      unawaited(_snapshots.refresh());
    } else {
      _socketService.reconnect();
    }

    // Show banner immediately if coming from full-screen to avoid
    // confusing 2-second gap where no UI is shown
    _connectionManager.onReconnecting(showBannerImmediately: wasFullScreen);
  }

  /// Try again on a failed restart, power off or factory reset.
  Future<bool> _retrySystemAction(SystemActionType action) {
    final system = locator<SystemModuleService>();

    return switch (action) {
      SystemActionType.reboot => system.rebootDevice(),
      SystemActionType.powerOff => system.powerOffDevice(),
      SystemActionType.factoryReset => system.factoryResetDevice(),
    };
  }

  Future<void> _handleChangeGateway() async {
    // Keep the connection error visible until the app receives the reset
    // result. Both recovery and discovery dispose this connection manager.
    await locator<StartupManagerService>().resetToDiscovery();
  }

  /// Initialize the deck with display settings
  void _initializeDeck() {
    final display = _displayRepository.display;
    if (display != null && !_deckService.isInitialized) {
      _deckService.initialize(display);
    }
  }

  /// Update deck when display settings change
  void _onDisplayChanged() {
    final display = _displayRepository.display;
    if (display != null) {
      if (_deckService.isInitialized) {
        _deckService.updateDisplay(display);
      } else {
        _deckService.initialize(display);
      }
    }
  }

  @override
  void dispose() {
    _connectionOverlayProvider.dispose();
    _securityOverlayProvider.dispose();
    _doorbellOverlayProvider.dispose();
    _systemActionsOverlayProvider.dispose();
    _inactivityOverlayProvider.dispose();

    _displayRepository.removeListener(_syncStateWithRepository);
    _displayRepository.removeListener(_onDisplayChanged);
    _systemConfigRepository.removeListener(_syncStateWithRepository);
    _localPrefs.removeListener(_onLocalPrefsChanged);
    _securityStatusRepository.removeListener(_onSecurityStatusChanged);
    _snapshots?.removeListener(_onSelection);
    _socketService.removeConnectionListener(_onSocketConnectionChanged);
    _socketService.removeErrorTypeListener(_onSocketErrorType);
    _connectionManager.removeListener(_onSocketConnectionStateChanged);
    _connectionManager.dispose();

    super.dispose();
  }

  void _syncStateWithRepository() {
    final config = _systemConfigRepository.data;
    final newDarkMode = _displayRepository.hasDarkMode;

    // Only update language when config is loaded from backend.
    // When config is null (not yet fetched), keep the cached value
    // from local preferences to avoid overwriting it with English.
    final newLanguage = config?.language ?? _language;
    final languageChanged = newLanguage != _language;

    setState(() {
      _hasDarkMode = newDarkMode;
      _language = newLanguage;
    });

    // Persist to local storage so next startup uses correct values immediately.
    // Only persist language when we have actual backend data.
    if (config != null) {
      _localPrefs.setLanguage(newLanguage);
    }
    _localPrefs.setDarkMode(newDarkMode);

    // Synchronize Intl locale so DeckService._resolveLocalizations() works
    // before MaterialApp renders (initState runs before build).
    // localeResolutionCallback sets the same value during build().
    final parts = _language.value.split('_');
    Intl.defaultLocale = Locale(parts[0], parts[1]).toLanguageTag();

    // Rebuild deck titles when the language changes
    if (languageChanged && _deckService.isInitialized) {
      final display = _displayRepository.display;
      if (display != null) {
        _deckService.updateDisplay(display);
      }
    }

    _inactivityOverlayProvider.updateConfig(
      screenLockDuration: _displayRepository.screenLockDuration,
      hasScreenSaver: _displayRepository.hasScreenSaver,
      screenPowerOff: _localPrefs.screenPowerOff,
    );
  }

  /// Propagate local-preference changes (e.g. screenPowerOff toggled in
  /// settings) to the inactivity overlay without re-entering
  /// [_syncStateWithRepository], which itself writes back to
  /// [_localPrefs] and would cause a duplicate cycle.
  void _onLocalPrefsChanged() {
    // The themes are built from the current accent: rebuild when it changes.
    if (_localPrefs.accent != _accent) {
      setState(() {
        _accent = _localPrefs.accent;
      });
    }

    _inactivityOverlayProvider.updateConfig(
      screenLockDuration: _displayRepository.screenLockDuration,
      hasScreenSaver: _displayRepository.hasScreenSaver,
      screenPowerOff: _localPrefs.screenPowerOff,
    );
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: _hasDarkMode ? ThemeMode.dark : ThemeMode.light,
      debugShowCheckedModeBanner: false,
      title: 'FastyBird Smart Panel',
      navigatorKey: _navigator.navigatorKey,
      navigatorObservers: [
        SettingsScreenObserver(
          onSettingsPushed: () {
            // Track that settings is open
            _isSettingsOpen = true;
          },
          onSettingsPopped: () {
            // Reset swipe action flag and track that settings is closed
            _swipeActionTriggered = false;
            _isSettingsOpen = false;
          },
        ),
      ],
      builder: (context, child) {
        return Stack(
          children: [
            SnapshotInteractionGuard(
              snapshots: _snapshots,
              child: GestureDetector(
                behavior: HitTestBehavior.translucent,
                onTap: () => _inactivityOverlayProvider.resetTimer(),
                onPanDown: (DragDownDetails details) => _inactivityOverlayProvider.resetTimer(),
                onPanStart: (details) {
                  if (_snapshots?.isCurrent == false) return;
                  // Reset flag at the start of each new gesture
                  _swipeActionTriggered = false;
                  _swipeStartPosition = details.globalPosition;
                },
                onPanUpdate: (details) {
                  if (_snapshots?.isCurrent == false || _swipeStartPosition == null || _swipeActionTriggered) return;

                  final delta = details.globalPosition - _swipeStartPosition!;
                  // Check if the swipe is vertical enough
                  if (!_isSwipingVertically && delta.dy.abs() > delta.dx.abs()) {
                    _isSwipingVertically = true;
                  }

                  // Once confirmed vertical, decide swipe direction
                  if (_isSwipingVertically) {
                    if (delta.dy > 20) {
                      // Swipe down detected - only trigger once per gesture
                      // Set flag immediately to prevent multiple triggers
                      _swipeActionTriggered = true;
                      // Check if settings is already open to prevent multiple navigations
                      if (!_isSettingsOpen) {
                        _navigator.navigateTo(AppRouteNames.settings);
                      }
                    } else if (delta.dy < -20) {
                      // Swipe up detected
                    }
                  }
                },
                onPanEnd: (_) {
                  _swipeStartPosition = null;
                  _isSwipingVertically = false;
                  _swipeActionTriggered = false;
                },
                onPanCancel: () {
                  _swipeStartPosition = null;
                  _isSwipingVertically = false;
                  _swipeActionTriggered = false;
                },
                child: child,
              ),
            ),
            // All overlays rendered through the unified OverlayManager
            const OverlayRenderer(),
          ],
        );
      },
      initialRoute: AppRouteNames.root,
      routes: {
        ...appRoutes,
        if (_snapshots != null && widget.onRoomSelected != null)
          AppRouteNames.root: (_) => ListenableBuilder(
            listenable: _snapshots,
            builder: (context, _) {
              if (_snapshots.assignmentChanged) {
                return Scaffold(
                  backgroundColor: Theme.of(context).neutrals.surfacePage,
                  body: StartupLayout(
                    title: AppLocalizations.of(context)!.startup_loading_title,
                    visual: StartupVisual(
                      icon: MdiIcons.homeOutline,
                      spinner: StartupSpinner.brand,
                    ),
                  ),
                );
              }
              if (_snapshots.current?.spaceId == null) {
                return RoomSelectionScreen(onRoomSelected: widget.onRoomSelected!);
              }
              return KeyedSubtree(
                key: ValueKey(_deckGeneration),
                child: appRoutes[AppRouteNames.root]!(context),
              );
            },
          ),
      },
      onGenerateRoute: (settings) {
        if (settings.name != null) {
          final uri = Uri.parse(settings.name!);

          if (uri.pathSegments.length == 2 && uri.pathSegments[0] == 'device') {
            final id = uri.pathSegments[1];

            return MaterialPageRoute(
              settings: settings,
              builder: (context) => DeviceDetailPage(id),
            );
          }
        }

        return null; // Fallback to default behavior
      },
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
        _language.value.split('_')[0],
        _language.value.split('_')[1],
      ),
      localeResolutionCallback: (locale, supportedLocales) {
        // Synchronize Intl with the app's locale
        Intl.defaultLocale = locale?.toLanguageTag();

        return locale;
      },
    );
  }
}

/// Gate the navigator and its Settings gesture together. Alarm and connection
/// overlays remain interactive while the underlying selection is stale.
class SnapshotInteractionGuard extends StatelessWidget {
  final DisplaySnapshotService? snapshots;
  final Widget child;

  const SnapshotInteractionGuard({super.key, required this.snapshots, required this.child});

  @override
  Widget build(BuildContext context) {
    final service = snapshots;
    if (service == null) return child;
    return ListenableBuilder(
      listenable: service,
      builder: (_, child) => IgnorePointer(ignoring: !service.isCurrent, child: child),
      child: child,
    );
  }
}

class SettingsScreenObserver extends NavigatorObserver {
  final VoidCallback onSettingsPushed;
  final VoidCallback onSettingsPopped;

  SettingsScreenObserver({
    required this.onSettingsPushed,
    required this.onSettingsPopped,
  });

  @override
  void didPush(Route route, Route? previousRoute) {
    if (route.settings.name == AppRouteNames.settings) {
      onSettingsPushed();
    }

    super.didPush(route, previousRoute);
  }

  @override
  void didPop(Route route, Route? previousRoute) {
    if (route.settings.name == AppRouteNames.settings) {
      onSettingsPopped();
    }

    super.didPop(route, previousRoute);
  }
}
