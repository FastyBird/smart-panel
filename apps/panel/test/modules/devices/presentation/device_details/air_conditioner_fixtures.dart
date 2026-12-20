import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_permission_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/cooler.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/fan.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/heater.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/temperature.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_conditioner.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/mode.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/on.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/speed.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/status.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/swing.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/temperature.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/timer.dart';

typedef _Channel = DevicesModuleChannelCategory;
typedef _Property = DevicesModulePropertyCategory;

const airConditionerId = 'ac-1';

const _readWrite = [DevicesModulePermissionType.rw];
const _readOnly = [DevicesModulePermissionType.ro];

PropertyValueState? _state(Object? value) =>
    value == null ? null : PropertyValueState(value: ValueType.fromJson(value));

OnChannelPropertyView _on(String channel, bool value) => OnChannelPropertyView(
  id: '$channel-on',
  type: 'on',
  channel: channel,
  category: _Property.valueOn,
  permission: _readWrite,
  dataType: DevicesModuleDataType.valueBool,
  valueState: _state(value),
);

TemperatureChannelPropertyView _temperature(
  String channel,
  double value, {
  bool writable = true,
}) => TemperatureChannelPropertyView(
  id: '$channel-temperature',
  type: 'temperature',
  channel: channel,
  category: _Property.temperature,
  permission: writable ? _readWrite : _readOnly,
  dataType: DevicesModuleDataType.float,
  unit: '°C',
  format: NumberListFormatType([16, 30]),
  valueState: _state(value),
);

StatusChannelPropertyView _status(String channel, bool value) =>
    StatusChannelPropertyView(
      id: '$channel-status',
      type: 'status',
      channel: channel,
      category: _Property.status,
      permission: _readOnly,
      dataType: DevicesModuleDataType.valueBool,
      valueState: _state(value),
    );

/// An air conditioner with its fan. [levels] are the names of its speeds;
/// null for a speed in percent. [modes] are its fan's modes, none without.
AirConditionerDeviceView airConditioner({
  bool heater = true,
  bool heaterOn = false,
  bool coolerOn = true,
  bool cooling = true,
  bool fanOn = true,
  Object? speed = 'low',
  List<String>? levels = const ['low', 'medium', 'high', 'auto'],
  List<String>? modes,
  String? mode = 'manual',
  bool fanWritable = true,
  bool swing = false,
  num timer = 0,
  List<ChannelView> more = const [],
  bool online = true,
  String name = 'Living room AC',
}) {
  final permission = fanWritable ? _readWrite : _readOnly;

  return AirConditionerDeviceView(
    id: airConditionerId,
    type: 'air_conditioner',
    category: DevicesModuleDeviceCategory.airConditioner,
    name: name,
    isOnline: online,
    channels: [
      CoolerChannelView(
        id: 'cooler',
        type: 'cooler',
        category: _Channel.cooler,
        device: airConditionerId,
        properties: [
          _on('cooler', coolerOn),
          _temperature('cooler', 24),
          _status('cooler', cooling),
        ],
      ),
      if (heater)
        HeaterChannelView(
          id: 'heater',
          type: 'heater',
          category: _Channel.heater,
          device: airConditionerId,
          properties: [
            _on('heater', heaterOn),
            _temperature('heater', 20),
            _status('heater', false),
          ],
        ),
      FanChannelView(
        id: 'fan',
        type: 'fan',
        category: _Channel.fan,
        device: airConditionerId,
        properties: [
          _on('fan', fanOn),
          SpeedChannelPropertyView(
            id: 'fan-speed',
            type: 'speed',
            channel: 'fan',
            category: _Property.speed,
            permission: permission,
            dataType: levels == null
                ? DevicesModuleDataType.uchar
                : DevicesModuleDataType.valueEnum,
            unit: levels == null ? '%' : null,
            format: levels == null
                ? NumberListFormatType([0, 100])
                : StringListFormatType(levels),
            step: levels == null ? 1 : null,
            valueState: _state(speed),
          ),
          if (modes != null)
            ModeChannelPropertyView(
              id: 'fan-mode',
              type: 'mode',
              channel: 'fan',
              category: _Property.mode,
              permission: permission,
              dataType: DevicesModuleDataType.valueEnum,
              format: StringListFormatType(modes),
              valueState: _state(mode),
            ),
          SwingChannelPropertyView(
            id: 'fan-swing',
            type: 'swing',
            channel: 'fan',
            category: _Property.swing,
            permission: permission,
            dataType: DevicesModuleDataType.valueBool,
            valueState: _state(swing),
          ),
          TimerChannelPropertyView(
            id: 'fan-timer',
            type: 'timer',
            channel: 'fan',
            category: _Property.timer,
            permission: permission,
            dataType: DevicesModuleDataType.uint,
            unit: 's',
            format: NumberListFormatType([0, 86400]),
            valueState: _state(timer),
          ),
        ],
      ),
      TemperatureChannelView(
        id: 'room',
        type: 'temperature',
        category: _Channel.temperature,
        device: airConditionerId,
        properties: [_temperature('room', 26.5, writable: false)],
      ),
      ...more,
    ],
  );
}
