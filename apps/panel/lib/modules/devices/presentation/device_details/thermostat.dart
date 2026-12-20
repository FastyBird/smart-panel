import 'dart:async';
import 'dart:math' as math;

import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/circular_control_dial.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/controllers/devices/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/air_device_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/setpoint_scale.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_commands.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_dialogs.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_channel_detail_page.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_data.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/climate_unit.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// Local thermostat mode enum - derived from heater/cooler ON states
enum ThermostatMode {
  off,
  heat,
  cool,
  auto;

  String get value => name;
}

/// One setpoint of the thermostat: the heater's or the cooler's.
enum _Branch { heat, cool }

/// A plain thermostat (heater and/or cooler channels) or an air conditioner
/// on the one thermostat layout (docs/display-ui-design-spec.md §6,
/// "Thermostat"): the dial with one thumb, or two in Auto; the modes; the
/// status line; and the Details layer with the readings and the child lock.
/// An air conditioner has its fan's speed as one more row, and the fan's
/// options in the Details.
class ThermostatDeviceDetail extends StatefulWidget {
  final DeviceClimateUnitMixin _device;
  final VoidCallback? onBack;
  final DeviceDetailConfig? config;

  const ThermostatDeviceDetail({
    super.key,
    required DeviceClimateUnitMixin device,
    this.onBack,
    this.config,
  }) : _device = device;

  @override
  State<ThermostatDeviceDetail> createState() => _ThermostatDeviceDetailState();
}

