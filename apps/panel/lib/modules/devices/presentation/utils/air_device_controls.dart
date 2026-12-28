import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/utils/fan_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/widgets.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// What the details of the devices that move or treat the air share (fan,
/// humidifier, dehumidifier, purifier): the power, the modes, the speed and
/// the options, read and set through [control].
class AirDeviceControls {
  const AirDeviceControls(this.l, this.control, this.channel, {this.fan});

  final AppLocalizations l;
  final DeviceStateControl control;

  /// The channel with the device's power and modes.
  final ChannelView? channel;

  /// A fan beside [channel]; it goes on and off with it.
  final ChannelView? fan;

  static ChannelView? channelOf(
    DeviceView device,
    DevicesModuleChannelCategory category,
  ) => device.channels.where((c) => c.category == category).firstOrNull;

  // --------------------------------------------------------------------------
  // POWER
  // --------------------------------------------------------------------------

  ChannelPropertyView? get _power => channel?.onProperty;

  bool? get _reportsOn => switch (channel) {
    final channel? => control.isOn(channel, _power),
    null => null,
  };

  /// Without a power it is on.
  bool get isOn => channel != null && (_reportsOn ?? _power == null);

  /// Whether it has not said if it is on.
  bool get isUnknown => _reportsOn == null && (_power != null || !isOn);

  /// "On", "Off" or "No data".
  String get powerText => isUnknown
      ? l.outcome_no_data
      : isOn
      ? l.on_state_on
      : l.on_state_off;

  /// The header's line: the power, and with it on [detail].
  String line(String? detail) => outcomeLine([powerText, if (isOn) detail]);

  /// The power button. A device that has not said whether it is on has
  /// [powerButtons] instead: the button would show it as off.
  DeviceStatePower? get power => _power == null || isUnknown
      ? null
      : DeviceStatePower(
          isOn: isOn,
          onTap: _power!.isWritable ? () => _setPower(!isOn) : null,
        );

  List<DeviceStateButton> get powerButtons => [
    if (isUnknown && (_power?.isWritable ?? false))
      for (final on in const [false, true])
        DeviceStateButton(
          id: on ? 'on' : 'off',
          label: on ? l.on_state_on : l.on_state_off,
          onTap: () => _setPower(on),
        ),
  ];

  void _setPower(bool on) => control.setAll([
    for (final channel in [channel, fan])
      if (channel != null)
        if (channel.onProperty case final property?)
          (channel: channel, property: property, value: on),
  ]);

  /// The worst feedback of the power and of [properties] of [channel].
  ControlState stateOf(List<DevicesModulePropertyCategory> properties) =>
      switch (channel) {
        final channel? => worstControlState([
          control.stateOf(channel, _power),
          for (final property in properties)
            control.stateOf(channel, channel.propertyOf(property)),
        ]),
        null => ControlState.idle,
      };

  // --------------------------------------------------------------------------
  // MODES
  // --------------------------------------------------------------------------

  /// The name of the mode it is in; null for one not known here.
  String? mode(String? Function(String mode) labelOf) {
    final channel = this.channel;
    final mode = channel == null
        ? null
        : control.text(
            channel,
            channel.propertyOf(DevicesModulePropertyCategory.mode),
          );

    return mode == null ? null : labelOf(mode);
  }

  /// The modes it offers, while it is on and there is a choice.
  List<DeviceStateSegment> modes(
    String? Function(String mode) labelOf,
    IconData Function(String mode) iconOf,
  ) {
    final channel = this.channel;
    final property = channel?.propertyOf(DevicesModulePropertyCategory.mode);
    if (channel == null || property == null || !isOn) return const [];

    final current = control.text(channel, property);
    final names = _namesOf(property, labelOf);

    return [
      if (names.length > 1)
        for (final (:id, :label) in names)
          DeviceStateSegment(
            id: id,
            label: label,
            icon: iconOf(id),
            selected: id == current,
            onTap: property.isWritable
                ? () => control.set(channel, property, id)
                : null,
          ),
    ];
  }

  List<DeviceStateSegment> get fanModes => modes(
    _fanMode,
    (mode) => switch (FanModeValue.fromValue(mode)) {
      final known? => FanUtils.getModeIcon(known),
      null => MdiIcons.fan,
    },
  );

