import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/platform_actions.dart';
import 'package:fastybird_smart_panel/core/utils/application.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/startup_manager.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/displays/module.dart';
import 'package:fastybird_smart_panel/modules/system/constants.dart';
import 'package:fastybird_smart_panel/modules/system/export.dart';
import 'package:fastybird_smart_panel/modules/system/events/factory_reset_done.dart';
import 'package:fastybird_smart_panel/modules/system/events/factory_reset_error.dart';
import 'package:fastybird_smart_panel/modules/system/events/factory_reset_in_progress.dart';
import 'package:fastybird_smart_panel/modules/system/events/power_off_done.dart';
import 'package:fastybird_smart_panel/modules/system/events/power_off_error.dart';
import 'package:fastybird_smart_panel/modules/system/events/power_off_in_progress.dart';
import 'package:fastybird_smart_panel/modules/system/events/reboot_done.dart';
import 'package:fastybird_smart_panel/modules/system/events/reboot_error.dart';
import 'package:fastybird_smart_panel/modules/system/events/reboot_in_progress.dart';
import 'package:fastybird_smart_panel/modules/system/events/system_action_target.dart';
import 'package:fastybird_smart_panel/modules/system/models/system_action.dart';
import 'package:flutter/foundation.dart';

class SystemModuleService {
  final SocketService _socketService;
  final EventBus _eventBus;
  final PlatformActionsService _platformActions;

  /// A local reboot or power off of this display under way, and its
  /// result. Another request for it meanwhile (a repeated gateway event, a
  /// tap) joins it instead of starting a second platform call, whose late
  /// failure would end the screen of the one still running, and gets the
  /// same result, so a failure reaches every caller.
  Future<bool>? _localReboot;
  Future<bool>? _localPowerOff;

  /// A system factory reset runs, [_factoryResetOperation] started by
  /// [_factoryResetBy] (`operation_id` and `triggered_by` of its
  /// 'processing' event, null when not given). The backend runs one at a
  /// time: a result with the same operation ends it (by initiator when an
  /// event has no operation), and a new 'processing' replaces one whose
  /// result never came. After [factoryResetResultTimeout] without a result
  /// the reset counts as lost, whoever started it.
  bool _factoryResetRuns = false;
  String? _factoryResetOperation;
  String? _factoryResetBy;
  Timer? _factoryResetExpiry;

  /// The operation of the last factory reset whose result this display
  /// showed, so its answer that comes after does not show it again.
  String? _factoryResetReported;

  /// This display's factory reset request that has no answer yet. Another
  /// request meanwhile joins it instead of sending a second command. It
  /// ends with its answer, with the end of the reset this display started,
  /// or after [factoryResetAnswerTimeout] when that reset is not known to
  /// run. An answer that started no reset (it names no operation, as when
  /// the backend refuses a second one) leaves it to the end of the reset
  /// this display started, when one runs. An answer that comes after the
  /// request ended only reports a reset this display did not see end.
  Completer<bool>? _factoryResetRequest;
  Timer? _factoryResetRequestTimer;

  /// How long a factory reset request waits for its answer when nothing of
  /// its reset was heard. The answer only comes when the reset is over
  /// (about two minutes) and can be lost with the socket; a lost one must
  /// not keep later requests joined to it. Once the reset this display
  /// started runs, its result (or [factoryResetResultTimeout]) ends the
  /// request instead, so a second one does not overlap it.
  @visibleForTesting
  static const Duration factoryResetAnswerTimeout = Duration(minutes: 5);

  /// How long a running factory reset waits for its result, from its
  /// 'processing' event. The socket can drop before the result comes, and
  /// nothing reports the reset again after a reconnect, so after this it
  /// counts as lost: a request for it fails and a later one sends a new
  /// command.
  @visibleForTesting
  static const Duration factoryResetResultTimeout = Duration(minutes: 15);

  late SystemInfoRepository _systemInfoRepository;
  late ThrottleStatusRepository _throttleStatusRepository;

  late bool processingReboot = false;
  late bool processingPowerOff = false;
  /// A system factory reset runs (see [_factoryResetRuns]).
  bool get processingFactoryReset => _factoryResetRuns;

  late SystemService _systemService;

  bool _isLoading = true;

