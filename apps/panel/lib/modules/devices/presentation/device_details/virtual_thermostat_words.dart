import 'package:fastybird_smart_panel/core/utils/number.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat_input.dart';

/// The virtual thermostat's states in plain language (spec §8, "Long
/// sentences replaced"): what the controller, its members and its sensors
/// report, as short labels for the status line and the Details layer.
class VirtualThermostatWords {
  VirtualThermostatWords._();

  /// A temperature the controller reports in Celsius, in the display's
  /// [unit]: "21.0 °C", "69.8 °F".
  static String temperature(double celsius, TemperatureUnit unit) =>
      '${NumberUtils.formatDecimal(UnitConverter.convertTemperature(celsius, unit), decimalPlaces: 1)} '
      '${UnitConverter.temperatureSymbol(unit)}';

  static String mode(AppLocalizations l, Object? mode) => switch (mode) {
    'off' => l.thermostat_mode_off,
    'heat' => l.thermostat_mode_heat,
    'cool' => l.thermostat_mode_cool,
    'auto' => l.thermostat_mode_auto,
    _ => l.outcome_no_data,
  };

  static String preset(AppLocalizations l, String? preset) => switch (preset) {
    'comfort' => l.thermostatComfortComfort,
    'eco' => l.thermostatComfortEco,
    'away' => l.thermostatComfortAway,
    null || 'manual' => l.thermostat_mode_manual,
    _ => spelled(preset),
  };

  /// The controller's own readiness: Ready, Paused, Not set up.
  static String readiness(AppLocalizations l, String readiness) =>
      switch (readiness) {
        'ready' => l.thermostat_controller_ready,
        'suspended' => l.thermostat_controller_paused,
        'draft' => l.thermostat_controller_draft,
        'loading' => l.state_loading,
        _ => l.thermostat_controller_not_ready,
      };

  /// Why the controller holds its output, by reason family. The codes are
  /// open-ended; an unknown one is spelled out as words.
  static String reason(AppLocalizations l, Object? reason) {
    final code = reason?.toString() ?? '';
    if (code == 'user_off') return l.thermostat_why_off;
    // A contact whose state is not known is no open window.
    if (code.contains('contact') && code.contains('unknown')) {
      return l.thermostat_why_sensor;
    }
    if (code.contains('window') || code.contains('contact')) {
      return l.thermostat_why_window;
    }
    // The cooling family mixes the dew point guard itself with its sensors
    // and its setup: each code reads as what it is.
    final cooling = _coolingWhy[code];
    if (cooling != null) {
      return switch (cooling) {
        _Why.dew => l.thermostat_why_dew,
        _Why.sensor => l.thermostat_why_sensor,
        _Why.setup => l.thermostat_why_setup,
      };
    }
    if (code.contains('dew')) return l.thermostat_why_dew;
    if (code.contains('floor_overheat') ||
        code.contains('floor_latched') ||
        code.contains('floor_release') ||
        code.contains('floor limit')) {
      return l.thermostat_why_floor;
    }
    if (code.contains('unavailable') ||
        code.contains('degraded') ||
        code.contains('stale') ||
        code.contains('sample')) {
      return l.thermostat_why_sensor;
    }
    if (code.contains('startup') ||
        code.contains('graph') ||
        code.contains('unreconciled') ||
        code.contains('clock')) {
      return l.thermostat_why_starting;
    }
    if (code.contains('qualification') ||
        code.contains('required') ||
        code.contains('unsupported') ||
        code.contains('invalid') ||
        code.contains('missing') ||
        code.contains('incompatible') ||
        code.contains('incomplete') ||
        code.contains('not_ready') ||
        code.contains('identity')) {
      return l.thermostat_why_setup;
    }

    return spelled(code);
  }

  /// The backend's cooling protection reasons by what they mean to a user.
  static const _coolingWhy = {
    // The guard holds cooling: the surface is near the dew point, or it
    // waits after a trip before it lets cooling run again.
    'cooling_surface_cutoff': _Why.dew,
    'cooling_pending_release': _Why.dew,
    // The dew point or surface readings are missing, poor or too old.
    'cooling_evidence_unavailable': _Why.sensor,
    'cooling_lineage_quality_or_age': _Why.sensor,
    'cooling_fresh_report_required': _Why.sensor,
    // The protection is not set up, or not qualified for this installation.
    'cooling_threshold_domain': _Why.setup,
    'cooling_recovery_outside_surface_domain': _Why.setup,
    'cooling_dew_point_missing_or_changed': _Why.setup,
    'cooling_local_surface_missing_or_changed': _Why.setup,
    'cooling_mandatory_dependencies_missing': _Why.setup,
    'cooling_safety_extension_unavailable': _Why.setup,
    'cooling_remote_profile_installation_unqualified': _Why.setup,
    'cooling_artifact_or_protection_mismatch': _Why.setup,
    'invalid_cooling_policy': _Why.setup,
  };

  /// Why a member's cooling is held, one word per cause: the dew point
  /// guard, a sensor or its setup. Without a reason it is the guard (it
  /// latches on its own); an unknown code is spelled out.
  static List<String> coolingHolds(AppLocalizations l, Object? reasons) {
    final words = <String>{
      if (reasons is List)
        for (final reason in reasons)
          switch (_coolingWhy[reason?.toString()]) {
            _Why.dew => l.thermostat_guard_dew,
            _Why.sensor => l.thermostat_guard_sensor,
            _Why.setup => l.thermostat_guard_setup,
            null => spelled(reason?.toString() ?? ''),
          },
    };

    return words.isEmpty ? [l.thermostat_guard_dew] : words.toList();
  }

  /// A code as words: "member_branch_blocked" reads "Member branch blocked".
  static String spelled(String code) {
    final words = code.replaceAll('_', ' ').trim();
    if (words.isEmpty) return '—';

    return '${words[0].toUpperCase()}${words.substring(1)}';
  }

  /// A sensor: "Fresh, 20 s ago", "Too old", "Missing".
  static String sensor(
    AppLocalizations l,
    String status,
    VirtualThermostatInput input,
    Duration elapsed,
  ) {
    switch (status) {
      case 'fresh':
        final age = input.age(elapsed);
        return age == null
            ? l.thermostat_sensor_fresh_now
            : l.thermostat_sensor_fresh(age.round());
      case 'stale':
        return l.thermostat_sensor_stale;
      case 'missing':
        return l.thermostat_sensor_missing;
      case 'incompatible':
        return l.thermostat_sensor_unusable;
      default:
        return l.outcome_no_data;
    }
  }

  /// What a sensor role is: room sensor, floor sensor, window contact.
  static String sensorRole(AppLocalizations l, String role) => switch (role) {
    'ambient' => l.thermostat_details_sensor_room,
    'floor' => l.thermostat_details_sensor_floor,
    'contact' => l.thermostat_details_sensor_contact,
    _ => spelled(role),
  };

  /// A member that is not taking part: missing, paused, being released.
  static String memberState(AppLocalizations l, String state) =>
      switch (state) {
        'missing' => l.thermostat_member_missing,
        'suspended' => l.thermostat_controller_paused,
        'releasing' => l.thermostat_link_releasing,
        'released' => l.thermostat_link_released,
        _ => spelled(state),
      };
}

enum _Why { dew, sensor, setup }