  String? get fanMode => mode(_fanMode);

  String? _fanMode(String mode) => switch (FanModeValue.fromValue(mode)) {
    final known? => FanUtils.getModeLabel(l, known),
    null => null,
  };

  // --------------------------------------------------------------------------
  // SPEED
  // --------------------------------------------------------------------------

  ChannelPropertyView? get _speed =>
      channel?.propertyOf(DevicesModulePropertyCategory.speed);

  String? _speedLevel(String level) =>
      switch (FanSpeedLevelValue.fromValue(level)) {
        final known? => FanUtils.getSpeedLevelLabel(l, known),
        null => null,
      };

  /// The icon of a speed [level].
  static IconData speedIcon(String level) => switch (level) {
    'low' => MdiIcons.fanSpeed1,
    'medium' => MdiIcons.fanSpeed2,
    'high' => MdiIcons.fanSpeed3,
    'turbo' => MdiIcons.fanPlus,
    _ => MdiIcons.fanAuto,
  };

  /// The speed [channel] has: "40 %", "Low"; null without one.
  String? get speedText => switch (channel) {
    final channel? => _valueText(channel, _speed, _speedLevel),
    null => null,
  };

  /// The speed levels it offers as buttons, while it is on. Off is the
  /// power's.
  List<DeviceStateButton> get speedButtons {
    final channel = this.channel;
    final speed = _speed;
    if (channel == null || speed == null || !isOn) return const [];
    final current = control.text(channel, speed);

    return [
      for (final (:id, :label) in _namesOf(speed, _speedLevel))
        if (id != FanSpeedLevelValue.off.value)
          DeviceStateButton(
            id: 'speed-$id',
            label: label,
            icon: speedIcon(id),
            selected: id == current,
            onTap: speed.isWritable
                ? () => control.set(channel, speed, id)
                : null,
          ),
    ];
  }

  /// The slider of a speed in numbers, while it is on.
  DeviceStateSlider? get speedSlider => channel != null && isOn
      ? slider(channel!, _speed, l.groupFieldSpeed)
      : null;

  /// The fan's speed as the hero's value, with [feedback]; what it shows with
  /// the device off or without a speed is the power.
  DeviceStateHero speedHero({String? feedback}) {
    final speed = isOn ? _speed : null;
    final number = speed == null ? null : control.number(channel!, speed);
    final levels = speed != null && _namesOf(speed, _speedLevel).isNotEmpty;
    final slider = speedSlider;

    return DeviceStateHero(
      value: speed == null
          ? powerText
          : slider != null && number != null
          ? slider.format(number)
          : speedText ?? DeviceStateRows.unknown,
      unit: slider != null && number != null ? slider.unit : null,
      caption: speed == null ? null : l.groupFieldSpeed,
      isWord: speed == null || levels,
      dimmed: !isOn || speed != null && speedText == null,
      feedback: feedback,
      state: stateOf(const [
        DevicesModulePropertyCategory.speed,
        DevicesModulePropertyCategory.mode,
      ]),
      segments: fanModes,
      slider: slider,
      buttons: [...powerButtons, ...speedButtons],
    );
  }

  /// The mode that leaves the speed to a fan whose speed has no name for it.
  /// It counts only with the manual one, which a speed set by hand needs.
  ChannelPropertyView? get _autoMode {
    final mode = channel?.propertyOf(DevicesModulePropertyCategory.mode);
    if (mode == null || !mode.isWritable || _speed == null) return null;
    bool offers(ChannelPropertyView? property, String name) =>
        _namesOf(property, (name) => name).any((value) => value.id == name);

    return offers(mode, FanModeValue.auto.value) &&
            offers(mode, FanModeValue.manual.value) &&
            !offers(_speed, FanSpeedLevelValue.auto.value)
        ? mode
        : null;
  }

  bool get _isAuto => switch (_autoMode) {
    final mode? => control.text(channel!, mode) == FanModeValue.auto.value,
    null => false,
  };

  /// What the fan of a unit runs at: "Auto", "Low", "40 %", else its mode.
  String? get fanText => _isAuto
      ? FanUtils.getModeLabel(l, FanModeValue.auto)
      : speedText ?? fanMode;

