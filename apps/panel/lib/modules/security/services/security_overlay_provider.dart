import 'package:event_bus/event_bus.dart';
import 'package:flutter/foundation.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_lookup.dart';
import 'package:fastybird_smart_panel/modules/cameras/utils/camera_devices.dart';
import 'package:fastybird_smart_panel/modules/deck/export.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/alert_camera_picture.dart';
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
/// with Open security and Acknowledge. When a camera or a doorbell raised one
/// that is not acknowledged, the card shows what it sees.
class SecurityOverlayProvider {
	final OverlayManager _overlayManager;
	final SecurityOverlayController _securityController;
	final EventBus _eventBus;
	final DevicesService _devicesService;
	final CamerasRepository _cameras;

	/// False while the deck has no Security view to open (a signage board):
	/// the card then offers Acknowledge alone.
	final bool Function()? _canOpenSecurity;

	/// The camera whose picture the card shows.
	String? _cameraId;

	/// The cameras behind the alerts of the card, with the camera channels they
	/// had when their pictures were looked up.
	final Map<String, Set<String>> _channels = {};

	/// Those of them that have not answered yet. The value changes when one has to
	/// be asked again.
	final Map<String, Object> _unanswered = {};

	/// The one to ask next: the card shows it, while the others are only asked
	/// whether they still have no pictures.
	String? _askNext;

	/// Asks them one after the other, however many there are.
	final CameraLookup _lookup = CameraLookup(active: false);
	bool _isAsking = false;

	bool _isInitialized = false;

	SecurityOverlayProvider({
		required OverlayManager overlayManager,
		required SecurityOverlayController securityController,
		required EventBus eventBus,
		required DevicesService devicesService,
		required CamerasRepository cameras,
		bool Function()? canOpenSecurity,
	})	: _overlayManager = overlayManager,
		_securityController = securityController,
		_eventBus = eventBus,
		_devicesService = devicesService,
		_cameras = cameras,
		_canOpenSecurity = canOpenSecurity;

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

		_overlayManager.addListener(_onVisibilityChanged);
		_securityController.addListener(_onSecurityStateChanged);
		_devicesService.addListener(_onCamerasChanged);
		_cameras.addListener(_onCamerasChanged);

		// Apply initial state
		_syncOverlay();
	}

	/// Clean up listeners.
	void dispose() {
		if (!_isInitialized) return;
		_isInitialized = false;

		_overlayManager.removeListener(_onVisibilityChanged);
		_securityController.removeListener(_onSecurityStateChanged);
		_devicesService.removeListener(_onCamerasChanged);
		_cameras.removeListener(_onCamerasChanged);
		_lookUp(const []);
		_overlayManager.unregister(SecurityOverlayIds.alert);
	}

	void _onVisibilityChanged() {
		_lookup.active = _overlayManager.canRunVisuals(SecurityOverlayIds.alert);
	}

	void _onSecurityStateChanged() {
		_syncOverlay();
	}

	/// The devices change all the time: the card is drawn again only when its
	/// picture is of another camera.
	void _onCamerasChanged() {
		if (!_securityController.shouldShowOverlay) return;
		if (_findCamera() != _cameraId) _syncOverlay();
	}

	/// The first camera with pictures behind an alert that is not acknowledged.
	/// One that is not known yet may have some.
	String? _findCamera() {
		final cameras = <DeviceView>{
			for (final alert in _securityController.sortedAlerts)
				if (!_securityController.isAlertAcknowledged(alert.id))
					if (_deviceOf(alert.sourceDeviceId) case final device?
							when isCameraDevice(device))
						device,
		};

		// Those after it are not asked for: the card has room for one picture
		final candidates = <DeviceView>[];
		String? found;
		for (final camera in cameras) {
			candidates.add(camera);
			if (_cameras.camera(camera.id)?.hasPictures ?? true) {
				found = camera.id;
				break;
			}
		}
		_askNext = found;
		_lookUp(candidates);

		return found;
	}

	DeviceView? _deviceOf(String? id) =>
			id == null ? null : _devicesService.getDevice(id);

	/// Looks up the pictures of [cameras] once, and again when the camera
	/// channels of one change. Gives up on all others.
	void _lookUp(Iterable<DeviceView> cameras) {
		final channels = {for (final c in cameras) c.id: cameraChannelsOf(c)};
		var isNew = false;

		_channels.removeWhere((id, known) => !setEquals(known, channels[id]));
		_unanswered.removeWhere((id, _) => !_channels.containsKey(id));
		for (final MapEntry(key: id, value: channels) in channels.entries) {
			if (_channels.containsKey(id)) continue;
			_channels[id] = channels;
			_unanswered[id] = Object();
			isNew = true;
		}

		// A round that is under way notices the change itself
		if (_isAsking) return;
		if (_unanswered.isEmpty) {
			_lookup.cancel();
		} else if (isNew) {
			_lookup.start(_askCameras);
		}
	}

	/// Asks every camera that has not answered once; whether all have by then.
	Future<bool> _askCameras() async {
		final asked = <Object>{};

		_isAsking = true;
		try {
			while (true) {
				if (!_lookup.active) return _unanswered.isEmpty;
				final waiting = _unanswered.entries.where(
					(e) => !asked.contains(e.value),
				);
				final next =
						waiting.where((e) => e.key == _askNext).firstOrNull ??
						waiting.firstOrNull;
				if (next == null) return _unanswered.isEmpty;

				final MapEntry(key: id, value: request) = next;
				asked.add(request);
				if (await _cameras.fetchOne(id) && _unanswered[id] == request) {
					_unanswered.remove(id);
				}
			}
		} finally {
			_isAsking = false;
		}
	}

	void _syncOverlay() {
		if (_securityController.shouldShowOverlay) {
			final alerts = _securityController.overlayAlerts;
			final cameraId = _cameraId = _findCamera();

			_overlayManager.show(
				SecurityOverlayIds.alert,
				icon: MdiIcons.shieldAlert,
				colorScheme: OverlayColorScheme.error,
				title: (l) => _securityController.overlayTitle(l),
				media: cameraId == null
						? null
						: AlertCameraPicture(
								deviceId: cameraId,
								overlayId: SecurityOverlayIds.alert,
							),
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
					if (_canOpenSecurity?.call() ?? true)
						OverlayAction(
							label: (l) => l.security_overlay_open_security,
							onPressed: () {
								// The card may predate a deck without a Security view:
								// the alert then stays up.
								if (!(_canOpenSecurity?.call() ?? true)) return;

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
			_lookUp(const []);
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
