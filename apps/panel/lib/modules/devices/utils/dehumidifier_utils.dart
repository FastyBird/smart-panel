import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// Utility class for dehumidifier channel related label conversions and icons.
class DehumidifierUtils {
  /// Get icon for dehumidifier mode.
  static IconData getModeIcon(DehumidifierModeValue mode) {
    switch (mode) {
      case DehumidifierModeValue.auto:
        return MdiIcons.autoFix;
      case DehumidifierModeValue.manual:
        return MdiIcons.tune;
      case DehumidifierModeValue.continuous:
        return MdiIcons.infinity;
      case DehumidifierModeValue.laundry:
        return MdiIcons.tumbleDryer;
      case DehumidifierModeValue.quiet:
        return MdiIcons.volumeOff;
    }
  }

  /// Get human-readable label for dehumidifier mode.
  static String getModeLabel(
    AppLocalizations localizations,
    DehumidifierModeValue mode,
  ) {
    switch (mode) {
      case DehumidifierModeValue.auto:
        return localizations.dehumidifier_mode_auto;
      case DehumidifierModeValue.manual:
        return localizations.dehumidifier_mode_manual;
      case DehumidifierModeValue.continuous:
        return localizations.dehumidifier_mode_continuous;
      case DehumidifierModeValue.laundry:
        return localizations.dehumidifier_mode_laundry;
      case DehumidifierModeValue.quiet:
        return localizations.dehumidifier_mode_quiet;
    }
  }

  /// Get human-readable label for dehumidifier status.
  static String getStatusLabel(
    AppLocalizations localizations,
    DehumidifierStatusValue status,
  ) {
    switch (status) {
      case DehumidifierStatusValue.idle:
        return localizations.dehumidifier_status_idle;
      case DehumidifierStatusValue.dehumidifying:
        return localizations.dehumidifier_status_dehumidifying;
      case DehumidifierStatusValue.defrosting:
        return localizations.dehumidifier_status_defrosting;
    }
  }
}