class _ThermostatDeviceDetailState extends State<ThermostatDeviceDetail>
    with DeviceStateCommands<ThermostatDeviceDetail> {
  final ScreenService _screenService = locator<ScreenService>();
  final DevicesService _devicesService = locator<DevicesService>();
  DeviceControlStateService? _deviceControlStateService;
  ThermostatDeviceController? _controller;

  // Debounce timers for setpoint changes to avoid flooding backend: one per
  // branch, so a heat and a cool edit in Auto never cancel each other.
  final Map<_Branch, Timer> _setpointTimers = {};

  /// The property each waiting edit marked pending (device, channel,
  /// property) and the generation of that entry, cleared if it is never
  /// sent and no newer command replaced it.
  final Map<_Branch, (String, String, String, Object?)> _unsentSetpoints = {};

  /// Bumped when an edit is dropped: a new dial lets go of the local value,
  /// so it never shows a target that was not sent.
  int _dialReset = 0;

  /// Auto was picked while the targets were crossed: it is not sent, and
  /// the note asks for a range until the targets are apart.
  bool _autoHeld = false;
  static const _setpointDebounceDuration = Duration(milliseconds: 300);

  bool _isDragging = false;

  /// A device update came in while an edit was waiting: it is taken in
  /// once the last edit is sent or dropped.
  bool _missedUpdate = false;

  /// The Details layer is open in place of the controls.
  bool _showDetails = false;

  /// The choices and sliders of the fan.
  late final DeviceStateDialogs _dialogs = DeviceStateDialogs(
    rowOf: (id) => mounted
        ? _fanRows(
            AppLocalizations.of(context)!,
          ).where((row) => row.id == id).firstOrNull
        : null,
    isActive: () => mounted && _device.isOnline,
  );

  @override
  void initState() {
    super.initState();
    _devicesService.addListener(_onDeviceChanged);

    try {
      _deviceControlStateService = locator<DeviceControlStateService>();
      _deviceControlStateService?.addListener(_onControlStateChanged);
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[ThermostatDeviceDetail] Failed to get DeviceControlStateService: $e',
        );
      }
    }

    _initController();
  }

  void _initController() {
    final controlState = _deviceControlStateService;
    if (controlState != null) {
      _controller = ThermostatDeviceController(
        device: _device,
        controlState: controlState,
        devicesService: _devicesService,
        onError: _onControllerError,
      );
    }
  }

  void _onControllerError(String propertyId, Object error) {
    if (kDebugMode) {
      debugPrint(
        '[ThermostatDeviceDetail] Controller error for $propertyId: $error',
      );
    }

    if (mounted) {
      final localizations = AppLocalizations.of(context)!;
      Toast.showError(context, message: localizations.action_failed);
      setState(() {});
    }
  }

  @override
  void didUpdateWidget(covariant ThermostatDeviceDetail oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget._device.id != widget._device.id) {
      // Edits still waiting belong to the old thermostat: never sent to the
      // new one, and cleared on the old one.
      for (final branch in _Branch.values) {
        _dropSetpoint(branch, rebuild: false);
      }
      _autoHeld = false;
      _initController();
    }
  }

  @override
  void dispose() {
    _dialogs.dispose();
    for (final timer in _setpointTimers.values) {
      timer.cancel();
    }
    _setpointTimers.clear();
    // An edit discarded with the page was never sent: nothing may stay
    // pending for it.
    for (final unsent in _unsentSetpoints.values) {
      _clearUnsent(unsent);
    }
    _devicesService.removeListener(_onDeviceChanged);
    _deviceControlStateService?.removeListener(_onControlStateChanged);
    super.dispose();
  }

  void _onDeviceChanged() {
    if (!mounted) return;
    if (_isDragging) {
      _missedUpdate = true;
      return;
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      // An edit that started before this frame holds the update back too.
      if (_isDragging) {
        _missedUpdate = true;
        return;
      }
      _checkConvergence();
      checkCommands();
      _initController();
      setState(() {});
    });
    // Nothing else may ask for a frame.
    WidgetsBinding.instance.ensureVisualUpdate();
  }

  /// Check convergence for all controllable properties.
  ///
  /// When device data updates (from WebSocket), this checks if any properties
  /// in settling state have converged (or diverged from external changes) and
  /// clears the optimistic state appropriately.
  void _checkConvergence() {
    final controlState = _deviceControlStateService;
    if (controlState == null) return;

    final deviceId = _device.id;

    final heaterChannel = _device.heaterChannel;
    if (heaterChannel != null) {
      controlState.checkPropertyConvergence(
        deviceId,
        heaterChannel.id,
        heaterChannel.onProp.id,
        heaterChannel.on,
      );
      controlState.checkPropertyConvergence(
        deviceId,
        heaterChannel.id,
        heaterChannel.temperatureProp.id,
        heaterChannel.temperature,
        tolerance: 0.5,
      );
    }

    final coolerChannel = _device.coolerChannel;
    if (coolerChannel != null) {
      controlState.checkPropertyConvergence(
        deviceId,
        coolerChannel.id,
        coolerChannel.onProp.id,
        coolerChannel.on,
      );
      controlState.checkPropertyConvergence(
        deviceId,
        coolerChannel.id,
        coolerChannel.temperatureProp.id,
        coolerChannel.temperature,
        tolerance: 0.5,
      );
    }
  }

  void _onControlStateChanged() {
    if (!mounted || isCheckingCommands) return;
    checkCommands();
    if (!_isDragging) setState(() {});
  }

  @override
  String get commandDeviceId => _device.id;

  /// The fan goes through [DeviceStateCommands]; the heater and the cooler
  /// have their own controller.
  @override
  Iterable<ChannelView> get commandChannels => [?_device.fanChannel];

  DeviceClimateUnitMixin get _device {
    final updated = _devicesService.getDevice(widget._device.id);
    if (updated is DeviceClimateUnitMixin) {
      return updated;
    }
    return widget._device;
  }

  // --------------------------------------------------------------------------
  // STATE HELPERS
  // --------------------------------------------------------------------------

  /// The desired value of a property while a command for it is pending.
  T? _pending<T>(String channelId, ChannelPropertyView prop) {
    final controlState = _deviceControlStateService;
    if (controlState == null ||
        !controlState.isLocked(_device.id, channelId, prop.id)) {
      return null;
    }
    final desired = controlState.getDesiredValue(
      _device.id,
      channelId,
      prop.id,
    );

    return desired is T ? desired : null;
  }

  /// Get current mode from heater/cooler ON states or pending control state
  ThermostatMode get _currentMode {
    final heaterChannel = _device.heaterChannel;
    final coolerChannel = _device.coolerChannel;

    final heaterOn = heaterChannel == null
        ? false
        : _pending<bool>(heaterChannel.id, heaterChannel.onProp) ??
              heaterChannel.on;
    final coolerOn = coolerChannel == null
        ? false
        : _pending<bool>(coolerChannel.id, coolerChannel.onProp) ??
              coolerChannel.on;

    if (heaterOn && coolerOn) return ThermostatMode.auto;
    if (heaterOn) return ThermostatMode.heat;
    if (coolerOn) return ThermostatMode.cool;

    return ThermostatMode.off;
  }

  bool get _isHeating => _device.heaterChannel?.isHeating ?? false;

  bool get _isCooling => _device.coolerChannel?.isCooling ?? false;

  double get _currentTemperature => _device.temperatureChannel.temperature;

  bool get _autoWithBoth =>
      _currentMode == ThermostatMode.auto &&
      _device.heaterChannel != null &&
      _device.coolerChannel != null;

  /// The dial shows two thumbs: Auto with a heater and a cooler, and the
  /// heating target below the cooling one.
  bool get _twoThumbs =>
      _autoWithBoth && _setpoint(_Branch.heat) < _setpoint(_Branch.cool);

  /// Auto with the heating target at or above the cooling one (both set
  /// apart before Auto). The dial sets heating alone until they are apart,
  /// and never shows a target the device does not hold.
  bool get _crossed => _autoWithBoth && !_twoThumbs;

  /// The branch a one-thumb dial sets. Crossed Auto targets are put right
  /// on heating, unless the cooling target is at or under the heater's
  /// lowest: no heating target fits below it, so the dial sets cooling.
  _Branch get _branch {
    final heater = _device.heaterChannel;
    if (_currentMode == ThermostatMode.cool ||
        (heater == null && _device.coolerChannel != null)) {
      return _Branch.cool;
    }
    if (_crossed && _coolLow <= heater!.minTemperature + 1e-9) {
      return _Branch.cool;
    }

    return _Branch.heat;
  }

  /// The highest heating target the unit may hold: the reported one, or a
  /// waiting or unconfirmed edit above it.
  double get _heatHigh {
    final reported = _device.heaterChannel?.temperature;
    final shown = _setpoint(_Branch.heat);

    return reported == null || shown > reported ? shown : reported;
  }

  /// The lowest cooling target the unit may hold: the reported one, or a
  /// waiting or unconfirmed edit below it.
  double get _coolLow {
    final reported = _device.coolerChannel?.temperature;
    final shown = _setpoint(_Branch.cool);

    return reported == null || shown < reported ? shown : reported;
  }

  /// Heating strictly below cooling, whichever of the shown and reported
  /// targets the unit ends up with.
  bool get _rangeOrdered => _heatHigh < _coolLow - 1e-9;

  /// The targets [branch]'s unit takes. A malformed range falls back to
  /// 16–30.
  SetpointScale _scaleOf(_Branch branch) {
    final heater = _device.heaterChannel;
    final cooler = _device.coolerChannel;
    final (min, max, step) = switch (branch) {
      _Branch.heat when heater != null => (
        heater.minTemperature,
        heater.maxTemperature,
        heater.temperatureProp.step,
      ),
      _Branch.cool when cooler != null => (
        cooler.minTemperature,
        cooler.maxTemperature,
        cooler.temperatureProp.step,
      ),
      _ => (16.0, 30.0, null),
    };

    return min < max
        ? SetpointScale(min: min, max: max, step: step)
        : SetpointScale(min: 16, max: 30, step: step);
  }

  /// A branch's setpoint in Celsius, with a pending command's value.
  double _setpoint(_Branch branch) {
    final controller = _controller;

    return switch (branch) {
      _Branch.heat =>
        controller?.heatingTemperature ??
            _device.heaterChannel?.temperature ??
            21.0,
      _Branch.cool =>
        controller?.coolingTemperature ??
            _device.coolerChannel?.temperature ??
            24.0,
    };
  }

  /// The fan's power, speed and mode, which the mode and the fan's row set.
  Iterable<(String, ChannelPropertyView)> get _fanProps sync* {
    final fan = _device.fanChannel;
    if (fan == null) return;
    yield (fan.id, fan.onProp);
    if (fan.speedProp case final speed?) yield (fan.id, speed);
    if (fan.modeProp case final mode?) yield (fan.id, mode);
  }

  /// The properties a command on the dial or the modes may be waiting for.
  Iterable<(String, ChannelPropertyView)> get _controlledProps sync* {
    final heater = _device.heaterChannel;
    if (heater != null) {
      yield (heater.id, heater.onProp);
      yield (heater.id, heater.temperatureProp);
    }
    final cooler = _device.coolerChannel;
    if (cooler != null) {
      yield (cooler.id, cooler.onProp);
      yield (cooler.id, cooler.temperatureProp);
    }
  }

  /// The feedback of the dial and the modes.
  ControlState get _controlState => _stateOf(_controlledProps);

  /// Pending while a command to [properties] waits; not confirmed when one
  /// timed out unconfirmed.
  ControlState _stateOf(Iterable<(String, ChannelPropertyView)> properties) {
    final controlState = _deviceControlStateService;
    if (controlState == null) return ControlState.idle;
    final props = properties.toList();
    if (props.any((p) => controlState.isMixed(_device.id, p.$1, p.$2.id))) {
      return ControlState.unconfirmed;
    }
    if (props.any((p) => controlState.isLocked(_device.id, p.$1, p.$2.id))) {
      return ControlState.pending;
    }

    return ControlState.idle;
  }

  // --------------------------------------------------------------------------
  // MODE AND SETPOINT HANDLERS
  // --------------------------------------------------------------------------

  void _onModeChanged(ThermostatMode mode) {
    final controller = _controller;
    final heaterChannel = _device.heaterChannel;
    final coolerChannel = _device.coolerChannel;

    if (controller == null) return;

    // Auto runs both units: never from crossed targets, which would heat and
    // cool against each other. The note asks for a range first.
    if (mode == ThermostatMode.auto &&
        heaterChannel != null &&
        coolerChannel != null &&
        !_rangeOrdered) {
      setState(() => _autoHeld = true);
      return;
    }
    _autoHeld = false;

    // Mode is controlled via heater.on/cooler.on
    final heaterOn = mode == ThermostatMode.heat || mode == ThermostatMode.auto;
    final coolerOn = mode == ThermostatMode.cool || mode == ThermostatMode.auto;

    // An edit still waiting for a branch the new mode turns off is dropped:
    // it is never sent after the mode.
    if (!heaterOn) _dropSetpoint(_Branch.heat);
    if (!coolerOn) _dropSetpoint(_Branch.cool);

    final commands = <PropertyCommandItem>[
      if (heaterChannel != null)
        PropertyCommandItem(
          deviceId: _device.id,
          channelId: heaterChannel.id,
          propertyId: heaterChannel.onProp.id,
          value: heaterOn,
        ),
      if (coolerChannel != null)
        PropertyCommandItem(
          deviceId: _device.id,
          channelId: coolerChannel.id,
          propertyId: coolerChannel.onProp.id,
          value: coolerOn,
        ),
      // The fan blows what the unit makes: it goes on and off with it.
      if (_device.fanChannel case final fan? when fan.onProp.isWritable)
        PropertyCommandItem(
          deviceId: _device.id,
          channelId: fan.id,
          propertyId: fan.onProp.id,
          value: heaterOn || coolerOn,
        ),
    ];

    if (commands.isNotEmpty) {
      controller.setMultipleProperties(
        commands,
        onError: () {
          if (mounted) {
            final localizations = AppLocalizations.of(context)!;
            Toast.showError(context, message: localizations.action_failed);
            setState(() {});
          }
        },
      );
      setState(() {});
    }
  }

  /// Takes in an edit of [branch]'s target to [celsius], one its unit takes.
  void _onSetpointChanged(_Branch branch, double celsius) {
    final controller = _controller;
    final heater = _device.heaterChannel;
    final cooler = _device.coolerChannel;
    // (channel, setpoint property) of the branch.
    final target = switch (branch) {
      _Branch.heat when heater != null => (heater.id, heater.temperatureProp),
      _Branch.cool when cooler != null => (cooler.id, cooler.temperatureProp),
      _ => null,
    };
    if (controller == null || target == null) return;
    if (!_branchActive(branch)) return;
    final (channelId, setpointProp) = target;

    // In Auto the heating target stays below the cooling one: an edit onto
    // or past the other target is not sent, and the dial goes back.
    if (!_keepsOrder(branch, celsius)) {
      _dropSetpoint(branch);
      return;
    }

    _isDragging = true;

    // Set PENDING state immediately for responsive UI (for dial visual feedback)
    final deviceId = _device.id;
    final controlState = _deviceControlStateService;
    controlState?.setPending(deviceId, channelId, setpointProp.id, celsius);
    setState(() {});

    _setpointTimers[branch]?.cancel();
    _unsentSetpoints[branch] = (
      deviceId,
      channelId,
      setpointProp.id,
      controlState?.getState(deviceId, channelId, setpointProp.id)?.generation,
    );
    _setpointTimers[branch] = Timer(_setpointDebounceDuration, () {
      if (!mounted) return;
      // Checked again when it is sent: the unit may have gone offline, the
      // mode may have changed, a failed write may have put the other target
      // back, or the branch's channel may have been replaced or removed.
      if (deviceId != _device.id ||
          !_device.isOnline ||
          _setpointIds(branch) != (channelId, setpointProp.id) ||
          !_branchActive(branch) ||
          !_keepsOrder(branch, celsius) ||
          _superseded(_unsentSetpoints[branch])) {
        _dropSetpoint(branch);
        return;
      }
      _setpointTimers.remove(branch);
      _unsentSetpoints.remove(branch);
      _isDragging = _setpointTimers.isNotEmpty;

      switch (branch) {
        case _Branch.heat:
          controller.setHeatingTemperature(celsius);
        case _Branch.cool:
          controller.setCoolingTemperature(celsius);
      }
      _catchUp();
    });
  }

  /// Takes in a device update that came while edits were waiting, once the
  /// last one is sent or dropped, so the controller never keeps the channels
  /// it had before the update.
  void _catchUp() {
    if (_isDragging || !_missedUpdate || !mounted) return;
    _missedUpdate = false;
    _onDeviceChanged();
  }

  /// [branch]'s channel and setpoint property on the device as it is now.
  (String?, String?) _setpointIds(_Branch branch) => switch (branch) {
    _Branch.heat => (
      _device.heaterChannel?.id,
      _device.heaterChannel?.temperatureProp.id,
    ),
    _Branch.cool => (
      _device.coolerChannel?.id,
      _device.coolerChannel?.temperatureProp.id,
    ),
  };

  /// The current mode drives [branch]: heat in Heat or Auto, cool in Cool
  /// or Auto.
  bool _branchActive(_Branch branch) => switch (_currentMode) {
    ThermostatMode.auto => true,
    ThermostatMode.heat => branch == _Branch.heat,
    ThermostatMode.cool => branch == _Branch.cool,
    ThermostatMode.off => false,
  };

  /// [celsius] for [branch] keeps an Auto range ordered: heating strictly
  /// below cooling, against both the shown and the reported other target,
  /// so a failed or unconfirmed write cannot leave them crossed. Targets
  /// already crossed are put right one step at a time: an edit that moves
  /// its target toward a range (heating down, cooling up from what the unit
  /// holds) is kept, one that makes it worse is not. Outside Auto with both
  /// units there is nothing to keep.
  bool _keepsOrder(_Branch branch, double celsius) {
    if (!_autoWithBoth) return true;
    final heat = branch == _Branch.heat;
    if (heat ? celsius < _coolLow - 1e-9 : celsius > _heatHigh + 1e-9) {
      return true;
    }
    if (_rangeOrdered) return false;
    final held = heat
        ? _device.heaterChannel?.temperature
        : _device.coolerChannel?.temperature;
    if (held == null) return false;

    return heat ? celsius < held - 1e-9 : celsius > held + 1e-9;
  }

  /// Drops [branch]'s edit that was not sent: its timer stops, its pending
  /// entry is cleared, and the dial lets go of the local value.
  void _dropSetpoint(_Branch branch, {bool rebuild = true}) {
    _setpointTimers.remove(branch)?.cancel();
    final unsent = _unsentSetpoints.remove(branch);
    if (unsent != null) _clearUnsent(unsent);
    _isDragging = _setpointTimers.isNotEmpty;
    _catchUp();
    if (!rebuild) {
      _dialReset++;
    } else if (mounted) {
      setState(() => _dialReset++);
    }
  }

  /// [unsent]'s pending entry is no longer its own: another command on the
  /// same property replaced it, or an earlier command's end cleared it and
  /// the dial went back. The edit is not sent, so the unit never gets a
  /// target the page no longer shows.
  bool _superseded((String, String, String, Object?)? unsent) {
    final controlState = _deviceControlStateService;
    if (unsent == null || controlState == null) return false;
    final (deviceId, channelId, propertyId, generation) = unsent;
    if (generation == null) return false;
    final state = controlState.getState(deviceId, channelId, propertyId);

    return state == null || !identical(state.generation, generation);
  }

  /// Clears the pending entry an unsent edit made, unless a newer command
  /// on the same property has replaced it since.
  void _clearUnsent((String, String, String, Object?) unsent) {
    final controlState = _deviceControlStateService;
    if (controlState == null) return;
    final (deviceId, channelId, propertyId, generation) = unsent;
    final state = controlState.getState(deviceId, channelId, propertyId);
    if (state == null || !identical(state.generation, generation)) return;
    controlState.clear(deviceId, channelId, propertyId);
  }

  /// The child lock as shown: the value on its way while a command is out,
  /// so the controls follow a tap at once and a second tap reverses it.
  bool get _locked => _controller?.isLocked ?? _device.isThermostatLocked;

  void _setThermostatLocked(bool value) {
    final controller = _controller;
    // Paused with the other controls while the unit is offline.
    if (controller == null || !_device.isOnline) return;

    controller.setLocked(value);
    setState(() {});
  }

  // --------------------------------------------------------------------------
  // FAN
  // --------------------------------------------------------------------------

  AirDeviceControls? _fan(AppLocalizations localizations) =>
      switch (_device.fanChannel) {
        final fan? => AirDeviceControls(localizations, this, fan),
        null => null,
      };

  /// Whether the fan blows: while the unit heats or cools, or on its own.
  bool _isFanRunning(AirDeviceControls fan) =>
      _currentMode != ThermostatMode.off || fan.isOn;

  /// The fan's speed; null for a unit without one.
  DeviceStateRow? _fanSpeed(AppLocalizations localizations) {
    final fan = _fan(localizations);

    return fan?.fanSpeed(
      localizations.thermostat_fan_speed,
      canSet: _isFanRunning(fan),
    );
  }

  /// The fan's speed and its options, for the Details.
  List<DeviceStateRow> _fanRows(AppLocalizations localizations) {
    final fan = _fan(localizations);
    final channel = fan?.channel;
    if (fan == null || channel == null) return const [];

    return [
      ?_fanSpeed(localizations),
      ...fan.fanOptions(channel, canSet: _isFanRunning(fan), withSpeed: false),
    ];
  }

  // --------------------------------------------------------------------------
  // LABELS
  // --------------------------------------------------------------------------

  String _temperature(double celsius) => SensorUtils.formatNumericValueWithUnit(
    celsius,
    DevicesModuleChannelCategory.temperature,
    displayUnits: DisplayUnits.fromLocator(),
  );

  /// What the thermostat is doing: Heating, Cooling, Idle or Off.
  String _doing(AppLocalizations localizations) {
    if (_currentMode == ThermostatMode.off) {
      return localizations.thermostat_mode_off;
    }
    if (_isHeating) return localizations.thermostat_state_heating;
    if (_isCooling) return localizations.thermostat_state_cooling;

    return localizations.thermostat_activity_idle;
  }

  /// "Heating to 22.0°", with the fan of an air conditioner "Cooling to
  /// 24.0° · fan auto".
  String _statusLabel(AppLocalizations localizations) {
    final fan = _fan(localizations);
    final speed = fan != null && _isFanRunning(fan) ? fan.fanText : null;

    return outcomeLine([
      _unitLabel(localizations),
      if (speed != null)
        localizations.thermostat_fan_state(speed.toLowerCase()),
    ]);
  }

  /// "Heating to 22.0°", "Idle at 22.0°", "Inside the range · nothing to do"
  /// or "Off".
  String _unitLabel(AppLocalizations localizations) {
    final mode = _currentMode;
    if (mode == ThermostatMode.off) return localizations.thermostat_mode_off;
    // The reported activity names its own target, also while a mode change
    // is pending.
    if (_isHeating) {
      return localizations.thermostat_state_heating_to(
        _temperature(_setpoint(_Branch.heat)),
      );
    }
    if (_isCooling) {
      return localizations.thermostat_state_cooling_to(
        _temperature(_setpoint(_Branch.cool)),
      );
    }
    if (_twoThumbs) return localizations.thermostat_inside_range;

    return localizations.thermostat_state_idle_at(
      _temperature(_setpoint(_branch)),
    );
  }

  /// The arc's colour (design canvas): heating, cooling, idle (ok) or off.
  DialAccentColor get _dialAccent {
    if (_currentMode == ThermostatMode.off) return DialAccentColor.neutral;
    if (_isHeating) return DialAccentColor.warning;
    if (_isCooling) return DialAccentColor.info;

    return DialAccentColor.success;
  }

  IconData _modeIcon(ThermostatMode mode) => switch (mode) {
    ThermostatMode.heat => MdiIcons.fireCircle,
    ThermostatMode.cool => MdiIcons.snowflake,
    ThermostatMode.auto => MdiIcons.autorenew,
    ThermostatMode.off => MdiIcons.power,
  };

  String _modeLabel(AppLocalizations localizations, ThermostatMode mode) =>
      switch (mode) {
        ThermostatMode.heat => localizations.thermostat_mode_heat,
        ThermostatMode.cool => localizations.thermostat_mode_cool,
        ThermostatMode.auto => localizations.thermostat_mode_auto,
        ThermostatMode.off => localizations.thermostat_mode_off,
      };

  List<ThermostatMode> get _modes {
    final hasHeater = _device.heaterChannel != null;
    final hasCooler = _device.coolerChannel != null;

    return [
      if (hasHeater) ThermostatMode.heat,
      if (hasCooler) ThermostatMode.cool,
      if (hasHeater && hasCooler) ThermostatMode.auto,
      ThermostatMode.off,
    ];
  }

  // --------------------------------------------------------------------------
  // BUILD
  // --------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final showHeader = widget.config?.showHeader ?? true;
    _dialogs.refresh();

    // The resolved device, so the overlay, the dial and the send guard
    // agree on whether the unit is online.
    final device = _device;
    final lastSeenText = device.lastStateChange != null
        ? DatetimeUtils.formatTimeAgo(device.lastStateChange!, localizations)
        : null;

    return ListenableBuilder(
      listenable: _screenService,
      builder: (context, _) {
        final sizeClass = _screenService.sizeClass;
        final pad = AppSpacings.scale(ThermostatMetrics.padFor(sizeClass));

        final body = Stack(
          children: [
            Padding(
              padding: EdgeInsets.fromLTRB(pad, showHeader ? 0 : pad, pad, pad),
              child: _buildLayout(context, sizeClass, showHeader),
            ),
            if (!device.isOnline)
              DeviceOfflineState(
                isDark: theme.brightness == Brightness.dark,
                lastSeenText: lastSeenText,
              ),
          ],
        );

        if (!showHeader) return body;

        return Scaffold(
          backgroundColor: theme.neutrals.surfacePage,
          body: SafeArea(
            child: Column(
              children: [
                _buildHeader(context, localizations),
                Expanded(child: body),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildHeader(BuildContext context, AppLocalizations localizations) {
    final showBack = widget.config?.showBackButton ?? true;
    final iconData =
        widget.config?.iconOverride ??
        buildDeviceIcon(_device.category, _device.icon);
    final configTrailing = widget.config?.trailing;

    final actions = <Widget>[
      if (_device.hasThermostatLock) _lockButton(localizations),
      _detailsButton(localizations),
      ?configTrailing,
    ];

    return PageHeader(
      title: widget.config?.titleOverride ?? _device.name,
      subtitle: _statusLabel(localizations),
      onBack: showBack
          ? (widget.onBack ?? () => Navigator.of(context).pop())
          : null,
      icon: iconData,
      iconColor: ThemeColors.climate,
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpacings.pMd,
        children: actions,
      ),
    );
  }

  Widget _lockButton(AppLocalizations localizations) {
    final locked = _locked;

    return HeaderIconButton(
      key: const ValueKey('thermostat-child-lock'),
      icon: locked ? MdiIcons.lock : MdiIcons.lockOpenVariantOutline,
      color: locked ? ThemeColors.primary : ThemeColors.neutral,
      semanticLabel: localizations.thermostat_child_lock_state(
        locked
            ? localizations.thermostat_lock_locked
            : localizations.thermostat_lock_unlocked,
      ),
      // The offline overlay covers only the body: the header button is
      // paused here with the other controls.
      onTap: _device.isOnline ? () => _setThermostatLocked(!locked) : null,
    );
  }

  Widget _detailsButton(AppLocalizations localizations) => HeaderIconButton(
    key: const ValueKey('thermostat-details'),
    icon: MdiIcons.informationOutline,
    color: _showDetails ? ThemeColors.primary : ThemeColors.neutral,
    semanticLabel: _showDetails
        ? localizations.thermostat_details_hide
        : localizations.thermostat_details_show,
    onTap: () => setState(() => _showDetails = !_showDetails),
  );

  Widget _buildLayout(
    BuildContext context,
    ScreenSizeClass sizeClass,
    bool showHeader,
  ) {
    final localizations = AppLocalizations.of(context)!;
    final dialState = _controlState;
    final controlState = worstControlState([dialState, _stateOf(_fanProps)]);
    final modes = _modes;
    final square = _screenService.isSquare;
    final fanSpeed = _fanSpeed(localizations);
    final warnings = [
      ...DeviceStateRows.warnings(localizations, _device),
      for (final channel in _device.channels)
        if (channel.category == DevicesModuleChannelCategory.filter &&
            DeviceStateRows.isFilterSpent(channel))
          localizations.device_filter_warning,
    ];
    final warning = warnings.isEmpty
        ? null
        : ThermostatNote(
            key: const ValueKey('thermostat-warning'),
            text: outcomeLine(warnings),
            tone: ThermostatNoteTone.warning,
            sizeClass: sizeClass,
          );

    final status = ThermostatStatusLine(
      key: const ValueKey('thermostat-status'),
      text: switch (controlState) {
        ControlState.pending => localizations.outcome_setting,
        ControlState.unconfirmed => localizations.outcome_not_confirmed,
        _ => _statusLabel(localizations),
      },
      outcome: switch (controlState) {
        ControlState.pending => AppOutcome.pending,
        ControlState.unconfirmed => AppOutcome.notConfirmed,
        _ => null,
      },
      sizeClass: sizeClass,
    );

    // Without the header (a dashboard device page) the Details and the
    // child lock move under the controls.
    final bodyButtons = showHeader
        ? null
        : Row(
            spacing: AppSpacings.scale(ThermostatMetrics.gapFor(sizeClass)),
            children: [
              Expanded(
                child: ThermostatButton(
                  key: const ValueKey('thermostat-details'),
                  label: localizations.thermostat_details,
                  onTap: () => setState(() => _showDetails = !_showDetails),
                  sizeClass: sizeClass,
                ),
              ),
              if (_device.hasThermostatLock)
                Expanded(
                  child: ThermostatButton(
                    key: const ValueKey('thermostat-child-lock'),
                    label: localizations.thermostat_child_lock_state(
                      _locked
                          ? localizations.thermostat_lock_locked
                          : localizations.thermostat_lock_unlocked,
                    ),
                    onTap: () => _setThermostatLocked(!_locked),
                    sizeClass: sizeClass,
                  ),
                ),
            ],
          );

    final details = _showDetails
        ? Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: AppSpacings.scale(ThermostatMetrics.gapFor(sizeClass)),
            children: [
              Expanded(
                child: ThermostatDetailsPanel(
                  key: const ValueKey('thermostat-details-panel'),
                  sections: _detailSections(localizations),
                  sizeClass: sizeClass,
                ),
              ),
              ?bodyButtons,
            ],
          )
        : null;

    final crossed =
        _crossed ||
            (_autoHeld &&
                _currentMode != ThermostatMode.auto &&
                _device.heaterChannel != null &&
                _device.coolerChannel != null &&
                !_rangeOrdered)
        ? ThermostatNote(
            key: const ValueKey('thermostat-note'),
            text: localizations.thermostat_note_crossed,
            tone: ThermostatNoteTone.warning,
            sizeClass: sizeClass,
          )
        : null;

    return ThermostatLayout(
      sizeClass: sizeClass,
      square: square && showHeader,
      dial: (size) => _buildDial(localizations, size, sizeClass, dialState),
      panel: details,
      // One row: Setting or Not confirmed wins, so a command's outcome is
      // never hidden behind the note.
      status:
          controlState == ControlState.pending ||
              controlState == ControlState.unconfirmed
          ? status
          : crossed ?? warning ?? status,
      controls: [
        ?warning,
        ?crossed,
        ThermostatModeRow<ThermostatMode>(
          key: const ValueKey('thermostat-modes'),
          modes: [
            for (final mode in modes)
              ModeOption(
                value: mode,
                icon: _modeIcon(mode),
                label: _modeLabel(localizations, mode),
              ),
          ],
          selected: _currentMode,
          onChanged: _onModeChanged,
          sizeClass: sizeClass,
        ),
        if (fanSpeed != null) ?_buildFanSpeed(fanSpeed, sizeClass),
        status,
        ?bodyButtons,
      ],
      rail: [
        ThermostatRailButton(
          key: const ValueKey('thermostat-rail-mode'),
          icon: _modeIcon(_currentMode),
          tone: _currentMode == ThermostatMode.off
              ? ThermostatRailTone.plain
              : ThermostatRailTone.selected,
          semanticLabel: localizations.thermostat_rail_mode(
            _modeLabel(localizations, _currentMode),
          ),
          onTap: () => _chooseMode(localizations, modes),
        ),
        if (fanSpeed != null && _isFanSettable)
          ThermostatRailButton(
            key: const ValueKey('thermostat-rail-fan'),
            icon: _fanIcon(fanSpeed),
            semanticLabel: localizations.thermostat_rail_fan(fanSpeed.value),
            onTap: fanSpeed.isTappable
                ? () => _dialogs.open(context, fanSpeed, ThemeColors.climate)
                : null,
          ),
      ],
    );
  }

  /// Whether the fan takes a speed at all; one that only reports has it in
  /// the Details.
  bool get _isFanSettable => _device.fanChannel?.speedProp?.isWritable ?? false;

  IconData _fanIcon(DeviceStateRow speed) => switch (speed.choice?.selected) {
    final level? => AirDeviceControls.speedIcon(level),
    null => MdiIcons.fan,
  };

  /// The fan's speed as a control row: its names, or a slider. It keeps its
  /// place while the unit is off, with nothing to set.
  Widget? _buildFanSpeed(DeviceStateRow speed, ScreenSizeClass sizeClass) {
    if (!_isFanSettable) return null;
    const key = ValueKey('thermostat-fan');
    if (speed.slider != null) {
      return ThermostatSliderRow(
        key: key,
        icon: MdiIcons.fan,
        row: speed,
        sizeClass: sizeClass,
      );
    }
    final choice = speed.choice;
    if (choice == null) return null;

    return ThermostatModeRow<String>(
      key: key,
      label: speed.label,
      modes: [
        for (final option in choice.options)
          ModeOption(
            value: option.id,
            icon: AirDeviceControls.speedIcon(option.id),
            label: option.label,
          ),
      ],
      selected: choice.selected,
      onChanged: (id) => choice.onChosen?.call(id),
      sizeClass: sizeClass,
      state: speed.isTappable ? ControlState.idle : ControlState.disabled,
    );
  }

  Future<void> _chooseMode(
    AppLocalizations localizations,
    List<ThermostatMode> modes,
  ) async {
    // The dialog belongs to this thermostat: a pick made after the page
    // moved to another one is dropped.
    final deviceId = _device.id;
    final mode = await showAppSelectionDialog<ThermostatMode>(
      context: context,
      title: localizations.thermostat_mode_label,
      currentValue: _currentMode,
      options: [
        for (final mode in modes)
          SelectionOption(value: mode, label: _modeLabel(localizations, mode)),
      ],
    );
    // Checked again on the unit as it is now: it may have gone offline or
    // lost the heater or cooler while the dialog was open.
    if (mode == null ||
        !mounted ||
        deviceId != _device.id ||
        !_device.isOnline ||
        !_modes.contains(mode)) {
      return;
    }
    if (mode != _currentMode) _onModeChanged(mode);
  }

  Widget _buildDial(
    AppLocalizations localizations,
    double size,
    ScreenSizeClass sizeClass,
    ControlState controlState,
  ) {
    final tempUnit = DisplayUnits.fromLocator().temperature;
    final fahrenheit = tempUnit == TemperatureUnit.fahrenheit;
    final off = _currentMode == ThermostatMode.off;
    final two = _twoThumbs;
    final first = two ? _Branch.heat : _branch;

    // Each target keeps to its own unit's range and steps, so the dial never
    // offers one the unit refuses. In Auto the arc spans both units.
    final scale = _scaleOf(first);
    final coolScale = two ? _scaleOf(_Branch.cool) : null;

    // In °F the dial counts in the unit's own steps too: 69.8, 70.7 and so
    // on for half °C. A unit that takes any target has whole °F, rounded to
    // the tenth between its ends, so its 21.1 °C is 70 and not 69.98.
    bool inWholeF(SetpointScale scale) => fahrenheit && scale.step == null;

    double shown(SetpointScale scale, double celsius) {
      final value = UnitConverter.convertTemperature(celsius, tempUnit);

      return inWholeF(scale) && celsius > scale.min && celsius < scale.max
          ? (value * 10).round() / 10
          : value;
    }

    double stepOf(SetpointScale scale) => inWholeF(scale)
        ? 1
        : UnitConverter.convertTemperatureDifference(scale.offered, tempUnit);

    double originOf(SetpointScale scale) => inWholeF(scale)
        ? 0
        : UnitConverter.convertTemperature(scale.origin, tempUnit);

    // The edit in °C: as the unit takes it, a whole °F as it is. The ends of
    // a range are sent exact.
    double edited(SetpointScale scale, double value) {
      final celsius = UnitConverter.temperatureToCelsius(value, tempUnit);
      if (!inWholeF(scale)) return scale.taken(celsius);
      if (value <= shown(scale, scale.min)) return scale.min;
      if (value >= shown(scale, scale.max)) return scale.max;

      return celsius;
    }

    final heatMin = shown(scale, scale.min);
    final heatMax = shown(scale, scale.last);
    final coolMin = coolScale == null ? null : shown(coolScale, coolScale.min);
    final coolMax = coolScale == null ? null : shown(coolScale, coolScale.last);
    final minValue = math.min(heatMin, coolMin ?? heatMin);
    final maxValue = math.max(heatMax, coolMax ?? heatMax);
    final value = shown(
      scale,
      _setpoint(first),
    ).clamp(minValue, maxValue).toDouble();
    final second = coolScale == null
        ? null
        : shown(
            coolScale,
            _setpoint(_Branch.cool),
          ).clamp(value, maxValue).toDouble();

    // A new dial when the screen shows another unit, the thumbs change
    // branch or an edit was dropped: an edit still waiting is dropped, never
    // sent to the other unit or target.
    return KeyedSubtree(
      key: ValueKey((
        'thermostat-dial-branch',
        widget._device.id,
        first,
        two,
        _dialReset,
      )),
      child: CircularControlDial(
        key: const ValueKey('thermostat-dial'),
        value: value,
        secondValue: second,
        currentValue: UnitConverter.convertTemperature(
          _currentTemperature,
          tempUnit,
        ),
        minValue: minValue,
        // The dial needs an arc: a unit that takes one target rests on one.
        maxValue: maxValue > minValue ? maxValue : minValue + 1,
        // Both ends of a range are reached, on a step of the dial or not.
        step: stepOf(scale),
        stepOrigin: originOf(scale),
        secondStep: coolScale == null ? null : stepOf(coolScale),
        secondStepOrigin: coolScale == null ? null : originOf(coolScale),
        thumbMinValue: heatMin,
        thumbMaxValue: heatMax,
        secondMinValue: coolMin,
        secondMaxValue: coolMax,
        size: size,
        accentType: _dialAccent,
        isActive: !off,
        enabled: !off && _device.isOnline,
        modeLabel: _doing(localizations),
        displayFormat: DialDisplayFormat.temperature,
        temperatureUnitSymbol: UnitConverter.temperatureSymbol(tempUnit),
        state: controlState,
        sizeClass: sizeClass,
        onChanged: (v) => _onSetpointChanged(first, edited(scale, v)),
        onSecondChanged: coolScale == null
            ? null
            : (v) => _onSetpointChanged(_Branch.cool, edited(coolScale, v)),
      ),
    );
  }

  // --------------------------------------------------------------------------
  // DETAILS
  // --------------------------------------------------------------------------

  VoidCallback? _openSensor(SensorData? data) {
    if (data == null) return null;

    return () => Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => SensorChannelDetailPage(
          sensor: data,
          deviceName: _device.name,
          isDeviceOnline: _device.isOnline,
        ),
      ),
    );
  }

  List<ThermostatDetailSection> _detailSections(
    AppLocalizations localizations,
  ) {
    final displayUnits = DisplayUnits.fromLocator();
    final temperatureChannel = _device.temperatureChannel;
    final humidityChannel = _device.humidityChannel;
    final contactChannel = _device.contactChannel;
    final energyChannel = _device.electricalEnergyChannel;
    final powerChannel = _device.electricalPowerChannel;

    String reading(
      double value,
      DevicesModuleChannelCategory category, {
      DisplayUnits? units,
    }) {
      final unit = SensorUtils.unitForCategory(category, displayUnits: units);
      final number = SensorUtils.formatNumericValue(
        value,
        category,
        displayUnits: units,
      );

      return unit.isEmpty ? number : '$number$unit';
    }

    final target = _currentMode == ThermostatMode.off
        ? localizations.thermostat_mode_off
        : _autoWithBoth
        ? '${_temperature(_setpoint(_Branch.heat))} – ${_temperature(_setpoint(_Branch.cool))}'
        : _temperature(_setpoint(_branch));

    return [
      ThermostatDetailSection(
        title: localizations.thermostat_details_now,
        rows: [
          ThermostatDetailRow(
            label: localizations.thermostat_details_doing,
            value: _doing(localizations),
          ),
          ThermostatDetailRow(
            label: localizations.thermostat_details_mode,
            value: _modeLabel(localizations, _currentMode),
          ),
          ThermostatDetailRow(
            label: localizations.thermostat_details_target,
            value: target,
          ),
          ThermostatDetailRow(
            label: localizations.thermostat_details_room,
            value: reading(
              _currentTemperature,
              temperatureChannel.category,
              units: displayUnits,
            ),
            onTap: _openSensor(
              SensorUtils.buildSensorData(
                temperatureChannel,
                localizations: localizations,
              ),
            ),
          ),
          if (humidityChannel != null)
            ThermostatDetailRow(
              label: localizations.device_humidity,
              value: reading(
                humidityChannel.humidity.toDouble(),
                humidityChannel.category,
              ),
              onTap: _openSensor(
                SensorUtils.buildSensorData(
                  humidityChannel,
                  localizations: localizations,
                ),
              ),
            ),
          if (contactChannel != null)
            ThermostatDetailRow(
              label: localizations.contact_sensor_window,
              value: SensorUtils.translateBinaryState(
                localizations,
                contactChannel.category,
                contactChannel.detected,
              ),
              warning: contactChannel.detected,
              onTap: _openSensor(
                SensorUtils.buildSensorData(
                  contactChannel,
                  localizations: localizations,
                ),
              ),
            ),
          if (powerChannel != null)
            ThermostatDetailRow(
              label: localizations.electrical_power_power_title,
              value: reading(powerChannel.power, powerChannel.category),
              onTap: _openSensor(
                SensorUtils.buildSensorData(
                  powerChannel,
                  localizations: localizations,
                ),
              ),
            ),
          if (energyChannel != null)
            ThermostatDetailRow(
              label: localizations.electrical_energy_consumption_title,
              value: reading(energyChannel.consumption, energyChannel.category),
              onTap: _openSensor(
                SensorUtils.buildSensorData(
                  energyChannel,
                  localizations: localizations,
                ),
              ),
            ),
          if (_device.hasThermostatLock)
            ThermostatDetailRow(
              label: localizations.device_child_lock,
              value: _locked
                  ? localizations.thermostat_lock_locked
                  : localizations.thermostat_lock_unlocked,
            ),
          for (final channel in _device.channels)
            if (channel.category == DevicesModuleChannelCategory.filter)
              for (final row in DeviceStateRows.filter(localizations, channel))
                _detailRow(localizations, row),
          for (final row in DeviceStateRows.readings(
            localizations,
            _device,
            except: _shownAbove,
          ))
            _detailRow(localizations, row),
        ],
      ),
      ThermostatDetailSection(
        title: localizations.group_options,
        rows: [
          for (final row in _fanRows(localizations))
            _detailRow(localizations, row),
        ],
      ),
      ThermostatDetailSection(
        title: localizations.input_list,
        rows: [
          for (final row in DeviceStateRows.inputs(localizations, _device))
            _detailRow(localizations, row),
        ],
      ),
    ];
  }

  /// The readings that have their own row in the Details.
  static const Set<DevicesModuleChannelCategory> _shownAbove = {
    DevicesModuleChannelCategory.temperature,
    DevicesModuleChannelCategory.humidity,
    DevicesModuleChannelCategory.contact,
    DevicesModuleChannelCategory.electricalPower,
    DevicesModuleChannelCategory.electricalEnergy,
    DevicesModuleChannelCategory.filter,
  };

  ThermostatDetailRow _detailRow(
    AppLocalizations localizations,
    DeviceStateRow row,
  ) => ThermostatDetailRow(
    label: row.label,
    value: outcomeLine([
      row.value,
      switch (row.state) {
        ControlState.pending => localizations.outcome_setting,
        ControlState.unconfirmed => localizations.outcome_not_confirmed,
        _ => null,
      },
    ]),
    warning:
        row.tone == DeviceStateTone.warning ||
        row.state == ControlState.unconfirmed,
    onTap: row.isTappable && _device.isOnline
        ? () => _dialogs.open(context, row, ThemeColors.climate)
        : null,
  );
}
