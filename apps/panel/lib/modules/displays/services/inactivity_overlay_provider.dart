import 'dart:async';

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
  bool _keptAwake = false;
  bool _wasCovered = false;
  bool _screenPowerOffRequested = false;

  int _screenLockDuration = 30;
  bool _hasScreenSaver = true;
  bool _screenPowerOff = false;

  InactivityOverlayProvider({
    required OverlayManager overlayManager,
    ScreenPowerService? screenPowerService,
    bool Function()? keepAwake,
    Listenable? keepAwakeChanges,
  })  : _overlayManager = overlayManager,
        _screenPowerService = screenPowerService ?? ScreenPowerService(),
        _keepAwake = keepAwake,
        _keepAwakeChanges = keepAwakeChanges;

  /// Initialize by registering the overlay entry and starting the timer.
  void init() {
    if (_isInitialized) return;
    _isInitialized = true;

    _overlayManager.register(AppOverlayEntry(
      id: InactivityOverlayIds.inactivity,
      displayType: OverlayDisplayType.fullScreen,
      priority: 50,
      closable: true,
      runWhileInactive: true,
      customBuilder: (context) => const LockScreen(),
    ));

    // Listen to overlay manager to detect user dismissal
    _overlayManager.addListener(_onOverlayChanged);
    _keepAwakeChanges?.addListener(_onKeepAwakeChanged);
    _keptAwake = _keepAwake?.call() ?? false;
    _wasCovered = _overlayManager.hasActiveFullScreen;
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

    _inactivityTimer?.cancel();

    _setPowerOff(false);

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
    final changed = _hasScreenSaver != hasScreenSaver;
    _screenLockDuration = screenLockDuration;
    _hasScreenSaver = hasScreenSaver;
    if (screenPowerOff != null) {
      _screenPowerOff = screenPowerOff;
    }
    if (_overlayManager.isActive(InactivityOverlayIds.inactivity)) {
      if (changed) {
        _showInactivity();
      } else {
        _syncPower();
      }
    }
    resetTimer();
  }

  /// Reset the inactivity timer. Call on user interaction (tap/pan).
  void resetTimer() {
    _inactivityTimer?.cancel();

    if (_overlayManager.hasActiveFullScreen ||
        (_keepAwakeChanges != null && _keptAwake)) {
      return;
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

    if (!_overlayManager.hasActiveFullScreen) _showInactivity();
  }

  void _showInactivity() {
    _overlayManager.show(
      InactivityOverlayIds.inactivity,
      dark: !_hasScreenSaver,
      customBuilder: (_) =>
          _hasScreenSaver ? const ScreenSaverScreen() : const LockScreen(),
    );
  }

  void _onKeepAwakeChanged() {
    final awake = _keepAwake?.call() ?? false;
    if (awake == _keptAwake) return;
    _keptAwake = awake;
    if (awake) _overlayManager.hide(InactivityOverlayIds.inactivity);
    resetTimer();
  }

  void _onOverlayChanged() {
    // Nobody can use the panel under a full-screen overlay. Start counting
    // when the last one goes, not at the last touch before it.
    final covered = _overlayManager.hasActiveFullScreen;
    if (covered != _wasCovered) {
      _wasCovered = covered;
      resetTimer();
    }
    _syncPower();
  }

  // The black lock stays in place under an alert. Wake for the alert and
  // restore darkness on dismissal unless the lock was itself dismissed.
  void _syncPower() => _setPowerOff(
    _screenPowerOff &&
        _overlayManager.isActive(InactivityOverlayIds.inactivity) &&
        _overlayManager.isDark,
  );

  void _setPowerOff(bool off) {
    // Use the requested state: a wake may arrive during the platform call.
    if (_screenPowerOffRequested == off) return;
    _screenPowerOffRequested = off;
    unawaited(
      off ? _screenPowerService.screenOff() : _screenPowerService.screenOn(),
    );
  }
}
