import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/modules/devices/services/actuator_group_state.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';

import 'device_state_fixtures.dart' show Ch, P, Prop;

const groupId = 'group';

/// One device of a test group: what the gateway says of it and what the
/// panel knows of its channel.
class Member {
  const Member(
    this.name, {
    this.on,
    this.values = const {},
    this.old = const [],
    this.reasons = const [],
    this.online = true,
    this.exists = true,
    this.device,
  });

  final String name;

  /// Whether the gateway says it is on.
  final bool? on;

  /// What its channel reports, by property.
  final Map<String, Object> values;

  /// The properties whose last report is too old for the gateway.
  final List<String> old;
  final List<String> reasons;
  final bool online;

  /// Whether its device is still there.
  final bool exists;

  /// The device it belongs to, for two members of one.
  final String? device;

  String get id => name.toLowerCase().replaceAll(' ', '-');
}

/// What the members report together: the value, and whether they differ.
typedef Together = ({Object? value, bool mixed});

/// A property every member supports.
class Cap {
  const Cap(this.type, {this.format, this.unit, this.step, this.access});

  const Cap.percent({this.access})
    : type = 'uchar',
      format = const [0, 100],
      unit = '%',
      step = 1;

  final String type;
  final List<Object>? format;
  final String? unit;
  final num? step;
  final String? access;
}

class GroupSample {
  const GroupSample({
    required this.profile,
    required this.name,
    required this.caps,
    required this.members,
    this.reported = const {},
    this.blocked = const {},
    this.revision = 1,
    this.expired = false,
  });

  final String profile;
  final String name;
  final Map<String, Cap> caps;
  final List<Member> members;
  final Map<String, Together> reported;

  /// The cover commands that cannot be sent: which member, and why.
  final Map<String, Map<String, String>> blocked;
  final int revision;

  /// Whether what is reported is too old.
  final bool expired;

  GroupSample copyWith({
    Map<String, Cap>? caps,
    List<Member>? members,
    Map<String, Together>? reported,
    Map<String, Map<String, String>>? blocked,
    int? revision,
    bool? expired,
  }) => GroupSample(
    profile: profile,
    name: name,
    caps: caps ?? this.caps,
    members: members ?? this.members,
    reported: reported ?? this.reported,
    blocked: blocked ?? this.blocked,
    revision: revision ?? this.revision,
    expired: expired ?? this.expired,
  );

  Ch get _channel => switch (profile) {
    'light' => Ch.light,
    'switch' => Ch.switcher,
    'outlet' => Ch.outlet,
    'fan' => Ch.fan,
    _ => Ch.windowCovering,
  };

  DevicesModuleDeviceCategory get _device => switch (profile) {
    'light' => DevicesModuleDeviceCategory.lighting,
    'switch' => DevicesModuleDeviceCategory.switcher,
    'outlet' => DevicesModuleDeviceCategory.outlet,
    'fan' => DevicesModuleDeviceCategory.fan,
    _ => DevicesModuleDeviceCategory.windowCovering,
  };

  /// The group's own device, as the panel lists it.
  DeviceView get view => DeviceView(
    id: groupId,
    type: 'virtual',
    isCompositeGroup: true,
    category: _device,
    name: name,
    channels: [
      ChannelView(
        id: 'group-channel',
        type: 'virtual',
        device: groupId,
        category: _channel,
        properties: const [],
      ),
    ],
  );

  /// The devices behind the members, by id.
  Map<String, DeviceView> get devices => {
    for (final member in members.where((member) => member.exists))
      'device-${member.device ?? member.id}': DeviceView(
        id: 'device-${member.device ?? member.id}',
        type: 'test',
        category: _device,
        name: member.device ?? member.name,
        isOnline: member.online,
        channels: const [],
      ),
  };

  /// The members' channels, by id.
  Map<String, ChannelView> get channels => {
    for (final member in members.where((member) => member.exists))
      member.id: ChannelView(
        id: member.id,
        type: 'test',
        name: member.name,
        device: 'device-${member.device ?? member.id}',
        category: _channel,
        properties: [
          for (final MapEntry(:key, :value) in member.values.entries)
            P(_property(key), value).build(member.id),
        ],
      ),
  };

  static Prop _property(String category) =>
      DevicesModulePropertyCategory.fromJson(category);

