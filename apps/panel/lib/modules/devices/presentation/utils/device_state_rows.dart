import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/number.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_reading.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/analog_input.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/binary_input.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/button.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';

typedef _Channel = DevicesModuleChannelCategory;
typedef _Property = DevicesModulePropertyCategory;

/// The rows and lines the device details share: what a device's side
/// channels report, its inputs, its faults and what needs attention.
class DeviceStateRows {
  DeviceStateRows._();

  /// A value that is not known.
  static const String unknown = '–';

  /// The channels that measure or watch something, in the order they list:
  /// what may need attention first, the battery last.
  static const List<_Channel> _measured = [
    _Channel.leak,
    _Channel.smoke,
    _Channel.gas,
    _Channel.carbonMonoxide,
    _Channel.contact,
    _Channel.motion,
    _Channel.occupancy,
    _Channel.objectDetection,
    _Channel.soundDetection,
    _Channel.flow,
    _Channel.pressure,
    _Channel.temperature,
    _Channel.humidity,
    _Channel.illuminance,
    _Channel.airQuality,
    _Channel.airParticulate,
    _Channel.carbonDioxide,
    _Channel.nitrogenDioxide,
    _Channel.ozone,
    _Channel.sulphurDioxide,
    _Channel.volatileOrganicCompounds,
    _Channel.filter,
    _Channel.electricalPower,
    _Channel.electricalEnergy,
    _Channel.electricalGeneration,
    _Channel.battery,
  ];

  /// [channel]'s name among the device's [siblings]: what it measures when
  /// it is the only one of its kind, else its own name.
  static String nameOf(
    AppLocalizations l,
    ChannelView channel,
    Iterable<ChannelView> siblings,
  ) {
    final kind = SensorUtils.translateSensorLabel(l, channel.category);
    final same = siblings.where((c) => c.category == channel.category).toList();
    if (same.length < 2) return kind;
    if (channel.hasName) return channel.name;

    return '$kind ${same.indexWhere((c) => c.id == channel.id) + 1}';
  }

  /// The start of a gateway [identity], enough to tell two nameless sources
  /// apart.
  static String shortIdentity(String identity) =>
      identity.length > 8 ? identity.substring(0, 8) : identity;

  /// One line per source: as many parts of its name as tell it from the
  /// others, and the start of its identity where the whole name does not.
  static List<String> distinctNames(
    List<({List<String> name, String identity})> sources,
  ) {
    final parts = [
      for (final source in sources)
        [...source.name, shortIdentity(source.identity), source.identity],
    ];
    String line(int index, int count) =>
        outcomeLine(parts[index].take(count).toList());

    return [
      for (var i = 0; i < parts.length; i++)
        line(
          i,
          Iterable<int>.generate(parts[i].length, (n) => n + 1).firstWhere(
            (count) => Iterable<int>.generate(parts.length).every(
              (other) => other == i || line(other, count) != line(i, count),
            ),
            orElse: () => parts[i].length,
          ),
        ),
    ];
  }

  /// [value] with at most [decimals] decimals, and no more than it needs.
  static String number(num value, int decimals) {
    var places = decimals;
    final text = value.toStringAsFixed(decimals);
    while (places > 0 && text[text.length - 1 - (decimals - places)] == '0') {
      places--;
    }

    return NumberUtils.formatDecimal(value.toDouble(), decimalPlaces: places);
  }

  static String? _measure(
    ChannelPropertyView? property,
    String unit,
    int decimals,
  ) {
    final value = numberValueOf(property);

    return value == null
        ? null
        : '${number(value, decimals)} ${property?.unit ?? unit}';
  }

  /// The power [channel] reports: "42 W".
  static String? power(ChannelView? channel) =>
      _measure(channel?.propertyOf(_Property.power), 'W', 1);

  /// What the device's measuring channels read, without those of [except]
  /// and the one of [exceptId]. [warns] tells which need attention besides
  /// those that say so themselves.
  static List<DeviceStateRow> readings(
    AppLocalizations l,
    DeviceView device, {
    Set<DevicesModuleChannelCategory> except = const {},
    Map<DevicesModuleChannelCategory, String> names = const {},
    String? exceptId,
    bool Function(ChannelView channel)? warns,
  }) => [
    for (final category in _measured)
      if (!except.contains(category))
        for (final channel in device.channels)
          if (channel.category == category && channel.id != exceptId)
            ..._reading(
              l,
              channel,
              names[category] ?? nameOf(l, channel, device.channels),
              warns: warns?.call(channel) ?? false,
            ),
  ];

