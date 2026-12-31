import 'dart:async';
import 'dart:math' as math;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/panel_visibility.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_number_format.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_detail_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';

/// Explains a producer status or reason while retaining any member identity.
String measurementDiagnosticLabel(AppLocalizations l, String value) {
  final parts = value.split(':');
  final label = switch (parts.first) {
    'good' => l.virtual_measurement_state_good,
    'degraded' => l.virtual_measurement_state_degraded,
    'input_degraded' => l.virtual_measurement_state_input_degraded,
    'unavailable' => l.virtual_measurement_state_unavailable,
    'runtime_unavailable' => l.virtual_measurement_state_runtime_unavailable,
    'ready' => l.virtual_measurement_state_ready,
    'configured' => l.virtual_measurement_state_configured,
    'missing' => l.virtual_measurement_state_missing,
    'incompatible' => l.virtual_measurement_state_incompatible,
    'incompatible_source' => l.virtual_measurement_state_incompatible_source,
    'incompatible_output' => l.virtual_measurement_state_incompatible_output,
    'incompatible_ntc_semantics' =>
      l.virtual_measurement_state_incompatible_ntc_semantics,
    'offline' => l.virtual_measurement_state_offline,
    'invalid' => l.virtual_measurement_state_invalid,
    'invalid_input' => l.virtual_measurement_state_invalid_input,
    'invalid_result' => l.virtual_measurement_state_invalid_result,
    'nonfinite_output' => l.virtual_measurement_state_nonfinite_output,
    'stale' => l.virtual_measurement_state_stale,
    'expired' => l.virtual_measurement_state_expired,
    'disabled' => l.virtual_measurement_state_disabled,
    'output_disabled' => l.virtual_measurement_state_output_disabled,
    'quorum_lost' => l.virtual_measurement_state_quorum_lost,
    'outlier' => l.virtual_measurement_state_outlier,
    'insufficient_comparison_cohort' =>
      l.virtual_measurement_state_insufficient_comparison_cohort,
    'unknown_members' => l.virtual_measurement_state_unknown_members,
    'invalid_policy' => l.virtual_measurement_state_invalid_policy,
    'invalid_configuration' =>
      l.virtual_measurement_state_invalid_configuration,
    'awaiting_fresh_sample' =>
      l.virtual_measurement_state_awaiting_fresh_sample,
    'runtime_error' => l.virtual_measurement_state_runtime_error,
    'graph_quarantined' => l.virtual_measurement_state_graph_quarantined,
    'input_out_of_range' => l.virtual_measurement_state_input_out_of_range,
    'output_out_of_range' => l.virtual_measurement_state_output_out_of_range,
    'invalid_domain' => l.virtual_measurement_state_invalid_domain,
    'producer_disposed' => l.virtual_measurement_state_producer_disposed,
    _ => '${l.virtual_measurement_state_unknown} ($value)',
  };
  return parts.length > 1 ? '$label · ${parts.skip(1).join(':')}' : label;
}

class MeasurementInputDiagnostic {
  final String identity;
  final String? role;
  final String? sourceId;
  final Object? value;
  final num? weight;
  final String? unit;
  final String? exclusion;
  final DateTime? sampledAt;
  final DateTime? expiresAt;
  const MeasurementInputDiagnostic({
    required this.identity,
    this.role,
    this.sourceId,
    this.value,
    this.weight,
    this.unit,
    this.exclusion,
    this.sampledAt,
    this.expiresAt,
  });

  /// Returns a sample only while its timestamp, lease, and source are usable.
  Object? valueAt(DateTime now) =>
      (value is num || value is bool) &&
          sampledAt != null &&
          !sampledAt!.isAfter(now) &&
          expiresAt?.isAfter(now) == true &&
          exclusion == null
      ? value
      : null;
}

class MeasurementDiagnostics {
  final bool transform;
  final bool dewPoint;
  final List<MeasurementInputDiagnostic> inputs;
  final List<String> errors;
  final num? outputStep;
  final String? unit;
  const MeasurementDiagnostics({
    required this.transform,
    this.dewPoint = false,
    required this.inputs,
    this.errors = const [],
    this.outputStep,
    this.unit,
  });
}

typedef MeasurementDiagnosticsLoader =
    Future<MeasurementDiagnostics> Function(String outputId);

