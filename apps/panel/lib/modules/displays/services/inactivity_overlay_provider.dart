import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';

import 'package:fastybird_smart_panel/core/services/screen_power.dart';
import 'package:fastybird_smart_panel/modules/displays/presentation/lock.dart';
import 'package:fastybird_smart_panel/modules/displays/presentation/screen_saver.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';

/// Overlay ID for inactivity overlays.
class InactivityOverlayIds {
  static const String inactivity = 'inactivity';
}

/// Manages an inactivity timer and shows a lock screen or screen saver
/// via the [OverlayManager] when the user is idle.
///
/// When [screenPowerOff] is enabled, the physical display is powered off
/// when the lock screen activates and powered back on when dismissed.
class InactivityOverlayProvider {
  final OverlayManager _overlayManager;
  final ScreenPowerService _screenPowerService;

  /// True while the panel must not sleep (a signage board).
  final bool Function()? _keepAwake;

  /// Notifies when [_keepAwake] may have changed.
  final Listenable? _keepAwakeChanges;

  bool _isInitialized = false;
  Timer? _inactivityTimer;
  bool _wasActive = false;
  bool _wasCovered = false;
  bool _screenPowerOffRequested = false;
  bool _wakingLocally = false;
  VoidCallback? _reconcileBrightness;
  int _powerRequest = 0;

  // Overlapping sleeps share the state from before the first attempt. The
  // next one must not mistake a pending lock for an existing screen saver.
  ({bool overlay, bool power})? _beforeSleep;

  int _screenLockDuration = 30;
  bool _hasScreenSaver = true;
  bool _screenPowerOff = false;

  InactivityOverlayProvider({
    required OverlayManager overlayManager,
    ScreenPowerService? screenPowerService,
    bool Function()? keepAwake,
    Listenable? keepAwakeChanges,
  }) : _overlayManager = overlayManager,
       _screenPowerService = screenPowerService ?? ScreenPowerService(),
       _keepAwake = keepAwake,
       _keepAwakeChanges = keepAwakeChanges;

  /// Initialize by registering the overlay entry and starting the timer.
  void init() {
    if (_isInitialized) return;
    _isInitialized = true;

    _overlayManager.register(
      AppOverlayEntry(
        id: InactivityOverlayIds.inactivity,
        displayType: OverlayDisplayType.fullScreen,
        priority: 50,
        closable: true,
        customBuilder: (context) => const LockScreen(),
      ),
    );

    // Listen to overlay manager to detect user dismissal
    _overlayManager.addListener(_onOverlayChanged);
    _keepAwakeChanges?.addListener(_onKeepAwakeChanged);

    resetTimer();
  }

  /// Clean up timer, listeners, and unregister overlay.
  ///
  /// Restores screen power if a power-off was in progress, since the
  /// listener teardown below would otherwise prevent [_onOverlayChanged]
  /// from ever calling [screenOn].
  void dispose() {
    if (!_isInitialized) return;
    _isInitialized = false;
    _cancelPowerRequest();
    _reconcileBrightness = null;

    _inactivityTimer?.cancel();

    if (_screenPowerOffRequested) {
      _screenPowerOffRequested = false;
      _screenPowerService.screenOn();
    }

    _overlayManager.removeListener(_onOverlayChanged);
    _keepAwakeChanges?.removeListener(_onKeepAwakeChanged);
    _overlayManager.unregister(InactivityOverlayIds.inactivity);
  }

  /// Update configuration. Call when display settings change.
  void updateConfig({
    required int screenLockDuration,
    required bool hasScreenSaver,
    bool? screenPowerOff,
  }) {
    _screenLockDuration = screenLockDuration;
    _hasScreenSaver = hasScreenSaver;
    if (screenPowerOff != null) {
      _screenPowerOff = screenPowerOff;
    }
    resetTimer();
  }

  /// Reset the inactivity timer. Call on user interaction (tap/pan).
  void resetTimer() {
    _inactivityTimer?.cancel();
    // A touch can dismiss the lock before the physical wake fails. Keep
    // the next interaction usable even with the inactivity timer disabled.
    if (_isInitialized &&
        _screenPowerOffRequested &&
        !_wakingLocally &&
        !_overlayManager.isActive(InactivityOverlayIds.inactivity)) {
      unawaited(_wakeLocally());
    }

    if (_screenLockDuration > 0) {
      _inactivityTimer = Timer(
        Duration(seconds: _screenLockDuration),
        _onInactivityTimeout,
      );
    }
  }

  void _onInactivityTimeout() {
    // A signage board never sleeps; it may become one later, so ask again
    // next time.
    if (_keepAwake?.call() ?? false) {
      resetTimer();
      return;
    }

    // Skip if a full-screen overlay is already active (system action, connection error, etc.)
    if (_overlayManager.hasActiveFullScreen) {
      resetTimer();
      return;
    }

    _cancelPowerRequest();
    _showInactivity();

    // Power off the screen if enabled and not showing screen saver.
    // Only proceed if the overlay actually activated — if show() silently
    // failed (e.g. entry was unregistered), powering off with no dismissable
    // overlay would leave the screen permanently dark.
    if (_screenPowerOff && !_hasScreenSaver) {
      final isActive = _overlayManager.isActive(
        InactivityOverlayIds.inactivity,
      );

      if (isActive) {
        _screenPowerOffRequested = true;
        _screenPowerService.screenOff();
      }
    }
  }

