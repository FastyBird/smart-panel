import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_permission_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/alarm.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/analog_input.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/battery.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/binary_input.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/button.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/camera.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/door.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/doorbell.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/electrical_power.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/heater.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/lock.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/outlet.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/robot_vacuum.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/switcher.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/valve.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_dehumidifier.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_humidifier.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_purifier.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/alarm.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/camera.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/door.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/doorbell.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/fan.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/generic.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/heating_unit.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/input_controller.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/lock.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/outlet.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/pump.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/robot_vacuum.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/sprinkler.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/switcher.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/valve.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/water_heater.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/temperature.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';

typedef Kind = DevicesModuleDeviceCategory;
typedef Ch = DevicesModuleChannelCategory;
typedef Prop = DevicesModulePropertyCategory;

const deviceId = 'device';

/// A property of a test channel: its category, value and how it is reported.
class P {
  const P(
    this.category,
    this.value, {
    this.unit,
    this.writable = false,
    this.name,
    this.at,
    this.format,
    this.step,
    this.dataType,
  });

  final Prop category;

  /// Null for a property that has reported nothing.
  final Object? value;
  final String? unit;
  final bool writable;
  final String? name;
  final DateTime? at;
  final FormatType? format;
  final double? step;

  /// The type the value tells when null.
  final DevicesModuleDataType? dataType;

  ChannelPropertyView build(String channel) {
    final id = '$channel-${category.json}';
    final permission = [
      writable
          ? DevicesModulePermissionType.rw
          : DevicesModulePermissionType.ro,
    ];
    final type =
        dataType ??
        switch (value) {
          bool() => DevicesModuleDataType.valueBool,
          num() => DevicesModuleDataType.float,
          String() => DevicesModuleDataType.valueEnum,
          _ => DevicesModuleDataType.unknown,
        };
    final state = value == null
        ? null
        : PropertyValueState(value: ValueType.fromJson(value), lastUpdated: at);

    return category == Prop.temperature
        ? TemperatureChannelPropertyView(
            id: id,
            type: 'test',
            channel: channel,
            category: category,
            permission: permission,
            dataType: type,
            unit: unit,
            format: format,
            step: step,
            valueState: state,
          )
        : ChannelPropertyView(
            id: id,
            type: 'test',
            channel: channel,
            category: category,
            name: name,
            permission: permission,
            dataType: type,
            unit: unit,
            format: format,
            step: step,
            valueState: state,
          );
  }
}

/// A channel [id] of [category] with [properties].
ChannelView channel(
  String id,
  Ch category,
  List<P> properties, {
  String? name,
}) {
  final built = [for (final p in properties) p.build(id)];

  return switch (category) {
    Ch.alarm => AlarmChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.analogInput => AnalogInputChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.battery => BatteryChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.binaryInput => BinaryInputChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.button => ButtonChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.camera => CameraChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.door => DoorChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.doorbell => DoorbellChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.electricalPower => ElectricalPowerChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.heater => HeaterChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.lock => LockChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.outlet => OutletChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.robotVacuum => RobotVacuumChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.switcher => SwitcherChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    Ch.valve => ValveChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
    _ => ChannelView(
      id: id,
      type: 'test',
      category: category,
      name: name,
      device: deviceId,
      properties: built,
    ),
  };
}

/// A device of [kind] with [channels].
DeviceView device(
  Kind kind,
  List<ChannelView> channels, {
  String name = 'Device',
  bool online = true,
}) => switch (kind) {
  Kind.alarm => AlarmDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.camera => CameraDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.door => DoorDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.doorbell => DoorbellDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.inputController => InputControllerDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.lock => LockDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.outlet => OutletDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.pump => PumpDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.robotVacuum => RobotVacuumDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.sprinkler => SprinklerDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.switcher => SwitcherDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.valve => ValveDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.airDehumidifier => AirDehumidifierDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.airHumidifier => AirHumidifierDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.airPurifier => AirPurifierDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.fan => FanDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.heatingUnit => HeatingUnitDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  Kind.waterHeater => WaterHeaterDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
  _ => GenericDeviceView(
    id: deviceId,
    type: 'test',
    category: kind,
    name: name,
    channels: channels,
    isOnline: online,
  ),
};