/// Fetches converter or aggregate diagnostics without updating live values.
Future<MeasurementDiagnostics> loadMeasurementDiagnostics(String id) async {
  final client = locator<ApiClient>().devicesVirtualPlugin;
  try {
    final response = await client.getDevicesVirtualPluginDewPoint(id: id);
    final state = response.data.data;
    return MeasurementDiagnostics(
      transform: false,
      dewPoint: true,
      unit: state.unit.json,
      errors: state.errors,
      inputs: state.sources
          .map(
            (source) => MeasurementInputDiagnostic(
              identity: source.sourceIdentity,
              role: source.role.json,
              sourceId: source.sourceProperty,
              value: source.currentValue,
              unit: source.unit,
              exclusion: source.errors.firstOrNull,
              sampledAt: source.sampledAt,
              expiresAt: state.expiresAt,
            ),
          )
          .toList(),
    );
  } on DioException catch (failure) {
    if (failure.response?.statusCode != 404) rethrow;
  }
  try {
    final response = await client.getDevicesVirtualPluginTransformConfiguration(
      id: id,
    );
    final source = response.data.data.source;
    return MeasurementDiagnostics(
      transform: true,
      errors: response.data.data.errors,
      inputs: [
        MeasurementInputDiagnostic(
          identity: source.sourceIdentity,
          sourceId: source.sourceProperty,
          value: source.currentValue,
          unit: source.unit,
          exclusion: source.exclusion,
          sampledAt: source.sampledAt,
          expiresAt: source.sampledAt?.add(
            Duration(seconds: response.data.data.maximumAgeSeconds.toInt()),
          ),
        ),
      ],
    );
  } on DioException catch (failure) {
    if (failure.response?.statusCode != 404) rethrow;
    final response = await client.getDevicesVirtualPluginAggregateConfiguration(
      id: id,
    );
    return MeasurementDiagnostics(
      transform: false,
      outputStep: response.data.data.outputStep,
      unit: response.data.data.inputs.firstOrNull?.unit,
      inputs: response.data.data.inputs
          .map(
            (source) => MeasurementInputDiagnostic(
              identity: source.sourceIdentity,
              sourceId: source.sourceProperty,
              value: source.currentValue is num || source.currentValue is bool
                  ? source.currentValue
                  : null,
              weight: source.weight,
              unit: source.unit,
              exclusion: source.exclusion?.json,
              sampledAt: source.sampledAt,
              expiresAt: source.sampledAt?.add(
                Duration(seconds: response.data.data.maximumAgeSeconds.toInt()),
              ),
            ),
          )
          .toList(),
    );
  }
}

/// Read-only producer diagnostics. A fetched configuration never changes the live property state.
class VirtualMeasurementDiagnostics extends StatefulWidget {
  final ChannelPropertyView property;
  final MeasurementDiagnosticsLoader? loader;
  const VirtualMeasurementDiagnostics({
    super.key,
    required this.property,
    this.loader,
  });

  @override
  State<VirtualMeasurementDiagnostics> createState() =>
      _VirtualMeasurementDiagnosticsState();
}