  /// The speed of a unit's fan as one row: Auto and its names, or a slider.
  /// Null for a fan without a speed. Without [canSet] it only tells it.
  DeviceStateRow? fanSpeed(String label, {required bool canSet}) {
    final channel = this.channel;
    final speed = _speed;
    if (channel == null || speed == null) return null;
    final auto = _autoMode;
    final names = _namesOf(speed, _speedLevel);
    // Off is the unit's. Auto comes first, in front of the levels.
    final levels = [
      for (final level in names)
        if (level.id == FanSpeedLevelValue.auto.value) level,
      for (final level in names)
        if (level.id != FanSpeedLevelValue.auto.value &&
            level.id != FanSpeedLevelValue.off.value)
          level,
    ];
    final name = control.text(channel, speed);
    final number = control.number(channel, speed);
    final text = fanText;

    // Both go each time, so that a pick never waits for the one before it on
    // another way to the gateway.
    void send(Object? value, FanModeValue mode) => control.setAll([
      if (value != null) (channel: channel, property: speed, value: value),
      if (auto != null) (channel: channel, property: auto, value: mode.value),
    ]);

    return DeviceStateRow(
      id: speed.id,
      label: label,
      value: text ?? DeviceStateRows.unknown,
      tone: text == null ? DeviceStateTone.dim : DeviceStateTone.plain,
      state: worstControlState([
        control.stateOf(channel, speed),
        if (auto != null) control.stateOf(channel, auto),
      ]),
      choice: levels.isNotEmpty
          ? DeviceStateChoice(
              options: [
                if (auto != null)
                  (
                    id: FanModeValue.auto.value,
                    label: FanUtils.getModeLabel(l, FanModeValue.auto),
                  ),
                ...levels,
              ],
              selected: _isAuto ? FanModeValue.auto.value : name,
              onChosen: !canSet || !speed.isWritable
                  ? null
                  : (id) => auto != null && id == FanModeValue.auto.value
                        ? send(name ?? number, FanModeValue.auto)
                        : send(id, FanModeValue.manual),
            )
          : null,
      slider: slider(
        channel,
        speed,
        label,
        canSet: canSet,
        onSet: (value) => send(value, FanModeValue.manual),
      ),
    );
  }

  // --------------------------------------------------------------------------
  // VALUES
  // --------------------------------------------------------------------------

  /// The names [property] can take, with what they are called here.
  static List<({String id, String label})> _namesOf(
    ChannelPropertyView? property,
    String? Function(String name) labelOf,
  ) => [
    if (property?.format case StringListFormatType(:final value))
      for (final name in value)
        if (labelOf(name) case final label?) (id: name, label: label),
  ];

  static ({double min, double max}) _rangeOf(
    ChannelPropertyView property, {
    double max = 100,
  }) => switch (property.format) {
    NumberListFormatType(value: [final low, final high]) => (
      min: low is num ? low.toDouble() : 0,
      max: high is num ? high.toDouble() : max,
    ),
    _ => (min: 0, max: max),
  };

  static String _unitOf(ChannelPropertyView property) =>
      ' ${property.unit ?? '%'}';

  /// The slider that sets the number [property], or without [canSet] only
  /// shows it; null for a property without one, or one that takes names.
  /// [onSet] sends the number in its own way.
  DeviceStateSlider? slider(
    ChannelView channel,
    ChannelPropertyView? property,
    String label, {
    bool canSet = true,
    ValueChanged<num>? onSet,
  }) {
    if (property == null || property.format is StringListFormatType) {
      return null;
    }
    final number = control.number(channel, property);
    // Without a range and a number it is not known to be a number.
    if (number == null && property.format == null) return null;
    final (:min, :max) = _rangeOf(property);
    final step = property.step ?? 1;

    return DeviceStateSlider(
      value: number ?? min,
      min: min,
      max: max,
      step: step > 0 ? step : 1,
      label: label,
      caption: label,
      unit: _unitOf(property),
      format: (value) => DeviceStateRows.number(value, 1),
      onChanged: canSet && property.isWritable
          ? (value) => onSet == null
                ? control.set(channel, property, _whole(value))
                : onSet(_whole(value))
          : null,
    );
  }

  /// [value] without a decimal point it does not need, nor the hair that
  /// counting in steps leaves ("40.300000000000004").
  static num _whole(double value) {
    final exact = double.parse(value.toStringAsFixed(4));

    return exact == exact.roundToDouble() ? exact.toInt() : exact;
  }

