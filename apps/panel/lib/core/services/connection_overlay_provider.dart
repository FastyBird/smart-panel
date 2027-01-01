import 'dart:async';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/core/services/connection_state_manager.dart';
import 'package:fastybird_smart_panel/core/services/navigation.dart';
import 'package:fastybird_smart_panel/core/types/connection_state.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/displays/services/inactivity_overlay_provider.dart';

/// Overlay IDs for connection overlays.
class ConnectionOverlayIds {
	static const String connection = 'connection';
}

/// Bridges [ConnectionStateManager] with [OverlayManager].
///
/// Registers a **single** overlay entry for connection state and updates
/// its display type as severity escalates (docs/display-ui-design-spec.md §8,
/// canvas "4 · Navigation and overlays"):
/// - banner: 2-10 seconds, "Connection lost. Reconnecting", no action
/// - overlay: 10-60 seconds, a closable card with controls paused; Try again
///   from 30 seconds
/// - fullScreen: 60+ seconds, or at once for a refused panel, no network or
///   a gateway that does not answer; not closable
///
/// Shows an [Toast] when connection is restored after a disruption.
class ConnectionOverlayProvider {
	final OverlayManager _overlayManager;
	final ConnectionStateManager _connectionManager;
	final NavigationService _navigationService;

	final VoidCallback onReconnect;
	final VoidCallback onChangeGateway;
	final Future<bool> Function()? onOpenHomeSettings;
	bool _homeUnavailable = false;
	bool _homeLocked = false;

	/// Whether times read in the 12-hour clock (Settings › Language). The
	/// 24-hour clock when not given.
	final bool Function()? useTwelveHourClock;

	/// When the card offers Try again.
	static const Duration stillTryingAfter = Duration(seconds: 30);

	SocketConnectionState? _previousState;
	ConnectionUISeverity? _lastSyncedSeverity;
	bool _userDismissedConnection = false;
	bool _isInitialized = false;

	/// How long Try again reads "Trying…" after a tap.
	static const Duration retryFeedback = Duration(seconds: 2);

	bool _isRetrying = false;
	Timer? _retryTimer;

	/// The surface Try again was tapped on. A retry restarts the escalation
	/// ([ConnectionStateManager.onReconnecting]), which would otherwise drop
	/// the card or full screen at once; it is held for [retryFeedback] so
	/// "Trying…" shows where the user tapped. The connection coming back or
	/// a new full-screen failure ends the hold early.
	ConnectionUISeverity? _retrySeverity;
	SocketConnectionState? _retryState;

	ConnectionOverlayProvider({
		required OverlayManager overlayManager,
		required ConnectionStateManager connectionManager,
		required NavigationService navigationService,
		required this.onReconnect,
		required this.onChangeGateway,
		this.onOpenHomeSettings,
		this.useTwelveHourClock,
	})	: _overlayManager = overlayManager,
		_connectionManager = connectionManager,
		_navigationService = navigationService;

	/// Initialize by registering overlay entries and listening for changes.
	void init() {
		if (_isInitialized) return;
		_isInitialized = true;

		// Register a single connection overlay - starts as banner,
		// will be updated to overlay/fullScreen as severity escalates
		_overlayManager.register(AppOverlayEntry(
			id: ConnectionOverlayIds.connection,
			displayType: OverlayDisplayType.banner,
			priority: 200,
			icon: MdiIcons.refresh,
			colorScheme: OverlayColorScheme.warning,
			showProgress: true,
			title: (l) => l.connection_banner_lost,
		));

		_connectionManager.addListener(_onConnectionStateChanged);
		if (onOpenHomeSettings != null) {
			_homeLocked = _overlayManager.isActive(InactivityOverlayIds.inactivity);
			_overlayManager.addListener(_onLockChanged);
		}
		_syncOverlay();
	}

	/// Clean up listeners.
	void dispose() {
		if (!_isInitialized) return;
		_isInitialized = false;

		_retryTimer?.cancel();
		_connectionManager.removeListener(_onConnectionStateChanged);
		_overlayManager.removeListener(_onLockChanged);
		_overlayManager.unregister(ConnectionOverlayIds.connection);
	}

