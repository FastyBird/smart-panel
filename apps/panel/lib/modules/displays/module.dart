import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/local_preferences.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/startup_manager.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/displays/constants.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/models/displays_config.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/services/android_hardware_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/capability_publisher.dart';
import 'package:fastybird_smart_panel/modules/displays/services/command_executor.dart';
import 'package:fastybird_smart_panel/modules/displays/services/command_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/command_session.dart';
import 'package:fastybird_smart_panel/modules/displays/services/hardware_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/inactivity_overlay_provider.dart';
import 'package:flutter/foundation.dart';

class DisplaysModuleService {
  final ApiClient _apiClient;
  final SocketService _socketService;
  final Dio _dio;
  final bool _isAndroid;

  late DisplayRepository _displayRepository;
  late final DisplayCapabilityPublisher _capabilities;
  AndroidHardwareProvider? _android;

  bool _isLoading = true;
  bool _listening = false;
  InactivityOverlayProvider? inactivity;

  DisplaysModuleService({
    required ApiClient apiClient,
    required SocketService socketService,
    required Dio dio,
    DisplayHardwareProvider? hardwareProvider,
    @visibleForTesting bool? isAndroid,
  })  : _apiClient = apiClient,
        _socketService = socketService,
        _dio = dio,
        _isAndroid = isAndroid ?? Platform.isAndroid {
    _displayRepository = DisplayRepository(
      apiClient: _apiClient,
      dio: _dio,
      preferences: locator.isRegistered<LocalPreferencesService>()
          ? locator<LocalPreferencesService>()
          : null,
    );
    if (hardwareProvider == null && _isAndroid) {
      _android = AndroidHardwareProvider(refresh: refreshCapabilities);
    }
    final provider = hardwareProvider ?? _android ?? PlatformHardwareProvider();
    final executor = DisplayCommandExecutor(
      display: _displayRepository,
      device: locator<DeviceControlService>(),
      inactivity: () => inactivity,
      provider: provider is DisplayCommandProvider ? provider : null,
    );

    _capabilities = DisplayCapabilityPublisher(
      _socketService,
      () => displayId,
      provider,
      commands: DisplayCommandSession(_socketService, executor),
      onNegotiating: () => _displayRepository.choices.usesHardwareCommands = true,
      onLegacy: _enableLegacy,
      refreshSettings: _displayRepository.refreshSettings,
    );
    locator.registerSingleton(_displayRepository);
  }

  /// Set callbacks for token refresh functionality
  void setTokenCallbacks({
    required TokenPersistCallback onTokenRefreshed,
    required GetCurrentTokenCallback getCurrentToken,
  }) {
    _displayRepository.setTokenCallbacks(
      onTokenRefreshed: onTokenRefreshed,
      getCurrentToken: getCurrentToken,
    );
  }

