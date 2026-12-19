import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/air_device_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/utils/air_quality_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_purifier.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/material.dart';

typedef _Channel = DevicesModuleChannelCategory;
typedef _Property = DevicesModulePropertyCategory;

/// What the hero of a purifier shows of the air, and the channel it is from.
typedef _Air = ({
  ChannelView channel,
  String value,
  String? unit,
  bool isWord,
  String caption,
});

/// An air purifier: how clean the air is, the modes and the speed of its
/// fan, and the filter first in the list.
class AirPurifierDeviceDetail extends StatelessWidget {
  final AirPurifierDeviceView device;
  final VoidCallback? onBack;
  final DeviceDetailConfig? config;

  const AirPurifierDeviceDetail({
    super.key,
    required this.device,
    this.onBack,
    this.config,
  });

  /// Below this a filter is to be replaced soon, in percent.
  static const num _lowFilter = 30;

  /// The concentration a gas needs attention above, for devices that do not
  /// judge it themselves: the EPA's hour limit for CO (ppm), the common
  /// indoor limit for CO₂ (ppm) and the WHO's limits for the rest (µg/m³).
  static const Map<_Channel, num> _limits = {
    _Channel.carbonMonoxide: 35,
    _Channel.carbonDioxide: 1000,
    _Channel.ozone: 100,
    _Channel.nitrogenDioxide: 200,
    _Channel.sulphurDioxide: 500,
  };

  @override
  Widget build(BuildContext context) =>
      DeviceStateDetail<AirPurifierDeviceView>(
        device: device,
        config: config,
        onBack: onBack,
        color: ThemeColors.climate,
        builder: _content,
      );

  static DeviceStateDetailContent _content(
    BuildContext context,
    AirPurifierDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final fan = AirDeviceControls.channelOf(device, _Channel.fan);
    final controls = AirDeviceControls(l, control, fan);
    final air = _airOf(l, device);
    final quality = _qualityOf(l, device);
    final mode = controls.isOn ? controls.fanMode : null;
    final speed = controls.speedHero(
      feedback: quality == null
          ? mode == null
                ? null
                : l.device_mode_named(mode)
          : outcomeLine([l.sensor_label_air_quality, quality]),
    );
    final filter = AirDeviceControls.channelOf(device, _Channel.filter);

    return DeviceStateDetailContent(
      line: controls.line(
        mode == null
            ? controls.speedText
            // The hero shows the air, so the speed is read here: first, as a
            // narrow header cuts the end off, and the mode is also on its
            // button. Names of speeds are on buttons too.
            : air != null && controls.speedSlider != null
            ? outcomeLine([controls.speedText, mode])
            : mode,
      ),
      warnings: [
        if (_isSpent(filter)) l.device_filter_warning,
        ...DeviceStateRows.warnings(l, device),
      ],
      isActive: controls.isOn,
      power: controls.power,
      hero: air == null
          ? speed
          : DeviceStateHero(
              value: air.value,
              unit: air.unit,
              caption: air.caption,
              isWord: air.isWord,
              feedback: speed.feedback,
              state: speed.state,
              segments: speed.segments,
              slider: speed.slider,
              buttons: speed.buttons,
            ),
      sections: [
        DeviceStateSection(
          title: l.thermostat_details,
          rows: [
            ...?_filterRow(l, filter),
            ...DeviceStateRows.readings(
              l,
              device,
              except: const {_Channel.filter},
              exceptId: air?.channel.id,
              warns: _isOverLimit,
            ),
          ],
        ),
        DeviceStateSection(
          title: l.group_options,
          rows: [
            if (fan != null) ...[
              ...controls.fanMotion(fan),
              ...controls.timer(fan),
              ...controls.locked(fan),
            ],
          ],
        ),
      ],
    );
  }

