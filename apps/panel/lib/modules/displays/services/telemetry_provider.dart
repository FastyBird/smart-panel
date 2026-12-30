import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/hardware_provider.dart';

/// Implement this extended hardware provider for local sensors. Each subscription starts with
/// new local readings. Never replay a cached value, a server update or an edge.
abstract interface class DisplayTelemetryProvider
    implements DisplayHardwareProvider {
  Stream<DisplayObservation> observe();
}

/// Only successful physical observations belong on this stream. On failure,
/// stop reporting that source and refresh capabilities if access changed.
final class DisplayObservation {
  final DisplayChannel channel;
  final DisplayProperty property;
  final DateTime observedAt;
  final Object value;
  final String? unit;
  final String? identifier;
  final String? occurrenceId;

  const DisplayObservation({
    required this.channel,
    required this.property,
    required this.observedAt,
    required this.value,
    required this.unit,
    this.identifier,
    this.occurrenceId,
  });

  String get channelKey =>
      identifier == null ? channel.json! : '${channel.json}:$identifier';

  static final _id = RegExp(
    r'^(?:[0-9]{1,20}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$',
  );

  bool allowedBy(DisplayFunction grant) {
    final v = value;
    if (property == DisplayProperty.event) {
      return channel == DisplayChannel.button &&
          grant.event == Evidence.supported &&
          unit == null &&
          occurrenceId != null &&
          _id.hasMatch(occurrenceId!) &&
          v is String &&
          grant.values.contains(v);
    }
    if (grant.read != Evidence.supported || occurrenceId != null) return false;
    return switch ((channel, property)) {
      (DisplayChannel.illuminance, DisplayProperty.illuminance) =>
        unit == 'lx' && v is num && v >= 0 && v <= 100000,
      (DisplayChannel.diagnosticTemperature, DisplayProperty.value) =>
        unit == '°C' && v is num && v >= -40 && v <= 125,
      (
        DisplayChannel.proximity || DisplayChannel.button,
        DisplayProperty.detected,
      ) =>
        unit == null && v is bool,
      (DisplayChannel.battery, DisplayProperty.percentage) ||
      (
        DisplayChannel.deviceInformation,
        DisplayProperty.linkQuality,
      ) => unit == '%' && v is int && v >= 0 && v <= 100,
      (DisplayChannel.battery, DisplayProperty.status) ||
      (
        DisplayChannel.deviceInformation,
        DisplayProperty.connectionType,
      ) => unit == null && v is String && grant.values.contains(v),
      _ => false,
    };
  }
}