ChannelView battery({num level = 82, String status = 'ok'}) => channel(
  'battery',
  Ch.battery,
  [P(Prop.percentage, level, unit: '%'), P(Prop.status, status)],
);

ChannelView onOff(
  String id,
  Ch category,
  bool? on, {
  String? name,
  bool writable = true,
  DateTime? at,
  List<P> more = const [],
}) => channel(id, category, [
  P(Prop.valueOn, on, writable: writable, at: at),
  ...more,
], name: name);

ChannelView meter({num power = 42}) => channel('meter', Ch.electricalPower, [
  P(Prop.power, power, unit: 'W'),
  const P(Prop.voltage, 231.4, unit: 'V'),
]);

ChannelView energy() => channel('energy', Ch.electricalEnergy, [
  const P(Prop.consumption, 0.31, unit: 'kWh'),
]);

ChannelView leak(bool? wet) =>
    channel('leak', Ch.leak, [P(Prop.detected, wet)]);

ChannelView information() => channel('info', Ch.deviceInformation, const [
  P(Prop.manufacturer, 'FastyBird'),
  P(Prop.model, 'Gateway terminal with a long model name'),
  P(Prop.serialNumber, 'A1B2-C3D4-E5F6'),
  P(Prop.firmwareRevision, '2.4.1'),
  P(Prop.linkQuality, 61, unit: '%'),
  P(Prop.connectionType, 'wired'),
]);

DateTime ago(Duration duration) => DateTime.now().subtract(duration);

