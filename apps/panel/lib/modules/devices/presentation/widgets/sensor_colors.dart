import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';

/// Standardized sensor colors for consistent UI across all sensor displays.
/// Returns [AppTone]; resolve to [Color] via [AppDesignTokens.tone].
class SensorColors {
  /// Theme color for a channel category. Use for tile [activeColor], [iconAccentColor],
  /// header icon color, chart line color, etc.
  /// Returns [AppTone.neutral] for unknown/unmapped categories.
  static AppTone themeColorForCategory(DevicesModuleChannelCategory category) {
    switch (category) {
      case DevicesModuleChannelCategory.temperature:
      case DevicesModuleChannelCategory.pressure:
      case DevicesModuleChannelCategory.illuminance:
        return AppTone.climate;
      case DevicesModuleChannelCategory.humidity:
        return AppTone.ok;
      case DevicesModuleChannelCategory.airQuality:
      case DevicesModuleChannelCategory.airParticulate:
      case DevicesModuleChannelCategory.volatileOrganicCompounds:
      case DevicesModuleChannelCategory.ozone:
      case DevicesModuleChannelCategory.nitrogenDioxide:
      case DevicesModuleChannelCategory.sulphurDioxide:
      case DevicesModuleChannelCategory.contact:
      case DevicesModuleChannelCategory.leak:
      case DevicesModuleChannelCategory.smoke:
      case DevicesModuleChannelCategory.motion:
      case DevicesModuleChannelCategory.occupancy:
        return AppTone.warning;
      case DevicesModuleChannelCategory.carbonDioxide:
      case DevicesModuleChannelCategory.carbonMonoxide:
        return AppTone.danger;
      case DevicesModuleChannelCategory.electricalEnergy:
      case DevicesModuleChannelCategory.electricalGeneration:
      case DevicesModuleChannelCategory.electricalPower:
        return AppTone.climate;
      case DevicesModuleChannelCategory.filter:
        return AppTone.shading;
      default:
        return AppTone.neutral;
    }
  }

  /// Temperature sensor (info/blue)
  static AppTone get temperature => AppTone.climate;

  /// Humidity sensor (success/green)
  static AppTone get humidity => AppTone.ok;

  /// Air quality (warning/orange) - AQI, PM, VOC
  static AppTone get airQuality => AppTone.warning;

  /// CO2 sensor (error/red)
  static AppTone get co2 => AppTone.danger;

  /// Pressure sensor (info/blue)
  static AppTone get pressure => AppTone.climate;

  /// Contact/leak sensor (warning/orange)
  static AppTone get alert => AppTone.warning;

  /// Filter sensor (teal)
  static AppTone get filter => AppTone.shading;

  /// Fallback for unknown sensor types
  static AppTone get defaultColor => AppTone.neutral;

  /// Danger/alert state (e.g. sensor in alert status)
  static AppTone get danger => AppTone.danger;
}