  String? _valueText(
    ChannelView channel,
    ChannelPropertyView? property,
    String? Function(String name) labelOf,
  ) {
    if (property == null) return null;
    final name = control.text(channel, property);
    if (name != null && labelOf(name) != null) return labelOf(name);
    final number = control.number(channel, property);

    return number == null
        ? null
        : '${DeviceStateRows.number(number, 1)}${_unitOf(property)}';
  }

  /// The row of a value that is a name or a number: a tap opens the names,
  /// or the slider. Without [canSet] it only tells the value.
  List<DeviceStateRow> value(
    ChannelView channel,
    DevicesModulePropertyCategory category,
    String label,
    String? Function(String name) labelOf, {
    bool canSet = true,
  }) {
    final property = channel.propertyOf(category);
    if (property == null) return const [];
    final name = control.text(channel, property);
    final text = _valueText(channel, property, labelOf);
    final names = _namesOf(property, labelOf);
    final settable = canSet && property.isWritable;

    return [
      DeviceStateRow(
        id: property.id,
        label: label,
        value: text ?? DeviceStateRows.unknown,
        tone: text == null || name == 'off'
            ? DeviceStateTone.dim
            : DeviceStateTone.plain,
        state: control.stateOf(channel, property),
        choice: settable && names.isNotEmpty
            ? DeviceStateChoice(
                options: names,
                selected: name,
                onChosen: (id) => control.set(channel, property, id),
              )
            : null,
        slider: slider(channel, property, label, canSet: canSet),
      ),
    ];
  }

  /// The row of something that is on or off: a tap switches it.
  List<DeviceStateRow> toggle(
    ChannelView channel,
    DevicesModulePropertyCategory category,
    String label,
  ) {
    final property = channel.propertyOf(category);
    if (property == null) return const [];
    final on = control.isOn(channel, property);

    return [
      DeviceStateRow(
        id: property.id,
        label: label,
        value: switch (on) {
          true => l.on_state_on,
          false => l.on_state_off,
          null => DeviceStateRows.unknown,
        },
        tone: on ?? false ? DeviceStateTone.plain : DeviceStateTone.dim,
        state: control.stateOf(channel, property),
        onTap: property.isWritable
            ? () => control.set(channel, property, !(on ?? false))
            : null,
      ),
    ];
  }

  // --------------------------------------------------------------------------
  // OPTIONS
  // --------------------------------------------------------------------------

  /// The timer presets of a timer that takes any time, in minutes.
  static const List<int> _timerMinutes = [0, 30, 60, 120, 240, 480, 720];

  String? _timerPreset(String preset) =>
      switch (FanTimerPresetValue.fromValue(preset)) {
        final known? => FanUtils.getTimerPresetLabel(l, known),
        null => null,
      };

  /// The timer that switches [channel] off, as [label] or just "Timer".
  List<DeviceStateRow> timer(ChannelView channel, {String? label}) {
    final property = channel.propertyOf(DevicesModulePropertyCategory.timer);
    if (property == null) return const [];
    if (property.format is StringListFormatType) {
      return value(
        channel,
        DevicesModulePropertyCategory.timer,
        label ?? l.device_timer,
        _timerPreset,
      );
    }

    final time = control.number(channel, property);
    // Seconds, unless the device counts otherwise.
    final perMinute = switch (property.unit?.toLowerCase()) {
      'min' || 'minute' || 'minutes' || 'm' => 1.0,
      'h' || 'hour' || 'hours' => 1 / 60,
      _ => 60.0,
    };
    final declared = _rangeOf(property, max: 720 * perMinute);
    // The gateway refuses what the type cannot hold, as a day in a ushort.
    final most = _mostOf(property.dataType);
    final range = (
      min: declared.min,
      max: most != null && most < declared.max ? most : declared.max,
    );
    // The longest time the device takes: the range's last step.
    final unit = _timerUnit(property);
    final longest = unit == null
        ? range.max
        : range.min + ((range.max - range.min) / unit + 1e-6).floor() * unit;
    String format(double value) =>
        FanUtils.formatMinutes(l, (value / perMinute).ceil());

    return [
      DeviceStateRow(
        id: property.id,
        label: label ?? l.device_timer,
        value: time == null ? DeviceStateRows.unknown : format(time),
        tone: time == null || time == 0
            ? DeviceStateTone.dim
            : DeviceStateTone.plain,
        state: control.stateOf(channel, property),
        choice: property.isWritable
            ? DeviceStateChoice(
                options: [
                  for (final minutes in _timerMinutes)
                    if (_takes(unit, range, minutes * perMinute))
                      (
                        id: '${_whole(minutes * perMinute)}',
                        label: FanUtils.formatMinutes(l, minutes),
                      ),
                ],
                selected: time == null ? null : '${_whole(time)}',
                onChosen: (id) => control.set(channel, property, num.parse(id)),
                other: l.device_timer_other,
              )
            : null,
        slider: property.isWritable
            ? DeviceStateSlider(
                value: time ?? range.min,
                min: range.min,
                max: longest,
                // By minutes when they are whole steps of the device.
                step: _timerStep(
                  unit == null || perMinute % unit == 0 ? perMinute : unit,
                  (range.min, longest),
                ),
                label: label ?? l.device_timer,
                format: format,
                endsOnMax: true,
                onChanged: (value) => control.set(
                  channel,
                  property,
                  _onGrid(value, unit, range.min),
                ),
              )
            : null,
      ),
    ];
  }

