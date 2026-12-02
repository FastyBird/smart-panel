import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:flutter/foundation.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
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

/// System action types for overlay display.
enum SystemActionType {
  reboot,
  powerOff,
  factoryReset,
}

/// Overlay ID for system action overlays.
class SystemActionOverlayIds {
  static const String action = 'system:action';
}

/// Bridges system action events with [OverlayManager].
///
/// Listens to [EventBus] for reboot, power off, and factory reset events and
/// composes them from the overlay layout (canvas "4 · Navigation and
/// overlays"): a full screen with no actions while one runs, a card when a
/// factory reset is done, and a card with Close and Try again when one
/// fails. The running and done copy names the device the event acts on
/// ([SystemActionTarget]): this panel, this panel that also runs the
/// gateway, or in gateway mode the gateway.
class SystemActionsOverlayProvider {
  final OverlayManager _overlayManager;
  final EventBus _eventBus;

  /// Starts [SystemActionType] again from the failed card's Try again, on
  /// this panel's own target (`SystemModuleService`). The card offers only
  /// Close without it, or when the error event is not retryable. Resolves
  /// false when it could not start.
  final Future<bool> Function(SystemActionType action)? onRetry;

  /// How long a retry's running screen waits for an event. The command's
  /// acknowledgement and the action's events can be lost (the socket drops
  /// after sending), and the screen is not closable, so after this it gives
  /// the panel back.
  static const Duration retryTimeout = Duration(seconds: 30);

  /// How long any running screen waits for its done or error event. The
  /// longest action (a factory reset) takes about two minutes; a lost
  /// result must not keep a screen that cannot be closed up for good.
  static const Duration runningTimeout = Duration(minutes: 5);

  /// Bumped on every event, so a retry that resolves after a newer event
  /// does not bring back its failed card.
  int _generation = 0;

  /// The action whose running screen or result card (failed, reset done)
  /// is up, until it is hidden. Done and error events for another action or
  /// device leave it alone, so one cannot end or replace another's screen.
  ({SystemActionType type, SystemActionTarget target})? _shown;

  bool _isInitialized = false;
  bool _disposed = false;
  Timer? _hideTimer;
  Timer? _retryTimer;
  Timer? _runningTimer;

  StreamSubscription? _rebootInProgressSub;
  StreamSubscription? _rebootDoneSub;
  StreamSubscription? _rebootErrorSub;

  StreamSubscription? _powerOffInProgressSub;
  StreamSubscription? _powerOffDoneSub;
  StreamSubscription? _powerOffErrorSub;

  StreamSubscription? _factoryResetInProgressSub;
  StreamSubscription? _factoryResetDoneSub;
  StreamSubscription? _factoryResetErrorSub;

  SystemActionsOverlayProvider({
    required OverlayManager overlayManager,
    required EventBus eventBus,
    this.onRetry,
  })  : _overlayManager = overlayManager,
        _eventBus = eventBus;

  /// Initialize by registering the overlay entry and subscribing to events.
  void init() {
    if (_isInitialized) return;
    _isInitialized = true;

    _overlayManager.register(AppOverlayEntry(
      id: SystemActionOverlayIds.action,
      displayType: OverlayDisplayType.fullScreen,
      priority: 300,
      colorScheme: OverlayColorScheme.primary,
    ));

    _rebootInProgressSub =
        _eventBus.on<RebootInProgressEvent>().listen((event) {
      _showAction(SystemActionType.reboot, event.target);
    });
    _rebootDoneSub = _eventBus.on<RebootDoneEvent>().listen((event) {
      if (!_matches(SystemActionType.reboot, event.target)) return;
      _hideAction(delay: const Duration(seconds: 10));
    });
    _rebootErrorSub = _eventBus.on<RebootErrorEvent>().listen((event) {
      if (!_matches(SystemActionType.reboot, event.target)) return;
      _showFailed(
        SystemActionType.reboot,
        event.target,
        retryable: event.retryable,
      );
    });

    _powerOffInProgressSub =
        _eventBus.on<PowerOffInProgressEvent>().listen((event) {
      _showAction(SystemActionType.powerOff, event.target);
    });
    _powerOffDoneSub = _eventBus.on<PowerOffDoneEvent>().listen((event) {
      if (!_matches(SystemActionType.powerOff, event.target)) return;
      _hideAction(delay: const Duration(seconds: 10));
    });
    _powerOffErrorSub = _eventBus.on<PowerOffErrorEvent>().listen((event) {
      if (!_matches(SystemActionType.powerOff, event.target)) return;
      _showFailed(
        SystemActionType.powerOff,
        event.target,
        retryable: event.retryable,
      );
    });

    _factoryResetInProgressSub =
        _eventBus.on<FactoryResetInProgressEvent>().listen((event) {
      _showAction(SystemActionType.factoryReset, event.target);
    });
    _factoryResetDoneSub =
        _eventBus.on<FactoryResetDoneEvent>().listen((event) {
      if (!_matches(SystemActionType.factoryReset, event.target)) return;
      _showResetDone(event.target);
    });
    _factoryResetErrorSub =
        _eventBus.on<FactoryResetErrorEvent>().listen((event) {
      if (!_matches(SystemActionType.factoryReset, event.target)) return;
      _showFailed(
        SystemActionType.factoryReset,
        event.target,
        retryable: event.retryable,
      );
    });
  }

