import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/circular_control_dial.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/panel_visibility.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/native_thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat_comfort.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat_commands.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat_input.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat_member.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat_words.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/thermostat.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// Device-scoped controls for a virtual climate controller. Physical thermostat
/// details use their own controller and must never command these claimed leaves.
///
/// The screen is the one thermostat layout (docs/display-ui-design-spec.md §6):
/// the dial, the modes, the comfort presets and the running override. A dial
/// edit while a preset or an override is in force asks how long to keep the
/// new target; otherwise it changes the manual setpoint. What the controller,
/// its members and its sensors report is in the read-only Details layer in
/// plain language, gated by the same evidence fences as before.
class VirtualThermostatDeviceDetail extends StatefulWidget {
  final ThermostatDeviceView device;
  final bool detectNative;

  const VirtualThermostatDeviceDetail({
    super.key,
    required this.device,
    this.detectNative = false,
  });

  @override
  State<VirtualThermostatDeviceDetail> createState() =>
      _VirtualThermostatDeviceDetailState();
}

/// A dial edit waiting on the override picker, or a duration change of the
/// running override.
class _Keep {
  const _Keep({
    required this.intent,
    this.heating,
    this.cooling,
    this.preset,
    this.change = false,
  });

  final VirtualThermostatComfortIntent intent;
  final double? heating;
  final double? cooling;

  /// The running override's preset, kept when only its duration changes.
  final String? preset;

  /// Changes the duration of the running override.
  final bool change;
}