  /// The most a whole number of [type] holds; null for no limit to mind.
  static double? _mostOf(DevicesModuleDataType type) => switch (type) {
    DevicesModuleDataType.char => 127,
    DevicesModuleDataType.uchar => 255,
    DevicesModuleDataType.short => 32767,
    DevicesModuleDataType.ushort => 65535,
    _ => null,
  };

  /// [value] on the grid of [unit] from [min], so a step of a minute in
  /// hours is sent whole and not cut to a few decimals.
  static num _onGrid(double value, double? unit, double min) {
    if (unit == null) return _whole(value);
    final exact = min + ((value - min) / unit).round() * unit;

    return exact == exact.roundToDouble() ? exact.toInt() : exact;
  }

  /// The most stops the timer's slider has: a day by five minutes.
  static const int _timerStops = 288;

  /// The step a timer is set by: the device's own, or a whole one for a
  /// whole number; null for any value.
  static double? _timerUnit(ChannelPropertyView property) {
    final own = property.step ?? 0;
    if (own > 0) return own;

    return switch (property.dataType) {
      DevicesModuleDataType.char ||
      DevicesModuleDataType.uchar ||
      DevicesModuleDataType.short ||
      DevicesModuleDataType.ushort ||
      DevicesModuleDataType.valueInt ||
      DevicesModuleDataType.uint => 1,
      _ => null,
    };
  }

  /// The slider's step for a timer: [unit] times the first of a few round counts that keeps a long range
  /// to [_timerStops] stops a finger can pick.
  static double _timerStep(double unit, (double, double) range) {
    final (min, max) = range;
    final stops = (max - min) / unit;
    for (final times in const [1, 5, 10, 15, 30, 60]) {
      if (stops / times <= _timerStops) return unit * times;
    }

    return unit * (stops / _timerStops).ceil();
  }

  /// Whether a timer set by [unit] takes [value]: in its [range] and on a
  /// step, which counts from the start of the range.
  static bool _takes(
    double? unit,
    ({double min, double max}) range,
    double value,
  ) {
    if (value < range.min || value > range.max) return false;
    if (unit == null) return true;
    final steps = (value - range.min) / unit;

    return (steps - steps.round()).abs() < 1e-6;
  }

  List<DeviceStateRow> locked(ChannelView channel, {String? label}) => toggle(
    channel,
    DevicesModulePropertyCategory.locked,
    label ?? l.device_child_lock,
  );

  /// What a [fan] does besides its speed and mode.
  List<DeviceStateRow> fanMotion(ChannelView fan) => [
    ...toggle(fan, DevicesModulePropertyCategory.swing, l.device_oscillation),
    ...toggle(
      fan,
      DevicesModulePropertyCategory.naturalBreeze,
      l.device_natural_breeze,
    ),
    ...value(
      fan,
      DevicesModulePropertyCategory.direction,
      l.device_direction,
      (name) => switch (FanDirectionValue.fromValue(name)) {
        final known? => FanUtils.getDirectionLabel(l, known),
        null => null,
      },
    ),
  ];

