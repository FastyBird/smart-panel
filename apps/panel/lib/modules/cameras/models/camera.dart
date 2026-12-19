import 'package:fastybird_smart_panel/api/models/cameras_module_data_camera.dart';
import 'package:flutter/foundation.dart';

/// One picture a camera offers: the stream qualities of one camera channel
/// all show the same.
@immutable
class CameraPicture {
  const CameraPicture({this.profileId, this.channelId});

  /// What to ask the backend for; null for the camera's default picture,
  /// which all panels share.
  final String? profileId;

  /// The device channel it belongs to; its name is the picture's label.
  final String? channelId;

  @override
  bool operator ==(Object other) =>
      other is CameraPicture &&
      other.profileId == profileId &&
      other.channelId == channelId;

  @override
  int get hashCode => Object.hash(profileId, channelId);
}

/// What can be shown of a camera or a doorbell.
@immutable
class CameraModel {
  const CameraModel({
    required this.deviceId,
    required this.hasPictures,
    this.pictures = const [],
  });

  /// One picture per distinct channel of the camera's profiles; the first is
  /// the default one.
  factory CameraModel.fromData(CamerasModuleDataCamera data) {
    if (!data.liveView) {
      return CameraModel(deviceId: data.deviceId, hasPictures: false);
    }

    final channels = <String?>{};
    final pictures = <CameraPicture>[
      for (final profile in data.profiles)
        if (channels.add(profile.channelId))
          CameraPicture(
            profileId: channels.length == 1 ? null : profile.id,
            channelId: profile.channelId,
          ),
    ];

    return CameraModel(
      deviceId: data.deviceId,
      hasPictures: true,
      pictures: pictures.isEmpty ? const [CameraPicture()] : pictures,
    );
  }

  final String deviceId;

  /// Whether the device's integration provides pictures at all.
  final bool hasPictures;

  /// Never empty when [hasPictures].
  final List<CameraPicture> pictures;

  @override
  bool operator ==(Object other) =>
      other is CameraModel &&
      other.deviceId == deviceId &&
      other.hasPictures == hasPictures &&
      listEquals(other.pictures, pictures);

  @override
  int get hashCode =>
      Object.hash(deviceId, hasPictures, Object.hashAll(pictures));
}
