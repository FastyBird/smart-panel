import 'package:fastybird_smart_panel/features/wall_panel_probe/inventory.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('API 27 separates advertising, permissions and safe samples', () {
    final report = WallPanelInventory(PanelOs.android, {
      'api': 27,
      'release': '8.1.0',
      'abis': ['armeabi-v7a', 'arm64-v8a'],
      'memoryClassMiB': 128,
      'totalRamMiB': 1024,
      'freeDataMiB': 0,
      'physicalPx': [480, 480],
      'usablePx': [480, 432],
      'densityDpi': 160,
      'touch': 'advertised',
      'multiTouch': 'missing',
      'sensorTypes': [1, 5, 8],
      'light': 'advertised',
      'lightLux': 0.0,
      'proximity': 'advertised',
      'proximityCm': 'noSample',
      'audioOutput': 'advertised',
      'musicVolumeIndex': 3,
      'microphone': 'advertised',
      'recordAudio': 'denied',
      'windowBrightness': -1.0,
      'keepScreenOn': false,
      'interactive': true,
      'turnScreenOnApi': 'advertised',
      'homeRole': 'unsupported',
    });
    expect(report.format(), '''
os = android
api = readable 27
release = readable 8.1.0
abis = readable [armeabi-v7a, arm64-v8a]
memoryClassMiB = readable 128
totalRamMiB = readable 1024
freeDataMiB = readable 0
physicalPx = readable [480, 480]
usablePx = readable [480, 432]
densityDpi = readable 160
touch = advertised
multiTouch = missing
sensorTypes = readable [accelerometer, light, proximity]
light = advertised
lightLux = readable 0.0
proximity = advertised
proximityCm = noSample
audioOutput = advertised
musicVolumeIndex = readable 3
microphone = advertised
recordAudio = denied
windowBrightness = readable -1.0
keepScreenOn = readable false
interactive = readable true
turnScreenOnApi = advertised
homeRole = unsupported''');
  });

  test('partial or invalid data never becomes a negative or a sample', () {
    final report = WallPanelInventory(PanelOs.android, {
      'light': 'advertised',
      'lightLux': 'denied',
      'proximityCm': 0.0,
      'physicalPx': [0, 480],
      'audioOutput': 'readable',
      'interactive': 1,
      'recordAudio': 'granted',
    });
    final fields = report.readings;
    expect(fields[InventoryField.lightLux]?.state, InventoryState.denied);
    expect(fields[InventoryField.proximityCm]?.sample, 0.0);
    expect(fields[InventoryField.recordAudio]?.state, InventoryState.granted);
    for (final key in [
      InventoryField.homeRole,
      InventoryField.api,
      InventoryField.physicalPx,
      InventoryField.audioOutput,
      InventoryField.interactive,
      InventoryField.microphone,
    ]) {
      expect(fields[key], (state: InventoryState.unknown, sample: null));
    }
    for (final invalid in [double.nan, double.infinity, -1, 'readable']) {
      final reading = WallPanelInventory(PanelOs.android, {
        'lightLux': invalid,
        'proximityCm': invalid,
      });
      expect(
        reading.readings[InventoryField.lightLux]?.state,
        InventoryState.unknown,
      );
      expect(
        reading.readings[InventoryField.proximityCm]?.state,
        InventoryState.unknown,
      );
    }
  });

  test(
    'closed schema drops private keys and data embedded in allowed fields',
    () {
      const private = {
        'serial': 'NS123456789',
        'mac': 'AA:BB:CC:DD:EE:FF',
        'ssid': 'Example family home',
        'ip': '10.0.0.4',
        'ipv6': '2001:db8::1',
        'token': 'Bearer test-token',
        'owner': 'example@example.org',
        'deviceId': 'c8372fda-5ae7-48f6-8c81-2694798a014a',
      };
      final empty = WallPanelInventory(PanelOs.android).format();
      for (final secret in private.values) {
        final report = WallPanelInventory(PanelOs.android, {
          ...private,
          for (final key in InventoryField.values) key.name: secret,
          'physicalPx': [480, secret],
          'sensorTypes': [secret, 0x10000, private],
          'abis': [secret, private],
        });
        expect(report.format(), empty);
      }
      final mixed = WallPanelInventory(PanelOs.android, {
        'abis': ['arm64-v8a', ...private.values],
        'sensorTypes': [5, ...private.values, 123456789],
        'release': '8.1.0\nuser@example.org',
      });
      expect(mixed.readings[InventoryField.abis]?.sample, ['arm64-v8a']);
      expect(mixed.readings[InventoryField.sensorTypes]?.sample, [5]);
      expect(mixed.readings[InventoryField.release]?.sample, isNull);
    },
  );

  test('non-Android and unknown records cannot inherit Android evidence', () {
    const stale = {'api': 27, 'touch': 'advertised', 'lightLux': 1};
    expect(WallPanelInventory(PanelOs.other, stale).format(), 'os = other');
    expect(WallPanelInventory(PanelOs.unknown, stale).format(), 'os = unknown');
  });
}