class _VirtualMeasurementDiagnosticsState
    extends State<VirtualMeasurementDiagnostics>
    with PanelVisibility<VirtualMeasurementDiagnostics> {
  MeasurementDiagnostics? _data;
  bool _failed = false;
  bool _loading = false;
  bool _refreshQueued = false;
  int _request = 0;
  Timer? _timer;
  int _ticks = 0;

  @override
  void onPanelVisibilityChanged(bool visible) {
    _timer?.cancel();
    if (!visible) return;
    _ticks = 0;
    if (_loading) {
      _refreshQueued = true;
    } else {
      _refresh();
    }
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
      if (++_ticks % 5 == 0) _refresh();
    });
  }

  @override
  void didUpdateWidget(covariant VirtualMeasurementDiagnostics oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.property.id != widget.property.id) {
      _request++;
      _loading = false;
      _data = null;
      _refresh();
    }
  }

  Future<void> _refresh() async {
    if (!panelVisible || _loading) return;
    _loading = true;
    _refreshQueued = false;
    final request = ++_request;
    MeasurementDiagnostics? data;
    try {
      data = await (widget.loader ?? loadMeasurementDiagnostics)(
        widget.property.id,
      );
    } catch (_) {
      data = null;
    }
    if (!mounted || request != _request) return;
    _loading = false;
    if (!panelVisible) return;
    if (_refreshQueued) {
      unawaited(_refresh());
      return;
    }
    setState(() {
      _data = data;
      _failed = data == null;
    });
  }

  @override
  void dispose() {
    _request++;
    _timer?.cancel();
    super.dispose();
  }

  /// The device the input comes from, with its channel and what it measures
  /// there as far as they tell the inputs apart.
  List<String> _sourceNames(AppLocalizations l) {
    final inputs = _data?.inputs ?? const <MeasurementInputDiagnostic>[];
    final service = locator.isRegistered<DevicesService>()
        ? locator<DevicesService>()
        : null;
    final sources = <({List<String> name, String identity})>[];
    for (final input in inputs) {
      final property = input.sourceId == null
          ? null
          : service?.getChannelProperty(input.sourceId!);
      final channel = property == null
          ? null
          : service?.getChannel(property.channel);
      final device = channel == null
          ? null
          : service?.getDevice(channel.device);
      sources.add((
        // The gateway drops the property of a source that is gone; one it
        // still names is only not known here.
        name: device == null
            ? [
                input.sourceId == null
                    ? l.group_member_removed
                    : l.group_member_unknown,
              ]
            : [device.name, channel!.name, property!.name],
        identity: input.identity,
      ));
    }

    return DeviceStateRows.distinctNames(sources);
  }

  /// What the input reads now, as the sensor pages write it.
  String _inputValue(AppLocalizations l, MeasurementInputDiagnostic input) {
    final value = input.valueAt(DateTime.now());
    if (value is bool) {
      return value ? l.virtual_measurement_true : l.virtual_measurement_false;
    }
    if (value is! num) return DeviceStateRows.unknown;

    final service = locator.isRegistered<DevicesService>()
        ? locator<DevicesService>()
        : null;
    final property = input.sourceId == null
        ? null
        : service?.getChannelProperty(input.sourceId!);
    final channel = property == null
        ? null
        : service?.getChannel(property.channel);
    if (channel != null) {
      return SensorNumberFormat.of(
        channel.category,
        units: DisplayUnits.fromLocator(),
        unit: input.unit,
        property: property,
      ).text(value.toDouble());
    }

    return input.unit == _celsius
        ? _measure(
            UnitConverter.convertTemperature(value.toDouble(), _temperature),
            UnitConverter.temperatureSymbol(_temperature),
          )
        : _measure(value, input.unit);
  }

  /// The unit the gateway keeps temperatures in.
  static const String _celsius = '°C';

  /// The unit this display shows temperatures in.
  static TemperatureUnit get _temperature =>
      DisplayUnits.fromLocator().temperature;

  /// The [step] the result is rounded to, in the unit the result is shown in.
  String _stepText(num step) {
    // The result's own unit: its first source can be gone.
    final unit = widget.property.unit ?? _data?.unit;

    return unit == _celsius
        ? _withUnit(
            UnitConverter.convertTemperatureDifference(
              step.toDouble(),
              _temperature,
            ),
            _exact,
            UnitConverter.temperatureSymbol(_temperature),
          )
        : _withUnit(step, _exact, unit);
  }

  /// A number no device says how to write: three decimals, or for a small one
  /// as many as keep its first six digits.
  static String _measure(num value, String? unit) {
    const digits = 6, least = 3;
    final first = value == 0 ? 0 : (math.log(value.abs()) / math.ln10).floor();

    return _withUnit(
      value,
      first >= 0 ? least : (digits - 1 - first).clamp(least, _exact),
      unit,
    );
  }

  /// The decimals that keep every digit someone configured.
  static const int _exact = 12;

  static String _withUnit(num value, int decimals, String? unit) {
    final number = DeviceStateRows.number(value, decimals);

    return unit == null || unit.isEmpty ? number : '$number $unit';
  }

  String _inputTitle(
    AppLocalizations l,
    MeasurementInputDiagnostic input,
    String source,
  ) => switch (input.role) {
    'dry_bulb' => l.sensor_label_temperature,
    'relative_humidity' => l.sensor_label_humidity,
    _ => source,
  };

  Widget _row({
    Key? key,
    required String title,
    String? value,
    String? subtitle,
    bool warning = false,
  }) {
    final theme = Theme.of(context);

    return AppListRow(
      key: key,
      title: title,
      subtitle: (subtitle ?? '').isEmpty ? null : subtitle,
      icon: warning ? MdiIcons.alert : null,
      warning: warning,
      trailingTakesFreeWidth: true,
      trailing: value == null
          ? null
          : Padding(
              padding: EdgeInsetsDirectional.only(end: AppSpacings.pMd),
              child: Text(
                value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: AppFontSize.small,
                  fontWeight: FontWeight.w500,
                  color: warning
                      ? theme.status(AppStatus.warning).text
                      : theme.neutrals.textPrimary,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ),
    );
  }

  Widget _inputRow(
    AppLocalizations l,
    MeasurementInputDiagnostic input,
    String source,
  ) {
    final title = _inputTitle(l, input, source);
    final exclusion = input.exclusion;
    final sampledAt = input.sampledAt;
    final weight = input.weight;

    return _row(
      key: ValueKey('measurement-input-${input.identity}'),
      title: title,
      value: _inputValue(l, input),
      subtitle: outcomeLine([
        if (exclusion != null) measurementDiagnosticLabel(l, exclusion),
        if (title != source) source,
        if (weight != null)
          l.virtual_measurement_weight(DeviceStateRows.number(weight, _exact)),
        if (sampledAt != null) DatetimeUtils.formatTimeAgo(sampledAt, l),
      ]),
      warning: exclusion != null,
    );
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final now = DateTime.now();
    final data = _data;
    final producer = widget.property.valueState?.producer;
    final quality = producer?.isCurrentAt(now) == true
        ? producer!.quality
        : PropertyProducerQuality.unavailable;
    final reasons = {
      ...?producer?.reasons,
      if (producer?.expiresAt?.isAfter(now) == false) 'stale',
    };
    final label = measurementDiagnosticLabel(l, quality.name);
    final step = data?.outputStep;
    final sources = _sourceNames(l);
    // What the value's own reasons do not say already.
    final errors = {...?data?.errors}.difference(reasons);

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: AppSpacings.pMd,
      children: [
        DeviceSideSections(
          sections: [
            DeviceSideSection(
              label: data?.dewPoint == true
                  ? l.dewPointTitle
                  : l.virtual_measurement_result,
              rows: [
                _row(
                  key: const ValueKey('measurement-quality'),
                  title: l.virtual_measurement_quality_label,
                  value: label,
                  subtitle: reasons
                      .map((r) => measurementDiagnosticLabel(l, r))
                      .toSet()
                      .where((text) => text != label)
                      .join(', '),
                  warning: quality != PropertyProducerQuality.good,
                ),
                if (step != null)
                  _row(
                    key: const ValueKey('measurement-step'),
                    title: l.virtual_measurement_rounded,
                    value: _stepText(step),
                  ),
                for (final error in errors)
                  _row(
                    title: measurementDiagnosticLabel(l, error),
                    warning: true,
                  ),
              ],
            ),
            if (data != null && data.inputs.isNotEmpty)
              DeviceSideSection(
                label: data.transform
                    ? l.virtual_measurement_conversion
                    : l.virtual_measurement_members,
                rows: [
                  for (final (index, input) in data.inputs.indexed)
                    _inputRow(l, input, sources[index]),
                ],
              ),
          ],
        ),
        if (data?.dewPoint == true)
          Text(
            l.dewPointBoundary,
            style: TextStyle(
              color: Theme.of(context).neutrals.textSecondary,
              fontSize: AppFontSize.extraSmall,
            ),
          ),
        if (_failed)
          StateTemplate(
            key: const ValueKey('measurement-error'),
            state: AppScreenState.error,
            title: l.domain_data_load_failed(l.thermostat_details),
            onAction: _refresh,
          )
        else if (data == null)
          SkeletonBlock(
            key: const ValueKey('measurement-loading'),
            height: AppSpacings.scale(
              AppListRowMetrics.heightFor(locator<ScreenService>().sizeClass),
            ),
          ),
      ],
    );
  }
}