class _VirtualThermostatDeviceDetailState
    extends State<VirtualThermostatDeviceDetail>
    with PanelVisibility<VirtualThermostatDeviceDetail> {
  Timer? _refreshTimer;
  Timer? _freshnessTimer;
  Timer? _resyncTimer;
  SocketService? _socket;
  static const _runtimeEvent = 'DevicesVirtualPlugin.Thermostat.RuntimeChanged';
  Map<String, dynamic>? _latestHint;
  int _hintSerial = 0;
  bool _hintRefreshNeeded = false;
  bool _configurationMismatchSeen = false;
  DateTime? _runtimeReceivedAt;
  Duration _runtimeAge = Duration.zero;
  final _displayStopwatch = Stopwatch()..start();
  Duration _displayTicks = Duration.zero;
  Duration _runtimeReceivedClock = Duration.zero;
  Duration get _displayClock => _displayStopwatch.elapsed > _displayTicks
      ? _displayStopwatch.elapsed
      : _displayTicks;
  VirtualThermostatActivityFence _activityFence =
      VirtualThermostatActivityFence();
  VirtualThermostatCoolingFence _coolingFence = VirtualThermostatCoolingFence();
  VirtualThermostatEvidenceFence _evidence = VirtualThermostatEvidenceFence();
  Map<String, dynamic>? _configuration;
  Map<String, dynamic>? _runtime;

  /// The last read failed.
  bool _readFailed = false;

  /// The last command failed or was refused.
  bool _commandFailed = false;
  bool _busy = false;
  int _refreshGeneration = 0;
  String? _refreshInFlightFor;

  VirtualThermostatComfortController? _comfort;

  /// The Details layer is open in place of the controls.
  bool _showDetails = false;

  /// Bumped to put the dial back after an edit that was not sent.
  int _dialReset = 0;

  /// The setpoints a command or the picker is on its way with, shown on the
  /// dial until the answer.
  double? _heatDraft;
  double? _coolDraft;

  /// The override picker is open.
  _Keep? _keep;

  /// The open preset or mode chooser: a choice is only taken from the
  /// chooser made for the thermostat still shown.
  final _chooser = AppDialogFence();

  /// Bumped when another thermostat is shown: work started for the old one
  /// ends without touching this one.
  int _deviceSwitches = 0;

  /// Bumped by every command sent: only the latest one ends the busy state
  /// and puts the dial back.
  int _commands = 0;

  /// Bumped when the comfort state reports other targets in force. The
  /// runtime keeps the value it was sent at: a runtime read sent before the
  /// last change still carries the old targets.
  int _comfortTargetsChanged = 0;
  int _runtimeSawComfort = 0;
  String? _comfortTargets;

  String get _path =>
      '/plugins/devices-virtual/producers/thermostats/${widget.device.id}';

  @override
  void initState() {
    super.initState();
    if (widget.detectNative) return;
    _comfort = VirtualThermostatComfortController(
      deviceId: widget.device.id,
      visible: false,
      onChanged: () => unawaited(_refresh(force: true)),
    )..addListener(_comfortChanged);
    if (locator.isRegistered<SocketService>()) {
      _socket = locator<SocketService>();
      _socket!.registerEventHandler(_runtimeEvent, _runtimeChanged);
      _socket!.addConnectionListener(_connectionChanged);
    }
  }

  @override
  void onPanelVisibilityChanged(bool visible) {
    if (widget.detectNative) return;
    _refreshTimer?.cancel();
    _freshnessTimer?.cancel();
    _resyncTimer?.cancel();
    _comfort?.visible = visible;
    if (!visible) return;
    unawaited(_refresh());
    _freshnessTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) {
        setState(() {
          _runtimeAge += const Duration(seconds: 1);
          _displayTicks += const Duration(seconds: 1);
        });
      }
    });
    _refreshTimer = Timer.periodic(
      // Leave two seconds for a response within the unchanged five-second
      // display budget. Uncovered socket hints still invalidate immediately.
      const Duration(seconds: 3),
      (_) => unawaited(_refresh()),
    );
  }

  void _comfortChanged() {
    if (!mounted) return;
    setState(() {
      final comfort = _comfort?.configured ?? false
          ? _comfort?.effective
          : null;
      final targets =
          '${comfort?['heating_setpoint']}/${comfort?['cooling_setpoint']}';
      if (targets != _comfortTargets) {
        _comfortTargets = targets;
        _comfortTargetsChanged++;
      }
      // A choice made against a state that no longer holds is dropped.
      final keep = _keep;
      if (keep != null && !(_comfort?.intentHolds(keep.intent) ?? false)) {
        _closeKeep();
      }
    });
  }

  @override
  void dispose() {
    _refreshGeneration++;
    _refreshInFlightFor = null;
    _displayStopwatch.stop();
    _refreshTimer?.cancel();
    _freshnessTimer?.cancel();
    _resyncTimer?.cancel();
    _socket?.unregisterEventHandler(_runtimeEvent, _runtimeChanged);
    _socket?.removeConnectionListener(_connectionChanged);
    _comfort?.removeListener(_comfortChanged);
    _comfort?.dispose();
    super.dispose();
  }

  @override
  void didUpdateWidget(covariant VirtualThermostatDeviceDetail oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.detectNative) return;
    if (identical(oldWidget.device, widget.device)) return;
    final replacedDevice = oldWidget.device.id != widget.device.id;
    _refreshGeneration++;
    _refreshInFlightFor = null;
    _resyncTimer?.cancel();
    _latestHint = null;
    _hintSerial++;
    _hintRefreshNeeded = true;
    _configurationMismatchSeen = false;
    if (replacedDevice) {
      _coolingFence = VirtualThermostatCoolingFence();
      _evidence = VirtualThermostatEvidenceFence();
      _activityFence = VirtualThermostatActivityFence();
      _configuration = null;
      _runtime = null;
      _comfort?.deviceId = widget.device.id;
      // An edit or a choice for the old thermostat is never sent to this one.
      _deviceSwitches++;
      _chooser.retire();
      _closeKeep();
      _dialReset++;
    }
    _readFailed = false;
    _commandFailed = false;
    if (replacedDevice) _busy = false;
    if (panelVisible) unawaited(_refresh(force: true));
  }

  bool _coversHint(Map<String, dynamic>? runtime, Map<String, dynamic>? hint) =>
      runtime != null &&
      hint != null &&
      runtime['epoch'] is String &&
      runtime['epoch'] == hint['epoch'] &&
      runtime['sequence'] is num &&
      hint['sequence'] is num &&
      (runtime['sequence'] as num) >= (hint['sequence'] as num);

  void _runtimeChanged(String event, Map<String, dynamic> payload) {
    if (!mounted || payload['controller'] != widget.device.id) return;
    // Events are invalidation hints only. They never overwrite an HTTP snapshot.
    if (_coversHint(_runtime, payload) || _coversHint(_latestHint, payload)) {
      return;
    }
    _latestHint = Map<String, dynamic>.from(payload);
    _hintSerial++;
    setState(() => _hintRefreshNeeded = true);
    _scheduleResync();
  }

  void _connectionChanged(bool connected) {
    if (!mounted || !connected) return;
    // A new connection may represent a new server epoch. Fence older HTTP work.
    _refreshGeneration++;
    _refreshInFlightFor = null;
    _latestHint = null;
    _hintSerial++;
    setState(() => _hintRefreshNeeded = true);
    _scheduleResync();
  }

  void _scheduleResync() {
    if (!mounted ||
        !panelVisible ||
        _busy ||
        _refreshInFlightFor != null ||
        _resyncTimer?.isActive == true) {
      return;
    }
    _resyncTimer = Timer(const Duration(milliseconds: 100), () {
      if (mounted && _hintRefreshNeeded) unawaited(_refresh(force: true));
    });
  }

  /// Reads the controller now, as the hint and the poll do.
  @visibleForTesting
  Future<void> refreshNow() => _refresh();

  Future<void> _refresh({bool force = false}) async {
    if (!locator.isRegistered<Dio>() || _busy) return;
    final path = _path;
    if (!force && _refreshInFlightFor == path) return;
    final generation = ++_refreshGeneration;
    final hintSerial = _hintSerial;
    final comfortSeen = _comfortTargetsChanged;
    _refreshInFlightFor = path;
    try {
      final dio = locator<Dio>();
      final responses = await Future.wait([
        dio.get<Map<String, dynamic>>(path),
        dio.get<Map<String, dynamic>>('$path/runtime'),
      ]);
      if (!mounted || generation != _refreshGeneration) return;
      final candidate = Map<String, dynamic>.from(
        responses[1].data?['data'] as Map? ?? {},
      );
      // A runtime GET also publishes an event. Its matching stamp acknowledges
      // that hint, preventing a fetch/event loop while rejecting older snapshots.
      if (_hintSerial != hintSerial && !_coversHint(candidate, _latestHint)) {
        return;
      }
      final configuration = Map<String, dynamic>.from(
        responses[0].data?['data'] as Map? ?? {},
      );
      final configurationRevision = configuration['revision'];
      final runtimeRevision = candidate['configuration_revision'];
      if (!VirtualThermostatEvidenceFence.revisionsCoherent(
        configuration,
        candidate,
      )) {
        // Only a real numeric revision race receives one prompt retry. Malformed
        // envelopes wait for the bounded poll and never mutate accepted evidence.
        final mismatch =
            VirtualThermostatEvidenceFence.revisionValid(
              configurationRevision,
            ) &&
            VirtualThermostatEvidenceFence.revisionValid(runtimeRevision);
        _hintRefreshNeeded = mismatch && !_configurationMismatchSeen;
        if (mismatch) _configurationMismatchSeen = true;
        setState(() => _runtime = null);
        return;
      }
      final acceptedAt = DateTime.now();
      final acceptedClock = _displayClock;
      if (!_evidence.accept(
        configuration,
        candidate,
        acceptedAt,
        acceptedClock,
      )) {
        setState(() => _runtime = null);
        return;
      }
      _configurationMismatchSeen = false;
      _hintRefreshNeeded = false;
      // Prune against exactly the active membership displayed below: configured
      // claims plus non-released runtime-only reservations. Partial/loading
      // membership is not evidence of removal from either source.
      final acceptedMembers = VirtualThermostatMember.read(
        configuration,
        candidate,
      );
      if (VirtualThermostatMember.membershipComplete(
        configuration,
        candidate,
      )) {
        _activityFence.retainClaims(
          acceptedMembers.map((member) => member.claim),
        );
      }
      _coolingFence.accept(configuration, candidate, acceptedAt, acceptedClock);
      _activityFence.accept(acceptedMembers, acceptedAt, acceptedClock);
      setState(() {
        _configuration = configuration;
        _runtime = candidate;
        _runtimeSawComfort = comfortSeen;
        _runtimeReceivedAt = acceptedAt;
        _runtimeAge = Duration.zero;
        _runtimeReceivedClock = acceptedClock;
        _readFailed = false;
      });
    } catch (error) {
      if (mounted && generation == _refreshGeneration) {
        // The bounded poll retries failed HTTP reads.
        _hintRefreshNeeded = false;
        setState(() {
          _readFailed = true;
          _runtime = null;
        });
      }
    } finally {
      if (generation == _refreshGeneration) {
        _refreshInFlightFor = null;
        if (_hintRefreshNeeded) _scheduleResync();
      }
    }
  }

  String? _settingProperty(String role) {
    for (final raw in (_configuration?['settings'] as List? ?? const [])) {
      if (raw is Map && raw['setting'] == role && raw['property'] is String) {
        return raw['property'] as String;
      }
    }
    return null;
  }

  PropertyCommandItem? _command(String role, Object value) {
    final propertyId = _settingProperty(role);
    if (propertyId == null) return null;
    for (final channel in widget.device.channels) {
      for (final property in channel.properties) {
        if (property.id == propertyId && property.isWritable) {
          return PropertyCommandItem(
            deviceId: widget.device.id,
            channelId: channel.id,
            propertyId: property.id,
            value: value,
          );
        }
      }
    }
    return null;
  }

  /// The bounds and step the setpoint property of [role] declares.
  (double, double, double?)? _propertyRange(String role) {
    final propertyId = _settingProperty(role);
    if (propertyId == null) return null;
    for (final channel in widget.device.channels) {
      for (final property in channel.properties) {
        if (property.id != propertyId) continue;
        final format = property.format;
        if (format is NumberListFormatType &&
            format.value.length >= 2 &&
            format.value[0] is num &&
            format.value[1] is num) {
          final minimum = (format.value[0] as num).toDouble();
          final maximum = (format.value[1] as num).toDouble();
          if (maximum > minimum) return (minimum, maximum, property.step);
        }

        return null;
      }
    }
    return null;
  }

  Future<void> _send(
    List<PropertyCommandItem> commands, {
    bool requireAtomicBatch = false,
  }) async {
    if (_busy || commands.isEmpty || !locator.isRegistered<DevicesService>()) {
      setState(() {
        _heatDraft = null;
        _coolDraft = null;
        _dialReset++;
      });
      return;
    }
    // Not the id: after A, B and A again, a late answer for the first A
    // must not end the command A runs now. Nor a command whose read back
    // ends after a newer command started: the newer one owns the dial.
    final switches = _deviceSwitches;
    final command = ++_commands;
    bool current() =>
        mounted && switches == _deviceSwitches && command == _commands;
    setState(() {
      _busy = true;
      _commandFailed = false;
      _comfort?.clearError();
      _refreshGeneration++;
      _refreshInFlightFor = null;
    });
    try {
      final accepted = await locator<DevicesService>()
          .setMultiplePropertyValues(
            properties: commands,
            context: const PropertyCommandContext(origin: 'panel.device'),
            requireAtomicBatch: requireAtomicBatch,
          );
      if (!current()) return;
      if (!accepted) throw StateError('Thermostat command was rejected.');
      await _refreshAfterCommand();
    } catch (error) {
      if (current()) setState(() => _commandFailed = true);
    } finally {
      if (current()) {
        setState(() {
          _busy = false;
          // The answer (or the failure) decides what the dial shows again.
          _heatDraft = null;
          _coolDraft = null;
          _dialReset++;
        });
        if (_hintRefreshNeeded) _scheduleResync();
      }
    }
  }

  Future<void> _refreshAfterCommand() async {
    // The server accepts desired settings before physical readback settles.
    // Preserve the distinction by always fetching both contracts again.
    if (!mounted) return;
    setState(() => _busy = false);
    await _refresh(force: true);
  }

  bool get _hasHeating =>
      _number(_policy['heatingSetpoint']) != null ||
      _number(_runtime?['heating_setpoint']) != null;

  bool get _hasCooling =>
      _number(_policy['coolingSetpoint']) != null ||
      _number(_runtime?['cooling_setpoint']) != null;

  Map get _policy => _configuration?['policy'] is Map
      ? _configuration!['policy'] as Map
      : const <String, dynamic>{};

  /// The modes this controller offers, in the order of the mode row.
  List<String> get _modes => [
    for (final mode in const ['heat', 'cool', 'auto', 'off'])
      if ((mode != 'heat' && mode != 'auto' || _hasHeating) &&
          (mode != 'cool' && mode != 'auto' || _hasCooling))
        mode,
  ];

  /// Every configured branch has its enable control.
  bool get _modesWritable =>
      (!_hasHeating || _settingProperty('heating_enabled') != null) &&
      (!_hasCooling || _settingProperty('cooling_enabled') != null);

  void _setMode(String mode) {
    final heating = _command('heating_enabled', false);
    final cooling = _command('cooling_enabled', false);
    final commands = virtualThermostatModeCommands(
      mode: mode,
      // The branches the mode row offers: a command for every one of them.
      hasHeating: _hasHeating,
      hasCooling: _hasCooling,
      heatingEnabled: heating,
      coolingEnabled: cooling,
    );
    if (commands != null) unawaited(_send(commands, requireAtomicBatch: true));
  }

  double? _number(Object? value) => value is num ? value.toDouble() : null;

  String? get _requestedMode =>
      (_runtime?['requested_mode'] ?? _configuration?['requested_mode'])
          ?.toString();

  /// The target the controller holds for [branch]: the one in force (a
  /// preset's or an override's) when the runtime or the comfort state
  /// reports it, else the manual setpoint. The runtime's top-level setpoints
  /// are the manual ones.
  ///
  /// The two reads answer apart: the newer one wins. A runtime read sent
  /// before the comfort state last changed (a preset chosen, an override
  /// ended) still carries the old target.
  double? _setpoint(String branch) {
    final effective = _runtime?['effective_comfort'];
    final comfort = _comfort?.configured ?? false ? _comfort?.effective : null;
    final fromRuntime = effective is Map
        ? _number(effective['${branch}_setpoint'])
        : null;
    final fromComfort = _number(comfort?['${branch}_setpoint']);
    final runtimeBehind = _runtimeSawComfort != _comfortTargetsChanged;

    return (runtimeBehind
            ? fromComfort ?? fromRuntime
            : fromRuntime ?? fromComfort) ??
        _number(_runtime?['${branch}_setpoint']) ??
        _number(_policy['${branch}Setpoint']);
  }

  /// How far apart Auto keeps its heating and cooling targets: the
  /// controller refuses a pair closer than its tolerances and margin.
  double get _neutralBand =>
      (_number(_policy['coldTolerance']) ?? 0) +
      (_number(_policy['hotTolerance']) ?? 0) +
      (_number(_policy['neutralMargin']) ?? 0);

  bool get _locked => _configuration?['locked'] == true;

  /// The display's temperature unit. The controller reads and takes Celsius;
  /// only what is shown, and what the dial gives back, is converted. Celsius
  /// until the display and the system configuration are known.
  TemperatureUnit get _unit =>
      locator.isRegistered<DisplayRepository>() &&
          locator.isRegistered<ConfigModuleService>()
      ? DisplayUnits.fromLocator().temperature
      : TemperatureUnit.celsius;

  // --------------------------------------------------------------------------
  // EDITS
  // --------------------------------------------------------------------------

  /// A dial edit of [branch]: an override when a preset or an override is in
  /// force, else the manual setpoint.
  void _edit(String branch, double value) {
    final comfort = _comfort;
    if (comfort != null && comfort.configured && comfort.holds) {
      if (!comfort.canAct) {
        setState(() => _dialReset++);
        return;
      }
      comfort.editing = true;
      setState(() {
        _keep = _Keep(
          intent: comfort.intent(),
          heating: branch == 'heating' ? value : _keep?.heating,
          cooling: branch == 'cooling' ? value : _keep?.cooling,
        );
        if (branch == 'heating') {
          _heatDraft = value;
        } else {
          _coolDraft = value;
        }
      });
      return;
    }
    // Until the comfort state is read, a preset or an override may hold the
    // target: a manual write would change nothing the user sees.
    if (comfort != null && !comfort.canAct) {
      setState(() => _dialReset++);
      return;
    }
    final command = _command('${branch}_setpoint', value);
    setState(() {
      if (branch == 'heating') {
        _heatDraft = value;
      } else {
        _coolDraft = value;
      }
    });
    unawaited(_send([?command]));
  }

  /// The picker for the running override's duration.
  void _changeOverride() {
    final comfort = _comfort;
    final running = comfort?.runningOverride;
    if (comfort == null || running == null || !comfort.canAct) return;
    final resolved = running['resolved_setpoints'] is Map
        ? running['resolved_setpoints'] as Map
        : const {};
    comfort.editing = true;
    setState(() {
      _keep = _Keep(
        intent: comfort.intent(),
        heating: _number(resolved['heating_setpoint']),
        cooling: _number(resolved['cooling_setpoint']),
        preset: running['preset']?.toString(),
        change: true,
      );
    });
  }

  void _closeKeep() {
    _keep = null;
    _heatDraft = null;
    _coolDraft = null;
    _comfort?.editing = false;
  }

  Future<void> _keepFor(ThermostatOverrideDuration duration) async {
    final keep = _keep;
    final comfort = _comfort;
    if (keep == null || comfort == null) return;
    // The other branch keeps the target it has now.
    double? value(String branch) {
      if (comfort.range(branch) == null) return null;
      final edited = branch == 'heating' ? keep.heating : keep.cooling;
      final effective = comfort.effective?['${branch}_setpoint'];

      return edited ??
          (effective is num ? effective.toDouble() : null) ??
          _setpoint(branch);
    }

    final setpoints = keep.change && keep.preset != null
        ? null
        : {
            'heating_setpoint': value('heating'),
            'cooling_setpoint': value('cooling'),
          };
    comfort.editing = false;
    final switches = _deviceSwitches;
    // Out of the picker before the write: the write moves the comfort state
    // on at once, and a picker still open would read as a stale choice and
    // drop the draft the dial shows until the answer.
    _keep = null;
    final sent = comfort.keep(
      duration: duration.duration,
      preset: keep.change ? keep.preset : null,
      setpoints: setpoints,
      intent: keep.intent,
    );
    setState(() => _commandFailed = false);
    final accepted = await sent;
    // Another thermostat shown meanwhile: its dial and its picker are its
    // own.
    if (!mounted || switches != _deviceSwitches) return;
    setState(() {
      _heatDraft = null;
      _coolDraft = null;
      if (!accepted) _dialReset++;
    });
  }

  /// The preset chooser's value for ending the running override; a colon
  /// is never in a preset's name.
  static const _endOverride = ':end-override';

  Future<void> _choosePreset(AppLocalizations l) async {
    final comfort = _comfort;
    if (comfort == null || !comfort.canAct) return;
    final intent = comfort.intent();
    final running = comfort.runningOverride;
    final opened = _chooser.open();
    comfort.editing = true;
    final choice = await showAppSelectionDialog<String>(
      context: context,
      title: l.thermostat_presets_label,
      currentValue: comfort.selectedPreset ?? 'manual',
      onRoute: _chooser.adopt(opened),
      options: [
        // A note or an outcome can take the square's one row: ending the
        // running override stays here.
        if (running != null)
          SelectionOption(
            value: _endOverride,
            label: l.thermostat_override_end,
            group: _overrideText(l, ScreenSizeClass.compact, running),
          ),
        for (final preset in comfort.presets)
          SelectionOption(
            value: preset['preset'] as String,
            label: VirtualThermostatWords.preset(l, preset['preset'] as String),
            group: running == null ? null : l.thermostat_presets_label,
          ),
        SelectionOption(
          value: 'manual',
          label: l.thermostat_mode_manual,
          group: running == null ? null : l.thermostat_presets_label,
        ),
      ],
    );
    // Retired (another thermostat shown): the comfort controller is that
    // thermostat's now, and nothing of this choice reaches it.
    if (!mounted || !_chooser.settle(opened)) return;
    comfort.editing = false;
    if (choice == null) return;
    if (choice == _endOverride) {
      unawaited(comfort.cancelOverride(intent: intent));
      return;
    }
    // Checked against the state the sheet opened on: a choice for another
    // thermostat or an older revision is refused and read again.
    unawaited(
      comfort.select(choice == 'manual' ? null : choice, intent: intent),
    );
  }

  Future<void> _chooseMode(AppLocalizations l, List<String> modes) async {
    final id = widget.device.id;
    final opened = _chooser.open();
    final mode = await showAppSelectionDialog<String>(
      context: context,
      title: l.thermostat_mode_label,
      currentValue: _requestedMode,
      onRoute: _chooser.adopt(opened),
      options: [
        for (final mode in modes)
          SelectionOption(
            value: mode,
            label: VirtualThermostatWords.mode(l, mode),
          ),
      ],
    );
    if (!mounted || !_chooser.settle(opened)) return;
    // The controls may have gone while the chooser was open: locked, a
    // command on its way, the configuration not read.
    if (widget.device.id != id ||
        _configuration == null ||
        _locked ||
        _busy ||
        mode == null ||
        !_modes.contains(mode) ||
        mode == _requestedMode) {
      return;
    }
    _setMode(mode);
  }

  /// Turn on: the one mode there is, else the mode chosen. A user OFF held
  /// while a mode is requested is cleared on its own.
  void _turnOn(AppLocalizations l) {
    final comfort = _comfort;
    if (_requestedMode != 'off' && comfort != null && comfort.userOff) {
      unawaited(comfort.select(comfort.selectedPreset, clearUserOff: true));
      return;
    }
    final on = _modes.where((mode) => mode != 'off').toList();
    if (on.length == 1) {
      _setMode(on.single);
    } else if (on.isNotEmpty) {
      unawaited(_chooseMode(l, on));
    }
  }

  // --------------------------------------------------------------------------
  // BUILD
  // --------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    if (widget.detectNative) {
      return NativeThermostatDeviceDetail(device: widget.device);
    }
    final l = AppLocalizations.of(context) ?? AppLocalizationsEn();
    final theme = Theme.of(context);
    final screen = locator<ScreenService>();

    return ListenableBuilder(
      listenable: screen,
      builder: (context, _) {
        final sizeClass = screen.sizeClass;
        final pad = AppSpacings.scale(ThermostatMetrics.padFor(sizeClass));
        final view = _View.of(this);

        return Scaffold(
          backgroundColor: theme.neutrals.surfacePage,
          body: SafeArea(
            child: Column(
              children: [
                PageHeader(
                  title: widget.device.name,
                  subtitle: _configuration == null
                      ? (_readFailed ? l.outcome_no_data : l.state_loading)
                      : view.doing(l),
                  onBack: () => Navigator.maybePop(context),
                  icon: MdiIcons.thermostat,
                  iconColor: AppTone.climate,
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    spacing: AppSpacings.pMd,
                    children: [
                      if (_settingProperty('locked') != null)
                        HeaderIconButton(
                          key: const ValueKey('thermostat-child-lock'),
                          icon: _locked
                              ? MdiIcons.lock
                              : MdiIcons.lockOpenVariantOutline,
                          color: _locked
                              ? AppTone.accent
                              : AppTone.neutral,
                          semanticLabel: l.thermostat_child_lock_state(
                            _locked
                                ? l.thermostat_lock_locked
                                : l.thermostat_lock_unlocked,
                          ),
                          onTap: !_busy
                              ? () {
                                  final command = _command('locked', !_locked);
                                  if (command != null) {
                                    unawaited(_send([command]));
                                  }
                                }
                              : null,
                        ),
                      HeaderIconButton(
                        key: const ValueKey('thermostat-details'),
                        icon: MdiIcons.informationOutline,
                        color: _showDetails
                            ? AppTone.accent
                            : AppTone.neutral,
                        semanticLabel: _showDetails
                            ? l.thermostat_details_hide
                            : l.thermostat_details_show,
                        onTap: () =>
                            setState(() => _showDetails = !_showDetails),
                      ),
                    ],
                  ),
                ),
                Expanded(
                  child: Padding(
                    padding: EdgeInsets.fromLTRB(pad, 0, pad, pad),
                    child: _buildLayout(l, sizeClass, screen.isSquare, view),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildLayout(
    AppLocalizations l,
    ScreenSizeClass sizeClass,
    bool square,
    _View view,
  ) {
    final config = _configuration;
    // The first read is still out: the layout in skeleton blocks, so nothing
    // moves when it lands (spec §7).
    if (config == null && !_readFailed) return _skeleton(l, sizeClass, square);

    final comfort = _comfort;
    // Desired settings remain editable during a protective pause. Runtime
    // readiness still gates physical output at the backend.
    final canControl = config != null && !_locked && !_busy;
    _syncComfort((config?['revision'] as num?)?.toInt(), !canControl);
    final requestedMode = _requestedMode;
    final modes = _modes;
    final modesEnabled = canControl && _modesWritable;
    final comfortEnabled = canControl && (comfort?.canAct ?? false);
    final configured = comfort?.configured ?? false;
    final running = comfort?.runningOverride;

    final note = _note(l, sizeClass, view);
    final status = _status(l, sizeClass, view);
    final keep = _keep;

    final presetRow = configured
        ? ThermostatPresetRow(
            key: const ValueKey('thermostat-presets'),
            presets: [
              for (final preset in comfort!.presets)
                ThermostatPresetData(
                  value: preset['preset'] as String,
                  label: VirtualThermostatWords.preset(
                    l,
                    preset['preset'] as String,
                  ),
                  temperature: _presetTemperature(
                    comfort,
                    preset['preset'] as String,
                  ),
                ),
              ThermostatPresetData(
                value: 'manual',
                label: l.thermostat_mode_manual,
              ),
            ],
            selected: comfort.selectedPreset ?? 'manual',
            onChanged: (value) {
              if (!comfortEnabled) return;
              final preset = value == 'manual' ? null : value;
              if (preset == comfort.selectedPreset) return;
              unawaited(comfort.select(preset));
            },
            state: comfortEnabled ? ControlState.idle : ControlState.disabled,
            sizeClass: sizeClass,
          )
        : null;

    final overrideRow = running == null
        ? null
        : ThermostatOverrideRow(
            key: const ValueKey('thermostat-override'),
            text: _overrideText(l, sizeClass, running),
            sizeClass: sizeClass,
            onChange: comfortEnabled ? _changeOverride : null,
            onCancel: comfortEnabled
                ? () => unawaited(comfort!.cancelOverride())
                : null,
          );

    final controls = <Widget>[
      ?note,
      if (modes.isNotEmpty)
        ThermostatModeRow<String>(
          key: const ValueKey('thermostat-modes'),
          modes: [
            for (final mode in modes)
              ModeOption(
                value: mode,
                icon: _modeIcon(mode),
                label: VirtualThermostatWords.mode(l, mode),
              ),
          ],
          selected: requestedMode,
          onChanged: (mode) {
            if (modesEnabled && mode != requestedMode) _setMode(mode);
          },
          state: modesEnabled ? ControlState.idle : ControlState.disabled,
          sizeClass: sizeClass,
        ),
      ?presetRow,
      ?overrideRow,
      status,
    ];

    Widget? panel;
    if (keep != null) {
      panel = ThermostatDurationPicker(
        key: const ValueKey('thermostat-keep-picker'),
        title: l.thermostat_keep_for(_keepText(keep)),
        sizeClass: sizeClass,
        onBack: () => setState(() {
          _closeKeep();
          _dialReset++;
        }),
        onKeep: comfortEnabled ? (d) => unawaited(_keepFor(d)) : null,
      );
    } else if (_showDetails) {
      panel = ThermostatDetailsPanel(
        key: const ValueKey('thermostat-details-panel'),
        sections: view.sections(l, context),
        sizeClass: sizeClass,
      );
    }

    final latched = configured && comfort!.userOff;

    // The square drops the controls: its one row carries the running
    // override and its Cancel (the rail button changes the duration).
    final squareOverride = running == null
        ? null
        : ThermostatNote(
            key: const ValueKey('thermostat-square-override'),
            text: _overrideText(l, ScreenSizeClass.compact, running),
            actionLabel: l.button_cancel,
            onAction: comfortEnabled
                ? () => unawaited(comfort!.cancelOverride())
                : null,
            sizeClass: sizeClass,
          );

    final presetsButton = configured
        ? ThermostatRailButton(
            key: const ValueKey('thermostat-rail-presets'),
            icon: MdiIcons.starOutline,
            tone: comfort!.selectedPreset == null
                ? ThermostatRailTone.plain
                : ThermostatRailTone.selected,
            semanticLabel: l.thermostat_rail_presets(
              VirtualThermostatWords.preset(l, comfort.selectedPreset),
            ),
            onTap: comfortEnabled ? () => _choosePreset(l) : null,
          )
        : null;

    return ThermostatLayout(
      sizeClass: sizeClass,
      square: square,
      panel: panel,
      controls: controls,
      // One row: a command on its way or its failure wins over a note; a note
      // (with its action) wins over the status line.
      status: _outcomeFirst
          ? status
          : note ?? (square ? squareOverride : null) ?? status,
      dial: (size) => _buildDial(l, size, sizeClass, view, canControl),
      rail: latched && requestedMode == 'off'
          ? [
              ThermostatRailButton(
                key: const ValueKey('thermostat-rail-turn-on'),
                icon: MdiIcons.power,
                tone: ThermostatRailTone.primary,
                semanticLabel: l.thermostat_turn_on,
                onTap: modesEnabled ? () => _turnOn(l) : null,
              ),
              // The latch note takes the one row: an override that still
              // runs is ended from the presets.
              if (running != null) ?presetsButton,
            ]
          : [
              if (modes.isNotEmpty)
                ThermostatRailButton(
                  key: const ValueKey('thermostat-rail-mode'),
                  icon: _modeIcon(requestedMode),
                  tone: requestedMode == 'off' || requestedMode == null
                      ? ThermostatRailTone.plain
                      : ThermostatRailTone.selected,
                  semanticLabel: l.thermostat_rail_mode(
                    VirtualThermostatWords.mode(l, requestedMode),
                  ),
                  onTap: modesEnabled ? () => _chooseMode(l, modes) : null,
                ),
              ?presetsButton,
              if (running != null)
                ThermostatRailButton(
                  key: const ValueKey('thermostat-rail-override'),
                  icon: MdiIcons.clockOutline,
                  tone: ThermostatRailTone.selected,
                  semanticLabel: _overrideText(
                    l,
                    ScreenSizeClass.regular,
                    running,
                  ),
                  onTap: comfortEnabled ? _changeOverride : null,
                ),
            ],
    );
  }

  /// Tells the comfort state the thermostat's revision and whether its
  /// controls are off, after this frame: a change drops open choices and
  /// reads comfort again.
  void _syncComfort(int? revision, bool disabled) {
    final comfort = _comfort;
    if (comfort == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !identical(comfort, _comfort)) return;
      comfort.revision = revision;
      comfort.disabled = disabled;
    });
  }

  String? _presetTemperature(
    VirtualThermostatComfortController comfort,
    String preset,
  ) {
    final setpoints = comfort.presetSetpoints(preset);
    final heat = _number(setpoints?['heating_setpoint']);
    final cool = _number(setpoints?['cooling_setpoint']);
    final value = _requestedMode == 'cool' ? cool ?? heat : heat ?? cool;

    return value == null
        ? null
        : VirtualThermostatWords.temperature(value, _unit);
  }

  /// The target an override holds: the branch in use, or the range in Auto.
  String _holdText(double? heat, double? cool) {
    final mode = _requestedMode;
    if (mode == 'auto' && heat != null && cool != null) {
      return '${VirtualThermostatWords.temperature(heat, _unit)} – '
          '${VirtualThermostatWords.temperature(cool, _unit)}';
    }
    final value = mode == 'cool' ? cool ?? heat : heat ?? cool;

    return value == null
        ? '—'
        : VirtualThermostatWords.temperature(value, _unit);
  }

  String _keepText(_Keep keep) {
    final effective = _comfort?.effective;
    double? current(String branch) {
      final value = effective?['${branch}_setpoint'];
      return value is num ? value.toDouble() : _setpoint(branch);
    }

    return _holdText(
      keep.heating ?? current('heating'),
      keep.cooling ?? current('cooling'),
    );
  }

  /// "Holding 22.5 °C until 15:30"; "22.5 °C until 15:30" on Compact.
  String _overrideText(
    AppLocalizations l,
    ScreenSizeClass sizeClass,
    Map<String, dynamic> running,
  ) {
    final resolved = running['resolved_setpoints'] is Map
        ? running['resolved_setpoints'] as Map
        : const {};
    final temperature = _holdText(
      _number(resolved['heating_setpoint']),
      _number(resolved['cooling_setpoint']),
    );
    final end = DateTime.tryParse(running['expires_at']?.toString() ?? '');
    if (running['status'] != 'active' || end == null) {
      return l.thermostat_override_uncertain(temperature);
    }
    final time = thermostatClock(
      end,
      now: DateTime.now(),
      locale: Localizations.localeOf(context).toString(),
      twelveHour: thermostatUsesTwelveHourClock(),
    );

    return sizeClass == ScreenSizeClass.compact
        ? l.thermostat_override_short(temperature, time)
        : l.thermostat_override_holding(temperature, time);
  }

  IconData _modeIcon(Object? mode) => switch (mode) {
    'heat' => MdiIcons.fireCircle,
    'cool' => MdiIcons.snowflake,
    'auto' => MdiIcons.autorenew,
    _ => MdiIcons.power,
  };

  /// A command is on its way or failed: the square's one row shows that
  /// before a note.
  bool get _outcomeFirst =>
      _busy ||
      _commandFailed ||
      (_comfort?.pending ?? false) ||
      _comfort?.error != null;

  Widget _buildDial(
    AppLocalizations l,
    double size,
    ScreenSizeClass sizeClass,
    _View view,
    bool canControl,
  ) {
    final comfort = _comfort;
    final mode = _requestedMode;
    final heat = _setpoint('heating');
    final cool = _setpoint('cooling');
    final two = mode == 'auto' && heat != null && cool != null;
    final branch = two
        ? 'heating'
        : mode == 'cool' && cool != null || heat == null
        ? 'cooling'
        : 'heating';
    final viaComfort = comfort != null && comfort.configured && comfort.holds;

    // The bounds a target may take: the comfort range when the edit becomes
    // an override (it must stay inside it), else the property's own.
    (double, double, double) bounds(String branch) {
      final range = viaComfort ? comfort.range(branch) : null;
      final property = _propertyRange('${branch}_setpoint');
      final step = property?.$3 ?? 0.5;
      if (range != null) return (range.$1, range.$2, step > 0 ? step : 0.5);
      if (property != null) {
        return (property.$1, property.$2, step > 0 ? step : 0.5);
      }

      return (5, 35, 0.5);
    }

    final own = bounds(branch);
    var minimum = own.$1;
    var maximum = own.$2;
    double? secondStep;
    double? secondMinimum;
    if (two) {
      final other = bounds('cooling');
      if (other.$1 < minimum) minimum = other.$1;
      if (other.$2 > maximum) maximum = other.$2;
      secondStep = other.$3;
      secondMinimum = other.$1;
    }

    final target = branch == 'heating' ? heat : cool;
    final draft = branch == 'heating' ? _heatDraft : _coolDraft;
    final value = (draft ?? target ?? minimum).clamp(minimum, maximum);
    final second = two
        ? (_coolDraft ?? cool).clamp(value, maximum).toDouble()
        : null;

    // Everything above is in Celsius, as the controller reads and takes it.
    // In Fahrenheit the dial steps whole degrees inside each Celsius range,
    // and an edit goes back to Celsius on its property's grid.
    final unit = _unit;
    final fahrenheit = unit == TemperatureUnit.fahrenheit;
    double shown(double celsius) =>
        UnitConverter.convertTemperature(celsius, unit);
    // A range's whole degrees: fewer than two inside a narrow one (20.1–20.2
    // or 20–20.4 °C), so it shows its exact ends and the dial stays still.
    ({double from, double to, bool whole}) span(double from, double to) {
      if (!fahrenheit) return (from: from, to: to, whole: true);
      final low = shown(from - 1e-9).ceilToDouble();
      final high = shown(to + 1e-9).floorToDouble();

      return low < high
          ? (from: low, to: high, whole: true)
          : (from: shown(from), to: shown(to), whole: false);
    }

    double onDial(double celsius, ({double from, double to, bool whole}) on) {
      if (!fahrenheit) return celsius;
      final degrees = on.whole
          ? shown(celsius).roundToDouble()
          : shown(celsius);

      return degrees.clamp(on.from, on.to).toDouble();
    }

    // The edit back in Celsius on [range]'s grid. A degree that lands on the
    // value it left (a 1 °C grid is 1.8 °F) moves one grid step its way, so
    // a step is never lost.
    double edited(
      double shownValue,
      (double, double, double) range, {
      required double was,
      required double wasShown,
    }) {
      if (!fahrenheit) return shownValue;
      final celsius = UnitConverter.temperatureToCelsius(
        shownValue.roundToDouble(),
        unit,
      );
      final (from, to, step) = range;
      var snapped = from + ((celsius - from) / step).roundToDouble() * step;
      if ((snapped - was).abs() < 1e-9 && shownValue != wasShown) {
        snapped += shownValue > wasShown ? step : -step;
      }

      return snapped.clamp(from, to).toDouble();
    }

    // In Auto the dial keeps its thumbs in order as shown; the targets in
    // Celsius (a step back to the grid can cross the other) and the band
    // between them are checked before an edit goes.
    void send(String edit, double celsius) {
      if (two) {
        final heating = edit == 'heating' ? celsius : _heatDraft ?? heat;
        final cooling = edit == 'cooling' ? celsius : _coolDraft ?? cool;
        if (cooling - heating < _neutralBand - 1e-9) {
          setState(() => _dialReset++);
          return;
        }
      }
      _edit(edit, celsius);
    }

    final cooling = two ? bounds('cooling') : null;
    final arc = span(minimum, maximum);
    final ownSpan = span(own.$1, own.$2);
    final secondSpan = cooling == null ? null : span(cooling.$1, cooling.$2);
    final dialValue = onDial(value.toDouble(), two ? ownSpan : arc);
    final dialSecond = second == null
        ? null
        : onDial(second, secondSpan!).clamp(dialValue, arc.to).toDouble();

    final off = mode == 'off';
    final activity = view.activity;
    final accent = off
        ? DialAccentColor.neutral
        : activity == 'heating'
        ? DialAccentColor.warning
        : activity == 'cooling'
        ? DialAccentColor.info
        : activity == 'idle'
        ? DialAccentColor.success
        : branch == 'cooling'
        ? DialAccentColor.info
        : DialAccentColor.warning;
    // Writes go to the manual setpoint, or through the override picker. Both
    // wait for the comfort state: before it is read, a preset or an override
    // holding the target is not known.
    final writable =
        (comfort == null || comfort.canAct) &&
        (viaComfort ||
            _settingProperty('${branch}_setpoint') != null &&
                (!two || _settingProperty('cooling_setpoint') != null));

    return KeyedSubtree(
      key: ValueKey((
        'thermostat-dial-branch',
        widget.device.id,
        branch,
        two,
        _dialReset,
      )),
      child: CircularControlDial(
        key: const ValueKey('thermostat-dial'),
        value: dialValue,
        secondValue: dialSecond,
        currentValue: view.ambient == null ? null : shown(view.ambient!),
        minValue: arc.from,
        // The dial needs an arc: a range with no width rests on one.
        maxValue: arc.to > arc.from ? arc.to : arc.from + 1,
        step: fahrenheit ? 1 : own.$3,
        secondStep: fahrenheit && two ? 1 : secondStep,
        // One arc over two ranges: each thumb keeps to its own grid (whole
        // degrees in Fahrenheit).
        stepOrigin: two && !fahrenheit ? own.$1 : null,
        secondStepOrigin: two && !fahrenheit ? secondMinimum : null,
        thumbMinValue: two ? ownSpan.from : null,
        thumbMaxValue: two ? ownSpan.to : null,
        secondMinValue: secondSpan?.from,
        secondMaxValue: secondSpan?.to,
        size: size,
        accentType: accent,
        isActive: !off,
        // Off, the dial rests: a target set now would wait unseen.
        enabled:
            canControl &&
            !off &&
            target != null &&
            _keep == null &&
            writable &&
            arc.to > arc.from &&
            ownSpan.whole &&
            (secondSpan?.whole ?? true),
        modeLabel: off ? l.thermostat_mode_off : view.doing(l),
        displayFormat: DialDisplayFormat.temperature,
        temperatureUnitSymbol: UnitConverter.temperatureSymbol(unit),
        state: _busy || (comfort?.pending ?? false)
            ? ControlState.pending
            : ControlState.idle,
        sizeClass: sizeClass,
        onChanged: (v) => send(
          branch,
          edited(v, own, was: value.toDouble(), wasShown: dialValue),
        ),
        onSecondChanged: two
            ? (v) => send(
                'cooling',
                edited(v, cooling!, was: second!, wasShown: dialSecond!),
              )
            : null,
      ),
    );
  }

  /// The layout while the first read is out: the dial, the mode row and the
  /// status line as skeleton blocks, announced once as loading.
  Widget _skeleton(AppLocalizations l, ScreenSizeClass sizeClass, bool square) {
    final row = AppSpacings.scale(ThermostatMetrics.rowFor(sizeClass));
    final line = AppSpacings.scale(ThermostatMetrics.statusHeight);

    return Semantics(
      key: const ValueKey('thermostat-loading'),
      container: true,
      liveRegion: true,
      label: l.state_loading,
      child: ThermostatLayout(
        sizeClass: sizeClass,
        square: square,
        dial: (size) => Center(
          child: SkeletonBlock(width: size, height: size, radius: size / 2),
        ),
        controls: [
          SkeletonBlock(height: row),
          SkeletonBlock(height: line),
        ],
      ),
    );
  }

  /// The note above the controls: no data, locked, turned off, or the floor
  /// holding heating off.
  Widget? _note(AppLocalizations l, ScreenSizeClass sizeClass, _View view) {
    if (_configuration == null) {
      return ThermostatNote(
        key: const ValueKey('thermostat-note'),
        text: l.thermostat_note_stale,
        tone: ThermostatNoteTone.warning,
        actionLabel: l.thermostat_check_again,
        onAction: () => unawaited(_refresh(force: true)),
        sizeClass: sizeClass,
      );
    }
    if (_locked) {
      return ThermostatNote(
        key: const ValueKey('thermostat-note'),
        text: l.thermostat_note_locked,
        sizeClass: sizeClass,
      );
    }
    final comfort = _comfort;
    if (comfort != null && comfort.configured && comfort.userOff) {
      return ThermostatNote(
        key: const ValueKey('thermostat-note'),
        text: l.thermostat_off_latch_held,
        actionLabel: l.thermostat_turn_on,
        onAction:
            !_busy &&
                (_requestedMode == 'off' ? _modesWritable : comfort.canAct)
            ? () => _turnOn(l)
            : null,
        sizeClass: sizeClass,
      );
    }
    if (view.floorLatched) {
      return ThermostatNote(
        key: const ValueKey('thermostat-note'),
        text: l.thermostat_note_floor,
        tone: ThermostatNoteTone.warning,
        sizeClass: sizeClass,
      );
    }

    return null;
  }

  /// The status line (spec §7, §8): Setting, Failed, Changed elsewhere, No
  /// data, or what the controller does ("Heating · 2 of 3 on").
  Widget _status(AppLocalizations l, ScreenSizeClass sizeClass, _View view) {
    ThermostatStatusLine line(String text, [AppOutcome? outcome]) =>
        ThermostatStatusLine(
          key: const ValueKey('thermostat-status'),
          text: text,
          outcome: outcome,
          sizeClass: sizeClass,
          onDetails:
              outcome == null ||
                  !OutcomeStyle.of(Theme.of(context), outcome).opensDetails
              ? null
              : () => setState(() => _showDetails = true),
        );

    final comfort = _comfort;
    if (_busy || (comfort?.pending ?? false)) {
      return line(l.outcome_setting, AppOutcome.pending);
    }
    if (_commandFailed) return line(l.outcome_failed, AppOutcome.failed);
    switch (comfort?.error) {
      case VirtualThermostatComfortError.conflict:
        return line(l.outcome_conflict, AppOutcome.conflict);
      case VirtualThermostatComfortError.failed:
        return line(l.outcome_failed, AppOutcome.failed);
      case null:
        break;
    }
    if (_configuration == null || !view.current) {
      return line(l.outcome_no_data, AppOutcome.unavailable);
    }
    // The comfort state could not be read: the dial and the presets wait
    // for it, and the line says why.
    if (comfort != null && comfort.readFailed) {
      return line(l.outcome_no_data, AppOutcome.unavailable);
    }

    return line(view.summary(l));
  }
}

/// What the controller, its members and its sensors report now, with every
/// piece of evidence gated by its own fence: a value whose evidence expired
/// or was refused reads "No data", never the last value seen.
class _View {
  _View._(this._state);

  factory _View.of(_VirtualThermostatDeviceDetailState state) {
    final view = _View._(state);
    view._read();
    return view;
  }

  final _VirtualThermostatDeviceDetailState _state;

  late final Map<String, dynamic>? config;
  late final Map<String, dynamic>? runtime;
  late final DateTime now;
  late final Duration clock;
  late final Duration elapsed;

  /// The runtime snapshot is accepted, covers every hint and is young.
  late final bool current;
  late final String readiness;
  late final bool readinessCurrent;
  late final List reasons;
  late final List<VirtualThermostatInput> inputs;
  late final List<VirtualThermostatMember> members;
  late final Set<String> freshCoolingClaims;
  late final Set<String> expiredMemberClaims;
  late final Set<String> unavailableActivityClaims;
  late final double? ambient;
  late final Object? selectedClaim;
  late final VirtualThermostatMember? selected;
  late final double? floor;

  double? _number(Object? value) => value is num ? value.toDouble() : null;

  void _read() {
    final state = _state;
    config = state._configuration;
    runtime = state._runtime;
    final runtime_ = runtime;
    readiness =
        runtime_?['readiness']?.toString() ??
        config?['readiness']?.toString() ??
        'loading';
    reasons = runtime_?['reasons'] is List
        ? runtime_!['reasons'] as List
        : config?['reasons'] is List
        ? config!['reasons'] as List
        : const [];
    now = DateTime.now();
    final wallElapsed = state._runtimeReceivedAt == null
        ? Duration.zero
        : now.difference(state._runtimeReceivedAt!);
    clock = state._displayClock;
    final clockElapsed = clock - state._runtimeReceivedClock;
    final localElapsed = clockElapsed > state._runtimeAge
        ? clockElapsed
        : state._runtimeAge;
    elapsed = wallElapsed > localElapsed ? wallElapsed : localElapsed;
    inputs =
        (runtime_?['inputs'] is List ? runtime_!['inputs'] as List : const [])
            .whereType<Map>()
            .map(VirtualThermostatInput.fromJson)
            .toList();
    bool roleFresh(String role) =>
        state._evidence.sources.roleCurrent(role, now, clock);
    current =
        runtime_ != null &&
        !state._hintRefreshNeeded &&
        elapsed < const Duration(seconds: 5);
    ambient = current && roleFresh('ambient')
        ? _number(runtime_!['current_temperature'])
        : null;
    members = VirtualThermostatMember.read(config, runtime_);
    freshCoolingClaims = runtime_ == null
        ? <String>{}
        : state._coolingFence.freshClaims(members, now, clock);
    // Missing/rejected HTTP runtime is not an accepted diagnostic omission.
    // Withhold display without withdrawing retained original evidence budgets.
    expiredMemberClaims = runtime_ == null
        ? members.map((member) => member.claim).toSet()
        : state._evidence.members.expiredClaims(
            members,
            elapsed,
            now,
            clock: clock,
          );
    unavailableActivityClaims = runtime_ == null
        ? members.map((member) => member.claim).toSet()
        : state._activityFence.unavailableClaims(members, now, clock);
    // Withhold a positive snapshot label when its declared required evidence
    // has expired or been rejected locally. This does not calculate readiness
    // or change command authorization; only the server can report readiness.
    final inputsCurrent = state._evidence.sources.allCurrent(now, clock);
    final memberProtectionCurrent = members
        .where((member) => member.binding != null || member.protection != null)
        .every((member) => liveFloor(member) != null);
    bool requiresCooling(VirtualThermostatMember member) {
      bool declared(Object? raw, String key) =>
          raw is List &&
          raw.whereType<Map>().any(
            (row) =>
                row[key] == member.claim &&
                (key != 'claim' || row['claim_state'] != 'released') &&
                (row['role'] == 'cooling' || row['cooling_protection'] != null),
          );
      return !member.historical &&
          (declared(config?['actuators'], 'id') ||
              declared(runtime_?['branches'], 'claim'));
    }

    final coolingProtectionCurrent = members
        .where(requiresCooling)
        .every((member) => freshCoolingClaims.contains(member.claim));
    readinessCurrent =
        current &&
        !state._evidence.members.overflow &&
        (readiness != 'ready' ||
            (!state._evidence.members.untracked &&
                inputsCurrent &&
                memberProtectionCurrent &&
                coolingProtectionCurrent));
    selectedClaim = config?['display_floor_claim'];
    selected = members
        .where((member) => member.claim == selectedClaim)
        .firstOrNull;
    floor = selectedClaim != null
        ? (selected == null ? null : liveFloor(selected!))
        : current && roleFresh('floor')
        ? _number(runtime_!['floor_temperature'])
        : null;
  }

  /// [member]'s floor reading while its sample is live, else null.
  double? liveFloor(VirtualThermostatMember member) => member.liveTemperature(
    elapsed,
    now,
    current && !expiredMemberClaims.contains(member.claim),
  );

  /// [member]'s relay: 'on', 'off', or null while its observation is not
  /// current.
  String? observed(VirtualThermostatMember member) => member.observed(
    current && !unavailableActivityClaims.contains(member.claim),
    now,
  );

  bool get floorLatched => current && runtime?['floor_latched'] == true;

  /// The active members of [role] and how many of them run.
  (int, int) _running(String role) {
    final branch = members.where(
      (member) => member.role == role && member.state != 'released',
    );

    return (
      branch.where((member) => observed(member) == 'on').length,
      branch.length,
    );
  }

  /// 'heating', 'cooling', 'idle', 'off', or null when not known. A relay
  /// reported on wins over a requested OFF: until it is seen off (the OFF
  /// on its way, or failed), the output still runs.
  String? get activity {
    final mode = config == null ? null : _state._requestedMode;
    if (mode == 'off') {
      if (_running('heating').$1 > 0) return 'heating';
      if (_running('cooling').$1 > 0) return 'cooling';
      // Off once every active relay is seen off; a relay not seen now could
      // still run, and no relay listed, or a membership not read whole (no
      // runtime, a row without its claim), is no evidence at all.
      final active = members.where((member) => member.state != 'released');
      return VirtualThermostatMember.membershipComplete(config, runtime) &&
              active.isNotEmpty &&
              active.every((member) => observed(member) == 'off')
          ? 'off'
          : null;
    }
    if (!current || !readinessCurrent) return null;
    if (_running('heating').$1 > 0) return 'heating';
    if (_running('cooling').$1 > 0) return 'cooling';
    // Idle once every active relay is seen off, as for a requested OFF: a
    // member the configuration or the runtime leaves out could still run.
    final active = members.where((member) => member.state != 'released');
    if (VirtualThermostatMember.membershipComplete(config, runtime) &&
        active.isNotEmpty &&
        active.every((member) => observed(member) == 'off')) {
      return 'idle';
    }

    return null;
  }

  /// Off, Heating, Cooling, Idle or No data.
  String doing(AppLocalizations l) => switch (activity) {
    'off' => l.thermostat_mode_off,
    // A relay still on under a requested OFF says so.
    'heating' when _state._requestedMode == 'off' => l.thermostat_state_heating,
    'cooling' when _state._requestedMode == 'off' => l.thermostat_state_cooling,
    // Turned off, a relay not seen now: whether it stopped is not known,
    // as the status line says.
    null when _state._requestedMode == 'off' => l.outcome_no_data,
    // A held output: the controller is paused, whatever its relays report.
    _ when readinessCurrent && readiness != 'ready' =>
      VirtualThermostatWords.readiness(l, readiness),
    'heating' => l.thermostat_state_heating,
    'cooling' => l.thermostat_state_cooling,
    'idle' => l.thermostat_activity_idle,
    _ => l.outcome_no_data,
  };

  /// The status line's own text: "Heating · 2 of 3 on", "Paused · Floor too
  /// warm", "Inside the range · nothing to do".
  String summary(AppLocalizations l) {
    final state = _state;
    final mode = state._requestedMode;
    final comfort = state._comfort;
    final activity = this.activity;
    if (mode == 'off') {
      // Turned off, but a relay is still reported on.
      if (activity == 'heating' || activity == 'cooling') {
        final (on, total) = _running(activity!);
        return l.thermostat_members_on(doing(l), on, total);
      }
      // A relay not seen now: whether the output stopped is not known.
      if (activity != 'off') return l.outcome_no_data;
      return comfort != null && comfort.configured && comfort.userOff
          ? l.thermostat_presets_paused
          : l.thermostat_mode_off;
    }
    if (!readinessCurrent) return l.outcome_no_data;
    if (readiness != 'ready') {
      return reasons.isEmpty
          ? VirtualThermostatWords.readiness(l, readiness)
          : l.thermostat_paused_because(
              VirtualThermostatWords.reason(l, reasons.first),
            );
    }
    if (activity == 'heating' || activity == 'cooling') {
      final (on, total) = _running(activity!);
      return l.thermostat_members_on(doing(l), on, total);
    }
    if (activity == 'idle') {
      if (mode == 'auto') return l.thermostat_inside_range;
      final target = state._setpoint(mode == 'cool' ? 'cooling' : 'heating');
      if (target != null) {
        return l.thermostat_state_idle_at(
          VirtualThermostatWords.temperature(target, state._unit),
        );
      }
    }

    return VirtualThermostatWords.mode(l, mode);
  }

  /// The Details layer: what it does and why, then what installers need.
  List<ThermostatDetailSection> sections(
    AppLocalizations l,
    BuildContext context,
  ) {
    final state = _state;
    final comfort = state._comfort;
    String value(double? number) => number == null
        ? l.outcome_no_data
        : VirtualThermostatWords.temperature(number, state._unit);
    final mode = state._requestedMode;
    final why = current
        ? {
            for (final reason in reasons)
              VirtualThermostatWords.reason(l, reason),
          }
        : const <String>{};

    return [
      ThermostatDetailSection(
        title: l.thermostat_details_now,
        rows: [
          ThermostatDetailRow(
            label: l.thermostat_details_doing,
            value: doing(l),
          ),
          if (why.isNotEmpty)
            ThermostatDetailRow(
              label: l.thermostat_details_why,
              value: why.join(' · '),
              warning: true,
            ),
          ThermostatDetailRow(
            label: l.thermostat_details_controller,
            value: readinessCurrent
                ? VirtualThermostatWords.readiness(l, readiness)
                : l.outcome_no_data,
            warning: !readinessCurrent || readiness != 'ready',
          ),
          ThermostatDetailRow(
            label: l.thermostat_details_room,
            value: value(ambient),
          ),
          if (selectedClaim != null ||
              floor != null ||
              inputs.any((input) => input.role == 'floor'))
            ThermostatDetailRow(
              label: l.thermostat_details_floor,
              value: value(floor),
              warning: floorLatched,
            ),
          ThermostatDetailRow(
            label: l.thermostat_details_mode,
            value: VirtualThermostatWords.mode(l, mode),
          ),
          ThermostatDetailRow(
            label: l.thermostat_details_target,
            value: mode == 'off' ? l.thermostat_mode_off : _target(l, context),
          ),
          // A comfort read that failed is no data, not a failed command.
          if (comfort != null && (comfort.configured || comfort.readFailed))
            ThermostatDetailRow(
              label: l.thermostat_presets_label,
              value: comfort.readFailed
                  ? l.outcome_no_data
                  : VirtualThermostatWords.preset(l, comfort.selectedPreset),
              warning: comfort.readFailed,
            ),
          if (state._commandFailed || comfort?.error != null)
            ThermostatDetailRow(
              label: l.thermostat_details_last_command,
              value: comfort?.error == VirtualThermostatComfortError.conflict
                  ? l.outcome_conflict
                  : l.outcome_failed,
              warning: true,
            ),
        ],
      ),
      ThermostatDetailSection(
        title: l.thermostat_details_installers,
        rows: [
          for (final input in inputs)
            ThermostatDetailRow(
              label: VirtualThermostatWords.sensorRole(l, input.role),
              value: current
                  ? VirtualThermostatWords.sensor(
                      l,
                      state._evidence.sources.status(input, now, clock),
                      input,
                      elapsed,
                    )
                  : l.outcome_no_data,
              warning:
                  !current ||
                  state._evidence.sources.status(input, now, clock) != 'fresh',
            ),
          for (final member in members) ..._memberRows(l, member),
        ],
      ),
    ];
  }

  /// "21.0 °C", the range in Auto, or "22.5 °C until 15:30" with an override.
  String _target(AppLocalizations l, BuildContext context) {
    final state = _state;
    final heat = state._setpoint('heating');
    final cool = state._setpoint('cooling');
    final held = state._holdText(heat, cool);
    final running = state._comfort?.runningOverride;
    final end = DateTime.tryParse(running?['expires_at']?.toString() ?? '');
    if (running == null || running['status'] != 'active' || end == null) {
      return held;
    }

    return l.thermostat_override_short(
      held,
      thermostatClock(
        end,
        now: now,
        locale: Localizations.localeOf(context).toString(),
        twelveHour: thermostatUsesTwelveHourClock(),
      ),
    );
  }

  /// A member's name: its relay's device, else its identity, else "Relay".
  String _name(AppLocalizations l, VirtualThermostatMember member) {
    final property = member.configuration['source_property'];
    if (property is String && locator.isRegistered<DevicesService>()) {
      try {
        final service = locator<DevicesService>();
        final channel = service.getChannelProperty(property)?.channel;
        final device = channel == null
            ? null
            : service.getChannel(channel)?.device;
        final name = device == null ? null : service.getDevice(device)?.name;
        if (name != null && name.isNotEmpty) return name;
      } catch (_) {
        // Fall back to the identity the controller reports.
      }
    }

    return member.identity.isEmpty
        ? l.thermostat_details_relay
        : member.identity;
  }

  /// A member: what its relay does and any guard holding it ("Off · dew
  /// point guard"), then its floor reading and dew point when it has them.
  List<ThermostatDetailRow> _memberRows(
    AppLocalizations l,
    VirtualThermostatMember member,
  ) {
    final name = _name(l, member);
    final live = liveFloor(member);
    final cooling = member.cooling;
    final coolingFresh = current && freshCoolingClaims.contains(member.claim);
    final protection = member.protection;
    final parts = <String>[];
    var warning = false;
    // A member the controller is not holding shows why; a held member, or
    // one whose state is not reported, shows its relay.
    if (const {
      'missing',
      'suspended',
      'releasing',
      'released',
    }.contains(member.state)) {
      parts.add(VirtualThermostatWords.memberState(l, member.state));
      warning = true;
    } else {
      final relay = observed(member);
      parts.add(switch (relay) {
        'on' => l.thermostat_member_on,
        'off' => l.thermostat_member_off,
        _ => l.outcome_no_data,
      });
      if (relay == null) warning = true;
      if (member.qualification(current) == false) {
        parts.add(l.thermostat_member_unchecked);
        warning = true;
      }
      if (live != null &&
          (protection?['latched'] == true || protection?['ready'] == false)) {
        parts.add(l.thermostat_guard_floor);
        warning = true;
      }
      if (cooling != null &&
          coolingFresh &&
          (cooling['latched'] == true || cooling['ready'] != true)) {
        // The guard, or a sensor or setup it waits on: each by its reason.
        parts.addAll(
          VirtualThermostatWords.coolingHolds(l, cooling['reasons']),
        );
        warning = true;
      }
    }

    return [
      ThermostatDetailRow(
        label: name,
        value: parts.join(' · '),
        warning: warning,
      ),
      if (member.binding != null || protection != null)
        ThermostatDetailRow(
          label: l.thermostat_details_member_floor(name),
          value: live == null
              ? l.outcome_no_data
              : VirtualThermostatWords.temperature(live, _state._unit),
          warning: live == null,
        ),
      if (cooling != null)
        ThermostatDetailRow(
          label: l.thermostat_details_member_dew(name),
          value: coolingFresh && _number(cooling['dew_point']) != null
              ? VirtualThermostatWords.temperature(
                  _number(cooling['dew_point'])!,
                  _state._unit,
                )
              : l.outcome_no_data,
          warning: !coolingFresh,
        ),
    ];
  }
}