  /// Register the displays config model with the config module
  void registerConfig() {
    try {
      final configModule = locator<ConfigModuleService>();
      configModule.registerModule<DisplaysConfigModel>(
        'displays-module',
        DisplaysConfigModel.fromJson,
      );

      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE][MODULE] Displays config model registered',
        );
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE][MODULE] Failed to register config model: $e',
        );
      }
    }
  }

  /// Get the current deployment mode from the displays config
  DeploymentMode getDeploymentMode() {
    try {
      final configModule = locator<ConfigModuleService>();
      final repo =
          configModule.getModuleRepository<DisplaysConfigModel>('displays-module');
      final config = repo.data;

      if (config != null) {
        return config.deploymentMode;
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE][MODULE] Failed to get deployment mode: $e',
        );
      }
    }

    return DeploymentMode.combined;
  }

  /// Whether the system is running in all-in-one mode (single device)
  bool get isAllInOneMode => getDeploymentMode() == DeploymentMode.allInOne;

  /// Whether the system is running in gateway mode (standalone or combined)
  bool get isGatewayMode => !isAllInOneMode;

  /// This display's id, once it is known. The backend reports it as
  /// `triggered_by` on the actions this display starts.
  String? get displayId => _displayRepository.display?.id;

  /// Initialize the displays module by fetching the current display data
  /// using the stored access token.
  /// Returns the result of the fetch operation.
  Future<FetchDisplayResult> initializeWithStoredToken() async {
    _isLoading = true;

    final result = await _displayRepository.fetchCurrentDisplay();

    if (result == FetchDisplayResult.success && _displayRepository.hasDisplay) {
      // Update screen service with display profile
      final screenService = locator.get<ScreenService>();
      screenService.updateFromProfile(
        profileCols: _displayRepository.cols,
        profileRows: _displayRepository.rows,
        profileUnitSize: _displayRepository.unitSize,
      );

      // Register socket event handlers
      _registerSocketEventHandlers();

      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE][MODULE] Module initialized with stored token',
        );
      }
    }

    _isLoading = false;

    return result;
  }

  Future<void> initialize(String displayId) async {
    _isLoading = true;

    await _displayRepository.fetchDisplay(displayId);

    // Update screen service with display profile
    if (_displayRepository.hasDisplay) {
      final screenService = locator.get<ScreenService>();
      screenService.updateFromProfile(
        profileCols: _displayRepository.cols,
        profileRows: _displayRepository.rows,
        profileUnitSize: _displayRepository.unitSize,
      );
    }

    _isLoading = false;

    _registerSocketEventHandlers();

    if (kDebugMode) {
      debugPrint(
        '[DISPLAYS MODULE][MODULE] Module was successfully initialized',
      );
    }
  }

  /// Initialize with display data from registration
  void initializeFromRegistration(DisplayModel display) {
    _displayRepository.setDisplay(display);

    // Update screen service with display profile
    final screenService = locator.get<ScreenService>();
    screenService.updateFromProfile(
      profileCols: display.cols,
      profileRows: display.rows,
      profileUnitSize: display.unitSize,
    );

    _isLoading = false;

    _registerSocketEventHandlers();

    if (kDebugMode) {
      debugPrint(
        '[DISPLAYS MODULE][MODULE] Module initialized from registration',
      );
    }
  }

  bool get isLoading => _isLoading;

  DisplayRepository get displayRepository => _displayRepository;

  /// Re-probe after a permission or peripheral change without pairing again.
  Future<bool> refreshCapabilities() => _capabilities.refresh();

  void dispose() {
    _displayRepository.choices.usesHardwareCommands = true;
    _capabilities.dispose();
    _android?.dispose();
    _unregisterSocketEventHandlers();

    if (locator.isRegistered<DisplayRepository>()) {
      locator.unregister<DisplayRepository>();
    }
  }

  void _registerSocketEventHandlers() {
    if (_listening) {
      unawaited(_capabilities.refresh());
      return;
    }
    _listening = true;
    // The socket may be initialized after the display. Wait for negotiation
    // before applying anything, including the initial registration snapshot.
    _displayRepository.choices.usesHardwareCommands = true;
    _capabilities.start();
    _socketService.registerEventHandler(
      DisplaysModuleConstants.displayUpdatedEvent,
      _socketEventHandler,
    );
    _socketService.registerEventHandler(
      DisplaysModuleConstants.displayDeletedEvent,
      _socketDisplayDeletedHandler,
    );
    _socketService.registerEventHandler(
      DisplaysModuleConstants.displayTokenRevokedEvent,
      _socketTokenRevokedHandler,
    );
  }

  void _unregisterSocketEventHandlers() {
    _socketService.unregisterEventHandler(
      DisplaysModuleConstants.displayUpdatedEvent,
      _socketEventHandler,
    );
    _socketService.unregisterEventHandler(
      DisplaysModuleConstants.displayDeletedEvent,
      _socketDisplayDeletedHandler,
    );
    _socketService.unregisterEventHandler(
      DisplaysModuleConstants.displayTokenRevokedEvent,
      _socketTokenRevokedHandler,
    );
  }

  void _socketEventHandler(String event, Map<String, dynamic> payload) {
    // Payload is the display entity directly from backend
    if (!payload.containsKey('id') || !payload.containsKey('mac_address')) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Invalid display update payload: missing required fields',
        );
      }
      return;
    }

    // CRITICAL: Only process events for THIS display
    // Without this check, events for other displays would overwrite our state
    final currentDisplay = _displayRepository.display;
    final eventDisplayId = payload['id'] as String?;

    if (currentDisplay == null || eventDisplayId != currentDisplay.id) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Ignoring display update for different display: $eventDisplayId (current: ${currentDisplay?.id})',
        );
      }
      return;
    }

    // Store previous values to detect changes (currentDisplay is guaranteed non-null here)
    final previousDarkMode = currentDisplay.darkMode;
    final previousBrightness = currentDisplay.brightness;
    final previousScreenSaver = currentDisplay.screenSaver;
    final previousSpeaker = currentDisplay.speaker;
    final previousSpeakerVolume = currentDisplay.speakerVolume;
    final previousMicrophone = currentDisplay.microphone;
    final previousMicrophoneVolume = currentDisplay.microphoneVolume;
    final previousRows = currentDisplay.rows;
    final previousCols = currentDisplay.cols;
    final previousUnitSize = currentDisplay.unitSize;

    // Update display repository (this will notify listeners)
    _displayRepository.insertDisplay(payload);

    // Update screen service if grid settings changed
    final screenService = locator.get<ScreenService>();
    final updatedDisplay = _displayRepository.display;

    if (updatedDisplay != null) {
      // Check if grid settings changed
      if (previousRows != updatedDisplay.rows ||
          previousCols != updatedDisplay.cols ||
          previousUnitSize != updatedDisplay.unitSize) {
        screenService.updateFromProfile(
          profileCols: updatedDisplay.cols,
          profileRows: updatedDisplay.rows,
          profileUnitSize: updatedDisplay.unitSize,
        );

        if (kDebugMode) {
          debugPrint(
            '[DISPLAYS MODULE] Grid settings updated: ${updatedDisplay.rows}x${updatedDisplay.cols}, unitSize: ${updatedDisplay.unitSize}',
          );
        }
      }

      _applyHardwareChanges(
        previousBrightness: previousBrightness,
        previousSpeaker: previousSpeaker,
        previousSpeakerVolume: previousSpeakerVolume,
        previousMicrophone: previousMicrophone,
        previousMicrophoneVolume: previousMicrophoneVolume,
        updatedDisplay: updatedDisplay,
      );

      // Log other setting changes for debugging
      if (kDebugMode) {
        if (previousDarkMode != updatedDisplay.darkMode) {
          debugPrint(
            '[DISPLAYS MODULE] Dark mode changed: $previousDarkMode -> ${updatedDisplay.darkMode}',
          );
        }
        if (previousBrightness != updatedDisplay.brightness) {
          debugPrint(
            '[DISPLAYS MODULE] Brightness changed: $previousBrightness -> ${updatedDisplay.brightness}',
          );
        }
        if (previousScreenSaver != updatedDisplay.screenSaver) {
          debugPrint(
            '[DISPLAYS MODULE] Screen saver changed: $previousScreenSaver -> ${updatedDisplay.screenSaver}',
          );
        }
      }
    }
  }

  // The changes are handed over at once and not awaited: the device control runs
  // them in the order given, also with those made on the settings pages. One
  // held back here could put an older value over a newer one.

  // A legacy server snapshot cannot authorize clearing Android's global input
  // mute. Android has no input gain route either. An explicit local choice
  // remains with the settings page.
  bool get _canApplyLegacyMicrophone => !_isAndroid || !_displayRepository.hasMicrophoneEnabled;

  void _enableLegacy() {
    if (!_displayRepository.choices.usesHardwareCommands) return;
    _displayRepository.choices.usesHardwareCommands = false;
    final display = _displayRepository.display;

    if (display == null) return;

    try {
      final deviceControl = locator<DeviceControlService>();

      unawaited(deviceControl.setBrightness(display.brightness));

      if (display.audioOutputSupported) {
        // Only set volume when speaker is active to avoid implicit unmute
        // from amixer/setStreamVolume overriding the mute state
        if (display.speaker) {
          unawaited(deviceControl.setSpeakerVolume(display.speakerVolume));
        }
        unawaited(deviceControl.setSpeakerMute(!display.speaker));
      }

      if (display.audioInputSupported && _canApplyLegacyMicrophone) {
        if (_displayRepository.hasMicrophoneEnabled) {
          unawaited(deviceControl.setMicrophoneVolume(display.microphoneVolume));
        }
        unawaited(deviceControl.setMicrophoneMute(!_displayRepository.hasMicrophoneEnabled));
      }

      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Initial hardware state applied: brightness=${display.brightness}, '
          'speaker=${display.speaker}@${display.speakerVolume}%, '
          'mic=${display.microphone}@${display.microphoneVolume}%',
        );
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Failed to apply initial hardware state: $e',
        );
      }
    }
  }

  void _applyHardwareChanges({
    required int previousBrightness,
    required bool previousSpeaker,
    required int previousSpeakerVolume,
    required bool previousMicrophone,
    required int previousMicrophoneVolume,
    required DisplayModel updatedDisplay,
  }) {
    if (_displayRepository.choices.usesHardwareCommands) return;
    try {
      final deviceControl = locator<DeviceControlService>();

      if (previousBrightness != updatedDisplay.brightness) {
        unawaited(deviceControl.setBrightness(updatedDisplay.brightness));
      }

      if (updatedDisplay.audioOutputSupported) {
        final speakerUnmuting = !previousSpeaker && updatedDisplay.speaker;

        // Skip volume-set while muted: on Android, setStreamVolume can
        // implicitly clear the mute flag, and on Linux amixer set N%
        // can unmute the channel. But when transitioning to unmuted,
        // always apply volume to sync hardware with the stored value.
        if (updatedDisplay.speaker &&
            (previousSpeakerVolume != updatedDisplay.speakerVolume || speakerUnmuting)) {
          unawaited(deviceControl.setSpeakerVolume(updatedDisplay.speakerVolume));
        }

        if (previousSpeaker != updatedDisplay.speaker) {
          unawaited(deviceControl.setSpeakerMute(!updatedDisplay.speaker));
        }
      }

      if (updatedDisplay.audioInputSupported && _canApplyLegacyMicrophone) {
        final micUnmuting = !previousMicrophone && updatedDisplay.microphone;

        if (_displayRepository.hasMicrophoneEnabled &&
            (previousMicrophoneVolume != updatedDisplay.microphoneVolume || micUnmuting)) {
          unawaited(deviceControl.setMicrophoneVolume(updatedDisplay.microphoneVolume));
        }

        if (previousMicrophone != updatedDisplay.microphone) {
          unawaited(deviceControl.setMicrophoneMute(!_displayRepository.hasMicrophoneEnabled));
        }
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Failed to apply hardware changes: $e',
        );
      }
    }
  }

  void _socketDisplayDeletedHandler(String event, Map<String, dynamic> payload) {
    if (kDebugMode) {
      debugPrint('[DISPLAYS MODULE] Display deleted event received via socket');
    }

    // Check if this deletion is for the current display
    final currentDisplay = _displayRepository.display;
    final deletedDisplayId = payload['id'] as String?;

    if (currentDisplay != null && deletedDisplayId == currentDisplay.id) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Current display was deleted, resetting to discovery state',
        );
      }

      // Clear display model
      _capabilities.dispose();
      _displayRepository.setDisplay(null);

      // Disconnect from sockets
      _socketService.dispose();

      // Trigger app reset to discovery state
      // This will be handled by the startup manager
      final startupManager = locator.get<StartupManagerService>();
      startupManager.resetToDiscovery();
    }
  }

  void _socketTokenRevokedHandler(String event, Map<String, dynamic> payload) {
    if (kDebugMode) {
      debugPrint('[DISPLAYS MODULE] Token revoked event received via socket');
    }

    // Check if this revocation is for the current display
    final currentDisplay = _displayRepository.display;
    final revokedDisplayId = payload['id'] as String?;

    if (currentDisplay != null && revokedDisplayId == currentDisplay.id) {
      if (kDebugMode) {
        debugPrint(
          '[DISPLAYS MODULE] Current display token was revoked, resetting to discovery state for re-registration',
        );
      }

      // Token was revoked - immediately reset to discovery state
      // This will trigger re-registration which requires permit join to be enabled
      _capabilities.dispose();
      _displayRepository.setDisplay(null);

      // Disconnect from sockets (prevent reconnection attempts)
      _socketService.dispose();

      // Trigger app reset to discovery state
      final startupManager = locator.get<StartupManagerService>();
      startupManager.resetToDiscovery();
    }
  }
}