  /// Whether a done or error event for [type] on [target] belongs to what is
  /// on screen: nothing, or the running screen or result card of that
  /// action on that device.
  bool _matches(SystemActionType type, SystemActionTarget target) {
    final shown = _shown;

    return shown == null || (shown.type == type && shown.target == target);
  }

  /// Clean up listeners and unregister overlay.
  void dispose() {
    _disposed = true;

    if (!_isInitialized) return;
    _isInitialized = false;

    _rebootInProgressSub?.cancel();
    _rebootDoneSub?.cancel();
    _rebootErrorSub?.cancel();

    _powerOffInProgressSub?.cancel();
    _powerOffDoneSub?.cancel();
    _powerOffErrorSub?.cancel();

    _factoryResetInProgressSub?.cancel();
    _factoryResetDoneSub?.cancel();
    _factoryResetErrorSub?.cancel();

    _hideTimer?.cancel();
    _hideTimer = null;
    _retryTimer?.cancel();
    _retryTimer = null;
    _runningTimer?.cancel();
    _runningTimer = null;

    _overlayManager.unregister(SystemActionOverlayIds.action);
  }

  void _showAction(SystemActionType actionType, SystemActionTarget target) {
    if (_disposed) return;

    _generation++;
    _hideTimer?.cancel();
    _hideTimer = null;
    _shown = (type: actionType, target: target);

    // Gives the panel back when no result arrives (see runningTimeout).
    final generation = _generation;
    _runningTimer?.cancel();
    _runningTimer = Timer(runningTimeout, () {
      _runningTimer = null;
      if (!_disposed && generation == _generation) _hideAction();
    });

    final gateway = target == SystemActionTarget.gateway;
    final allInOne = target == SystemActionTarget.allInOne;
    final (icon, scheme, spinning, title, message) = switch (actionType) {
      SystemActionType.reboot => (
        MdiIcons.refresh,
        OverlayColorScheme.primary,
        true,
        (AppLocalizations l) => gateway
            ? l.system_gateway_restart_running_title
            : l.system_restart_running_title,
        (AppLocalizations l) => gateway
            ? l.system_gateway_restart_running_message
            : allInOne
            ? l.system_all_in_one_restart_running_message
            : l.system_restart_running_message,
      ),
      SystemActionType.powerOff => (
        MdiIcons.power,
        OverlayColorScheme.primary,
        false,
        (AppLocalizations l) => gateway
            ? l.system_gateway_power_off_running_title
            : l.system_power_off_running_title,
        (AppLocalizations l) => gateway
            ? l.system_gateway_power_off_running_message
            : allInOne
            ? l.system_all_in_one_power_off_running_message
            : l.system_power_off_running_message,
      ),
      SystemActionType.factoryReset => (
        MdiIcons.refresh,
        OverlayColorScheme.warning,
        true,
        (AppLocalizations l) => gateway
            ? l.system_gateway_reset_running_title
            : l.system_reset_running_title,
        (AppLocalizations l) => gateway
            ? l.system_gateway_reset_running_message
            : l.system_reset_running_message,
      ),
    };

    _overlayManager.show(
      SystemActionOverlayIds.action,
      displayType: OverlayDisplayType.fullScreen,
      closable: false,
      icon: icon,
      showProgress: spinning,
      colorScheme: scheme,
      title: title,
      message: message,
      actions: const [],
    );
  }

