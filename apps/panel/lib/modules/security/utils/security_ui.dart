import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

IconData alertTypeIcon(SecurityAlertType type) {
	return switch (type) {
		SecurityAlertType.smoke => MdiIcons.smokingOff,
		SecurityAlertType.co => MdiIcons.moleculeCo,
		SecurityAlertType.waterLeak => MdiIcons.waterAlert,
		SecurityAlertType.intrusion => MdiIcons.doorOpen,
		SecurityAlertType.entryOpen => MdiIcons.doorOpen,
		SecurityAlertType.gas => MdiIcons.gasCylinder,
		SecurityAlertType.tamper => MdiIcons.alertCircle,
		SecurityAlertType.fault => MdiIcons.alertOctagon,
		SecurityAlertType.deviceOffline => MdiIcons.lanDisconnect,
	};
}

