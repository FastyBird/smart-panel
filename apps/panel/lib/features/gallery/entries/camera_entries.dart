import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_scope.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_sections.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_layout.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_tile.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_poller.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/doorbell_ring_view.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// UP-13 and UP-14: a camera's picture in every state, the tile of the Cameras
/// tab, the doorbell ring and the picture on a security alert.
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
  GalleryEntry(title: 'Doorbell ring: with a picture', builder: _ring),
  GalleryEntry(title: 'Doorbell ring: without pictures', builder: _ringBell),
  GalleryEntry(title: 'Security alert: with its camera', builder: _alert),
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

Widget _ring(BuildContext context) =>
    _ringSample(context, 'Front door', _frame(SnapshotStatus.ready));

Widget _ringBell(BuildContext context) =>
    _ringSample(context, 'Garden gate', null);

/// As high as most of the canvas. Gallery buttons do nothing.
Widget _ringSample(BuildContext context, String name, Widget? picture) {
  final scope = GalleryScope.of(context);

  return IgnorePointer(
    child: SizedBox(
      height: AppSpacings.scale(
        scope.canvas.sizeFor(scope.orientation).height * 0.9,
      ),
      child: DoorbellRingLayout(
        name: name,
        rangAt: DateTime(2026, 1, 1, 21, 47),
        picture: picture,
        onOpen: _none,
        onDismiss: _none,
        sizeClass: scope.sizeClass,
      ),
    ),
  );
}

Widget _alert(BuildContext context) {
  final l = AppLocalizations.of(context)!;

  return IgnorePointer(
    child: ConstrainedBox(
      constraints: BoxConstraints(maxWidth: AppSpacings.scale(480)),
      child: ColoredBox(
        color: AppScrim.color,
        child: OverlayCardLayout(
          title: 'Person detected',
          icon: MdiIcons.shieldAlert,
          scheme: OverlayColorScheme.error,
          alert: true,
          media: _frame(SnapshotStatus.ready),
          rows: [
            OverlayRow(
              icon: MdiIcons.cctv,
              label: (_) => 'Person detected',
              detail: (_) => 'Front door · 21:47',
            ),
          ],
          rowTotal: 1,
          actions: [
            OverlayAction(
              label: (_) => l.security_overlay_open_security,
              onPressed: _none,
              style: OverlayActionStyle.outlined,
            ),
            OverlayAction(
              label: (_) => l.security_overlay_acknowledge,
              onPressed: _none,
            ),
          ],
          sizeClass: GalleryScope.of(context).sizeClass,
        ),
      ),
    ),
  );
}