  SystemModuleService({
    required ApiClient apiClient,
    required SocketService socketService,
    required EventBus eventBus,
    PlatformActionsService? platformActions,
  })  : _socketService = socketService,
        _eventBus = eventBus,
        _platformActions = platformActions ?? PlatformActionsService() {
    _systemInfoRepository = SystemInfoRepository(
      apiClient: apiClient.systemModule,
    );
    _throttleStatusRepository = ThrottleStatusRepository(
      apiClient: apiClient.systemModule,
    );

    _systemService = SystemService(
      systemInfoRepository: _systemInfoRepository,
      throttleStatusRepository: _throttleStatusRepository,
    );

    locator.registerSingleton(_systemInfoRepository);
    locator.registerSingleton(_throttleStatusRepository);

    locator.registerSingleton(_systemService);

    // Connect the error reporter so buffered errors can be flushed to the backend
    ErrorReporter.instance.setApiClient(apiClient.systemModule);
  }

  Future<void> initialize(String appUid) async {
    _isLoading = true;

    // Set app version on the error reporter for log context
    try {
      final version = await AppInfo.getAppVersionInfo();
      ErrorReporter.instance.setAppVersion(version.toString());
    } catch (_) {
      // App version is optional context — ignore failures
    }

    // Register system config model with config module
    final configModule = locator<ConfigModuleService>();
    configModule.registerModule<SystemConfigModel>(
      'system-module',
      SystemConfigModel.fromJson,
      updateHandler: _updateSystemConfig,
    );

    // System config is now managed by config module
    // No need to create wrapper or register separately
    await _systemService.initialize(appUid);

    _isLoading = false;

    _socketService.registerEventHandler(
      SystemModuleConstants.moduleWildcardEvent,
      _socketEventHandler,
    );

    if (kDebugMode) {
      debugPrint(
        '[SYSTEM MODULE][MODULE] Module was successfully initialized',
      );
    }
  }

  Future<bool> _updateSystemConfig(String name, Map<String, dynamic> data) async {
    // Custom update handler for system config
    try {
      final configModule = locator<ConfigModuleService>();
      final repo = configModule.getModuleRepository<SystemConfigModel>(name);

      // Build update data with all current fields
      final currentConfig = repo.data;
      if (currentConfig == null) {
        if (kDebugMode) {
          debugPrint(
            '[SYSTEM MODULE] Cannot update config: current configuration is null',
          );
        }
        return false;
      }

      final updateDataMap = <String, dynamic>{
        'type': name,
        'language': data['language'] ?? _convertLanguageToApiString(currentConfig.language),
        'timezone': data['timezone'] ?? currentConfig.timezone,
        'time_format': data['time_format'] ?? _convertTimeFormatToApiString(currentConfig.timeFormat),
        if (data.containsKey('log_levels')) 'log_levels': data['log_levels'],
      };

      // Use the repository's raw update method to avoid infinite recursion
      return await repo.updateConfigurationRaw(updateDataMap);
    } catch (e, stackTrace) {
      if (kDebugMode) {
        debugPrint(
          '[SYSTEM MODULE] Error updating system config: ${e.toString()}',
        );
        debugPrint('[SYSTEM MODULE] Stack trace: $stackTrace');
      }
      return false;
    }
  }

  String _convertLanguageToApiString(Language language) {
    return language.value;
  }

  String _convertTimeFormatToApiString(TimeFormat timeFormat) {
    return timeFormat.value;
  }

  bool get isLoading => _isLoading;

  /// Re-fetch system info and throttle status.
  Future<void> refresh() async {
    await _systemInfoRepository.fetchOne();

    try {
      await _throttleStatusRepository.fetchOne();
    } catch (_) {
      // Throttle status may not be available
    }
  }

  void dispose() {
    // Nothing answers a request any more: its callers get a failure.
    final request = _factoryResetRequest;
    if (request != null) _endFactoryResetRequest(request, false);
    _factoryResetExpiry?.cancel();
    _factoryResetExpiry = null;

    _socketService.unregisterEventHandler(
      SystemModuleConstants.moduleWildcardEvent,
      _socketEventHandler,
    );

    ErrorReporter.instance.clearApiClient();

    if (locator.isRegistered<SystemService>()) {
      locator.unregister<SystemService>();
    }
    if (locator.isRegistered<ThrottleStatusRepository>()) {
      locator.unregister<ThrottleStatusRepository>();
    }
    if (locator.isRegistered<SystemInfoRepository>()) {
      locator.unregister<SystemInfoRepository>();
    }
  }

  /// Check if the system is in gateway mode (display is separate from backend)
  /// This display's id, or null when it is not known.
  String? get _displayId {
    try {
      return locator<DisplaysModuleService>().displayId;
    } catch (_) {
      return null;
    }
  }

