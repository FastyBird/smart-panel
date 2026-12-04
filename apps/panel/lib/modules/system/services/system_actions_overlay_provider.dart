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

/// One action on one device.
typedef SystemActionKey = ({SystemActionType type, SystemActionTarget target});

/// A failed or reset-done result of an action.
typedef _Result = ({SystemActionKey key, bool resetDone, bool retryable});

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
///
/// Actions can overlap (the gateway restarts while this panel resets). The
/// newest running action is on screen. A result of an action that is not on
/// screen waits, and so does a result card a newer action covers, until the
/// user closes it. When the screen is done the provider shows the oldest
/// waiting result, or else the newest action still running.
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

  /// How long a running action waits for its done or error event, from its
  /// in-progress event, whether its screen is up or covered. The longest
  /// action (a factory reset) takes about two minutes; a lost result must
  /// not keep a screen that cannot be closed up for good.
  static const Duration runningTimeout = Duration(minutes: 5);

  /// Bumped whenever the overlay shows something else or hides. A card's
  /// actions keep the value they were built with and do nothing once it
  /// changed: the overlay rebuilds a frame later, and a tap in between
  /// must not retry or close what replaced the card.
  int _card = 0;

  /// The action whose running screen or result card (failed, reset done)
  /// is up, until it is hidden. Done and error events for another action or
  /// device leave it alone, so one cannot end or replace another's screen.
  SystemActionKey? _shown;

  /// Actions with an in-progress event and no result yet, oldest first.
  final List<SystemActionKey> _running = [];

  /// Each running action's runningTimeout, counted from its in-progress
  /// event (or retry). It runs on while a newer action covers it, so an
  /// action whose result was lost does not come back later with a fresh
  /// timeout.
  final Map<SystemActionKey, Timer> _runningTimers = {};

  /// Failed and reset-done results of actions that finished while another
  /// action was on screen, or whose card a newer action covered, oldest
  /// first.
  final List<_Result> _waiting = [];

  /// The result card on screen, if [_shown] is one.
  _Result? _shownResult;

  /// Retries whose action has sent no event yet, by action, with the
  /// attempt that started them. Each has its own retryTimeout, so another
  /// action on screen does not keep an attempt that never started running.
  final Map<SystemActionKey, int> _attempts = {};
  final Map<SystemActionKey, Timer> _retryTimers = {};
  int _attempt = 0;

  bool _isInitialized = false;
  bool _disposed = false;
  Timer? _hideTimer;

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
      _onInProgress((type: SystemActionType.reboot, target: event.target));
    });
    _rebootDoneSub = _eventBus.on<RebootDoneEvent>().listen((event) {
      _onDone((type: SystemActionType.reboot, target: event.target));
    });
    _rebootErrorSub = _eventBus.on<RebootErrorEvent>().listen((event) {
      _onResult(
        (type: SystemActionType.reboot, target: event.target),
        retryable: event.retryable,
      );
    });

    _powerOffInProgressSub =
        _eventBus.on<PowerOffInProgressEvent>().listen((event) {
      _onInProgress((type: SystemActionType.powerOff, target: event.target));
    });
    _powerOffDoneSub = _eventBus.on<PowerOffDoneEvent>().listen((event) {
      _onDone((type: SystemActionType.powerOff, target: event.target));
    });
    _powerOffErrorSub = _eventBus.on<PowerOffErrorEvent>().listen((event) {
      _onResult(
        (type: SystemActionType.powerOff, target: event.target),
        retryable: event.retryable,
      );
    });

    _factoryResetInProgressSub =
        _eventBus.on<FactoryResetInProgressEvent>().listen((event) {
      _onInProgress((type: SystemActionType.factoryReset, target: event.target));
    });
    _factoryResetDoneSub =
        _eventBus.on<FactoryResetDoneEvent>().listen((event) {
      _onResult(
        (type: SystemActionType.factoryReset, target: event.target),
        resetDone: true,
      );
    });
    _factoryResetErrorSub =
        _eventBus.on<FactoryResetErrorEvent>().listen((event) {
      _onResult(
        (type: SystemActionType.factoryReset, target: event.target),
        retryable: event.retryable,
      );
    });
  }

  void _onInProgress(SystemActionKey key) {
    if (_disposed) return;

    _endAttempt(key);

    // A result card of another action that this run covers waits, so it is
    // not lost before the user saw or closed it. A new run replaces
    // whatever result of the same action is up or still waits.
    final covered = _shownResult;
    if (covered != null && covered.key != key) {
      _waiting.insert(0, covered);
    }
    _waiting.removeWhere((result) => result.key == key);
    _startRunning(key);
    _showAction(key);
  }

  /// [key] runs (again), newest: its runningTimeout starts now.
  void _startRunning(SystemActionKey key) {
    _running
      ..remove(key)
      ..add(key);
    _runningTimers.remove(key)?.cancel();
    _runningTimers[key] = Timer(runningTimeout, () {
      _runningTimers.remove(key);
      if (!_disposed) _giveUp(key);
    });
  }

  /// [key] no longer runs. Whether it did.
  bool _stopRunning(SystemActionKey key) {
    _runningTimers.remove(key)?.cancel();
    return _running.remove(key);
  }

  /// A restart or power off finished. It needs no card: its running screen
  /// stays 10 s more (the device is going down) and then the next screen
  /// shows. Not on screen, it only stops running. A late or repeated done
  /// event leaves the action's failure card up until the user closes it.
  void _onDone(SystemActionKey key) {
    if (_disposed) return;

    _endAttempt(key);
    _stopRunning(key);
    if (_shown == key && _shownResult == null) {
      _hideAction(delay: const Duration(seconds: 10));
    }
  }

  /// A failure, or a factory reset that is done. It shows at once when the
  /// screen is free or shows the same action; an action still running
  /// behind another one keeps its result until the screen is done. A result
  /// of an action that is neither shown nor running belongs to nothing on
  /// this panel and is dropped.
  void _onResult(
    SystemActionKey key, {
    bool resetDone = false,
    bool retryable = false,
  }) {
    if (_disposed) return;

    _endAttempt(key);
    final wasRunning = _stopRunning(key);

    if (_shown == null || _shown == key) {
      _showResult(key, resetDone: resetDone, retryable: retryable);
    } else if (wasRunning) {
      _waiting
        ..removeWhere((result) => result.key == key)
        ..add((key: key, resetDone: resetDone, retryable: retryable));
    }
  }

  /// A retry of [key] heard from its action, or gave up: its retryTimeout
  /// and late answer no longer apply.
  void _endAttempt(SystemActionKey key) {
    _attempts.remove(key);
    _retryTimers.remove(key)?.cancel();
  }

  void _showResult(
    SystemActionKey key, {
    required bool resetDone,
    required bool retryable,
  }) {
    if (resetDone) {
      _showResetDone(key);
    } else {
      _showFailed(key, retryable: retryable);
    }
  }

  /// The screen is done: the oldest waiting result, else the newest action
  /// still running, else nothing.
  void _showNext() {
    if (_waiting.isNotEmpty) {
      final result = _waiting.removeAt(0);
      _showResult(
        result.key,
        resetDone: result.resetDone,
        retryable: result.retryable,
      );
    } else if (_running.isNotEmpty) {
      _showAction(_running.last);
    } else {
      _overlayManager.hide(SystemActionOverlayIds.action);
    }
  }

  /// Runs a card's [action] only while that card, built at [card], is
  /// still the one shown.
  void _onCard(int card, void Function() action) {
    if (_disposed || card != _card) return;
    action();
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
    for (final timer in [..._runningTimers.values, ..._retryTimers.values]) {
      timer.cancel();
    }
    _runningTimers.clear();
    _retryTimers.clear();
    _attempts.clear();

    _running.clear();
    _waiting.clear();
    _shown = null;
    _shownResult = null;

    _overlayManager.unregister(SystemActionOverlayIds.action);
  }

  void _showAction(SystemActionKey key) {
    if (_disposed) return;

    final SystemActionKey(type: actionType, :target) = key;

    _card++;
    _hideTimer?.cancel();
    _hideTimer = null;
    _shown = key;
    _shownResult = null;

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
            : allInOne
            ? l.system_all_in_one_reset_running_message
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

  /// No result came for [key] in time: it no longer counts as running.
  /// When its running screen is up, the panel is given back (or the next
  /// screen shows); when covered, it does not come back later.
  void _giveUp(SystemActionKey key) {
    _endAttempt(key);
    _stopRunning(key);
    if (_shown == key && _shownResult == null) _hideAction();
  }

  /// The factory reset finished: a card the user confirms with Continue. It
  /// still goes by itself after 10 s.
  void _showResetDone(SystemActionKey key) {
    if (_disposed) return;

    final target = key.target;

    _card++;
    _hideTimer?.cancel();
    _hideTimer = null;
    _stopRunning(key);
    _shown = key;
    _shownResult = (key: key, resetDone: true, retryable: false);

    final card = _card;
    final gateway = target == SystemActionTarget.gateway;
    final allInOne = target == SystemActionTarget.allInOne;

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
          : allInOne
          ? l.system_all_in_one_reset_done_message
          : l.system_reset_done_message,
      actions: [
        OverlayAction(
          label: (l) => l.overlay_continue,
          onPressed: () => _onCard(card, _hideAction),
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
  void _showFailed(SystemActionKey key, {required bool retryable}) {
    if (_disposed) return;

    final canRetry = retryable && onRetry != null;

    _card++;
    _hideTimer?.cancel();
    _hideTimer = null;
    _stopRunning(key);
    _shown = key;
    _shownResult = (key: key, resetDone: false, retryable: retryable);

    final card = _card;

    // A failure names its device, the gateway or this panel: it can show
    // after the other's action, and both may have run the same action.
    final gateway = key.target == SystemActionTarget.gateway;
    final (title, message) = switch (key.type) {
      SystemActionType.reboot => (
        (AppLocalizations l) => gateway
            ? l.system_gateway_restart_failed_title
            : l.system_restart_failed_title,
        (AppLocalizations l) => l.system_action_failed_message,
      ),
      SystemActionType.powerOff => (
        (AppLocalizations l) => gateway
            ? l.system_gateway_power_off_failed_title
            : l.system_power_off_failed_title,
        (AppLocalizations l) => l.system_action_failed_message,
      ),
      SystemActionType.factoryReset => (
        (AppLocalizations l) => gateway
            ? l.system_gateway_reset_failed_title
            : l.system_reset_failed_title,
        (AppLocalizations l) => gateway
            ? l.system_gateway_reset_failed_message
            : l.system_reset_failed_message,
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
          onPressed: () => _onCard(card, _hideAction),
          style: canRetry
              ? OverlayActionStyle.outlined
              : OverlayActionStyle.filled,
        ),
        if (canRetry)
          OverlayAction(
            label: (l) => l.overlay_try_again,
            onPressed: () => _onCard(card, () => _retry(key)),
          ),
      ],
    );
  }

  /// [key] is the failed card's action and device: this panel, alone or
  /// also running the gateway. A retry never targets a separate gateway.
  Future<void> _retry(SystemActionKey key) async {
    final retry = onRetry;
    if (_disposed || retry == null) return;

    // A retry only repeats an action on this panel. Its running screen
    // shows at once: the command waits for an acknowledgement and the
    // in-progress event comes separately, and the panel must not be
    // usable meanwhile. The attempt is tracked by itself, not by what is
    // on screen: another action can cover it before it is answered.
    final attempt = ++_attempt;
    _attempts[key] = attempt;
    _startRunning(key);
    _showAction(key);

    // With no event and no answer by retryTimeout, the attempt is dropped:
    // its screen, when shown, gives the panel back (or the next screen
    // shows); when covered, it does not come back later.
    _retryTimers.remove(key)?.cancel();
    _retryTimers[key] = Timer(retryTimeout, () {
      _retryTimers.remove(key);
      if (_disposed || _attempts[key] != attempt) return;

      _attempts.remove(key);
      _stopRunning(key);
      if (_shown == key) _hideAction();
    });

    bool started;
    try {
      started = await retry(key.type);
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[SYSTEM ACTIONS OVERLAY] Retry failed: $e');
      }
      started = false;
    }

    // An event for the action since the tap ended the attempt and has its
    // own screen. One that started waits for its events (or the timeout).
    if (_disposed || _attempts[key] != attempt || started) return;

    // It did not start: its failure shows now, or waits behind the action
    // on screen. The retry went through onRetry, so it stays retryable.
    _onResult(key, retryable: true);
  }

  /// Ends what is shown now or after [delay], then shows what is next (see
  /// [_showNext]).
  void _hideAction({Duration delay = Duration.zero}) {
    if (_disposed) return;

    _hideTimer?.cancel();

    if (delay == Duration.zero) {
      _hideTimer = null;
      _end();
    } else {
      _hideTimer = Timer(delay, () {
        if (_disposed) return;

        _hideTimer = null;
        _end();
      });
    }
  }

  void _end() {
    _card++;
    _shown = null;
    _shownResult = null;
    _showNext();
  }
}
