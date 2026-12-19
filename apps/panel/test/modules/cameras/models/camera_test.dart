import 'package:fastybird_smart_panel/api/models/cameras_module_data_camera.dart';
import 'package:fastybird_smart_panel/api/models/cameras_module_data_stream_profile.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:flutter_test/flutter_test.dart';

CamerasModuleDataStreamProfile _profile(String id, String? channel) =>
    CamerasModuleDataStreamProfile(
      id: id,
      channelId: channel,
      width: null,
      height: null,
      fps: null,
      videoCodec: null,
      audioCodec: null,
      available: true,
      unavailableReason: null,
    );

CameraModel _camera(
  List<CamerasModuleDataStreamProfile> profiles, {
  bool liveView = true,
}) => CameraModel.fromData(
  CamerasModuleDataCamera(
    deviceId: 'door',
    name: 'Front door',
    category: 'doorbell',
    type: 'test',
    liveView: liveView,
    profiles: profiles,
  ),
);

void main() {
  test('one picture per camera channel; the first is the default one', () {
    final camera = _camera([
      _profile('high', 'A'),
      _profile('medium', 'A'),
      _profile('low', 'A'),
      _profile('package', 'B'),
    ]);

    expect(camera.deviceId, 'door');
    expect(camera.hasPictures, isTrue);
    expect(camera.pictures, const [
      CameraPicture(channelId: 'A'),
      CameraPicture(profileId: 'package', channelId: 'B'),
    ]);
  });

  test('without profiles there is the default picture', () {
    expect(_camera(const []).pictures, const [CameraPicture()]);
  });

  test('a camera without live view has no picture', () {
    final camera = _camera([_profile('high', 'A')], liveView: false);

    expect(camera.hasPictures, isFalse);
    expect(camera.pictures, isEmpty);
  });
}
