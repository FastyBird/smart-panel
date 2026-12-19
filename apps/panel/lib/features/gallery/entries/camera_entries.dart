import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_sections.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_tile.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_poller.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:flutter/material.dart';

/// UP-13: a camera's picture in every state and the tile of the Cameras tab.
/// The pictures are drawn here: the gallery downloads none.
const List<GalleryEntry> cameraEntries = [
  GalleryEntry(
    title: 'Snapshot: new, with its age, loading, no image',
    builder: _snapshots,
  ),
  GalleryEntry(
    title: 'Snapshot in a narrow space: icons alone',
    builder: _narrowSnapshots,
  ),
  GalleryEntry(
    title: 'Camera tile: calm, detecting, offline, without pictures',
    builder: _tiles,
  ),
];

const _minute = Duration(minutes: 2);

Widget _wrap(double width, double height, List<Widget> children) => Wrap(
  spacing: AppSpacings.pMd,
  runSpacing: AppSpacings.pMd,
  children: [
    for (final child in children)
      SizedBox(
        width: AppSpacings.scale(width),
        height: AppSpacings.scale(height),
        child: child,
      ),
  ],
);

/// Stands in for a camera's picture.
class _Picture extends StatelessWidget {
  const _Picture();

  @override
  Widget build(BuildContext context) {
    final family = ThemeColorFamily.get(
      Theme.of(context).brightness,
      ThemeColors.indigo,
    );

    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [family.soft, family.base],
        ),
      ),
    );
  }
}

CameraSnapshotFrame _frame(SnapshotStatus status, {Duration? age}) =>
    CameraSnapshotFrame(
      semanticLabel: 'Front door',
      status: status,
      age: age,
      image: status == SnapshotStatus.ready ? const _Picture() : null,
    );

Widget _snapshots(BuildContext context) => _wrap(176, 99, [
  _frame(SnapshotStatus.ready),
  _frame(SnapshotStatus.ready, age: _minute),
  _frame(SnapshotStatus.loading),
  _frame(SnapshotStatus.unsupported),
]);

Widget _narrowSnapshots(BuildContext context) => _wrap(80, 45, [
  _frame(SnapshotStatus.ready, age: _minute),
  _frame(SnapshotStatus.failed),
]);

DeviceView _camera(
  String name, {
  bool online = true,
  List<String> detects = const [],
}) => DeviceView(
  id: name,
  type: 'gallery',
  category: DevicesModuleDeviceCategory.camera,
  name: name,
  isOnline: online,
  channels: [
    for (final type in detects)
      ChannelView(
        id: type,
        type: 'gallery',
        category: DevicesModuleChannelCategory.objectDetection,
        device: name,
        properties: [
          _property(type, DevicesModulePropertyCategory.detected, true),
          _property(type, DevicesModulePropertyCategory.objectType, type),
        ],
      ),
  ],
);

ChannelPropertyView _property(
  String channel,
  DevicesModulePropertyCategory category,
  Object value,
) => ChannelPropertyView(
  id: '$channel-${category.json}',
  type: 'gallery',
  channel: channel,
  category: category,
  permission: const [],
  dataType: value is bool
      ? DevicesModuleDataType.valueBool
      : DevicesModuleDataType.valueEnum,
  valueState: PropertyValueState(value: ValueType.fromJson(value)),
);

void _none() {}

Widget _tiles(BuildContext context) => _wrap(176, 128, [
  CameraTile(
    device: _camera('Yard'),
    picture: _frame(SnapshotStatus.ready),
    onTap: _none,
  ),
  CameraTile(
    device: _camera('Driveway', detects: const ['person', 'vehicle']),
    picture: _frame(SnapshotStatus.ready),
    onTap: _none,
  ),
  CameraTile(
    device: _camera('Garage', online: false),
    picture: _frame(SnapshotStatus.ready, age: _minute),
    onTap: _none,
  ),
  CameraTile(
    device: _camera('A camera with a long name, without pictures'),
    picture: _frame(SnapshotStatus.unsupported),
    onTap: _none,
  ),
]);
