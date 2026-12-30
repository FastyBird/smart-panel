import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/hardware_provider.dart';

/// Implement alongside DisplayTelemetryProvider for an independent native
/// route. Logical wake and power always use the local inactivity coordinator.
abstract interface class DisplayCommandProvider
    implements DisplayHardwareProvider {
  /// Return true only after successful application. Do not publish a reading
  /// from this request. A missing route, permission or API returns false.
  Future<bool> execute(DisplayHardwareWrite write);
}

/// Explicit opt-in for genuine input controls. Check the current OS permission,
/// physical switch, consent and gain limit without prompting or opening input.
abstract interface class DisplayMicrophoneProvider
    implements DisplayCommandProvider {
  /// Gates enabling input and changing gain. Muting must remain possible
  /// after consent or OS permission has been revoked.
  Future<bool> allowsMicrophone(DisplayHardwareWrite write);
}

final class DisplayHardwareWrite {
  final DisplayChannel channel;
  final DisplayProperty property;
  final String? identifier;
  final BrightnessRoute? brightness;
  final Object value;

  /// Call immediately before each native write, also after any async work.
  /// False invalidates the request. Do not retry or buffer it.
  final bool Function() mayApply;

  const DisplayHardwareWrite({
    required this.channel,
    required this.property,
    required this.identifier,
    required this.brightness,
    required this.value,
    required this.mayApply,
  });
}