  /// What the gateway answers for the group.
  ActuatorGroupConfiguration get configuration {
    final now = DateTime.now();
    final on = members.where((member) => member.on ?? false).length;
    final off = members.where((member) => member.on == false).length;

    return ActuatorGroupConfiguration.fromJson({
      'group_channel': 'group-channel',
      'schema_version': 1,
      'profile': profile,
      'revision': revision,
      'graph_revision': revision,
      'runtime_readiness': 'ready',
      'common_capabilities': [
        for (final MapEntry(:key, value: cap) in caps.entries)
          {
            'category': key,
            'data_type': cap.type,
            'access': cap.access,
            'unit': cap.unit,
            'step': cap.step,
            'format': cap.format,
          },
      ],
      'members': [
        for (final member in members)
          {
            'id': 'member-${member.id}',
            'source_channel': member.exists ? member.id : null,
            'source_identity': member.id,
            'bindings': [
              for (final category in caps.keys)
                {
                  'id': '${member.id}-$category-binding',
                  'output_property': 'output-$category',
                  'source_property': member.exists
                      ? '${member.id}-$category'
                      : null,
                  'source_identity': '${member.id}-$category',
                  'quantity': category,
                  'unit': null,
                },
            ],
          },
      ],
      'operations': profile != 'cover'
          ? null
          : [
              for (final operation in const [
                'open',
                'close',
                'stop',
                'position',
                'tilt',
              ])
                {
                  'operation': operation,
                  'commandable': !blocked.containsKey(operation),
                  'members': [
                    for (final member in members)
                      {
                        'source_identity': member.id,
                        'commandable': blocked[operation]?[member.id] == null,
                        'reasons': [?blocked[operation]?[member.id]],
                      },
                  ],
                },
            ],
      'reported_state': {
        'on': on > 0
            ? true
            : off == members.length
            ? false
            : null,
        'all_on': on == members.length,
        'mixed': on > 0 && off > 0,
        'total': members.length,
        'on_count': on,
        'off_count': off,
        'unknown_count': members.length - on - off,
        'members': [
          for (final member in members)
            {
              'source_identity': member.id,
              'on': member.on,
              'reasons': member.reasons,
            },
        ],
        'properties': [
          for (final MapEntry(:key, :value) in reported.entries)
            {
              'category': key,
              'value': value.value,
              'mixed': value.mixed,
              'contributors': [
                for (final member in members)
                  // Where no member lists its own value, all of them tell it.
                  if (!member.old.contains(key) &&
                      (key == 'on' ||
                          member.values.containsKey(key) ||
                          !members.any((m) => m.values.containsKey(key))))
                    member.id,
              ],
              'sampled_at': now
                  .subtract(const Duration(seconds: 1))
                  .toIso8601String(),
              'expires_at': now
                  .add(Duration(seconds: expired ? -1 : 300))
                  .toIso8601String(),
            },
        ],
      },
    });
  }
}

const _same = false;

/// The canvas' light group: four lamps at 80 %.
const lightGroup = GroupSample(
  profile: 'light',
  name: 'Living room lights',
  caps: {
    'on': Cap('bool'),
    'brightness': Cap.percent(),
    'color_temperature': Cap(
      'ushort',
      format: [2700, 6500],
      unit: 'K',
      step: 1,
    ),
    'hue': Cap('ushort', format: [0, 360], unit: '°', step: 1),
    'saturation': Cap.percent(),
  },
  members: [
    Member('Ceiling', on: true, values: {'brightness': 80}),
    Member('Floor lamp', on: true, values: {'brightness': 80}),
    Member('LED strip', on: true, values: {'brightness': 80}),
    Member('Desk lamp', on: true, values: {'brightness': 80}),
  ],
  reported: {
    'brightness': (value: 80, mixed: _same),
    'color_temperature': (value: 3200, mixed: _same),
    'hue': (value: 120, mixed: _same),
    'saturation': (value: 60, mixed: _same),
  },
);

/// The canvas' cover group: the shutters stand differently, one moves and
/// one is gone.
const coverGroup = GroupSample(
  profile: 'cover',
  name: 'All shutters',
  caps: {
    'type': Cap('enum', format: ['shutter'], access: 'ro'),
    'status': Cap(
      'enum',
      format: ['opened', 'closed', 'opening', 'closing', 'stopped'],
      access: 'ro',
    ),
    'position': Cap.percent(access: 'rw'),
    'tilt': Cap.percent(access: 'rw'),
    'command': Cap('enum', format: ['open', 'close', 'stop'], access: 'wo'),
  },
  members: [
    Member('Left', values: {'position': 40, 'status': 'stopped'}),
    Member('Right', values: {'position': 75, 'status': 'stopped'}),
    Member('Kitchen', values: {'position': 20, 'status': 'opening'}),
    Member('Bedroom', exists: false, reasons: ['missing_channel']),
  ],
  reported: {
    'position': (value: null, mixed: true),
    'status': (value: null, mixed: true),
  },
  blocked: {
    'position': {'bedroom': 'missing_channel'},
    'tilt': {'bedroom': 'missing_channel'},
  },
);

const switchGroup = GroupSample(
  profile: 'switch',
  name: 'Garden switches',
  caps: {'on': Cap('bool', access: 'rw')},
  members: [Member('Pond', on: true), Member('Path', on: false)],
);

const outletGroup = GroupSample(
  profile: 'outlet',
  name: 'Desk outlets',
  caps: {
    'on': Cap('bool', access: 'rw'),
    'in_use': Cap('bool', access: 'ro'),
  },
  members: [
    Member('Monitor', on: true, values: {'in_use': true}),
    Member('Printer', on: true, values: {'in_use': true}),
  ],
  reported: {'in_use': (value: true, mixed: _same)},
);

const fanGroup = GroupSample(
  profile: 'fan',
  name: 'Bedroom fans',
  caps: {
    'on': Cap('bool', access: 'rw'),
    'speed': Cap(
      'enum',
      format: ['off', 'low', 'medium', 'high'],
      access: 'rw',
    ),
    'swing': Cap('bool', access: 'rw'),
    'direction': Cap(
      'enum',
      format: ['clockwise', 'counter_clockwise'],
      access: 'rw',
    ),
  },
  members: [
    Member('Window', on: true, values: {'speed': 'low'}),
    Member('Door', on: true, values: {'speed': 'low'}),
  ],
  reported: {
    'on': (value: true, mixed: _same),
    'speed': (value: 'low', mixed: _same),
    'swing': (value: false, mixed: _same),
    'direction': (value: 'clockwise', mixed: _same),
  },
);

/// A group of every kind.
const groupSamples = {
  'light': lightGroup,
  'cover': coverGroup,
  'switch': switchGroup,
  'outlet': outletGroup,
  'fan': fanGroup,
};