/// One typical device of every kind.
Map<Kind, DeviceView> samples() => {
  Kind.lock: device(Kind.lock, name: 'Front door lock', [
    channel('lock', Ch.lock, const [
      P(Prop.valueOn, true, writable: true),
      P(Prop.status, 'locked', writable: true),
      P(Prop.tampered, false),
    ]),
    channel('contact', Ch.contact, const [P(Prop.detected, false)]),
    battery(level: 64),
    information(),
  ]),
  Kind.door: device(Kind.door, name: 'Garage door', [
    channel('door', Ch.door, const [
      P(Prop.obstruction, false),
      P(Prop.status, 'closed'),
      P(Prop.position, 'close', writable: true),
      P(Prop.percentage, 0, unit: '%'),
      P(Prop.fault, 0),
    ]),
    battery(level: 91),
  ]),
  Kind.outlet: device(Kind.outlet, name: 'Desk outlet', [
    onOff('outlet', Ch.outlet, true),
    meter(),
    energy(),
  ]),
  Kind.switcher: device(Kind.switcher, name: 'Hallway wall switch', [
    onOff('ceiling', Ch.switcher, true, name: 'Ceiling'),
    onOff('wall', Ch.switcher, false, name: 'Wall lamp'),
  ]),
  Kind.pump: device(Kind.pump, name: 'Circulation pump', [
    onOff('pump', Ch.switcher, true),
    channel('flow', Ch.flow, const [P(Prop.rate, 0.72, unit: 'm³/h')]),
    meter(power: 38.5),
    leak(false),
  ]),
  Kind.robotVacuum: device(Kind.robotVacuum, name: 'Robot vacuum', [
    onOff(
      'vacuum',
      Ch.robotVacuum,
      false,
      more: const [P(Prop.status, 'charging'), P(Prop.mode, 'auto')],
    ),
    battery(level: 100, status: 'charging'),
    channel('filter', Ch.filter, const [P(Prop.lifeRemaining, 74, unit: '%')]),
  ]),
  Kind.sprinkler: device(Kind.sprinkler, name: 'Garden sprinkler', [
    onOff(
      'valve',
      Ch.valve,
      false,
      more: const [
        P(Prop.type, 'irrigation'),
        P(Prop.duration, 600, unit: 's', writable: true),
        P(Prop.mode, 'scheduled'),
      ],
    ),
    channel('humidity', Ch.humidity, const [P(Prop.humidity, 46, unit: '%')]),
  ]),
  Kind.valve: device(Kind.valve, name: 'Main water valve', [
    onOff('valve', Ch.valve, true, more: const [P(Prop.type, 'generic')]),
    leak(false),
    channel('flow', Ch.flow, const [P(Prop.rate, 0, unit: 'm³/h')]),
  ]),
  Kind.waterHeater: device(Kind.waterHeater, name: 'Water heater', [
    heater(),
    channel('water', Ch.temperature, const [
      P(Prop.temperature, 52, unit: '°C'),
    ]),
    energy(),
  ]),
  Kind.heatingUnit: device(Kind.heatingUnit, name: 'Bedroom radiator', [
    heater(
      target: 23,
      range: (5, 30),
      output: P(
        Prop.position,
        'half',
        writable: true,
        format: StringListFormatType(const [
          'closed',
          'quarter',
          'half',
          'three_quarter',
          'open',
        ]),
      ),
    ),
    channel('room', Ch.temperature, const [
      P(Prop.temperature, 21.2, unit: '°C'),
    ]),
    channel('window', Ch.contact, const [P(Prop.detected, true)]),
    energy(),
  ]),
  Kind.fan: device(Kind.fan, name: 'Standing fan', [
    fan(),
    channel('room', Ch.temperature, const [
      P(Prop.temperature, 21.4, unit: '°C'),
    ]),
  ]),
  Kind.airHumidifier: device(Kind.airHumidifier, name: 'Bedroom humidifier', [
    humidifier(),
    humidity(46),
  ]),
  Kind.airDehumidifier: device(Kind.airDehumidifier, name: 'Dehumidifier', [
    dehumidifier(),
    channel('fan', Ch.fan, [
      const P(Prop.valueOn, true, writable: true),
      P(
        Prop.speed,
        'medium',
        writable: true,
        format: StringListFormatType(['low', 'medium', 'high']),
      ),
    ]),
    humidity(58),
  ]),
  Kind.airPurifier: device(Kind.airPurifier, name: 'Air purifier', [
    fan(
      speed: P(
        Prop.speed,
        'low',
        writable: true,
        format: StringListFormatType(['low', 'medium', 'high']),
      ),
      modes: const ['auto', 'sleep', 'turbo'],
      mode: 'auto',
      more: const [P(Prop.locked, false, writable: true)],
    ),
    dust(12),
    channel('quality', Ch.airQuality, const [P(Prop.level, 'good')]),
    channel('filter', Ch.filter, const [
      P(Prop.lifeRemaining, 74, unit: '%'),
      P(Prop.status, 'good'),
    ]),
  ]),
  Kind.inputController: device(Kind.inputController, name: 'Panel buttons', [
    channel('f1', Ch.button, name: 'F1', [
      P(Prop.event, 'press', at: ago(const Duration(minutes: 2))),
    ]),
    channel('f2', Ch.button, const [P(Prop.event, null)], name: 'F2'),
    channel('door-in', Ch.binaryInput, const [
      P(Prop.state, true),
    ], name: 'Door input'),
    channel('supply', Ch.analogInput, const [
      P(Prop.value, 3.2, unit: 'V'),
    ], name: 'Supply'),
    battery(),
  ]),
  Kind.alarm: device(Kind.alarm, name: 'House alarm', [
    channel('alarm', Ch.alarm, const [
      P(Prop.state, 'armed_away', writable: true),
      P(Prop.alarmState, 'idle'),
      P(Prop.siren, false, writable: true),
      P(Prop.fault, 0),
    ]),
    battery(level: 100),
  ]),
  Kind.camera: device(Kind.camera, name: 'Driveway camera', [
    channel('camera', Ch.camera, const [
      P(Prop.status, 'available'),
      P(Prop.source, 'main'),
    ]),
    channel('motion', Ch.motion, const [P(Prop.detected, false)]),
    channel('microphone', Ch.microphone, const [
      P(Prop.active, true, writable: true),
    ]),
  ]),
  Kind.doorbell: device(Kind.doorbell, name: 'Front door bell', [
    channel('bell', Ch.doorbell, [
      P(Prop.event, 'single_press', at: ago(const Duration(minutes: 12))),
    ]),
    channel('lock', Ch.lock, const [P(Prop.status, 'locked')]),
    battery(level: 18, status: 'low'),
  ]),
  Kind.generic: device(Kind.generic, name: 'Gateway terminal', [
    channel('uptime', Ch.generic, const [
      P(Prop.generic, 12, unit: 'days'),
    ], name: 'Uptime'),
    information(),
  ]),
};

