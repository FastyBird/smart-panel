import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';

enum HomeMode { autoSpace, explicit }

class DisplayModel {
  final String id;
  final String macAddress;
  final String version;
  final String? build;
  final String? name;
  final int screenWidth;
  final int screenHeight;
  final double pixelRatio;
  final double unitSize;
  final int rows;
  final int cols;
  final bool darkMode;
  final int brightness;
  final int screenLockDuration;
  final bool screenSaver;

  /// Whether a doorbell's ring wakes this display and shows on it.
  final bool doorbellOverlay;
  final bool audioOutputSupported;
  final bool audioInputSupported;
  final bool speaker;
  final int speakerVolume;
  final bool microphone;
  final int microphoneVolume;
  final String? spaceId;
  final HomeMode homeMode;
  final String? homePageId;
  final String? resolvedHomePageId;
  // Unit overrides (null = use system default)
  final NumberFormatSetting? numberFormat;
  final TemperatureUnit? temperatureUnit;
  final WindSpeedUnit? windSpeedUnit;
  final PressureUnit? pressureUnit;
  final PrecipitationUnit? precipitationUnit;
  final DistanceUnit? distanceUnit;
  // Weather location override (null = use primary from weather config)
  final String? weatherLocationId;
  final DateTime createdAt;
  final DateTime? updatedAt;

  const DisplayModel({
    required this.id,
    required this.macAddress,
    required this.version,
    this.build,
    this.name,
    required this.screenWidth,
    required this.screenHeight,
    required this.pixelRatio,
    required this.unitSize,
    required this.rows,
    required this.cols,
    required this.darkMode,
    required this.brightness,
    required this.screenLockDuration,
    required this.screenSaver,
    this.doorbellOverlay = true,
    required this.audioOutputSupported,
    required this.audioInputSupported,
    required this.speaker,
    required this.speakerVolume,
    required this.microphone,
    required this.microphoneVolume,
    this.spaceId,
    this.homeMode = HomeMode.autoSpace,
    this.homePageId,
    this.resolvedHomePageId,
    this.numberFormat,
    this.temperatureUnit,
    this.windSpeedUnit,
    this.pressureUnit,
    this.precipitationUnit,
    this.distanceUnit,
    this.weatherLocationId,
    required this.createdAt,
    this.updatedAt,
  });

  factory DisplayModel.fromJson(Map<String, dynamic> json) {
    return DisplayModel(
      id: json['id'] as String,
      macAddress: json['mac_address'] as String,
      version: json['version'] as String,
      build: json['build'] as String?,
      name: json['name'] as String?,
      screenWidth: json['screen_width'] as int,
      screenHeight: json['screen_height'] as int,
      pixelRatio: (json['pixel_ratio'] as num).toDouble(),
      unitSize: (json['unit_size'] as num).toDouble(),
      rows: json['rows'] as int,
      cols: json['cols'] as int,
      darkMode: json['dark_mode'] as bool,
      brightness: json['brightness'] as int,
      screenLockDuration: json['screen_lock_duration'] as int,
      screenSaver: json['screen_saver'] as bool,
      // An older backend does not send it.
      doorbellOverlay: json['doorbell_overlay'] as bool? ?? true,
      audioOutputSupported: json['audio_output_supported'] as bool,
      audioInputSupported: json['audio_input_supported'] as bool,
      speaker: json['speaker'] as bool,
      speakerVolume: json['speaker_volume'] as int,
      microphone: json['microphone'] as bool,
      microphoneVolume: json['microphone_volume'] as int,
      spaceId: json['space_id'] as String?,
      homeMode: _parseHomeMode(json['home_mode'] as String?),
      homePageId: json['home_page_id'] as String?,
      resolvedHomePageId: json['resolved_home_page_id'] as String?,
      numberFormat: json['number_format'] != null
          ? NumberFormatSetting.fromValue(json['number_format'] as String)
          : null,
      temperatureUnit: json['temperature_unit'] != null
          ? TemperatureUnit.fromValue(json['temperature_unit'] as String)
          : null,
      windSpeedUnit: json['wind_speed_unit'] != null
          ? WindSpeedUnit.fromValue(json['wind_speed_unit'] as String)
          : null,
      pressureUnit: json['pressure_unit'] != null
          ? PressureUnit.fromValue(json['pressure_unit'] as String)
          : null,
      precipitationUnit: json['precipitation_unit'] != null
          ? PrecipitationUnit.fromValue(json['precipitation_unit'] as String)
          : null,
      distanceUnit: json['distance_unit'] != null
          ? DistanceUnit.fromValue(json['distance_unit'] as String)
          : null,
      weatherLocationId: json['weather_location_id'] as String?,
      createdAt: DateTime.parse(json['created_at'] as String),
      updatedAt: json['updated_at'] != null
          ? DateTime.parse(json['updated_at'] as String)
          : null,
    );
  }

  static HomeMode _parseHomeMode(String? mode) {
    switch (mode) {
      case 'explicit':
        return HomeMode.explicit;
      case 'auto_space':
      default:
        return HomeMode.autoSpace;
    }
  }

  /// Sentinel value used to explicitly set nullable fields to null in [copyWith].
  static const _unset = Object();

