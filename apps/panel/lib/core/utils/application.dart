import 'dart:convert';
import 'dart:io';

import 'package:device_info_plus/device_info_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:uuid/uuid.dart';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'package:fastybird_smart_panel/core/utils/secure_storage.dart';

class AppInfo {
  /// Cached device info to avoid repeated calls
  static AndroidDeviceInfo? _cachedAndroidInfo;

  /// Key for storing persistent device ID
  static const String _deviceIdKey = 'device_unique_id';

  /// Get Android device info (cached)
  static Future<AndroidDeviceInfo?> _getAndroidDeviceInfo() async {
    if (_cachedAndroidInfo != null) {
      return _cachedAndroidInfo;
    }

    if (!Platform.isAndroid) return null;

    try {
      final deviceInfo = DeviceInfoPlugin();

      _cachedAndroidInfo = await deviceInfo.androidInfo;

      return _cachedAndroidInfo;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[APP INFO] Error getting Android device info: $e');
      }
    }

    return null;
  }

  /// Check if running on Android emulator
  static Future<bool> isAndroidEmulator() async {
    if (!Platform.isAndroid) return false;

    final info = await _getAndroidDeviceInfo();

    if (info != null) {
      // device_info_plus provides isPhysicalDevice flag
      final isEmulator = !info.isPhysicalDevice;

      if (kDebugMode) {
        debugPrint(
          '[APP INFO] isPhysicalDevice: ${info.isPhysicalDevice}, isEmulator: $isEmulator',
        );
      }

      return isEmulator;
    }

    return false;
  }

  /// Preserve the mobile identifier and its original address derivation.
  static Future<String> getPersistentDeviceId() async {
    const storage = FlutterSecureStorage();
    final stored = await storage.read(key: _deviceIdKey);
    if (stored != null && stored.isNotEmpty) return stored;

    final id = const Uuid().v4();
    await storage.write(key: _deviceIdKey, value: id);
    return id;
  }

  /// Convert a string to MAC address format using hash
  /// Takes first 12 hex characters from hash to form XX:XX:XX:XX:XX:XX
  static String stringToMacFormat(String input) {
    // Use a simple hash to generate consistent bytes
    final bytes = utf8.encode(input);
    var hash = 0;

    for (final byte in bytes) {
      hash = ((hash << 5) - hash + byte) & 0xFFFFFFFFFFFF;
    }

    // If input is long enough, use characters directly to get more uniqueness
    final hexString = hash.toRadixString(16).padLeft(12, '0').substring(0, 12);

    // Format as MAC address, set locally administered bit (second nibble odd)
    final parts = <String>[];

    for (var i = 0; i < 12; i += 2) {
      var part = hexString.substring(i, i + 2);

      // For the first octet, set the locally administered bit (bit 1)
      // This indicates a locally generated MAC address
      if (i == 0) {
        final firstOctet = int.parse(part, radix: 16);
        final locallyAdministered = (firstOctet | 0x02) & 0xFE;

        part = locallyAdministered.toRadixString(16).padLeft(2, '0');
      }

      parts.add(part);
    }

    return parts.join(':');
  }

  /// Detects if the device has audio output capability (speakers)
  static Future<bool> hasAudioOutputSupport() async {
    try {
      if (Platform.isAndroid) {
        // Check Android device features for audio output
        final result = await Process.run('pm', ['list', 'features']);

        if (result.exitCode == 0) {
          final output = result.stdout as String;

          return output.contains('android.hardware.audio.output');
        }

        return false;
      }

      if (Platform.isIOS) {
        // iOS devices always have speakers
        return true;
      }

      if (Platform.isLinux) {
        // Check for playback devices on Linux (Raspberry Pi)
        final result = await Process.run('aplay', ['-l']);

        if (result.exitCode == 0) {
          final output = result.stdout as String;
          // Check if there are any playback devices listed
          return output.contains('card') && !output.contains('no soundcards');
        }

        // Fallback: check /proc/asound/cards
        final cardsFile = File('/proc/asound/cards');

        if (await cardsFile.exists()) {
          final content = await cardsFile.readAsString();

          return content.trim().isNotEmpty;
        }
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[APP INFO] Error detecting audio output support: $e');
      }
    }

    return false;
  }

  /// Detects if the device has audio input capability (microphone)
  static Future<bool> hasAudioInputSupport() async {
    try {
      if (Platform.isAndroid) {
        // Check Android device features for microphone
        final result = await Process.run('pm', ['list', 'features']);

        if (result.exitCode == 0) {
          final output = result.stdout as String;

          return output.contains('android.hardware.microphone');
        }

        return false;
      }

      if (Platform.isIOS) {
        // iOS devices always have microphones
        return true;
      }

      if (Platform.isLinux) {
        // Check for recording devices on Linux (Raspberry Pi)
        final result = await Process.run('arecord', ['-l']);

        if (result.exitCode == 0) {
          final output = result.stdout as String;
          // Check if there are any recording devices listed
          return output.contains('card') && !output.contains('no soundcards');
        }
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[APP INFO] Error detecting audio input support: $e');
      }
    }

    return false;
  }

  static Future<AppVersion> getAppVersionInfo() async {
    const String envVersion = String.fromEnvironment(
      'APP_VERSION',
      defaultValue: '',
    );
    const String envBuild = String.fromEnvironment(
      'APP_BUILD',
      defaultValue: '',
    );

    String version = envVersion;
    String build = envBuild;

    if (version.isEmpty || build.isEmpty) {
      try {
        final info = await PackageInfo.fromPlatform();

        version = version.isNotEmpty ? version : info.version;
        build = build.isNotEmpty ? build : info.buildNumber;
      } catch (e) {
        throw StateError('Failed to load PackageInfo: $e');
      }
    }

    // Final fallback for emulators or missing info
    version = version.isNotEmpty ? version : '0.0.0';
    build = build.isNotEmpty ? build : '0';

    return AppVersion(version: version, build: build);
  }

  static Future<String> getMacAddress({
    required SecureStorageFallback? linuxStorage,
  }) async {
    if (Platform.isAndroid || Platform.isIOS) {
      final deviceId = await getPersistentDeviceId();
      return stringToMacFormat('device:$deviceId');
    }

    return installationAddress(linuxStorage!, () async {
      if (!Platform.isLinux) return null;
      return File('/sys/class/net/eth0/address').readAsString();
    });
  }

  static bool _usable(String address) =>
      RegExp(r'^[0-9a-f]{2}(:[0-9a-f]{2}){5}$').hasMatch(address) &&
      !const {
        '00:00:00:00:00:00',
        '02:00:00:00:00:00',
        'ff:ff:ff:ff:ff:ff',
      }.contains(address);

  /// Called only when pairing. Keep the installation address once selected,
  /// including after a reboot with a newly available Ethernet interface.
  static Future<String> installationAddress(
    SecureStorageFallback storage,
    Future<String?> Function() readEthernet,
  ) async {
    const key = 'display_installation_address';
    final address = await storage.readOrCreate(key, () async {
      try {
        final ethernet = (await readEthernet())?.trim().toLowerCase();
        if (ethernet != null && _usable(ethernet)) return ethernet;
      } on FileSystemException {
        // No usable eth0 on this installation.
      }

      String candidate;
      do {
        candidate = stringToMacFormat('device:${const Uuid().v4()}');
      } while (!_usable(candidate));
      return candidate;
    });
    if (!_usable(address)) {
      throw StateError('Invalid stored display installation address');
    }
    return address;
  }
}

class AppVersion {
  final String version;
  final String build;

  const AppVersion({required this.version, required this.build});

  @override
  String toString() => 'v$version+$build';
}