  bool get powerOffRequested => _screenPowerOffRequested;

  bool get blocksBrightness => _screenPowerOffRequested || _wakingLocally;

  /// Keep one request for fresh settings, never a delayed hardware command.
  void reconcileBrightnessOnWake(VoidCallback reconcile) {
    if (_isInitialized && blocksBrightness) _reconcileBrightness = reconcile;
  }

  void brightnessWritten() {
    if (_screenPowerOffRequested) _screenPowerService.brightnessWritten();
  }

  void _reconcileAfterWake() {
    if (!_isInitialized || blocksBrightness) return;
    final reconcile = _reconcileBrightness;
    _reconcileBrightness = null;
    reconcile?.call();
  }

  Future<void> _wakeLocally() async {
    final request = _powerRequest;
    _wakingLocally = true;
    final success = await _screenPowerService.screenOn().timeout(
      const Duration(seconds: 5),
      onTimeout: () => false,
    );
    if (!_isInitialized || request != _powerRequest) return;
    _wakingLocally = false;
    _screenPowerOffRequested = !success;
    if (success) _reconcileAfterWake();
  }

  void _cancelPowerRequest() {
    _powerRequest++;
    _wakingLocally = false;
    _beforeSleep = null;
  }

  void _showInactivity() {
    _overlayManager.show(
      InactivityOverlayIds.inactivity,
      displayType: OverlayDisplayType.fullScreen,
      closable: true,
      customBuilder: (context) {
        if (_hasScreenSaver) {
          return const ScreenSaverScreen();
        }

        return const LockScreen();
      },
    );
  }

  /// Logical sleep uses the local lock/saver policy. Direct power is reserved
  /// for a negotiated backlight, never Android's window dimming.
  Future<bool> requestPower({
    required bool wake,
    required bool physical,
    required bool Function() mayApply,
  }) async {
    if (!_isInitialized || !mayApply() || (physical && Platform.isAndroid)) {
      return false;
    }
    const id = InactivityOverlayIds.inactivity;
    if (!wake &&
        ((_keepAwake?.call() ?? false) || _overlayManager.isCovered(id))) {
      return false;
    }
    final request = ++_powerRequest;
    final wasWaking = _wakingLocally;
    _wakingLocally = false;
    bool current() => _isInitialized && request == _powerRequest && mayApply();

    if (wake) {
      final needsPower = _screenPowerOffRequested || physical || wasWaking;
      // Keep the touch-to-wake overlay installed until a guarded wake
      // succeeds. A timeout in the power queue must not strand a dark panel.
      if (needsPower) {
        final success = await _screenPowerService.requestPower(
          off: false,
          mayApply: current,
        );
        if (!success || !current()) return false;
      }
      _beforeSleep = null;
      _screenPowerOffRequested = false;
      _overlayManager.hide(id);
      resetTimer();
      _reconcileAfterWake();
      return true;
    }
    final before = _beforeSleep ??= (
      overlay: _overlayManager.isActive(id),
      power: _screenPowerOffRequested,
    );
    if (!_overlayManager.isActive(id)) _showInactivity();
    if (request != _powerRequest) return false;
    if (!_overlayManager.isActive(id)) {
      _beforeSleep = null;
      return false;
    }
    if (!physical && (!_screenPowerOff || _hasScreenSaver)) {
      _beforeSleep = null;
      _screenPowerOffRequested = before.power;
      return true;
    }

    bool wanted() =>
        current() &&
        _screenPowerOffRequested &&
        _overlayManager.isActive(id) &&
        !_overlayManager.isCovered(id) &&
        !(_keepAwake?.call() ?? false);
    _screenPowerOffRequested = true;
    final success = await _screenPowerService.requestPower(
      off: true,
      mayApply: wanted,
    );
    if (request != _powerRequest) return false;
    _beforeSleep = null;
    if (success && wanted()) return true;

    // Clear the tentative flag before hide() notifies the touch listener.
    // A failed off needs no power route to dismiss the overlay.
    _screenPowerOffRequested = before.power;
    if (!before.overlay) _overlayManager.hide(id);
    if (!before.power && _screenPowerService.isScreenOff) {
      unawaited(_wakeLocally());
    } else {
      _reconcileAfterWake();
    }
    return false;
  }

  /// A display that has to stay awake (it became a signage board) while it
  /// sleeps wakes up: the overlay goes as if it were tapped away.
  void _onKeepAwakeChanged() {
    if (!(_keepAwake?.call() ?? false)) return;
    if (!_overlayManager.isActive(InactivityOverlayIds.inactivity)) return;

    _overlayManager.hide(InactivityOverlayIds.inactivity);
  }

  /// Detect when the inactivity overlay is dismissed by the user
  /// (active -> inactive transition) and restart the timer.
  void _onOverlayChanged() {
    final entry = _overlayManager.getEntry(InactivityOverlayIds.inactivity);
    final isActive = entry?.isActive ?? false;

    if (_wasActive && !isActive) {
      _cancelPowerRequest();
      // resetTimer also retries a pending physical wake. Only a successful
      // platform call clears the request and releases deferred brightness.
      resetTimer();
    }

    // Nobody can use the panel under a full-screen overlay: the time without
    // use starts when the last one is gone, not at the last touch before it.
    final isCovered = _overlayManager.hasActiveFullScreen;
    if (_wasCovered && !isCovered) resetTimer();

    _wasActive = isActive;
    _wasCovered = isCovered;
  }
}