  DisplayModel copyWith({
    String? id,
    String? macAddress,
    String? version,
    String? build,
    String? name,
    int? screenWidth,
    int? screenHeight,
    double? pixelRatio,
    double? unitSize,
    int? rows,
    int? cols,
    bool? darkMode,
    int? brightness,
    int? screenLockDuration,
    bool? screenSaver,
    bool? doorbellOverlay,
    bool? audioOutputSupported,
    bool? audioInputSupported,
    bool? speaker,
    int? speakerVolume,
    bool? microphone,
    int? microphoneVolume,
    Object? spaceId = _unset,
    HomeMode? homeMode,
    String? homePageId,
    String? resolvedHomePageId,
    Object? numberFormat = _unset,
    Object? temperatureUnit = _unset,
    Object? windSpeedUnit = _unset,
    Object? pressureUnit = _unset,
    Object? precipitationUnit = _unset,
    Object? distanceUnit = _unset,
    Object? weatherLocationId = _unset,
    DateTime? createdAt,
    DateTime? updatedAt,
  }) {
    return DisplayModel(
      id: id ?? this.id,
      macAddress: macAddress ?? this.macAddress,
      version: version ?? this.version,
      build: build ?? this.build,
      name: name ?? this.name,
      screenWidth: screenWidth ?? this.screenWidth,
      screenHeight: screenHeight ?? this.screenHeight,
      pixelRatio: pixelRatio ?? this.pixelRatio,
      unitSize: unitSize ?? this.unitSize,
      rows: rows ?? this.rows,
      cols: cols ?? this.cols,
      darkMode: darkMode ?? this.darkMode,
      brightness: brightness ?? this.brightness,
      screenLockDuration: screenLockDuration ?? this.screenLockDuration,
      screenSaver: screenSaver ?? this.screenSaver,
      doorbellOverlay: doorbellOverlay ?? this.doorbellOverlay,
      audioOutputSupported: audioOutputSupported ?? this.audioOutputSupported,
      audioInputSupported: audioInputSupported ?? this.audioInputSupported,
      speaker: speaker ?? this.speaker,
      speakerVolume: speakerVolume ?? this.speakerVolume,
      microphone: microphone ?? this.microphone,
      microphoneVolume: microphoneVolume ?? this.microphoneVolume,
      spaceId: identical(spaceId, _unset) ? this.spaceId : spaceId as String?,
      homeMode: homeMode ?? this.homeMode,
      homePageId: homePageId ?? this.homePageId,
      resolvedHomePageId: resolvedHomePageId ?? this.resolvedHomePageId,
      numberFormat: identical(numberFormat, _unset)
          ? this.numberFormat
          : numberFormat as NumberFormatSetting?,
      temperatureUnit: identical(temperatureUnit, _unset)
          ? this.temperatureUnit
          : temperatureUnit as TemperatureUnit?,
      windSpeedUnit: identical(windSpeedUnit, _unset)
          ? this.windSpeedUnit
          : windSpeedUnit as WindSpeedUnit?,
      pressureUnit: identical(pressureUnit, _unset)
          ? this.pressureUnit
          : pressureUnit as PressureUnit?,
      precipitationUnit: identical(precipitationUnit, _unset)
          ? this.precipitationUnit
          : precipitationUnit as PrecipitationUnit?,
      distanceUnit: identical(distanceUnit, _unset)
          ? this.distanceUnit
          : distanceUnit as DistanceUnit?,
      weatherLocationId: identical(weatherLocationId, _unset)
          ? this.weatherLocationId
          : weatherLocationId as String?,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
    );
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is DisplayModel &&
        other.id == id &&
        other.macAddress == macAddress &&
        other.version == version &&
        other.build == build &&
        other.name == name &&
        other.screenWidth == screenWidth &&
        other.screenHeight == screenHeight &&
        other.pixelRatio == pixelRatio &&
        other.unitSize == unitSize &&
        other.rows == rows &&
        other.cols == cols &&
        other.darkMode == darkMode &&
        other.brightness == brightness &&
        other.screenLockDuration == screenLockDuration &&
        other.screenSaver == screenSaver &&
        other.doorbellOverlay == doorbellOverlay &&
        other.audioOutputSupported == audioOutputSupported &&
        other.audioInputSupported == audioInputSupported &&
        other.speaker == speaker &&
        other.speakerVolume == speakerVolume &&
        other.microphone == microphone &&
        other.microphoneVolume == microphoneVolume &&
        other.spaceId == spaceId &&
        other.homeMode == homeMode &&
        other.homePageId == homePageId &&
        other.resolvedHomePageId == resolvedHomePageId &&
        other.numberFormat == numberFormat &&
        other.temperatureUnit == temperatureUnit &&
        other.windSpeedUnit == windSpeedUnit &&
        other.pressureUnit == pressureUnit &&
        other.precipitationUnit == precipitationUnit &&
        other.distanceUnit == distanceUnit &&
        other.weatherLocationId == weatherLocationId;
  }

  @override
  int get hashCode {
    return Object.hashAll([
      id,
      macAddress,
      version,
      build,
      name,
      screenWidth,
      screenHeight,
      pixelRatio,
      unitSize,
      rows,
      cols,
      darkMode,
      brightness,
      screenLockDuration,
      screenSaver,
      doorbellOverlay,
      audioOutputSupported,
      audioInputSupported,
      speaker,
      speakerVolume,
      microphone,
      microphoneVolume,
      spaceId,
      homeMode,
      homePageId,
      resolvedHomePageId,
      numberFormat,
      temperatureUnit,
      windSpeedUnit,
      pressureUnit,
      precipitationUnit,
      distanceUnit,
      weatherLocationId,
    ]);
  }
}