  static List<DeviceStateRow> _reading(
    AppLocalizations l,
    ChannelView channel,
    String name, {
    required bool warns,
  }) {
    if (channel.category == _Channel.electricalPower) {
      return [
        ?_row(channel.id, name, power(channel)),
        ...electricity(l, channel),
      ];
    }

    final needsAttention = warns || SensorUtils.isChannelAlert(channel);
    switch (channel.category) {
      case _Channel.electricalEnergy:
        final value = _measure(
          channel.propertyOf(_Property.consumption),
          'kWh',
          2,
        );

        return [?_row(channel.id, name, value)];
      case _Channel.electricalGeneration:
        final value = _measure(
          channel.propertyOf(_Property.production),
          'kWh',
          2,
        );

        return [?_row(channel.id, name, value)];
      case _Channel.flow:
        final value = _measure(channel.propertyOf(_Property.rate), 'm³/h', 2);

        return [?_row(channel.id, name, value)];
      case _Channel.leak:
        final wet = boolValueOf(channel.propertyOf(_Property.detected));

        return [
          DeviceStateRow(
            id: channel.id,
            label: name,
            value: switch (wet) {
              true => l.leak_sensor_detected,
              false => l.leak_sensor_dry,
              null => unknown,
            },
            tone: switch (wet) {
              true => DeviceStateTone.warning,
              false => DeviceStateTone.ok,
              null => DeviceStateTone.dim,
            },
          ),
        ];
      default:
        final sensor = SensorUtils.buildSensorData(
          channel,
          localizations: l,
          label: name,
        );
        // A detector that has not reported is not clear.
        final live = sensor.property?.value == null
            ? null
            : SensorReading.liveOf(sensor);

        return [
          DeviceStateRow(
            id: channel.id,
            label: name,
            value: switch (live) {
              null => unknown,
              final double level => SensorReading.formatOf(sensor).text(level),
              _ => SensorReading.stateLabel(l, sensor, live),
            },
            tone: live == null
                ? DeviceStateTone.dim
                : needsAttention
                ? DeviceStateTone.warning
                : channel.category == _Channel.battery
                ? DeviceStateTone.ok
                : DeviceStateTone.plain,
          ),
        ];
    }
  }

  static DeviceStateRow? _row(String id, String label, String? value) =>
      value == null ? null : DeviceStateRow(id: id, label: label, value: value);

  /// The voltage, current and frequency a power channel reports.
  static List<DeviceStateRow> electricity(
    AppLocalizations l,
    ChannelView? channel,
  ) {
    if (channel == null) return const [];

    return [
      ?_row(
        '${channel.id}-voltage',
        l.electrical_power_voltage_title,
        _measure(channel.propertyOf(_Property.voltage), 'V', 0),
      ),
      ?_row(
        '${channel.id}-current',
        l.electrical_power_current_title,
        _measure(channel.propertyOf(_Property.current), 'A', 2),
      ),
      ?_row(
        '${channel.id}-frequency',
        l.electrical_power_frequency_title,
        _measure(channel.propertyOf(_Property.frequency), 'Hz', 1),
      ),
    ];
  }

  /// The lock beside a door or a doorbell; null for a device without one, or
  /// one that has reported nothing.
  static DeviceStateRow? lock(AppLocalizations l, DeviceView device) {
    final channel = device.channels
        .where((c) => c.category == _Channel.lock)
        .firstOrNull;
    final status = textValueOf(channel?.propertyOf(_Property.status));
    if (channel == null || status == null) return null;

    final known = LockStatusValue.fromValue(status);

    return DeviceStateRow(
      id: channel.id,
      label: l.sensor_label_lock,
      // A lock on its way, or jammed, is neither.
      value: switch (known) {
        LockStatusValue.locked => l.security_point_locked,
        LockStatusValue.unlocked => l.security_point_unlocked,
        null => unknown,
      },
      tone: switch (known) {
        LockStatusValue.locked => DeviceStateTone.ok,
        LockStatusValue.unlocked => DeviceStateTone.plain,
        null => DeviceStateTone.dim,
      },
    );
  }

