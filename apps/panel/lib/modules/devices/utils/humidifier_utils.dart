import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// Utility class for humidifier channel related label conversions and icons.
class HumidifierUtils {
  /// Get icon for humidifier mode.
  static IconData getModeIcon(HumidifierModeValue mode) {
    switch (mode) {
      case HumidifierModeValue.auto:
        return MdiIcons.autoFix;
      case HumidifierModeValue.manual:
        return MdiIcons.tune;
      case HumidifierModeValue.sleep:
        return MdiIcons.weatherNight;
      case HumidifierModeValue.baby:
        return MdiIcons.babyFaceOutline;
    }
  }

  /// Get human-readable label for humidifier mode.
  static String getModeLabel(
    AppLocalizations localizations,
    HumidifierModeValue mode,
  ) {
    switch (mode) {
      case HumidifierModeValue.auto:
        return localizations.humidifier_mode_auto;
      case HumidifierModeValue.manual:
        return localizations.humidifier_mode_manual;
      case HumidifierModeValue.sleep:
        return localizations.humidifier_mode_sleep;
      case HumidifierModeValue.baby:
        return localizations.humidifier_mode_baby;
    }
  }

  /// Get human-readable label for mist level.
  static String getMistLevelLabel(
    AppLocalizations localizations,
    HumidifierMistLevelLevelValue level,
  ) {
    switch (level) {
      case HumidifierMistLevelLevelValue.off:
        return localizations.humidifier_mist_level_off;
      case HumidifierMistLevelLevelValue.low:
        return localizations.humidifier_mist_level_low;
      case HumidifierMistLevelLevelValue.medium:
        return localizations.humidifier_mist_level_medium;
      case HumidifierMistLevelLevelValue.high:
        return localizations.humidifier_mist_level_high;
    }
  }
}