  /// The factory reset finished: a card the user confirms with Continue. It
  /// still goes by itself after 10 s.
  void _showResetDone(SystemActionTarget target) {
    if (_disposed) return;

    _generation++;
    _runningTimer?.cancel();
    _shown = (type: SystemActionType.factoryReset, target: target);

    final gateway = target == SystemActionTarget.gateway;

    _overlayManager.show(
      SystemActionOverlayIds.action,
      displayType: OverlayDisplayType.overlay,
      closable: false,
      icon: MdiIcons.check,
      showProgress: false,
      colorScheme: OverlayColorScheme.success,
      title: (l) => gateway
          ? l.system_gateway_reset_done_title
          : l.system_reset_done_title,
      message: (l) => gateway
          ? l.system_gateway_reset_done_message
          : l.system_reset_done_message,
      actions: [
        OverlayAction(
          label: (l) => l.overlay_continue,
          onPressed: () => _hideAction(),
        ),
      ],
    );

    _hideAction(delay: const Duration(seconds: 10));
  }

  /// [actionType] failed: a card with Close and, when [onRetry] is set and
  /// the failure is [retryable], Try again. A failure that is not retryable
  /// came from an action [onRetry] would not repeat (in gateway mode, the
  /// gateway's own restart), so it offers only Close. The card stays until
  /// the user closes it or a new event arrives.
  void _showFailed(
    SystemActionType actionType,
    SystemActionTarget target, {
    required bool retryable,
  }) {
    if (_disposed) return;

    final canRetry = retryable && onRetry != null;

    _generation++;
    _hideTimer?.cancel();
    _hideTimer = null;
    _runningTimer?.cancel();
    _shown = (type: actionType, target: target);

    final (title, message) = switch (actionType) {
      SystemActionType.reboot => (
        (AppLocalizations l) => l.system_restart_failed_title,
        (AppLocalizations l) => l.system_action_failed_message,
      ),
      SystemActionType.powerOff => (
        (AppLocalizations l) => l.system_power_off_failed_title,
        (AppLocalizations l) => l.system_action_failed_message,
      ),
      SystemActionType.factoryReset => (
        (AppLocalizations l) => l.system_reset_failed_title,
        (AppLocalizations l) => l.system_reset_failed_message,
      ),
    };

    _overlayManager.show(
      SystemActionOverlayIds.action,
      displayType: OverlayDisplayType.overlay,
      closable: false,
      icon: MdiIcons.alertCircleOutline,
      showProgress: false,
      colorScheme: OverlayColorScheme.error,
      title: title,
      message: message,
      actions: [
        OverlayAction(
          label: (l) => l.overlay_close,
          onPressed: () => _hideAction(),
          style: canRetry
              ? OverlayActionStyle.outlined
              : OverlayActionStyle.filled,
        ),
        if (canRetry)
          OverlayAction(
            label: (l) => l.overlay_try_again,
            onPressed: () => _retry(actionType, target),
          ),
      ],
    );
  }

  /// [target] is the failed card's device: this panel, alone or also
  /// running the gateway. A retry never targets a separate gateway.
  Future<void> _retry(
    SystemActionType actionType,
    SystemActionTarget target,
  ) async {
    final retry = onRetry;
    if (_disposed || retry == null) return;

    // A retry only repeats an action on this panel. Its running screen
    // shows at once: the command waits for an acknowledgement and the
    // in-progress event comes separately, and the panel must not be
    // usable meanwhile. Showing bumps the generation; a newer event (in
    // progress, done, failed) bumps it again and replaces this screen.
    _showAction(actionType, target);
    final generation = _generation;

    // With no event and no answer by retryTimeout, the panel is given back.
    // Any event since the tap has its own overlay and generation.
    _retryTimer?.cancel();
    _retryTimer = Timer(retryTimeout, () {
      _retryTimer = null;
      if (!_disposed && generation == _generation) _hideAction();
    });

    bool started;
    try {
      started = await retry(actionType);
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[SYSTEM ACTIONS OVERLAY] Retry failed: $e');
      }
      started = false;
    }

    // An event since the tap has its own overlay. The retry went through
    // onRetry, so it stays retryable.
    if (!started && generation == _generation) {
      _showFailed(actionType, target, retryable: true);
    }
  }

  /// Hides the overlay now or after [delay]. Either way it is newer than a
  /// retry still waiting, so that retry cannot bring back its failed card
  /// over a completion.
  void _hideAction({Duration delay = Duration.zero}) {
    if (_disposed) return;

    _generation++;

    _hideTimer?.cancel();

    if (delay == Duration.zero) {
      _hideTimer = null;
      _runningTimer?.cancel();
      _shown = null;
      _overlayManager.hide(SystemActionOverlayIds.action);
    } else {
      _hideTimer = Timer(delay, () {
        if (_disposed) return;

        _hideTimer = null;
        _shown = null;
        _overlayManager.hide(SystemActionOverlayIds.action);
      });
    }
  }
}
