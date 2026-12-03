import 'package:event_bus/event_bus.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/modules/deck/export.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:fastybird_smart_panel/modules/security/utils/security_event_ui.dart';
import 'package:fastybird_smart_panel/modules/security/utils/security_ui.dart';

/// Overlay IDs for security overlays.
class SecurityOverlayIds {
	static const String alert = 'security:alert';
}

/// Bridges [SecurityOverlayController] with [OverlayManager].
///
/// The security module registers an overlay modal card that is shown when
/// critical security alerts are active and unacknowledged. The card lists the
/// first alerts (two on Compact, three on Regular and up) and then "+N more",
/// with Open security and Acknowledge.
class SecurityOverlayProvider {
	final OverlayManager _overlayManager;
	final SecurityOverlayController _securityController;
	final EventBus _eventBus;

	bool _isInitialized = false;

	SecurityOverlayProvider({
		required OverlayManager overlayManager,
		required SecurityOverlayController securityController,
		required EventBus eventBus,
	})	: _overlayManager = overlayManager,
		_securityController = securityController,
		_eventBus = eventBus;

	/// Initialize by registering overlay entry and listening for changes.
	void init() {
		if (_isInitialized) return;
		_isInitialized = true;

		_overlayManager.register(AppOverlayEntry(
			id: SecurityOverlayIds.alert,
			displayType: OverlayDisplayType.overlay,
			priority: 100,
			alert: true,
			icon: MdiIcons.shieldAlert,
			colorScheme: OverlayColorScheme.error,
		));

		_securityController.addListener(_onSecurityStateChanged);

		// Apply initial state
		_syncOverlay();
	}

	/// Clean up listeners.
	void dispose() {
		if (!_isInitialized) return;
		_isInitialized = false;

		_securityController.removeListener(_onSecurityStateChanged);
		_overlayManager.unregister(SecurityOverlayIds.alert);
	}

	void _onSecurityStateChanged() {
		_syncOverlay();
	}

	void _syncOverlay() {
		if (_securityController.shouldShowOverlay) {
			final alerts = _securityController.overlayAlerts;

			_overlayManager.show(
				SecurityOverlayIds.alert,
				icon: MdiIcons.shieldAlert,
				colorScheme: OverlayColorScheme.error,
				title: (l) => _securityController.overlayTitle(l),
				content: null,
				rows: [
					for (final alert in alerts)
						OverlayRow(
							icon: alertTypeIcon(alert.type),
							label: (l) =>
									alert.message ?? securityAlertTypeTitle(alert.type, l),
							detail: (l) => DatetimeUtils.formatTimeAgo(alert.timestamp, l),
							status: severityStatus(alert.severity),
						),
				],
				rowTotal: _securityController.sortedAlerts.length,
				actions: [
					OverlayAction(
						label: (l) => l.security_overlay_open_security,
						onPressed: () {
							_securityController.setOnSecurityScreen(true);
							_eventBus.fire(
								NavigateToDeckItemEvent(SecurityViewItem.generateId()),
							);
						},
						style: OverlayActionStyle.outlined,
					),
					OverlayAction(
						label: (l) => l.security_overlay_acknowledge,
						onPressed: () {
							_securityController.acknowledgeCurrentAlerts();
						},
					),
				],
			);
		} else {
			_overlayManager.hide(SecurityOverlayIds.alert);
		}
	}
}

/// The status colour of an alert's severity.
AppStatus severityStatus(Severity severity) => switch (severity) {
	Severity.critical => AppStatus.danger,
	Severity.warning => AppStatus.warning,
	Severity.info => AppStatus.info,
};
