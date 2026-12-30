/// The platform on which the diagnostic ran. An unidentified system stays
/// unknown. Neither a vendor label nor a successful run qualifies a unit.
enum PanelOs { android, other, unknown }

enum InventoryState {
  advertised,
  readable,
  granted,
  denied,
  missing,
  noSample,
  unsupported,
  unknown,
}

typedef InventoryReading = ({InventoryState state, Object? sample});

/// Fixed channel keys. A feature flag is independent of its corresponding
/// sample, e.g. [light] may be missing even when [lightLux] is readable.
enum InventoryField {
  api,
  release,
  abis,
  memoryClassMiB,
  totalRamMiB,
  freeDataMiB,
  physicalPx,
  usablePx,
  densityDpi,
  touch,
  multiTouch,
  sensorTypes,
  light,
  lightLux,
  proximity,
  proximityCm,
  audioOutput,
  musicVolumeIndex,
  microphone,
  recordAudio,
  windowBrightness,
  keepScreenOn,
  interactive,
  turnScreenOnApi,
  homeRole;

  InventoryReading _parse(Object? raw) {
    final sample = switch (this) {
      api => raw is int && raw > 0 && raw < 100 ? raw : null,
      release => raw is String && _release.hasMatch(raw) ? raw : null,
      abis => _abis(raw),
      memoryClassMiB ||
      totalRamMiB ||
      densityDpi => raw is int && raw > 0 && raw <= 1048576 ? raw : null,
      freeDataMiB || musicVolumeIndex =>
        raw is int && raw >= 0 && raw <= 0x7fffffff ? raw : null,
      physicalPx || usablePx => _pixels(raw),
      sensorTypes => _types(raw),
      lightLux || proximityCm =>
        raw is num && raw.isFinite && raw >= 0 && raw <= 1e9 ? raw : null,
      windowBrightness =>
        raw is num && (raw == -1 || (raw >= 0 && raw <= 1)) ? raw : null,
      keepScreenOn || interactive => raw is bool ? raw : null,
      _ => null,
    };
    if (sample != null) {
      return (state: InventoryState.readable, sample: sample);
    }

    // Never accept "readable" from the wire or stringify arbitrary objects.
    final state = switch (raw) {
      'denied' => InventoryState.denied,
      'unsupported' => InventoryState.unsupported,
      'missing' => InventoryState.missing,
      'advertised' when _flags.contains(this) => InventoryState.advertised,
      'granted' when this == recordAudio => InventoryState.granted,
      'noSample' when this == lightLux || this == proximityCm =>
        InventoryState.noSample,
      _ => InventoryState.unknown,
    };
    return (state: state, sample: null);
  }

  static const _flags = {
    touch,
    multiTouch,
    light,
    proximity,
    audioOutput,
    microphone,
    turnScreenOnApi,
    homeRole,
  };

  static final _release = RegExp(r'^\d{1,2}(\.\d{1,2}){0,2}$');

  static List<String>? _abis(Object? raw) {
    const known = {
      'armeabi',
      'armeabi-v7a',
      'arm64-v8a',
      'x86',
      'x86_64',
      'mips',
      'mips64',
      'riscv64',
    };
    if (raw is! List) return null;
    final values = raw.whereType<String>().where(known.contains).toSet();
    return values.isEmpty ? null : List.unmodifiable(values);
  }

  static List<int>? _pixels(Object? raw) {
    if (raw case [
      int width,
      int height,
    ] when width > 0 && height > 0 && width <= 65536 && height <= 65536) {
      return List<int>.unmodifiable([width, height]);
    }
    return null;
  }

  static List<int>? _types(Object? raw) {
    if (raw is! List) return null;
    final types = raw.whereType<int>().where(_sensorNames.containsKey).toSet();
    if (raw.isNotEmpty && types.isEmpty) return null;
    return List<int>.unmodifiable(types);
  }
}

// Android Sensor.TYPE_* values. Use standard names, never OEM labels.
const _sensorNames = {
  0: 'other',
  1: 'accelerometer',
  2: 'magneticField',
  3: 'orientation',
  4: 'gyroscope',
  5: 'light',
  6: 'pressure',
  7: 'temperature',
  8: 'proximity',
  9: 'gravity',
  10: 'linearAcceleration',
  11: 'rotationVector',
  12: 'relativeHumidity',
  13: 'ambientTemperature',
  14: 'magneticFieldUncalibrated',
  15: 'gameRotationVector',
  16: 'gyroscopeUncalibrated',
  17: 'significantMotion',
  18: 'stepDetector',
  19: 'stepCounter',
  20: 'geomagneticRotationVector',
  21: 'heartRate',
  22: 'tiltDetector',
  23: 'wakeGesture',
  24: 'glanceGesture',
  25: 'pickUpGesture',
  26: 'wristTiltGesture',
  27: 'deviceOrientation',
  28: 'pose6dof',
  29: 'stationaryDetect',
  30: 'motionDetect',
  31: 'heartBeat',
  32: 'dynamicSensorMeta',
  34: 'lowLatencyOffBodyDetect',
  35: 'accelerometerUncalibrated',
  36: 'hingeAngle',
  37: 'headTracker',
  38: 'accelerometerLimitedAxes',
  39: 'gyroscopeLimitedAxes',
  40: 'accelerometerLimitedAxesUncalibrated',
  41: 'gyroscopeLimitedAxesUncalibrated',
  42: 'heading',
  43: 'moistureIntrusion',
};

/// Allowlisted, in-memory evidence only. No raw channel payload is retained.
final class WallPanelInventory {
  final PanelOs os;
  final Map<InventoryField, InventoryReading> readings;

  WallPanelInventory(this.os, [Map<Object?, Object?> data = const {}])
    : readings = Map.unmodifiable({
        if (os == PanelOs.android)
          for (final field in InventoryField.values)
            field: field._parse(data[field.name]),
      });

  String format() {
    final lines = ['os = ${os.name}'];
    for (final entry in readings.entries) {
      final reading = entry.value;
      final sample = reading.sample;
      final value = switch (sample) {
        null => '',
        List<int> types when entry.key == InventoryField.sensorTypes =>
          ' [${types.map((type) => _sensorNames[type]).join(', ')}]',
        List items => ' [${items.join(', ')}]',
        _ => ' $sample',
      };
      lines.add('${entry.key.name} = ${reading.state.name}$value');
    }
    return lines.join('\n');
  }
}