  /// The fine dust, else the index, else the level of the air quality; null
  /// for a device that reports none.
  static _Air? _airOf(AppLocalizations l, AirPurifierDeviceView device) {
    for (final channel in device.channels) {
      if (channel.category != _Channel.airParticulate) continue;
      final property = channel.propertyOf(_Property.concentration);
      final density = numberValueOf(property);
      if (density == null) continue;

      return (
        channel: channel,
        value: DeviceStateRows.number(density, 1),
        unit:
            ' ${property?.unit ?? SensorUtils.unitForCategory(channel.category)}',
        isWord: false,
        caption: AirQualityUtils.getParticulateLabel(l, _dustOf(channel)),
      );
    }

    final channel = AirDeviceControls.channelOf(device, _Channel.airQuality);
    if (channel == null) return null;
    final index = numberValueOf(channel.propertyOf(_Property.aqi));
    if (index != null) {
      return (
        channel: channel,
        value: DeviceStateRows.number(index, 0),
        unit: null,
        isWord: false,
        caption: l.device_air_quality_index,
      );
    }
    final level = _levelOf(l, channel);

    return level == null
        ? null
        : (
            channel: channel,
            value: level,
            unit: null,
            isWord: true,
            caption: l.sensor_label_air_quality,
          );
  }

  static AirParticulateModeValue _dustOf(ChannelView channel) =>
      AirParticulateModeValue.fromValue(
        textValueOf(channel.propertyOf(_Property.mode)) ?? '',
      ) ??
      AirParticulateModeValue.pm25;

  static String? _levelOf(AppLocalizations l, ChannelView? channel) {
    final level = AirQualityLevelValue.fromValue(
      textValueOf(channel?.propertyOf(_Property.level)) ?? '',
    );

    return level == null || level == AirQualityLevelValue.unknown
        ? null
        : AirQualityUtils.getAirQualityLevelLabel(l, level);
  }

  /// How good the air is in a word: what the device says, else what its
  /// index or fine dust stands for. Null where the hero says it already.
  static String? _qualityOf(AppLocalizations l, AirPurifierDeviceView device) {
    final channel = AirDeviceControls.channelOf(device, _Channel.airQuality);
    final index = numberValueOf(channel?.propertyOf(_Property.aqi));
    final dust = device.channels
        .where((c) => c.category == _Channel.airParticulate)
        .where(
          (c) => numberValueOf(c.propertyOf(_Property.concentration)) != null,
        )
        .firstOrNull;
    final density = numberValueOf(dust?.propertyOf(_Property.concentration));
    final level = _levelOf(l, channel);
    if (level != null) return index == null && density == null ? null : level;
    if (index != null) return AirQualityUtils.getAqiLabel(l, index.round());

    return density == null
        ? null
        : AirQualityUtils.getAqiLabel(
            l,
            AirQualityUtils.calculateAqi(density.toDouble(), _dustOf(dust!)),
          );
  }

  static bool _isOverLimit(ChannelView channel) {
    final limit = _limits[channel.category];
    final level = numberValueOf(channel.propertyOf(_Property.concentration));

    return limit != null && level != null && level > limit;
  }

  // --------------------------------------------------------------------------
  // FILTER
  // --------------------------------------------------------------------------

  static FilterStatusValue? _filterStatus(ChannelView? filter) =>
      FilterStatusValue.fromValue(
        textValueOf(filter?.propertyOf(_Property.status)) ?? '',
      );

  /// Whether the filter has to be replaced now.
  static bool _isSpent(ChannelView? filter) =>
      _filterStatus(filter) == FilterStatusValue.replaceNow ||
      (boolValueOf(filter?.propertyOf(_Property.changeNeeded)) ?? false);

  static List<DeviceStateRow>? _filterRow(
    AppLocalizations l,
    ChannelView? filter,
  ) {
    if (filter == null) return null;
    final life = numberValueOf(filter.propertyOf(_Property.lifeRemaining));
    final spent = _isSpent(filter);
    final status = _filterStatus(filter);

    return [
      DeviceStateRow(
        id: filter.id,
        label: l.sensor_label_filter,
        value: life != null
            ? '${DeviceStateRows.number(life, 0)} %'
            : spent
            ? l.filter_status_replace_now
            : switch (status) {
                FilterStatusValue.replaceSoon => l.filter_status_replace_soon,
                FilterStatusValue.good => l.filter_status_good,
                _ =>
                  boolValueOf(filter.propertyOf(_Property.changeNeeded)) == null
                      ? DeviceStateRows.unknown
                      : l.filter_status_good,
              },
        tone:
            spent ||
                status == FilterStatusValue.replaceSoon ||
                life != null && life < _lowFilter
            ? DeviceStateTone.warning
            : life == null &&
                  status == null &&
                  boolValueOf(filter.propertyOf(_Property.changeNeeded)) == null
            ? DeviceStateTone.dim
            : DeviceStateTone.ok,
      ),
    ];
  }
}