  bool get _isGatewayMode {
    try {
      final displaysModule = locator<DisplaysModuleService>();
      return displaysModule.isGatewayMode;
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[SYSTEM MODULE] Could not determine deployment mode, defaulting to all-in-one: $e',
        );
      }
      return false;
    }
  }

  /// Reboot the device.
  ///
  /// In all-in-one mode: sends command to backend (reboots shared device).
  /// In gateway mode: executes reboot locally on the display device.
  Future<bool> rebootDevice() {
    if (_isGatewayMode) {
      return _rebootDisplayLocally();
    }

    return _rebootViaBackend();
  }

  /// Power off the device.
  ///
  /// In all-in-one mode: sends command to backend (powers off shared device).
  /// In gateway mode: executes power off locally on the display device.
  Future<bool> powerOffDevice() {
    if (_isGatewayMode) {
      return _powerOffDisplayLocally();
    }

    return _powerOffViaBackend();
  }

  /// Factory reset the device.
  ///
  /// In all-in-one mode: sends command to backend (resets backend + panel).
  /// In gateway mode: unregisters display from the backend, then resets local data.
  Future<bool> factoryResetDevice() {
    if (_isGatewayMode) {
      return _factoryResetDisplay();
    }

    return _factoryResetViaBackend();
  }

  // ---- All-in-one mode methods (existing behavior) ----

  Future<bool> _rebootViaBackend() {
    final completer = Completer<bool>();

    _socketService.sendCommand(
      SystemModuleConstants.systemRebootSetEvent,
      null,
      SystemModuleEventHandlerName.systemInternalPlatformAction,
      onAck: (SocketCommandResponseModel? result) {
        bool success = !(result == null || result.status == false);

        if (kDebugMode) {
          debugPrint(
            success
                ? '[SYSTEM MODULE] Successfully process reboot request command'
                : '[SYSTEM MODULE] Failed process reboot request command',
          );
        }

        completer.complete(success);
      },
    );

    return completer.future;
  }

  Future<bool> _powerOffViaBackend() {
    final completer = Completer<bool>();

    _socketService.sendCommand(
      SystemModuleConstants.systemPowerOffSetEvent,
      null,
      SystemModuleEventHandlerName.systemInternalPlatformAction,
      onAck: (SocketCommandResponseModel? result) {
        bool success = !(result == null || result.status == false);

        if (kDebugMode) {
          debugPrint(
            success
                ? '[SYSTEM MODULE] Successfully process power off request command'
                : '[SYSTEM MODULE] Failed process power off request command',
          );
        }

        completer.complete(success);
      },
    );

    return completer.future;
  }

  Future<bool> _factoryResetViaBackend() {
    final pending = _factoryResetRequest;
    if (pending != null) return pending.future;

    final request = Completer<bool>();
    _factoryResetRequest = request;
    _factoryResetRequestTimer = Timer(factoryResetAnswerTimeout, () {
      _factoryResetRequestTimer = null;

      // The reset this display started runs: its result or its expiry
      // ends the request.
      if (_ownFactoryResetRuns) return;

      _endFactoryResetRequest(request, false);
    });

    _socketService.sendCommand(
      SystemModuleConstants.systemFactoryResetSetEvent,
      null,
      SystemModuleEventHandlerName.systemInternalPlatformAction,
      onAck: (SocketCommandResponseModel? result) {
        bool success = !(result == null || result.status == false);

        if (kDebugMode) {
          debugPrint(
            success
                ? '[SYSTEM MODULE] Successfully process factory reset request command'
                : '[SYSTEM MODULE] Failed process factory reset request command',
          );
        }

        // The answer of a reset this command started names its operation
        // and comes at that reset's end, after its result event.
        final operation = _payloadString(result?.data ?? const {}, 'operation_id');

        if (operation != null) {
          final tracked = _factoryResetRuns &&
              (_factoryResetOperation != null ? _factoryResetOperation == operation : _ownFactoryResetRuns);

          if (tracked) {
            // Its result event did not come (it can be lost): the answer
            // ends it, so its running screen does not stay up, and a reset
            // that is done still goes back to discovery.
            _endSystemFactoryReset(ok: success, target: SystemActionTarget.allInOne);
          } else if (success && operation != _factoryResetReported) {
            // Its 'processing' did not come either, or it expired: it
            // still erased this display's registration.
            _reportUnseenFactoryReset(operation);
          }
        } else if (_ownFactoryResetRuns) {
          // The command started nothing (refused while a reset runs, or
          // not sent): the reset this display started runs, and its end
          // is this request's too.
          return;
        }

        // An answer to a request that already ended has no caller left.
        _endFactoryResetRequest(request, success);
      },
    );

    return request.future;
  }

  /// The factory reset that runs is the one this display started.
  bool get _ownFactoryResetRuns {
    final me = _displayId;

    return _factoryResetRuns && me != null && _factoryResetBy == me;
  }

  /// [request] has its [result]; a later request sends a new command.
  void _endFactoryResetRequest(Completer<bool> request, bool result) {
    if (identical(_factoryResetRequest, request)) {
      _factoryResetRequest = null;
      _factoryResetRequestTimer?.cancel();
      _factoryResetRequestTimer = null;
    }

    if (!request.isCompleted) request.complete(result);
  }


  // ---- Gateway mode methods (display-specific) ----

  Future<bool> _rebootDisplayLocally() {
    // One already runs: its events end its screen, and its result is this
    // request's too.
    return _localReboot ??= _runLocalReboot().whenComplete(() {
      _localReboot = null;
    });
  }

  Future<bool> _runLocalReboot() async {
    try {
      if (kDebugMode) {
        debugPrint('[SYSTEM MODULE] Rebooting display locally (gateway mode)');
      }

      _eventBus.fire(RebootInProgressEvent());

      final success = await _platformActions.reboot();

      if (!success) {
        _eventBus.fire(RebootErrorEvent(retryable: true));
        return false;
      }

      // If reboot command succeeded, the device will reboot shortly
      _eventBus.fire(RebootDoneEvent());
      return true;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[SYSTEM MODULE] Local reboot failed: $e');
      }
      _eventBus.fire(RebootErrorEvent(retryable: true));
      return false;
    }
  }

  Future<bool> _powerOffDisplayLocally() {
    // One already runs: its events end its screen, and its result is this
    // request's too.
    return _localPowerOff ??= _runLocalPowerOff().whenComplete(() {
      _localPowerOff = null;
    });
  }

  Future<bool> _runLocalPowerOff() async {
    try {
      if (kDebugMode) {
        debugPrint('[SYSTEM MODULE] Powering off display locally (gateway mode)');
      }

      _eventBus.fire(PowerOffInProgressEvent());

      final success = await _platformActions.powerOff();

      if (!success) {
        _eventBus.fire(PowerOffErrorEvent(retryable: true));
        return false;
      }

      // If power off command succeeded, the device will power off shortly
      _eventBus.fire(PowerOffDoneEvent());
      return true;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[SYSTEM MODULE] Local power off failed: $e');
      }
      _eventBus.fire(PowerOffErrorEvent(retryable: true));
      return false;
    }
  }

  Future<bool> _factoryResetDisplay() async {
    try {
      if (kDebugMode) {
        debugPrint(
          '[SYSTEM MODULE] Factory resetting display (gateway mode) - unregistering from backend',
        );
      }

      _eventBus.fire(FactoryResetInProgressEvent());

      // Send the display factory reset command to the backend
      // This will unregister the display and revoke its tokens
      final completer = Completer<bool>();

      _socketService.sendCommand(
        SystemModuleConstants.displayFactoryResetSetEvent,
        null,
        SystemModuleEventHandlerName.systemInternalDisplayAction,
        onAck: (SocketCommandResponseModel? result) {
          bool success = !(result == null || result.status == false);

          if (kDebugMode) {
            debugPrint(
              success
                  ? '[SYSTEM MODULE] Display factory reset command acknowledged'
                  : '[SYSTEM MODULE] Display factory reset command failed',
            );
          }

          completer.complete(success);
        },
      );

      final success = await completer.future;

      if (!success) {
        _eventBus.fire(FactoryResetErrorEvent(retryable: true));
        return false;
      }

      // The backend will delete the display and revoke tokens.
      // The display deleted event handler in DisplaysModuleService will
      // trigger resetToDiscovery() which clears local data.
      _eventBus.fire(FactoryResetDoneEvent());

      // As a fallback, also explicitly trigger reset to discovery
      try {
        final startupManager = locator.get<StartupManagerService>();
        startupManager.resetToDiscovery();
      } catch (e) {
        if (kDebugMode) {
          debugPrint(
            '[SYSTEM MODULE] Could not trigger resetToDiscovery: $e',
          );
        }
      }

      return true;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[SYSTEM MODULE] Display factory reset failed: $e');
      }
      _eventBus.fire(FactoryResetErrorEvent(retryable: true));
      return false;
    }
  }

  // ---- Socket event handling ----

  /// Runs a socket event through the module, as the socket would.
  @visibleForTesting
  void handleSocketEvent(String event, Map<String, dynamic> payload) =>
      _socketEventHandler(event, payload);

  void _socketEventHandler(String event, Map<String, dynamic> payload) {
    if (event == SystemModuleConstants.systemInfoEvent) {
      _systemInfoRepository.insert(payload);
    } else if (event == SystemModuleConstants.systemRebootEvent ||
        event == SystemModuleConstants.systemPowerOffEvent ||
        event == SystemModuleConstants.systemFactoryResetEvent) {
      _handleSystemActionEvent(event, payload);
    } else if (event == SystemModuleConstants.displayRebootEvent ||
        event == SystemModuleConstants.displayPowerOffEvent ||
        event == SystemModuleConstants.displayFactoryResetEvent) {
      _handleDisplayActionEvent(event, payload);
    }
  }

  /// The gateway's own restart, power off or factory reset. In all-in-one
  /// mode that is this device, so a failure can be retried through
  /// [rebootDevice] and the rest; in gateway mode those target the display,
  /// not the gateway, so the failure is not retryable from here. The events
  /// carry [SystemActionTarget.gateway] in gateway mode, so the overlay
  /// names the gateway.
  void _handleSystemActionEvent(String event, Map<String, dynamic> payload) {
    SystemActionModel status = SystemActionModel.fromJson(payload);
    final target = _isGatewayMode ? SystemActionTarget.gateway : SystemActionTarget.allInOne;

    if (event == SystemModuleConstants.systemRebootEvent) {
      if (status.status == 'processing') {
        if (kDebugMode) {
          debugPrint(
            '[SYSTEM MODULE] System is rebooting',
          );
        }

        processingReboot = true;

        _eventBus.fire(RebootInProgressEvent(target: target));
      } else if (processingReboot == true) {
        processingReboot = false;

        _eventBus.fire(
          status.status == 'ok' ? RebootDoneEvent(target: target) : RebootErrorEvent(retryable: !_isGatewayMode, target: target),
        );
      }
    } else if (event == SystemModuleConstants.systemPowerOffEvent) {
      if (status.status == 'processing') {
        if (kDebugMode) {
          debugPrint(
            '[SYSTEM MODULE] System is powering off',
          );
        }

        processingPowerOff = true;

        _eventBus.fire(PowerOffInProgressEvent(target: target));
      } else if (processingPowerOff == true) {
        processingPowerOff = false;

        _eventBus.fire(
          status.status == 'ok' ? PowerOffDoneEvent(target: target) : PowerOffErrorEvent(retryable: !_isGatewayMode, target: target),
        );
      }
    } else if (event == SystemModuleConstants.systemFactoryResetEvent) {
      if (status.status == 'processing') {
        if (kDebugMode) {
          debugPrint(
            '[SYSTEM MODULE] System is reset to factory state',
          );
        }

        // One still tracked lost its result: the backend starts a reset
        // only when none runs.
        if (_factoryResetRuns) _endSystemFactoryReset(ok: false, target: target, report: false);

        _factoryResetRuns = true;
        _factoryResetOperation = _payloadString(payload, 'operation_id');
        _factoryResetBy = _payloadString(payload, 'triggered_by');
        _factoryResetExpiry = Timer(factoryResetResultTimeout, () {
          _factoryResetExpiry = null;
          _endSystemFactoryReset(ok: false, target: target, report: false);
        });

        _eventBus.fire(FactoryResetInProgressEvent(target: target));
      } else if (_factoryResetRuns) {
        // A result of another operation (a late one of a reset that
        // expired) or of another initiator belongs to a reset this panel
        // does not track.
        final operation = _payloadString(payload, 'operation_id');
        final by = _payloadString(payload, 'triggered_by');
        final tracked = operation != null && _factoryResetOperation != null
            ? operation == _factoryResetOperation
            : by == null || _factoryResetBy == null || by == _factoryResetBy;

        if (tracked) _endSystemFactoryReset(ok: status.status == 'ok', target: target);
      }
    }
  }

  static String? _payloadString(Map<String, dynamic> payload, String key) {
    final value = payload[key];

    return value is String ? value : null;
  }

  /// The system factory reset that runs ended, with its result event or
  /// only a failed answer, or (not [report]ed) it lost its result. A lost
  /// one shows nothing: its running screen already gave up.
  ///
  /// On an all-in-one panel a reset that is done erased this display's
  /// registration with the rest (the backend sends it no display reset of
  /// its own), so it goes back to discovery. In gateway mode the gateway
  /// tells each display to reset separately.
  void _endSystemFactoryReset({required bool ok, required SystemActionTarget target, bool report = true}) {
    final mine = _ownFactoryResetRuns;

    if (report) _factoryResetReported = _factoryResetOperation;

    _factoryResetRuns = false;
    _factoryResetOperation = null;
    _factoryResetBy = null;
    _factoryResetExpiry?.cancel();
    _factoryResetExpiry = null;

    // The reset this display asked for is over, whether or not its answer
    // still comes.
    final request = _factoryResetRequest;
    if (mine && request != null) _endFactoryResetRequest(request, ok);

    if (!report) return;

    _eventBus.fire(
      ok ? FactoryResetDoneEvent(target: target) : FactoryResetErrorEvent(retryable: !_isGatewayMode, target: target),
    );

    if (ok && !_isGatewayMode) _resetToDiscovery();
  }

  /// This display's factory reset [operation] is done, but this display
  /// did not see it run (its 'processing' was lost) or gave up on it: only
  /// its successful answer came. It erased this display's registration all
  /// the same, so its result shows and the display goes back to discovery.
  void _reportUnseenFactoryReset(String operation) {
    _factoryResetReported = operation;

    _eventBus.fire(FactoryResetDoneEvent(target: SystemActionTarget.allInOne));

    _resetToDiscovery();
  }

  void _resetToDiscovery() {
    try {
      final startupManager = locator.get<StartupManagerService>();
      startupManager.resetToDiscovery();
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[SYSTEM MODULE] Could not trigger resetToDiscovery: $e',
        );
      }
    }
  }

  /// An action the gateway asked this display to run. Its local failure can
  /// be retried through [rebootDevice] and the rest only in gateway mode,
  /// where they target this display. In all-in-one mode the display is the
  /// gateway too ([SystemActionTarget.allInOne]).
  ///
  /// A local reboot or power off already under way is not started again
  /// (see [_localReboot]).
  void _handleDisplayActionEvent(String event, Map<String, dynamic> payload) {
    SystemActionModel status = SystemActionModel.fromJson(payload);
    final target = _isGatewayMode ? SystemActionTarget.panel : SystemActionTarget.allInOne;

    if (event == SystemModuleConstants.displayRebootEvent) {
      if (status.status == 'processing') {
        if (kDebugMode) {
          debugPrint('[SYSTEM MODULE] Display reboot event received - executing local reboot');
        }

        if (_localReboot != null) return;

        // The backend confirmed the reboot - execute it locally
        _eventBus.fire(RebootInProgressEvent(target: target));

        _localReboot = _platformActions
            .reboot()
            .catchError((Object _) => false)
            .then((success) {
              if (!success) {
                _eventBus.fire(RebootErrorEvent(retryable: _isGatewayMode, target: target));
              }
              return success;
            })
            .whenComplete(() {
              _localReboot = null;
            });
      }
    } else if (event == SystemModuleConstants.displayPowerOffEvent) {
      if (status.status == 'processing') {
        if (kDebugMode) {
          debugPrint('[SYSTEM MODULE] Display power off event received - executing local power off');
        }

        if (_localPowerOff != null) return;

        // The backend confirmed the power off - execute it locally
        _eventBus.fire(PowerOffInProgressEvent(target: target));

        _localPowerOff = _platformActions
            .powerOff()
            .catchError((Object _) => false)
            .then((success) {
              if (!success) {
                _eventBus.fire(PowerOffErrorEvent(retryable: _isGatewayMode, target: target));
              }
              return success;
            })
            .whenComplete(() {
              _localPowerOff = null;
            });
      }
    } else if (event == SystemModuleConstants.displayFactoryResetEvent) {
      if (status.status == 'processing') {
        if (kDebugMode) {
          debugPrint(
            '[SYSTEM MODULE] Display factory reset event received from gateway - resetting locally',
          );
        }

        // Only this display is reset: the backend sends this event on its
        // own reset, and as part of a gateway factory reset only in gateway
        // mode, where the gateway's reset reports itself separately. The
        // DisplaysModuleService also handles the display deleted event.
        _eventBus.fire(FactoryResetInProgressEvent(target: SystemActionTarget.panel));
        _eventBus.fire(FactoryResetDoneEvent(target: SystemActionTarget.panel));

        // Trigger reset to discovery state
        _resetToDiscovery();
      }
    }
  }
}
