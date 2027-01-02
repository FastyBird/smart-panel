// A device group's detail (design canvas "9 · Device details", the light and
// actuator groups; docs/display-ui-design-spec.md §6): several lights,
// switches, outlets, fans or covers set as one.
//
// - The hero shows what the gateway says the members report together; it says
//   Mixed where they differ. It sets every member at once.
// - The list names the members and what each of them reports.
// - A command's result sits behind a pill, with one row per member.
//
// The gateway keeps the group: its members, what all of them support and
// which commands they can take come from `ActuatorGroupState`.

import 'dart:async';

import 'package:collection/collection.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_virtual_plugin_data_light_group_capability.dart';
import 'package:fastybird_smart_panel/api/models/devices_virtual_plugin_data_light_group_member.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_details_sheet.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/panel_visibility.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart'
    show buildDeviceIcon;
import 'package:fastybird_smart_panel/modules/devices/models/composite_command.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/composite_outcome.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/actuator_group_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/utils/fan_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/utils/light_group_control.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';

typedef GroupSender =
    Future<CompositeCommandOutcome> Function(List<PropertyCommandItem> targets);

class ActuatorGroupDeviceDetail extends StatefulWidget {
  const ActuatorGroupDeviceDetail({
    super.key,
    required this.device,
    this.config,
    this.onBack,
    this.state,
    this.sender,
  });

  final DeviceView device;
  final DeviceDetailConfig? config;
  final VoidCallback? onBack;

  /// What the gateway knows of the group; read from it when null.
  final ActuatorGroupState? state;

  /// Sends a command; through the devices service when null.
  final GroupSender? sender;

  @override
  State<ActuatorGroupDeviceDetail> createState() =>
      _ActuatorGroupDeviceDetailState();
}

/// What the members report for one property together.
typedef _Reported = ({Object? value, bool mixed, List<String> contributors});

/// Whether the members are on.
enum _Power { on, off, some, unknown }