  /// Everything the [fan] beside the device's own channel does. Its timer
  /// and lock name the fan where the device has its own as well. [canSet]
  /// tells whether its speed and mode can be set now: while it is on, unless
  /// told otherwise. The speed is left out with [withSpeed] off.
  List<DeviceStateRow> fanOptions(
    ChannelView fan, {
    bool? canSet,
    bool withSpeed = true,
  }) => [
    if (withSpeed)
      ...value(
        fan,
        DevicesModulePropertyCategory.speed,
        l.device_fan_speed,
        _speedLevel,
        canSet: canSet ?? isOn,
      ),
    ...value(
      fan,
      DevicesModulePropertyCategory.mode,
      l.device_fan_mode,
      _fanMode,
      canSet: canSet ?? isOn,
    ),
    ...fanMotion(fan),
    ...timer(
      fan,
      label: channel?.propertyOf(DevicesModulePropertyCategory.timer) == null
          ? null
          : l.device_fan_timer,
    ),
    ...locked(
      fan,
      label: channel?.propertyOf(DevicesModulePropertyCategory.locked) == null
          ? null
          : l.device_fan_lock,
    ),
  ];

  // --------------------------------------------------------------------------
  // HUMIDITY
  // --------------------------------------------------------------------------

  /// The target humidity as the hero's value, with what the room is at and
  /// what the device is [doing].
  DeviceStateHero humidityHero(
    DeviceView device, {
    required List<DeviceStateSegment> segments,
    String? doing,
  }) {
    final target = isOn
        ? channel?.propertyOf(DevicesModulePropertyCategory.humidity)
        : null;
    final asked = target == null ? null : control.number(channel!, target);
    final room = numberValueOf(
      channelOf(
        device,
        DevicesModuleChannelCategory.humidity,
      )?.propertyOf(DevicesModulePropertyCategory.humidity),
    );

    return DeviceStateHero(
      value: target == null
          ? powerText
          : asked == null
          ? DeviceStateRows.unknown
          : DeviceStateRows.number(asked, 1),
      unit: asked == null ? null : _unitOf(target!),
      caption: target == null ? null : l.device_target_humidity,
      isWord: target == null,
      dimmed: !isOn || target != null && asked == null,
      feedback: outcomeLine([
        if (room != null)
          l.device_state_now('${DeviceStateRows.number(room, 0)} %'),
        if (isOn) doing,
      ]),
      state: stateOf(const [
        DevicesModulePropertyCategory.humidity,
        DevicesModulePropertyCategory.mode,
      ]),
      segments: segments,
      slider: target == null
          ? null
          : slider(channel!, target, l.device_target_humidity),
      buttons: powerButtons,
    );
  }

  /// "50 %": the target humidity it is set to.
  String? get targetHumidity => switch (channel) {
    final channel? => _valueText(
      channel,
      channel.propertyOf(DevicesModulePropertyCategory.humidity),
      (_) => null,
    ),
    null => null,
  };

  /// The water tank: [alertText] while its [alert] is on, else how full it
  /// is, which needs attention where [warnsAt] says so.
  List<DeviceStateRow> waterTank({
    required DevicesModulePropertyCategory alert,
    required String alertText,
    required bool Function(num level) warnsAt,
  }) {
    final indicator = channel?.propertyOf(alert);
    final gauge = channel?.propertyOf(
      DevicesModulePropertyCategory.waterTankLevel,
    );
    final property = gauge ?? indicator;
    if (property == null) return const [];
    final alerts = boolValueOf(indicator);
    final level = numberValueOf(gauge);

    return [
      DeviceStateRow(
        id: property.id,
        label: l.humidifier_water_tank,
        value: alerts ?? false
            ? alertText
            : level != null
            ? '${DeviceStateRows.number(level, 0)} %'
            : alerts == null
            ? DeviceStateRows.unknown
            : l.sensor_enum_battery_status_ok,
        tone: (alerts ?? false) || level != null && warnsAt(level)
            ? DeviceStateTone.warning
            : alerts == null && level == null
            ? DeviceStateTone.dim
            : DeviceStateTone.ok,
      ),
    ];
  }
}