ChannelView heater({
  bool? on = true,
  num? target = 55,
  bool? heating = true,
  bool writable = true,
  DateTime? at,
  (num, num) range = (30, 80),
  double? step,
  P? output,
}) => channel('heater', Ch.heater, [
  P(Prop.valueOn, on, writable: writable),
  P(
    Prop.temperature,
    target,
    unit: '°C',
    writable: writable,
    at: at,
    format: NumberListFormatType([range.$1, range.$2]),
    step: step,
  ),
  P(Prop.status, heating),
  ?output,
]);

/// A fan with a [speed] in percent, its modes, and a timer in seconds.
ChannelView fan({
  bool? on = true,
  P? speed,
  List<String> modes = const ['manual', 'natural', 'sleep'],
  String? mode = 'manual',
  num? timer = 0,
  bool writable = true,
  List<P>? more,
}) => channel('fan', Ch.fan, [
  P(Prop.valueOn, on, writable: writable),
  speed ??
      P(
        Prop.speed,
        40,
        unit: '%',
        writable: writable,
        format: NumberListFormatType([0, 100]),
        step: 1,
      ),
  P(Prop.mode, mode, writable: writable, format: StringListFormatType(modes)),
  P(
    Prop.timer,
    timer,
    unit: 's',
    writable: writable,
    format: NumberListFormatType([0, 86400]),
    step: 60,
  ),
  ...more ??
      [
        P(Prop.swing, true, writable: writable),
        P(
          Prop.direction,
          'clockwise',
          writable: writable,
          format: StringListFormatType(['clockwise', 'counter_clockwise']),
        ),
      ],
]);

/// The target humidity of a (de)humidifier.
P _target(num? value, {required bool writable}) => P(
  Prop.humidity,
  value,
  unit: '%',
  writable: writable,
  format: NumberListFormatType([30, 80]),
  step: 1,
);

ChannelView humidifier({
  bool? on = true,
  num? target = 50,
  String? status = 'humidifying',
  bool? empty = false,
  num? tank,
  P? mist,
  bool writable = true,
}) => channel('humidifier', Ch.humidifier, [
  P(Prop.valueOn, on, writable: writable),
  _target(target, writable: writable),
  P(
    Prop.mode,
    'auto',
    writable: writable,
    format: StringListFormatType(['auto', 'manual', 'sleep']),
  ),
  P(Prop.status, status),
  P(Prop.waterTankEmpty, empty),
  if (tank != null) P(Prop.waterTankLevel, tank, unit: '%'),
  mist ??
      P(
        Prop.mistLevel,
        'medium',
        writable: writable,
        format: StringListFormatType(['off', 'low', 'medium', 'high']),
      ),
  P(Prop.warmMist, false, writable: writable),
  P(
    Prop.timer,
    'off',
    writable: writable,
    format: StringListFormatType(['off', '1h', '2h', '4h']),
  ),
  P(Prop.locked, false, writable: writable),
]);

ChannelView dehumidifier({
  bool? on = true,
  num? target = 50,
  String? status = 'dehumidifying',
  bool? full = false,
  num? tank = 80,
  bool? defrosting = false,
}) => channel('dehumidifier', Ch.dehumidifier, [
  P(Prop.valueOn, on, writable: true),
  _target(target, writable: true),
  P(
    Prop.mode,
    'auto',
    writable: true,
    format: StringListFormatType(['auto', 'continuous', 'laundry']),
  ),
  P(Prop.status, status),
  P(Prop.waterTankFull, full),
  P(Prop.waterTankLevel, tank, unit: '%'),
  P(Prop.defrostActive, defrosting),
  P(
    Prop.timer,
    0,
    unit: 's',
    writable: true,
    format: NumberListFormatType([0, 86400]),
  ),
]);

ChannelView humidity(num? value) =>
    channel('humidity', Ch.humidity, [P(Prop.humidity, value, unit: '%')]);

ChannelView dust(num? density, {String mode = 'pm2_5'}) => channel(
  'dust',
  Ch.airParticulate,
  [P(Prop.concentration, density, unit: 'µg/m³'), P(Prop.mode, mode)],
);

/// [channel] as it is before it has reported anything.
ChannelView emptied(ChannelView view) => channel(view.id, view.category, [
  for (final property in view.properties)
    P(
      property.category,
      null,
      writable: property.isWritable,
      unit: property.unit,
      format: property.format,
      step: property.step,
    ),
], name: view.hasName ? view.name : null);