  /// The properties of [channel] whose value [readings] and [inputs] show;
  /// none for a channel they leave out. A measure reported as text has no row
  /// of theirs.
  static Set<String> shownOf(AppLocalizations l, ChannelView channel) {
    // A property counts only when its row can say what it reports.
    Set<String> shown(
      List<_Property> categories,
      bool Function(ChannelPropertyView property) readable,
    ) => {
      for (final category in categories)
        if (channel.propertyOf(category) case final property?
            when readable(property))
          property.id,
    };
    bool isNumber(ChannelPropertyView p) => numberValueOf(p) != null;
    bool isYesOrNo(ChannelPropertyView p) => boolValueOf(p) != null;
    bool isText(ChannelPropertyView p) => textValueOf(p) != null;

    switch (channel.category) {
      case _Channel.analogInput:
        final value = shown(const [_Property.value], isNumber);

        // The unit is read with a number, and not without one.
        return {
          ...value,
          if (value.isNotEmpty) ...shown(const [_Property.unit], isText),
        };
      case _Channel.electricalPower:
        return shown(const [
          _Property.power,
          _Property.voltage,
          _Property.current,
          _Property.frequency,
        ], isNumber);
      case _Channel.electricalEnergy:
        return shown(const [_Property.consumption], isNumber);
      case _Channel.electricalGeneration:
        return shown(const [_Property.production], isNumber);
      case _Channel.flow:
        return shown(const [_Property.rate], isNumber);
      case _Channel.button:
        // One of the two, as [pressOf] reads them. Without an event the row is
        // idle, which is what a button that is not held reports.
        final held = boolValueOf(channel.propertyOf(_Property.detected));
        final event = held ?? false
            ? const <String>{}
            : shown(const [_Property.event], isText);

        return event.isNotEmpty
            ? event
            : shown(const [_Property.detected], isYesOrNo);
      case _Channel.binaryInput:
        // Its row reads a yes or no, else the state's name.
        return shown(const [
          _Property.state,
        ], (property) => isYesOrNo(property) || isText(property));
      case _Channel.leak:
        return shown(const [_Property.detected], isYesOrNo);
      default:
        if (!_measured.contains(channel.category)) return const {};
        final sensor = SensorUtils.buildSensorData(channel, localizations: l);

        return {if (SensorReading.liveOf(sensor) != null) ?sensor.property?.id};
    }
  }

  /// The fault code and the tamper contact of [channel], where it has them.
  static List<DeviceStateRow> health(AppLocalizations l, ChannelView? channel) {
    final fault = channel?.propertyOf(_Property.fault);
    final tampered = channel?.propertyOf(_Property.tampered);
    final code = numberValueOf(fault);
    final opened = boolValueOf(tampered);

    return [
      if (fault != null && code != null)
        DeviceStateRow(
          id: fault.id,
          label: l.device_state_fault,
          value: code == 0
              ? l.device_state_none
              : textValueOf(channel?.propertyOf(_Property.faultDescription)) ??
                    number(code, 0),
          tone: code == 0 ? DeviceStateTone.ok : DeviceStateTone.warning,
        ),
      if (tampered != null && opened != null)
        DeviceStateRow(
          id: tampered.id,
          label: l.device_state_tamper,
          value: opened
              ? l.device_state_tampered
              : l.sensor_enum_battery_status_ok,
          tone: opened ? DeviceStateTone.warning : DeviceStateTone.ok,
        ),
    ];
  }

  /// What needs attention on [device], the most pressing first.
  static List<String> warnings(AppLocalizations l, DeviceView device) {
    bool any(_Channel? category, _Property property) => device.channels.any(
      (c) =>
          (category == null || c.category == category) &&
          (boolValueOf(c.propertyOf(property)) ?? false),
    );

    final battery = device.channels
        .where((c) => c.category == _Channel.battery)
        .where(SensorUtils.isChannelAlert)
        .firstOrNull;

    return [
      for (final category in const [
        _Channel.smoke,
        _Channel.gas,
        _Channel.carbonMonoxide,
      ])
        if (any(category, _Property.detected))
          SensorUtils.translateBinaryState(l, category, true, short: false),
      if (any(_Channel.leak, _Property.detected)) l.sensor_state_leak_detected,
      if (any(null, _Property.obstruction))
        l.window_covering_obstruction_warning,
      if (any(null, _Property.tampered)) l.device_state_tampered,
      if (any(null, _Property.overCurrent))
        l.electrical_power_over_current_title,
      if (any(null, _Property.overVoltage))
        l.electrical_power_over_voltage_title,
      if (any(null, _Property.overPower)) l.electrical_power_over_power_title,
      if (device.channels.any(
        (c) => (numberValueOf(c.propertyOf(_Property.fault)) ?? 0) != 0,
      ))
        l.window_covering_fault_warning,
      if (battery != null) _batteryWarning(l, battery),
    ];
  }

  static String _batteryWarning(AppLocalizations l, ChannelView battery) {
    final level = numberValueOf(battery.propertyOf(_Property.percentage));

    return level == null
        ? l.sensor_alert_low_battery
        : outcomeLine([l.sensor_alert_low_battery, '${number(level, 0)} %']);
  }

  // --------------------------------------------------------------------------
  // INPUTS
  // --------------------------------------------------------------------------

  static List<ChannelView> inputsOf(DeviceView device) => [
    ...device.channels.whereType<ButtonChannelView>(),
    ...device.channels.whereType<BinaryInputChannelView>(),
    ...device.channels.whereType<AnalogInputChannelView>(),
  ];

  /// An input's name; its number for one without.
  static String inputNameOf(
    AppLocalizations l,
    DeviceView device,
    ChannelView input,
  ) => input.hasName
      ? input.name
      : l.input_number(
          inputsOf(device).indexWhere((c) => c.id == input.id) + 1,
        );