	// A lock can appear underneath an existing connection error without
	// changing the connection state. Ignore our own overlay notifications.
	void _onLockChanged() {
		final locked = _overlayManager.isActive(InactivityOverlayIds.inactivity);
		if (locked == _homeLocked) return;
		_homeLocked = locked;
		if (_lastSyncedSeverity == ConnectionUISeverity.fullScreen) _syncOverlay();
	}

	void _onConnectionStateChanged() {
		final currentState = _connectionManager.state;
		final severity = _connectionManager.uiSeverity;

		final shouldShowToast = _connectionManager.shouldShowRecoveryToast(
			_previousState ?? SocketConnectionState.initializing,
		);

		// Don't show recovery toast if we're escalating to fullScreen
		if (shouldShowToast && severity != ConnectionUISeverity.fullScreen) {
			_showRecoveryToast();
		}

		// A retry that fails into a full screen (refused, no gateway, server
		// down, offline) shows that failure at once, not the held surface.
		if (_isRetrying &&
			currentState != _previousState &&
			severity == ConnectionUISeverity.fullScreen) {
			_endRetry();
		}

		_previousState = currentState;
		_syncOverlay();
	}

	void _syncOverlay() {
		final liveState = _connectionManager.state;

		// The connection coming back ends a retry at once.
		if (_isRetrying && liveState == SocketConnectionState.online) {
			_endRetry();
		}

		final holding = _isRetrying && _retrySeverity != null;
		final severity = holding ? _retrySeverity! : _connectionManager.uiSeverity;
		final state = holding ? _retryState! : liveState;

		// Detect user dismissal: we showed the overlay at this severity,
		// but it's now inactive — the user dismissed it via OverlayRenderer.
		if (_lastSyncedSeverity == severity &&
			severity != ConnectionUISeverity.none &&
			severity != ConnectionUISeverity.splash &&
			!_overlayManager.isActive(ConnectionOverlayIds.connection)) {
			_userDismissedConnection = true;
		}

		// Reset dismissal when severity changes (escalation should show the new level)
		if (_lastSyncedSeverity != severity) {
			_userDismissedConnection = false;
		}
		_lastSyncedSeverity = severity;

		switch (severity) {
			case ConnectionUISeverity.none:
			case ConnectionUISeverity.splash:
				_homeUnavailable = false;
				_overlayManager.hide(ConnectionOverlayIds.connection);
				_userDismissedConnection = false;
				break;

			case ConnectionUISeverity.banner:
				// The banner leaves the page usable and has no action; it goes
				// when the connection comes back or the card takes over.
				_overlayManager.show(
					ConnectionOverlayIds.connection,
					displayType: OverlayDisplayType.banner,
					closable: false,
					icon: MdiIcons.refresh,
					colorScheme: OverlayColorScheme.warning,
					showProgress: true,
					title: (l) => l.connection_banner_lost,
					message: null,
					rows: const [],
					rowTotal: null,
					actions: const [],
				);
				break;

			case ConnectionUISeverity.overlay:
				if (!_userDismissedConnection) {
					// Try again appears once the panel has been trying for 30 s,
					// and stays while its retry runs.
					final stillTrying = holding ||
							_connectionManager.disconnectedDuration >= stillTryingAfter;

					_overlayManager.show(
						ConnectionOverlayIds.connection,
						displayType: OverlayDisplayType.overlay,
						closable: true,
						icon: MdiIcons.refresh,
						colorScheme: OverlayColorScheme.warning,
						showProgress: true,
						title: (l) => stillTrying
								? l.connection_still_trying_title
								: l.connection_reconnecting_title,
						message: (l) => l.connection_paused_message,
						rows: const [],
						rowTotal: null,
						actions: stillTrying ? [_tryAgainAction()] : const [],
					);
				}
				break;

			case ConnectionUISeverity.fullScreen:
				_userDismissedConnection = false;
				_showFullScreenError(state);
				break;
		}
	}

	/// Try again, which reads "Trying…" and takes no taps for 2 s after a tap.
	OverlayAction _tryAgainAction() => OverlayAction(
		label: (l) => _isRetrying ? l.overlay_trying : l.overlay_try_again,
		onPressed: _handleRetry,
		loading: _isRetrying,
	);

