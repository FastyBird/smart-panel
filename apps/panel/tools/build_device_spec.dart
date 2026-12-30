import 'dart:io';

import 'package:yaml/yaml.dart';

void main() async {
  final inputFile = File(Platform.script
      .resolve('../../../spec/devices/devices.yaml')
      .toFilePath());
  final outputPath =
      Platform.script.resolve('../lib/spec/device_spec.g.dart').toFilePath();
  final outputFile = File(outputPath);

  if (!await inputFile.exists()) {
    // ignore: avoid_print
    print('🚫 Spec file not found: ${inputFile.path}');

    return;
  }

  // Ensure the directory exists
  await Directory(outputFile.parent.path).create(recursive: true);

  final yamlContent = await inputFile.readAsString();
  final yamlData = loadYaml(yamlContent) as YamlMap;
  final json = _yamlToMap(yamlData);

  final buffer = StringBuffer();

  buffer.writeln('// GENERATED CODE - DO NOT MODIFY BY HAND');
  buffer.writeln('// ignore_for_file: constant_identifier_names\n');
  buffer.writeln();
  buffer.writeln(
      'import \'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart\';');
  buffer.writeln(
      'import \'package:fastybird_smart_panel/api/models/devices_module_device_category.dart\';');
  buffer.writeln(
      'import \'package:fastybird_smart_panel/api/models/devices_module_permission_type.dart\';');
  buffer.writeln(
      'import \'package:fastybird_smart_panel/api/models/devices_module_property_category.dart\';\n');

  // ChannelConstraintType enum
  buffer.writeln('/// Type of channel constraint');
  buffer.writeln('enum ChannelConstraintType {');
  buffer.writeln('  /// Exactly one channel from each group can be present');
  buffer.writeln('  oneOf,');
  buffer.writeln('  /// At least one channel from each group must be present');
  buffer.writeln('  oneOrMoreOf,');
  buffer.writeln(
      '  /// Channel groups that cannot be mixed (e.g., outlet vs switcher)');
  buffer.writeln('  mutuallyExclusive,');
  buffer.writeln('}\n');

  // ChannelConstraint class
  buffer.writeln('/// A constraint defining relationships between channels');
  buffer.writeln('class ChannelConstraint {');
  buffer.writeln('  final ChannelConstraintType type;');
  buffer.writeln('  final List<List<DevicesModuleChannelCategory>> groups;\n');
  buffer.writeln('  const ChannelConstraint({');
  buffer.writeln('    required this.type,');
  buffer.writeln('    required this.groups,');
  buffer.writeln('  });');
  buffer.writeln('}\n');

  // DeviceChannelsSpecification class
  buffer.writeln('class DeviceChannelsSpecification {');
  buffer.writeln('  final List<DevicesModuleChannelCategory> required;');
  buffer.writeln('  final List<DevicesModuleChannelCategory> optional;');
  buffer.writeln('  final List<DevicesModuleChannelCategory> multiple;');
  buffer.writeln('  /// Alternative permission modes by channel and property.');
  buffer.writeln(
      '  final Map<DevicesModuleChannelCategory, Map<DevicesModulePropertyCategory, List<DevicesModulePermissionType>>> propertyPermissions;');
  buffer.writeln('  final List<ChannelConstraint> constraints;\n');
  buffer.writeln('  const DeviceChannelsSpecification({');
  buffer.writeln('    required this.required,');
  buffer.writeln('    required this.optional,');
  buffer.writeln('    this.multiple = const [],');
  buffer.writeln('    this.propertyPermissions = const {},');
  buffer.writeln('    this.constraints = const [],');
  buffer.writeln('  });\n');
  buffer.writeln('  List<DevicesModuleChannelCategory> get all => [');
  buffer.writeln('        ...required,');
  buffer.writeln('        ...optional,');
  buffer.writeln('      ];');
  buffer.writeln('}\n');

  buffer.writeln(
      'const Map<DevicesModuleDeviceCategory, DeviceChannelsSpecification> deviceChannelsSpecificationMappers = {');

  for (final entry in json.entries) {
    final category = entry.key;
    final categoryData = entry.value as Map<String, dynamic>;

    final channels =
        (categoryData['channels'] as Map<String, dynamic>? ?? {});
    final constraintsData =
        categoryData['constraints'] as Map<String, dynamic>?;

    final required = <String>[];
    final optional = <String>[];
    final multiple = <String>[];
    final permissions = StringBuffer();

    for (final channel in channels.values) {
      final isRequired = channel['required'] == true;
      final channelCategory = channel['category'];
      if (channelCategory != null) {
        final key = 'DevicesModuleChannelCategory.${_camelToEnum(channelCategory)}';
        (isRequired ? required : optional).add(key);
        if (channel['multiple'] == true) multiple.add(key);

        final modes = channel['propertyPermissions'] as Map<String, dynamic>?;
        if (modes == null) continue;

        permissions.writeln('      $key: {');
        for (final entry in modes.entries) {
          // The generated API escapes the Dart keyword "on".
          final property = entry.key == 'on' ? 'valueOn' : _camelToEnum(entry.key);
          final values = (entry.value as List)
              .map((mode) => 'DevicesModulePermissionType.$mode');
          permissions.writeln(
              '        DevicesModulePropertyCategory.$property: [${values.join(', ')}],');
        }
        permissions.writeln('      },');
      }
    }

    // Parse constraints
    final constraints = <String>[];

    if (constraintsData != null) {
      // oneOf constraints
      if (constraintsData['oneOf'] != null) {
        final oneOfGroups = constraintsData['oneOf'] as List<dynamic>;
        for (final group in oneOfGroups) {
          final channels = (group as List<dynamic>)
              .map((c) => 'DevicesModuleChannelCategory.${_camelToEnum(c as String)}')
              .toList();
          constraints.add(
              'ChannelConstraint(type: ChannelConstraintType.oneOf, groups: [[${channels.join(', ')}]])');
        }
      }

      // oneOrMoreOf constraints
      if (constraintsData['oneOrMoreOf'] != null) {
        final oneOrMoreOfGroups =
            constraintsData['oneOrMoreOf'] as List<dynamic>;
        for (final group in oneOrMoreOfGroups) {
          final channels = (group as List<dynamic>)
              .map((c) => 'DevicesModuleChannelCategory.${_camelToEnum(c as String)}')
              .toList();
          constraints.add(
              'ChannelConstraint(type: ChannelConstraintType.oneOrMoreOf, groups: [[${channels.join(', ')}]])');
        }
      }

      // mutuallyExclusiveGroups constraints
      if (constraintsData['mutuallyExclusiveGroups'] != null) {
        final exclusiveGroups =
            constraintsData['mutuallyExclusiveGroups'] as List<dynamic>;
        for (final groupPair in exclusiveGroups) {
          final groups = (groupPair as List<dynamic>).map((group) {
            final channels = (group as List<dynamic>)
                .map((c) => 'DevicesModuleChannelCategory.${_camelToEnum(c as String)}')
                .toList();
            return '[${channels.join(', ')}]';
          }).toList();
          constraints.add(
              'ChannelConstraint(type: ChannelConstraintType.mutuallyExclusive, groups: [${groups.join(', ')}])');
        }
      }
    }

    buffer.writeln(
        '  DevicesModuleDeviceCategory.${_camelToEnum(category)}: DeviceChannelsSpecification(');
    buffer.writeln('    required: [${required.join(', ')}],');
    buffer.writeln('    optional: [${optional.join(', ')}],');
    if (multiple.isNotEmpty) {
      buffer.writeln('    multiple: [${multiple.join(', ')}],');
    }
    if (permissions.isNotEmpty) {
      buffer.writeln('    propertyPermissions: {');
      buffer.write(permissions);
      buffer.writeln('    },');
    }
    if (constraints.isNotEmpty) {
      buffer.writeln('    constraints: [');
      for (final constraint in constraints) {
        buffer.writeln('      $constraint,');
      }
      buffer.writeln('    ],');
    }
    buffer.writeln('  ),');
  }

  buffer.writeln('};\n');

  buffer
      .writeln('DeviceChannelsSpecification buildDeviceChannelsSpecification(');
  buffer.writeln('  DevicesModuleDeviceCategory category,');
  buffer.writeln(') {');
  buffer.writeln('  return deviceChannelsSpecificationMappers[category] ??');
  buffer.writeln('      const DeviceChannelsSpecification(');
  buffer.writeln('        required: [],');
  buffer.writeln('        optional: [],');
  buffer.writeln('      );');
  buffer.writeln('}');

  await outputFile.writeAsString(buffer.toString());

  // ignore: avoid_print
  print('✅ Generated device specification to: ${outputFile.path}');
}

String _camelToEnum(String input) => input.replaceAllMapped(
      RegExp(r'_([a-z])'),
      (m) => m.group(1)!.toUpperCase(),
    );

/// Converts YamlMap to regular `Map<String, dynamic>`
Map<String, dynamic> _yamlToMap(YamlMap yamlMap) {
  final result = <String, dynamic>{};
  for (final entry in yamlMap.entries) {
    final key = entry.key.toString();
    final value = entry.value;
    result[key] = _convertYamlValue(value);
  }
  return result;
}

/// Converts YAML values to Dart types
dynamic _convertYamlValue(dynamic value) {
  if (value is YamlMap) {
    return _yamlToMap(value);
  } else if (value is YamlList) {
    return value.map(_convertYamlValue).toList();
  } else {
    return value;
  }
}