  /// What a button did, in words; its own word for an event not known here.
  static String eventLabel(AppLocalizations l, String event) => switch (event) {
    'press' || 'single_press' => l.input_event_pressed,
    'long_press' => l.input_event_long,
    'double_press' => l.input_event_double,
    'triple_press' => l.input_event_triple,
    'down' => l.input_event_down,
    'up' => l.input_event_up,
    _ => event,
  };

  /// The last event of [button], while it is held its state; null for a
  /// button that has not been used.
  static String? pressOf(AppLocalizations l, ChannelView button) {
    if (boolValueOf(button.propertyOf(_Property.detected)) ?? false) {
      return l.input_event_down;
    }
    final event = textValueOf(button.propertyOf(_Property.event));

    return event == null ? null : eventLabel(l, event);
  }

  static DateTime? pressedAt(ChannelView button) =>
      button.propertyOf(_Property.event)?.lastUpdated;

  /// What a binary or analog [input] reads; null without a reading.
  static String? levelOf(AppLocalizations l, ChannelView input) {
    if (input is AnalogInputChannelView) {
      final property = input.propertyOf(_Property.value);
      final value = numberValueOf(property);
      final unit =
          textValueOf(input.propertyOf(_Property.unit)) ?? property?.unit ?? '';

      return value == null
          ? null
          : [number(value, 2), if (unit.isNotEmpty) unit].join(' ');
    }
    final on = boolValueOf(input.propertyOf(_Property.state));

    return on == null
        ? textValueOf(input.propertyOf(_Property.state))
        : on
        ? l.on_state_on
        : l.on_state_off;
  }

  /// The device's inputs: its buttons, binary and analog inputs.
  static List<DeviceStateRow> inputs(AppLocalizations l, DeviceView device) => [
    for (final input in inputsOf(device))
      if (input is ButtonChannelView)
        _button(l, device, input)
      else
        _level(l, device, input),
  ];

  /// How long ago [at] was, short enough for a narrow row: "2 min".
  static String _age(AppLocalizations l, DateTime at) {
    final age = DateTime.now().difference(at);

    return age.inMinutes < 1
        ? l.time_ago_just_now
        : age.inHours < 1
        ? l.input_age_minutes(age.inMinutes)
        : age.inDays < 1
        ? l.input_age_hours(age.inHours)
        : l.input_age_days(age.inDays);
  }

  static DeviceStateRow _button(
    AppLocalizations l,
    DeviceView device,
    ChannelView button,
  ) {
    final press = pressOf(l, button);
    final at = pressedAt(button);
    final held = boolValueOf(button.propertyOf(_Property.detected)) ?? false;

    return DeviceStateRow(
      id: button.id,
      label: inputNameOf(l, device, button),
      value: press == null
          ? l.device_state_idle
          : outcomeLine([press, if (at != null && !held) _age(l, at)]),
      tone: press == null ? DeviceStateTone.dim : DeviceStateTone.plain,
    );
  }

  static DeviceStateRow _level(
    AppLocalizations l,
    DeviceView device,
    ChannelView input,
  ) {
    final level = levelOf(l, input);

    return DeviceStateRow(
      id: input.id,
      label: inputNameOf(l, device, input),
      value: level ?? unknown,
      tone: level == null ? DeviceStateTone.dim : DeviceStateTone.plain,
    );
  }

  // --------------------------------------------------------------------------
  // FILTER
  // --------------------------------------------------------------------------

  /// Below this a filter is to be replaced soon, in percent.
  static const num _lowFilter = 30;

  static FilterStatusValue? _filterStatus(ChannelView? filter) =>
      FilterStatusValue.fromValue(
        textValueOf(filter?.propertyOf(_Property.status)) ?? '',
      );

  /// Whether the filter has to be replaced now.
  static bool isFilterSpent(ChannelView? filter) =>
      _filterStatus(filter) == FilterStatusValue.replaceNow ||
      (boolValueOf(filter?.propertyOf(_Property.changeNeeded)) ?? false);

  /// How much of the [filter] is left, else what it says about itself.
  static List<DeviceStateRow> filter(AppLocalizations l, ChannelView? filter) {
    if (filter == null) return const [];
    final life = numberValueOf(filter.propertyOf(_Property.lifeRemaining));
    final spent = isFilterSpent(filter);
    final status = _filterStatus(filter);

    return [
      DeviceStateRow(
        id: filter.id,
        label: l.sensor_label_filter,
        value: life != null
            ? '${number(life, 0)} %'
            : spent
            ? l.filter_status_replace_now
            : switch (status) {
                FilterStatusValue.replaceSoon => l.filter_status_replace_soon,
                FilterStatusValue.good => l.filter_status_good,
                _ =>
                  boolValueOf(filter.propertyOf(_Property.changeNeeded)) == null
                      ? unknown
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