	void _handleRetry() {
		if (_isRetrying) return;

		// Hold what is on screen before the reconnect resets the escalation.
		_retrySeverity = _connectionManager.uiSeverity;
		_retryState = _connectionManager.state;
		_isRetrying = true;

		onReconnect();

		// Re-sync to update the loading state on the action
		_syncOverlay();

		// Then let the escalation show where the new attempt is.
		_retryTimer?.cancel();
		_retryTimer = Timer(retryFeedback, () {
			_endRetry();
			_syncOverlay();
		});
	}

	void _endRetry() {
		_retryTimer?.cancel();
		_retryTimer = null;
		_isRetrying = false;
		_retrySeverity = null;
		_retryState = null;
	}

	void _showRecoveryToast() {
		final navigatorState = _navigationService.navigatorKey.currentState;
		if (navigatorState == null) return;

		final overlay = navigatorState.overlay;
		if (overlay == null) return;

		final context = navigatorState.context;
		final localizations = AppLocalizations.of(context)!;

		Toast.showSuccess(
			context,
			message: localizations.connection_recovery_connected,
			duration: const Duration(seconds: 2),
			overlay: overlay,
		);
	}

	void _showFullScreenError(SocketConnectionState state) {
		switch (state) {
			case SocketConnectionState.authError:
				_showFullScreen(
					icon: MdiIcons.lockOutline,
					scheme: OverlayColorScheme.error,
					title: (l) => l.connection_auth_title,
					message: (l) => l.connection_auth_message,
					actions: [
						OverlayAction(
							label: (l) => l.connection_auth_setup,
							onPressed: onChangeGateway,
						),
					],
				);
				break;

			case SocketConnectionState.networkUnavailable:
				// Also DNS failures, timeouts and refused connections, so it
				// does not claim the panel has no network.
				_showFullScreen(
					icon: MdiIcons.lanDisconnect,
					scheme: OverlayColorScheme.error,
					title: (l) => l.connection_network_title,
					message: (l) => l.connection_network_message,
					actions: [_tryAgainAction()],
				);
				break;

			case SocketConnectionState.serverUnavailable:
				_showFullScreen(
					icon: MdiIcons.serverOff,
					scheme: OverlayColorScheme.warning,
					title: (l) => l.connection_server_title,
					message: (l) => l.connection_server_message,
					actions: [_tryAgainAction()],
				);
				break;

			case SocketConnectionState.offline:
			default:
				// A retry does not move it; null when the panel has not been
				// connected since it started.
				final lastConnectedAt = _connectionManager.lastConnectedAt;

				_showFullScreen(
					icon: MdiIcons.wifiOff,
					scheme: OverlayColorScheme.error,
					title: (l) => l.connection_offline_title,
					message: (l) => lastConnectedAt == null
							? l.connection_offline_message_unknown
							: l.connection_offline_message(
								_formatTime(lastConnectedAt, l.localeName),
							),
					actions: [
						OverlayAction(
							label: (l) => l.connection_gateway_setup,
							onPressed: onChangeGateway,
							style: OverlayActionStyle.outlined,
						),
						_tryAgainAction(),
					],
				);
				break;
		}
	}

	void _showFullScreen({
		required IconData icon,
		required OverlayColorScheme scheme,
		required LocalizedString title,
		required LocalizedString message,
		required List<OverlayAction> actions,
	}) {
		_overlayManager.show(
			ConnectionOverlayIds.connection,
			displayType: OverlayDisplayType.fullScreen,
			closable: false,
			icon: icon,
			colorScheme: scheme,
			showProgress: false,
			title: title,
			message: message,
			rows: const [],
			rowTotal: null,
			actions: [
				if (onOpenHomeSettings != null && _homeLocked)
					OverlayAction(
						label: (l) => l.android_home_locked,
						style: OverlayActionStyle.outlined,
					)
				else if (onOpenHomeSettings != null)
					OverlayAction(
						label: (l) => _homeUnavailable ? l.android_home_unavailable : l.android_home_title,
						onPressed: () async {
							final opened = await onOpenHomeSettings!();
							if (!_isInitialized) return;
							_homeUnavailable = !opened;
							_syncOverlay();
						},
						style: OverlayActionStyle.outlined,
					),
				...actions,
			],
		);
	}

	String _formatTime(DateTime time, String locale) {
		final twelveHour = useTwelveHourClock?.call() ?? false;

		return DateFormat(twelveHour ? 'h:mm a' : 'HH:mm', locale).format(time);
	}
}
