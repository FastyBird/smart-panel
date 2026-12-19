import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:flutter/foundation.dart';

import '../devices/presentation/device_details/device_state_fixtures.dart';

/// The devices the test sets.
class FakeDevices extends ChangeNotifier implements DevicesService {
  final Map<String, DeviceView> _devices = {};

  void set(DeviceView device) {
    _devices[device.id] = device;
    notifyListeners();
  }

  void remove(String id) {
    _devices.remove(id);
    notifyListeners();
  }

  @override
  DeviceView? getDevice(String id) => _devices[id];

  /// Whether anyone still listens.
  bool get isListenedTo => hasListeners;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A device of [category] with the camera channels [cameras].
DeviceView cameraDevice(
  String id, {
  Kind category = Kind.camera,
  String? name,
  bool online = true,
  List<String> cameras = const [],
}) => DeviceView(
  id: id,
  type: 'test',
  category: category,
  name: name ?? id,
  isOnline: online,
  channels: [for (final id in cameras) channel(id, Ch.camera, const [])],
);

DeviceView doorbell(
  String id, {
  String? name,
  bool online = true,
  List<String> cameras = const ['camera'],
}) => cameraDevice(
  id,
  category: Kind.doorbell,
  name: name,
  online: online,
  cameras: cameras,
);