class _ActuatorGroupDeviceDetailState extends State<ActuatorGroupDeviceDetail>
    with PanelVisibility<ActuatorGroupDeviceDetail> {
  /// How long a confirmed value is shown while the group's report of it is
  /// on its way: the gateway evaluates a group once a second.
  static const Duration _reportWait = Duration(seconds: 3);

  late final ActuatorGroupState _state;
  DevicesService? _devices;

  /// Ends the values that expire, also while nothing is reported.
  Timer? _clock;

  /// Which value the hero shows, of those a light or a cover has.
  String? _segment;

  /// Counts the commands; an older one's answer says nothing any more.
  int _command = 0;
  bool _busy = false;
  bool _stopping = false;

  /// The values asked for: shown while the command is on its way, and once
  /// confirmed until the group reports them.
  final Map<String, Object> _asked = {};
  Timer? _askedTimer;

  /// What the group was when it was asked: a changed one has other members or
  /// another range, so the values asked for say nothing of it.
  String? _askedOf;

  /// What each member said when the command went out, by property.
  Map<String, Map<String, String>> _before = const {};

  /// The last command's result and what it asked for.
  CompositeCommandOutcome? _outcome;
  String? _outcomeTitle;

  /// Whether the last command moves covers all the way.
  bool _isTravel = false;

  /// A command sent before this page opened that is still on its way.
  String? _running;

  /// The commands that move covers all the way.
  static const List<Object?> _travels = ['open', 'close'];

  static const List<String> _kinds = [
    'light',
    'switcher',
    'outlet',
    'fan',
    'window_covering',
  ];

  ChannelView? get _channel => widget.device.channels.firstWhereOrNull(
    (channel) => _kinds.contains(channel.category.json),
  );

  ActuatorGroupConfiguration? get _group => _state.configuration;

  String? get _profile => _group?.profile.json;

  /// Who is in the group and what all of them can do.
  String? get _definition => switch (_group) {
    final group? => '${group.revision} ${group.commonCapabilities}',
    _ => null,
  };

  @override
  void initState() {
    super.initState();
    _state =
        widget.state ??
        ActuatorGroupState(
          channelId: _channel?.id ?? '',
          socket: locator<SocketService>(),
        );
    _state.addListener(_onState);
    if (locator.isRegistered<DevicesService>()) {
      _devices = locator<DevicesService>()..addListener(_onChanged);
      _devices!.compositeCommands?.addListener(_onCommands);
      final latest = _devices!.latestCompositeFor(widget.device.id);
      if (latest != null && !latest.terminal) _running = latest.requestId;
    }
    unawaited(_state.refresh(explicit: true));
  }

  @override
  void onPanelVisibilityChanged(bool visible) {
    _clock?.cancel();
    if (visible) {
      _clock = Timer.periodic(const Duration(seconds: 1), (_) => _onChanged());
    }
  }

  @override
  void dispose() {
    _clock?.cancel();
    _askedTimer?.cancel();
    _state.removeListener(_onState);
    _devices?.removeListener(_onChanged);
    _devices?.compositeCommands?.removeListener(_onCommands);
    if (widget.state == null) _state.dispose();
    super.dispose();
  }

  void _onChanged() {
    if (mounted && panelVisible) setState(() {});
  }

  void _onState() {
    if (!mounted) return;
    setState(() {
      // The group reports what it was asked for: from here on it speaks for
      // itself.
      if (_definition != _askedOf ||
          !_busy && _asked.isNotEmpty && _asked.entries.every(_isReported)) {
        _asked.clear();
      }
      if (_running != null && _before.isEmpty && _group != null) {
        _before = _allReports();
      }
    });
  }

  /// A command from elsewhere: its result is shown here once it is known.
  void _onCommands() {
    final running = _running;
    if (!mounted || running == null) return;
    final latest = _devices?.latestCompositeFor(widget.device.id);
    if (latest == null || (latest.requestId == running && !latest.terminal)) {
      return;
    }
    setState(() {
      _running = null;
      if (latest.requestId != running) return;
      _outcome = latest;
      // This page did not send it: the members' results say what it was.
      _isTravel = latest.children.any(
        (child) => _travels.contains(child.value),
      );
    });
  }

  // --------------------------------------------------------------------------
  // THE GROUP
  // --------------------------------------------------------------------------

  DevicesVirtualPluginDataLightGroupCapability? _capability(String category) =>
      _group?.commonCapabilities.firstWhereOrNull(
        (capability) => capability.category.json == category,
      );

  /// Whether the members take values for [category]. A light's capabilities
  /// come without an access: all of them can be set.
  bool _isWritable(String category) {
    final capability = _capability(category);
    if (capability == null || _output(category) == null) return false;

    return switch (capability.access?.json) {
      'rw' || 'wo' => true,
      null => _profile == 'light',
      _ => false,
    };
  }

  /// The group's own property of [category]: what a command is sent to.
  String? _output(String category) => _group?.members
      .expand((member) => member.bindings)
      .firstWhereOrNull((binding) => binding.quantity == category)
      ?.outputProperty;

  /// The range and step of [category], for a number that can be set.
  LightGroupNumericContract? _range(String category) =>
      _isWritable(category) ? _contract(category) : null;

  /// The range and step of [category], for a number of any access.
  LightGroupNumericContract? _contract(String category) {
    final capability = _capability(category);
    final format = capability?.format;
    if (capability == null || format is! List) return null;

    return LightGroupNumericContract.fromMetadata(
      DevicesModuleDataType.fromJson(capability.dataType.json ?? 'unknown'),
      NumberListFormatType(format),
      capability.step?.toDouble(),
    );
  }

  List<String> _choices(String category) {
    final format = _capability(category)?.format;

    return format is List
        ? format.whereType<String>().toList()
        : const <String>[];
  }

  /// Whether every member can do [operation]: covers say so per command.
  bool _isOffered(String operation) =>
      _profile != 'cover' ||
      (_group?.operations?.any(
            (entry) => entry.operation.json == operation && entry.commandable,
          ) ??
          false);

  bool get _isPending => _busy || _running != null;

  /// Whether a command can go out now. One at a time, but Stop never waits
  /// for what it is to stop.
  bool _isReady(String category, [Object? value]) {
    if (!_state.commandable || !_isWritable(category)) return false;
    if (!_isOffered(category == 'command' ? '$value' : category)) return false;
    if (value == 'stop') return !_stopping;

    return !_isPending;
  }

  /// What the members report for [category], while it is fresh.
  _Reported? _reported(String category) {
    final reported = _group?.reportedState?.properties.firstWhereOrNull(
      (property) => property.category.json == category,
    );
    if (reported == null) return null;
    if (reported.provenance?.json != 'configured') {
      final expires = reported.expiresAt;
      final fresh = expires != null
          ? expires.isAfter(DateTime.now())
          : _channel?.properties
                    .firstWhereOrNull((p) => p.category.json == category)
                    ?.valueState
                    ?.producer
                    ?.isCurrentAt(DateTime.now()) ==
                true;
      if (!fresh) return null;
    }

    return (
      value: reported.value,
      mixed: reported.mixed,
      contributors: reported.contributors,
    );
  }

  /// The number the hero shows for [category]: the one asked for while it is
  /// on its way, else the reported one.
  double? _number(String category) {
    final asked = _asked[category];
    if (asked is num) return asked.toDouble();
    final value = _reported(category)?.value;

    return value is num ? value.toDouble() : null;
  }

  bool _isMixed(String category) =>
      !_asked.containsKey(category) && (_reported(category)?.mixed ?? false);

  bool _isReported(MapEntry<String, Object> asked) {
    final reported = _reported(asked.key);
    if (reported == null || reported.mixed) return false;
    // A value can come from a part of the group: one that is on and does not
    // tell its own may still have the old one.
    final isComplete =
        asked.key == 'on' ||
        (_group?.reportedState?.members ?? const [])
            .where((member) => member.onValue == true)
            .every((m) => reported.contributors.contains(m.sourceIdentity));
    if (!isComplete) return false;
    final value = reported.value;
    final wanted = asked.value;
    if (value is num && wanted is num) {
      return _contract(asked.key)?.isSame(value, wanted) ?? value == wanted;
    }

    return value == wanted;
  }

  _Power get _power {
    final asked = _asked['on'];
    if (asked is bool) return asked ? _Power.on : _Power.off;
    final state = _group?.reportedState;
    if (state == null) return _Power.unknown;
    if (_isPowerExpired) return _Power.unknown;
    if (state.onCount > 0) {
      return state.offCount > 0 ? _Power.some : _Power.on;
    }

    return state.offCount > 0 ? _Power.off : _Power.unknown;
  }

  // --------------------------------------------------------------------------
  // COMMANDS
  // --------------------------------------------------------------------------

  /// Sends [values] as one command; [title] names it in its details.
  Future<void> _send(Map<String, Object> values, String title) async {
    if (!mounted || values.isEmpty) return;
    if (values.entries.any((target) => !_isReady(target.key, target.value))) {
      return;
    }
    final targets = [
      for (final target in values.entries)
        PropertyCommandItem(
          deviceId: widget.device.id,
          channelId: _state.channelId,
          propertyId: _output(target.key)!,
          value: target.value,
        ),
    ];
    final command = ++_command;
    final isCover = _profile == 'cover';
    _askedTimer?.cancel();
    setState(() {
      _busy = true;
      _stopping = values['command'] == 'stop';
      _running = null;
      _outcome = null;
      _outcomeTitle = title;
      _isTravel = _travels.contains(values['command']);
      _before = _allReports();
      _askedOf = _definition;
      _asked
        ..clear()
        ..addAll(values);
    });

    CompositeCommandOutcome outcome;
    try {
      outcome = widget.sender != null
          ? await widget.sender!(targets)
          : await _devices!.setCompositeProperties(
              deviceId: widget.device.id,
              properties: targets,
            );
    } catch (_) {
      // It may have gone out: nobody knows what became of it.
      outcome = const CompositeCommandOutcome(
        id: '',
        requestId: '',
        status: 'unknown',
        children: [],
      );
    }
    if (!mounted || command != _command) return;

    setState(() {
      _busy = false;
      _stopping = false;
      _outcome = outcome;
      // A cover that confirmed is on its way: it says itself where it is.
      if (!outcome.confirmed || isCover) {
        _asked.clear();
      } else {
        _askedTimer = Timer(_reportWait, () {
          if (mounted) setState(_asked.clear);
        });
      }
    });
    unawaited(_state.refresh());
  }

  /// Reads the group again; what came of the last command is then out of
  /// date.
  void _refresh() {
    setState(() {
      if (!_busy) _outcome = null;
    });
    unawaited(_state.refresh(explicit: true));
  }

  Future<void> _choose(String category) async {
    final l = AppLocalizations.of(context)!;
    final reported = _reported(category);
    final current = reported == null || reported.mixed ? null : reported.value;
    final chosen = await showAppSelectionDialog<String>(
      context: context,
      title: _fieldLabel(l, category),
      currentValue: current is String ? current : null,
      options: [
        for (final choice in _choices(category))
          SelectionOption(
            value: choice,
            label: _choiceLabel(l, category, choice),
          ),
      ],
    );
    if (chosen == null || !mounted) return;
    unawaited(_sendChoice(l, category, chosen));
  }

  Future<void> _sendChoice(AppLocalizations l, String category, String value) =>
      _send({
        category: value,
      }, _title(l, category, _choiceLabel(l, category, value)));

  static String _title(AppLocalizations l, String category, String value) =>
      outcomeLine([_fieldLabel(l, category), value]);

  // --------------------------------------------------------------------------
  // WORDS
  // --------------------------------------------------------------------------

  static String _fieldLabel(AppLocalizations l, String category) =>
      switch (category) {
        'speed' => l.groupFieldSpeed,
        'swing' => l.groupFieldSwing,
        'direction' => l.groupFieldDirection,
        'mode' => l.groupFieldMode,
        'position' => l.groupFieldPosition,
        'tilt' => l.groupFieldTilt,
        'type' => l.groupFieldType,
        'status' => l.groupFieldStatus,
        'in_use' => l.groupFieldInUse,
        'brightness' => l.groupFieldBrightness,
        'color_temperature' => l.light_mode_temperature,
        'color' => l.light_mode_color,
        'saturation' => l.groupFieldSaturation,
        _ => l.groupFieldOn,
      };

  static String _choiceLabel(
    AppLocalizations l,
    String category,
    String value,
  ) {
    final known = switch (category) {
      'speed' => switch (FanSpeedLevelValue.fromValue(value)) {
        final level? => FanUtils.getSpeedLevelLabel(l, level),
        _ => null,
      },
      'mode' => switch (FanModeValue.fromValue(value)) {
        final mode? => FanUtils.getModeLabel(l, mode),
        _ => null,
      },
      'direction' => switch (FanDirectionValue.fromValue(value)) {
        final direction? => FanUtils.getDirectionLabel(l, direction),
        _ => null,
      },
      'status' => switch (value) {
        'opened' => l.window_covering_status_open,
        'closed' => l.window_covering_status_closed,
        'opening' => l.window_covering_status_opening,
        'closing' => l.window_covering_status_closing,
        'stopped' => l.window_covering_status_stopped,
        _ => null,
      },
      'type' => switch (value) {
        'curtain' => l.window_covering_type_curtain,
        'blind' => l.window_covering_type_blind,
        'roller' => l.window_covering_type_roller,
        'outdoor_blind' => l.window_covering_type_outdoor_blind,
        'venetian_blind' => l.window_covering_type_venetian_blind,
        'vertical_blind' => l.window_covering_type_vertical_blind,
        'shutter' => l.window_covering_type_shutter,
        'awning' => l.window_covering_type_awning,
        _ => null,
      },
      _ => null,
    };

    return known ?? value.replaceAll('_', ' ');
  }

  /// [category] in words, as the members report it together.
  String _valueText(AppLocalizations l, String category) {
    final reported = _reported(category);
    if (reported == null) return l.groupUnknown;
    if (reported.mixed) return l.groupMixed;

    return switch (reported.value) {
      null => l.groupUnknown,
      final bool value => value ? l.groupOn : l.groupOff,
      final num value => _numberText(category, value.toDouble()),
      final value => _choiceLabel(l, category, '$value'),
    };
  }

  /// A number with its unit.
  String _numberText(String category, double value) =>
      '${_format(category, value)}${_unit(category)}';

  /// A number with the decimals its settings need. A colour is the hue, or
  /// whole degrees where the lights take red, green and blue.
  String _format(String category, num value) => DeviceStateRows.number(
    value,
    category == 'color' && !_hasHue
        ? 0
        : _contract(category == 'color' ? 'hue' : category)?.decimals ?? 2,
  );

  String _unit(String category) => switch (_capability(category)?.unit) {
    final String unit when unit.isNotEmpty => ' $unit',
    _ when category == 'color_temperature' => ' K',
    _ => ' %',
  };

  // --------------------------------------------------------------------------
  // MEMBERS
  // --------------------------------------------------------------------------

  ChannelView? _source(DevicesVirtualPluginDataLightGroupMember member) =>
      switch (member.sourceChannel) {
        final String id => _devices?.getChannel(id),
        _ => null,
      };

  DeviceView? _sourceDevice(DevicesVirtualPluginDataLightGroupMember member) =>
      switch (_source(member)) {
        final ChannelView channel => _devices?.getDevice(channel.device),
        _ => null,
      };

  /// The members' devices by member, each with its channel and the start of
  /// its identity as far as they tell the members apart.
  Map<String, String> _memberNames(AppLocalizations l) {
    final members = _group!.members;
    final names = DeviceStateRows.distinctNames([
      for (final member in members)
        (
          // The gateway drops the channel of a device that is gone; one it
          // still names is only not known here.
          name: switch ((_sourceDevice(member), _source(member))) {
            (final device?, final channel?) => [device.name, channel.name],
            _ => [
              member.sourceChannel == null
                  ? l.group_member_removed
                  : l.group_member_unknown,
            ],
          },
          identity: member.sourceIdentity,
        ),
    ]);

    return {
      for (final (index, member) in members.indexed) member.id: names[index],
    };
  }

  String _nameOf(AppLocalizations l, String identity) {
    final member = _group?.members.firstWhereOrNull(
      (member) => member.sourceIdentity == identity,
    );

    return member == null
        ? l.group_member_removed
        : _memberNames(l)[member.id]!;
  }

  /// Why the gateway leaves the member out, if it does.
  List<String> _memberReasons(
    DevicesVirtualPluginDataLightGroupMember member,
  ) =>
      _group?.reportedState?.members
          .firstWhereOrNull(
            (reported) => reported.sourceIdentity == member.sourceIdentity,
          )
          ?.reasons ??
      const [];

  /// Whether what the members said of their power is too old to show.
  bool get _isPowerExpired =>
      (_group?.reportedState?.properties.any((p) => p.category.json == 'on') ??
          false) &&
      _reported('on') == null;

  /// Whether the member says what the group is about: whether it is on, or
  /// where the cover is.
  bool _isReporting(DevicesVirtualPluginDataLightGroupMember member) {
    if (_profile == 'cover') {
      return ['position', 'status'].any((category) => _tells(member, category));
    }
    final reported = _group?.reportedState?.members.firstWhereOrNull(
      (reported) => reported.sourceIdentity == member.sourceIdentity,
    );

    return reported?.onValue != null && !_isPowerExpired;
  }

  /// What every member says now.
  Map<String, Map<String, String>> _allReports() {
    final l = AppLocalizations.of(context)!;

    return {
      for (final member in _group?.members ?? const [])
        member.sourceIdentity: _memberReports(l, member),
    };
  }

  /// Whether a member that did not answer has reported something else since
  /// it was asked: what it does now then counts. A report that only grew too
  /// old is none.
  bool _hasNews(AppLocalizations l, String identity) {
    final before = _before[identity];
    final member = _group?.members.firstWhereOrNull(
      (member) => member.sourceIdentity == identity,
    );

    return before != null &&
        member != null &&
        _memberReports(
          l,
          member,
        ).entries.any((report) => before[report.key] != report.value);
  }

  DeviceStateRow _memberRow(
    AppLocalizations l,
    DevicesVirtualPluginDataLightGroupMember member,
    String name,
    Set<String> silent,
  ) {
    DeviceStateRow row(String value, DeviceStateTone tone) => DeviceStateRow(
      id: 'member-${member.sourceIdentity}',
      label: name,
      value: value,
      tone: tone,
    );
    DeviceStateRow warning(String value) => row(value, DeviceStateTone.warning);

    final reasons = _memberReasons(member);
    if (member.sourceChannel == null ||
        reasons.any((reason) => reason.startsWith('missing_'))) {
      return warning(l.thermostat_member_missing);
    }
    final isReporting = _isReporting(member);
    if (!isReporting) {
      final reason = reasons
          .where((reason) => reason != 'no_fresh_provider_feedback')
          .map((reason) => groupReasonText(l, reason))
          .nonNulls
          .firstOrNull;
      if (reason != null) return warning(reason);
      if (_sourceDevice(member)?.isOnline == false) {
        return warning(l.device_status_offline);
      }
    }
    if (silent.contains(member.sourceIdentity)) {
      return warning(l.thermostat_answer_unknown);
    }
    // Before the first report there is nothing to warn of.
    if (!isReporting) {
      return _group?.reportedState == null
          ? row(l.groupUnknown, DeviceStateTone.dim)
          : warning(l.outcome_no_data);
    }

    final reports = _memberReports(l, member);
    if (_profile == 'cover') {
      return row(_coverText(l, member, reports), DeviceStateTone.plain);
    }

    return row(
      outcomeLine(reports.values.toList()),
      reports['on'] == l.groupOff ? DeviceStateTone.dim : DeviceStateTone.plain,
    );
  }

  /// Whether what the member says of [category] is fresh: the gateway counts
  /// each property of a member by itself, and leaves out the old ones.
  bool _tells(
    DevicesVirtualPluginDataLightGroupMember member,
    String category,
  ) =>
      _reported(category)?.contributors.contains(member.sourceIdentity) ??
      false;

  /// What the member says now, by property, in words.
  Map<String, String> _memberReports(
    AppLocalizations l,
    DevicesVirtualPluginDataLightGroupMember member,
  ) {
    if (!_isReporting(member)) return const {};
    String? text(String category) {
      if (!_tells(member, category)) return null;
      final property = _source(
        member,
      )?.propertyOf(DevicesModulePropertyCategory.fromJson(category));
      final number = numberValueOf(property);
      if (number != null) return '${_format(category, number)} %';
      final choice = textValueOf(property);

      return choice == null ? null : _choiceLabel(l, category, choice);
    }

    if (_profile == 'cover') {
      return {'position': ?text('position'), 'status': ?text('status')};
    }
    final isOn = _group!.reportedState!.members
        .firstWhere((m) => m.sourceIdentity == member.sourceIdentity)
        .onValue!;

    return {
      'on': isOn ? l.groupOn : l.groupOff,
      if (isOn && _profile == 'light') 'brightness': ?text('brightness'),
      if (isOn && _profile == 'fan') 'speed': ?text('speed'),
    };
  }

  String _coverText(
    AppLocalizations l,
    DevicesVirtualPluginDataLightGroupMember member,
    Map<String, String> reports,
  ) {
    final status = textValueOf(
      _source(member)?.propertyOf(DevicesModulePropertyCategory.status),
    );
    if (reports['status'] != null &&
        const ['opening', 'closing'].contains(status)) {
      return l.group_moving;
    }

    return reports['position'] ?? reports['status'] ?? l.groupUnknown;
  }

  // --------------------------------------------------------------------------
  // HERO
  // --------------------------------------------------------------------------

  /// How the hero's value reads: a number with its unit, or a word.
  DeviceStateHero _hero(
    AppLocalizations l, {
    required String category,
    required String? word,
    double? number,
    String unit = ' %',
    bool dimmed = false,
    Color? swatch,
    String? feedback,
    List<DeviceStateSegment> segments = const [],
    DeviceStateSlider? slider,
    required List<DeviceStateButton> buttons,
  }) {
    final text = word ?? (number == null ? l.groupUnknown : null);

    return DeviceStateHero(
      value: text ?? _format(category, number!),
      unit: text == null ? unit : null,
      isWord: text != null,
      dimmed: dimmed || text == l.groupUnknown,
      swatch: text == null ? swatch : null,
      feedback: feedback,
      outcome: _outcomePill(l),
      state: _isPending ? ControlState.pending : ControlState.idle,
      segments: segments,
      slider: slider,
      buttons: buttons,
    );
  }

  List<DeviceStateButton> _powerButtons(AppLocalizations l) => [
    for (final on in [false, true])
      DeviceStateButton(
        id: on ? 'on' : 'off',
        label: on ? l.group_turn_on : l.group_turn_off,
        selected: _power == (on ? _Power.on : _Power.off),
        onTap: _isReady('on')
            ? () => _send({'on': on}, on ? l.group_turn_on : l.group_turn_off)
            : null,
      ),
  ];

  DeviceStateSlider? _slider(
    AppLocalizations l,
    String category, {
    List<Color>? track,
    bool enabled = true,
  }) {
    final range = _range(category);
    if (range == null || range.max <= range.min) return null;
    final label = l.group_value_for_all(_fieldLabel(l, category));

    return DeviceStateSlider(
      value: _number(category) ?? range.min,
      min: range.min,
      max: range.max,
      step: range.step ?? 0,
      label: label,
      format: (value) => _format(category, value),
      unit: _unit(category),
      track: track,
      onChanged: enabled && _isReady(category)
          ? (value) {
              final target = range.target(value);
              if (target == null) return;
              _send(
                {category: target},
                outcomeLine([label, _numberText(category, target.toDouble())]),
              );
            }
          : null,
    );
  }

  /// The switch between the values a hero can show.
  List<DeviceStateSegment> _segments(
    AppLocalizations l,
    List<(String, IconData)> values,
    String selected,
  ) => values.length < 2
      ? const []
      : [
          for (final (category, icon) in values)
            DeviceStateSegment(
              id: category,
              label: _fieldLabel(l, category),
              icon: icon,
              selected: category == selected,
              onTap: () => setState(() => _segment = category),
            ),
        ];

  String _selected(List<(String, IconData)> values) => values
      .map((value) => value.$1)
      .firstWhere(
        (category) => category == _segment,
        orElse: () => values.first.$1,
      );

  String? _powerWord(AppLocalizations l) => switch (_power) {
    _Power.off => l.groupOff,
    _Power.unknown => l.groupUnknown,
    _ => null,
  };

  DeviceStateHero _switchHero(AppLocalizations l) => _hero(
    l,
    category: 'on',
    word: switch (_power) {
      _Power.on => l.groupOn,
      _Power.some => l.groupMixed,
      _ => _powerWord(l),
    },
    dimmed: _power == _Power.off,
    buttons: _powerButtons(l),
  );

  // Light --------------------------------------------------------------------

  static const _rgb = ['color_red', 'color_green', 'color_blue'];

  bool get _hasRgb => _rgb.every((category) => _range(category) != null);

  bool get _hasHue => _range('hue') != null && _range('saturation') != null;

  DeviceStateHero _lightHero(AppLocalizations l) {
    final values = [
      if (_range('brightness') != null) ('brightness', MdiIcons.weatherSunny),
      if (_range('color_temperature') != null)
        ('color_temperature', MdiIcons.thermometer),
      if (_hasHue || _hasRgb) ('color', MdiIcons.paletteOutline),
      if (_hasHue) ('saturation', MdiIcons.opacity),
    ];
    if (values.isEmpty) return _switchHero(l);

    final category = _selected(values);
    final isOn = _power == _Power.on || _power == _Power.some;
    final isBrightness = category == 'brightness';
    final mixed = category == 'color'
        ? (_hasHue ? _isMixed('hue') : _rgb.any(_isMixed))
        : _isMixed(category);
    final hue = category == 'color' || category == 'saturation' ? _hue : null;
    final hueColor = HSVColor.fromAHSV(
      1,
      (hue ?? 0).clamp(0.0, 360.0),
      1,
      1,
    ).toColor();
    final number = category == 'color' ? hue : _number(category);

    final DeviceStateSlider? slider;
    Color? swatch;
    if (category == 'color') {
      slider = _hueSlider(l, hue, enabled: isOn);
      swatch = hueColor;
    } else {
      slider = _slider(
        l,
        category,
        track: switch (category) {
          'brightness' => AppHeroTracks.brightness(
            Theme.of(context).brightness,
          ),
          'color_temperature' => AppHeroTracks.colorTemperature,
          _ => AppHeroTracks.saturation(hueColor),
        },
        // A saturation belongs to a colour: without one there is nothing to
        // send it with.
        enabled: isOn && (category != 'saturation' || hue != null),
      );
      if (category == 'color_temperature' && slider != null) {
        swatch = AppHeroTracks.sample(
          AppHeroTracks.colorTemperature,
          slider.share,
        );
      }
    }

    return _hero(
      l,
      category: category,
      // The brightness of lights that differ is their average, so it stays a
      // number the slider can stand at.
      word: _powerWord(l) ?? (mixed && !isBrightness ? l.groupMixed : null),
      number: number,
      unit: category == 'color' ? '°' : _unit(category),
      dimmed: !isOn,
      swatch: swatch,
      feedback: isOn && isBrightness && mixed
          ? l.group_average
          : l.group_value_for_all(_fieldLabel(l, category)),
      segments: _segments(l, values, category),
      slider: slider,
      buttons: _powerButtons(l),
    );
  }

  /// The lights' shared hue in degrees; null while they differ or say none.
  double? get _hue {
    if (_hasHue) return _isMixed('hue') ? null : _number('hue');
    final color = _rgbColor;

    return color == null ? null : HSVColor.fromColor(color).hue;
  }

  Color? get _rgbColor {
    if (_rgb.any(_isMixed)) return null;
    final shares = [
      for (final category in _rgb)
        switch ((_number(category), _range(category))) {
          (final number?, final range?) when range.max > range.min =>
            ((number - range.min) / (range.max - range.min)).clamp(0.0, 1.0),
          _ => null,
        },
    ];
    if (shares.contains(null)) return null;

    return Color.from(
      alpha: 1,
      red: shares[0]!,
      green: shares[1]!,
      blue: shares[2]!,
    );
  }

  DeviceStateSlider? _hueSlider(
    AppLocalizations l,
    double? hue, {
    required bool enabled,
  }) {
    final range = _hasHue ? _range('hue')! : null;
    final min = range?.min ?? 0.0;
    final max = range?.max ?? 360.0;
    if (max <= min) return null;
    final label = l.group_value_for_all(l.light_mode_color);
    final categories = _hasHue ? const ['hue', 'saturation'] : _rgb;

    return DeviceStateSlider(
      value: hue ?? min,
      min: min,
      max: max,
      step: range?.step ?? 1,
      label: label,
      format: (value) => _format('color', value),
      unit: '°',
      track: AppHeroTracks.hue,
      onChanged: enabled && categories.every(_isReady)
          ? (value) => _sendColor(
              value,
              outcomeLine([label, '${_format('color', value)}°']),
            )
          : null,
    );
  }

  /// A colour goes out whole: every part of it, or nothing. Lights that were
  /// white or differed take the colour in full.
  void _sendColor(double hue, String title) {
    const faint = 0.05;
    final double saturation;
    if (_hasHue) {
      final range = _range('saturation')!;
      final known = _isMixed('saturation') ? null : _number('saturation');
      final share = known == null || range.max <= range.min
          ? 0.0
          : (known - range.min) / (range.max - range.min);
      saturation = share > faint ? share : 1;
    } else {
      final color = _rgbColor;
      final share = color == null ? 0.0 : HSVColor.fromColor(color).saturation;
      saturation = share > faint ? share : 1;
    }

    num? at(String category, double share) {
      final range = _range(category)!;

      return range.target(
        (range.min + share * (range.max - range.min))
            .clamp(range.min, range.max)
            .toDouble(),
      );
    }

    final Map<String, num?> values;
    if (_hasHue) {
      values = {
        'hue': _range('hue')!.target(hue),
        'saturation': at('saturation', saturation),
      };
    } else {
      final color = HSVColor.fromAHSV(
        1,
        hue.clamp(0.0, 360.0),
        saturation.clamp(0.0, 1.0),
        1,
      ).toColor();
      values = {
        'color_red': at('color_red', color.r),
        'color_green': at('color_green', color.g),
        'color_blue': at('color_blue', color.b),
      };
    }
    if (values.values.contains(null)) return;
    unawaited(_send(values.cast<String, Object>(), title));
  }

  // Fan ----------------------------------------------------------------------

  DeviceStateHero _fanHero(AppLocalizations l) {
    final slider = _slider(l, 'speed');
    final speeds = slider == null && _isWritable('speed')
        ? _choices('speed')
        : const <String>[];
    final asked = _asked['speed'];
    final reported = _reported('speed');
    final speed = asked is String
        ? asked
        : reported != null && !reported.mixed && reported.value is String
        ? reported.value! as String
        : null;
    final hasSpeed = slider != null || speeds.isNotEmpty;
    final number = slider == null ? null : _number('speed');

    return _hero(
      l,
      category: 'speed',
      word:
          _powerWord(l) ??
          (_isMixed('speed') || _power == _Power.some && !hasSpeed
              ? l.groupMixed
              : speed != null
              ? _choiceLabel(l, 'speed', speed)
              : number == null
              ? l.groupOn
              : null),
      number: number,
      unit: _unit('speed'),
      dimmed: _power == _Power.off,
      feedback: hasSpeed ? l.group_value_for_all(l.groupFieldSpeed) : null,
      segments: [
        for (final choice in speeds)
          DeviceStateSegment(
            id: choice,
            label: _choiceLabel(l, 'speed', choice),
            icon: _speedIcon(choice),
            selected: choice == speed,
            onTap: _isReady('speed')
                ? () => _sendChoice(l, 'speed', choice)
                : null,
          ),
      ],
      slider: slider,
      buttons: _powerButtons(l),
    );
  }

  static IconData _speedIcon(String speed) => switch (speed) {
    'off' => MdiIcons.fanOff,
    'low' => MdiIcons.fanSpeed1,
    'medium' => MdiIcons.fanSpeed2,
    'high' => MdiIcons.fanSpeed3,
    'turbo' => MdiIcons.fanPlus,
    'auto' => MdiIcons.fanAuto,
    _ => MdiIcons.fan,
  };

  /// What a fan sets besides its speed.
  List<DeviceStateRow> _fanOptions(AppLocalizations l) => [
    for (final category in const ['mode', 'swing', 'direction'])
      if (_capability(category) case final capability?)
        DeviceStateRow(
          id: category,
          label: _fieldLabel(l, category),
          value: switch (_asked[category]) {
            final bool asked => asked ? l.groupOn : l.groupOff,
            final String asked => _choiceLabel(l, category, asked),
            _ => _valueText(l, category),
          },
          state: _busy && _asked.containsKey(category)
              ? ControlState.pending
              : ControlState.idle,
          onTap: !_isReady(category)
              ? null
              : capability.dataType.json == 'bool'
              ? () {
                  final on = _reported(category)?.value != true;
                  _send({
                    category: on,
                  }, _title(l, category, on ? l.groupOn : l.groupOff));
                }
              : _choices(category).isEmpty
              ? null
              : () => _choose(category),
        ),
  ];

  // Cover --------------------------------------------------------------------

  DeviceStateHero _coverHero(AppLocalizations l) {
    final values = [
      ('position', MdiIcons.arrowUpDown),
      // Offered only where every cover can be tilted.
      if (_range('tilt') != null && _isOffered('tilt'))
        ('tilt', MdiIcons.angleAcute),
    ];
    final category = _selected(values);
    final status = _reported('status');
    final number = _number(category);
    final statusWord = status == null
        ? null
        : status.mixed
        ? l.groupMixed
        : status.value is String
        ? _choiceLabel(l, 'status', status.value! as String)
        : null;

    DeviceStateButton button(String id, String label, IconData icon) =>
        DeviceStateButton(
          id: id,
          label: label,
          icon: icon,
          onTap: _isReady('command', id)
              ? () => _send({'command': id}, label)
              : null,
        );

    return _hero(
      l,
      category: category,
      word: number != null
          ? null
          : _isMixed(category)
          ? l.groupMixed
          : category == 'position'
          ? statusWord
          : null,
      number: number,
      unit: _unit(category),
      feedback: number != null && category == 'position' ? statusWord : null,
      segments: _segments(l, values, category),
      slider: _isOffered(category) ? _slider(l, category) : null,
      buttons: [
        button('open', l.groupOpenAll, MdiIcons.arrowUp),
        button('stop', l.groupStop, MdiIcons.stop),
        button('close', l.groupCloseAll, MdiIcons.arrowDown),
      ],
    );
  }

  /// What a cover group reports besides its position, without a state that
  /// [shown], the hero's value, says already.
  List<DeviceStateRow> _coverDetails(AppLocalizations l, String shown) => [
    for (final category in const ['status', 'tilt', 'type'])
      if (_reported(category) case final reported?
          when (reported.mixed || reported.value != null) &&
              !(category == 'tilt' && _isOffered('tilt')) &&
              !(category == 'status' && _valueText(l, category) == shown))
        DeviceStateRow(
          id: category,
          label: _fieldLabel(l, category),
          value: _valueText(l, category),
        ),
  ];

  // --------------------------------------------------------------------------
  // OUTCOME
  // --------------------------------------------------------------------------

  DeviceStateOutcome? _outcomePill(AppLocalizations l) {
    if (_state.needsReload) {
      return DeviceStateOutcome(
        outcome: AppOutcome.conflict,
        label: l.outcome_conflict,
        onDetails: () => showOutcomeDetailsSheet(
          context,
          title: l.outcome_conflict,
          rows: const [],
          note: l.group_changed_note,
          actionLabel: l.group_refresh,
          onAction: () {
            if (mounted) _refresh();
          },
        ),
      );
    }
    final outcome = _outcome;
    if (outcome != null) {
      final results = compositeMemberResults(outcome);

      return DeviceStateOutcome(
        outcome: compositeOutcome(outcome),
        label: compositeOutcomeLine(l, outcome, lights: _profile == 'light'),
        onDetails: results.isEmpty || outcome.confirmed && !_isTravel
            ? null
            : () => _showResults(results),
      );
    }
    if (_state.error != null || !_state.connected) {
      return DeviceStateOutcome(
        outcome: AppOutcome.unavailable,
        label: l.outcome_no_data,
      );
    }

    return _profile == 'cover' ? _limitsPill(l) : null;
  }

  IconData get _icon =>
      buildDeviceIcon(widget.device.category, widget.device.icon);

  void _showResults(List<CompositeMemberResult> results) {
    final l = AppLocalizations.of(context)!;
    showOutcomeDetailsSheet(
      context,
      title: _outcomeTitle ?? l.lighting_group_command,
      rows: [
        for (final result in results)
          OutcomeDetailRow(
            icon: _icon,
            label: _nameOf(l, result.identity),
            outcome: result.outcome,
            status: compositeResultText(l, result),
          ),
      ],
      note: _isTravel ? l.groupCoverMeaning : null,
    );
  }

  /// Why one of Open, Stop and Close is off: which cover, and what it says.
  DeviceStateOutcome? _limitsPill(AppLocalizations l) {
    final operations = _group?.operations;
    if (operations == null) return null;
    final blocked = operations
        .where(
          (entry) =>
              ['open', 'stop', 'close'].contains(entry.operation.json) &&
              !entry.commandable,
        )
        .toList();
    if (blocked.isEmpty) return null;

    // By member and reason, the commands it stops.
    final limits = <(String, String), List<String>>{};
    for (final entry in blocked) {
      final command = switch (entry.operation.json) {
        'open' => l.groupOpen,
        'close' => l.groupClose,
        _ => l.groupStop,
      };
      for (final member in entry.members.where((m) => !m.commandable)) {
        final reason =
            member.reasons
                .map((reason) => groupReasonText(l, reason))
                .nonNulls
                .firstOrNull ??
            l.groupUnavailable;
        limits
            .putIfAbsent((member.sourceIdentity, reason), () => [])
            .add(command);
      }
    }
    final label = blocked.length < 3
        ? l.group_commands_some_off
        : l.group_commands_off;

    return DeviceStateOutcome(
      outcome: AppOutcome.unavailable,
      label: label,
      onDetails: limits.isEmpty
          ? null
          : () => showOutcomeDetailsSheet(
              context,
              title: label,
              rows: [
                for (final MapEntry(key: (identity, reason), value: commands)
                    in limits.entries)
                  OutcomeDetailRow(
                    icon: _icon,
                    label: outcomeLine([
                      _nameOf(l, identity),
                      commands.join(', '),
                    ]),
                    outcome: AppOutcome.unavailable,
                    status: reason,
                  ),
              ],
              note: '',
            ),
    );
  }

  // --------------------------------------------------------------------------
  // BUILD
  // --------------------------------------------------------------------------

  AppTone get _color => switch (_channel?.category.json) {
    'light' || 'switcher' => AppTone.lights,
    'outlet' => AppTone.energy,
    'fan' => AppTone.climate,
    'window_covering' => AppTone.shading,
    _ => AppTone.accent,
  };

  bool get _isActive {
    if (_profile != 'cover') {
      return _power == _Power.on || _power == _Power.some;
    }
    final position = _reported('position');
    if (position != null && (position.mixed || position.value is num)) {
      return position.mixed || (position.value! as num) > 0;
    }
    final status = _reported('status');

    return status != null &&
        (status.mixed || status.value != null && status.value != 'closed');
  }

  String _line(AppLocalizations l, int reporting) {
    final total = _group!.members.length;
    if (_group!.reportedState != null && reporting < total) {
      return l.group_line_reporting(reporting, total);
    }
    if (_profile == 'cover') return l.group_count(total);

    return switch (_power) {
      _Power.on => l.group_line_on(total),
      _Power.off => l.group_line_off(total),
      _Power.some => l.group_line_some_on(
        _group!.reportedState!.onCount.toInt(),
        total,
      ),
      _Power.unknown => l.group_count(total),
    };
  }

  /// Refresh, for covers as they are drawn, for the others once there is a
  /// reason to.
  DeviceStateAction? _action(AppLocalizations l) {
    final outcome = _outcome;
    final isNeeded =
        _group == null ||
        _profile == 'cover' ||
        _state.needsReload ||
        _state.error != null ||
        outcome != null && compositeOutcome(outcome) == AppOutcome.notConfirmed;
    if (!isNeeded) return null;

    return DeviceStateAction(
      id: 'refresh',
      icon: MdiIcons.refresh,
      label: l.group_refresh,
      onTap: _state.connected ? _refresh : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context)!;
    final group = _group;
    final color = _color;

    if (group == null) {
      final failed = _state.error != null || !_state.connected;

      return DeviceStateDetailView(
        data: DeviceStateDetailData(
          name: widget.device.name,
          isOnline: true,
          color: color,
        ),
        icon: _icon,
        config: widget.config,
        onBack: widget.onBack,
        placeholder: failed
            ? Center(
                child: SingleChildScrollView(
                  child: StateTemplate(
                    key: const ValueKey('group-error'),
                    state: AppScreenState.error,
                    title: l.group_load_failed,
                    onAction: _refresh,
                  ),
                ),
              )
            : const HeroSkeleton(key: ValueKey('group-loading')),
      );
    }

    final silent = {
      if (_outcome case final outcome?)
        for (final result in compositeMemberResults(outcome))
          if (result.timedOut && !_hasNews(l, result.identity)) result.identity,
    };
    final names = _memberNames(l);
    final obstruction = _reported('obstruction');
    final reporting = group.members.where(_isReporting).length;
    final hero = switch (_profile) {
      'light' => _lightHero(l),
      'fan' => _fanHero(l),
      'cover' => _coverHero(l),
      _ => _switchHero(l),
    };

    return DeviceStateDetailView(
      // The gateway keeps no connection state for a group: its members say
      // whether they are there.
      data: DeviceStateDetailData(
        name: widget.device.name,
        isOnline: true,
        line: _line(l, reporting),
        warnings: [
          if (obstruction != null &&
              (obstruction.mixed || obstruction.value == true))
            l.window_covering_obstruction_warning,
        ],
        color: color,
        isActive: _isActive,
        hero: hero,
        action: _action(l),
        sections: [
          if (_profile == 'fan')
            DeviceStateSection(title: l.group_options, rows: _fanOptions(l)),
          DeviceStateSection(
            title: l.group_members,
            rows: [
              for (final member in group.members)
                _memberRow(l, member, names[member.id]!, silent),
            ],
          ),
          if (_profile == 'cover')
            DeviceStateSection(
              title: l.thermostat_details,
              rows: _coverDetails(l, hero.value),
            ),
          if (_capability('in_use') != null)
            DeviceStateSection(
              title: l.thermostat_details,
              rows: [
                DeviceStateRow(
                  id: 'in_use',
                  label: l.groupFieldInUse,
                  value: switch (_reported('in_use')) {
                    (value: final bool value, :final mixed, contributors: _)
                        when !mixed =>
                      value ? l.group_yes : l.group_no,
                    _ => _valueText(l, 'in_use'),
                  },
                ),
              ],
            ),
        ],
      ),
      icon: _icon,
      config: widget.config,
      onBack: widget.onBack,
    );
  }
}
