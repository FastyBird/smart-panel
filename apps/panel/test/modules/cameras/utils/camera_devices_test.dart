import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/cameras/utils/camera_devices.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import '../../devices/presentation/device_details/device_state_fixtures.dart';

class _Devices extends Mock implements DevicesService {}

void main() {
  setUpAll(() => registerFallbackValue(Kind.camera));

  DeviceView view(
    String id,
    String name,
    Kind kind, [
    List<Ch> channels = const [],
  ]) => DeviceView(
    id: id,
    type: 'test',
    category: kind,
    name: name,
    channels: [for (final c in channels) channel('$id-${c.json}', c, const [])],
  );

  test('cameras are the cameras and the doorbells that have one, by name', () {
    final all = [
      view('1', 'garage', Kind.camera),
      view('2', 'Front door', Kind.doorbell, [Ch.doorbell, Ch.camera]),
      view('3', 'Back door', Kind.doorbell, [Ch.doorbell]),
      view('5', 'Yard', Kind.camera, [Ch.camera]),
      view('4', 'Yard', Kind.camera, [Ch.camera]),
      view('6', 'Lamp', Kind.outlet, [Ch.camera]),
    ];
    final devices = _Devices();
    when(() => devices.getDevicesByCategory(any())).thenAnswer(
      (i) =>
          all.where((d) => d.category == i.positionalArguments.first).toList(),
    );

    expect(cameraDevicesOf(devices).map((d) => d.id), ['2', '1', '4', '5']);
  });

  group('detections', () {
    List<String> labels(List<ChannelView> channels) => [
      for (final detection in activeDetectionsOf(device(Kind.camera, channels)))
        detection.label(AppLocalizationsEn()),
    ];
    ChannelView object(String? type, Object? detected, [String id = 'o']) =>
        channel('$id-$type', Ch.objectDetection, [
          P(Prop.detected, detected),
          P(Prop.objectType, type),
        ]);
    ChannelView motion(Object? detected) =>
        channel('motion', Ch.motion, [P(Prop.detected, detected)]);

    test('only what is detected now', () {
      expect(labels([motion(false), object('person', false)]), isEmpty);
      expect(labels([motion(null), object('person', null)]), isEmpty);
      expect(labels([motion(true), object('person', false)]), ['Motion']);
    });

    test('nothing while the device is offline', () {
      expect(
        activeDetectionsOf(device(Kind.camera, [motion(true)], online: false)),
        isEmpty,
      );
    });

    test('every kind of object has a name; motion says nothing more', () {
      expect(
        labels([
          motion(true),
          for (final type in [
            null,
            'unknown',
            'face',
            'license_plate',
            'package',
            'animal',
            'vehicle',
            'person',
          ])
            object(type, true),
          object('person', true, 'second'),
        ]),
        [
          'Person',
          'Vehicle',
          'Animal',
          'Package',
          'License plate',
          'Face',
          'Object',
        ],
      );
    });

    test('other channels that detect something do not count', () {
      expect(
        labels([
          channel('smoke', Ch.smoke, const [P(Prop.detected, true)]),
        ]),
        isEmpty,
      );
    });
  });
}
