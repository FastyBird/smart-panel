import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/number.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/app_switch.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_details_sheet.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/devices/controllers/channels/light.dart';
import 'package:fastybird_smart_panel/modules/devices/controllers/devices/lighting.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/modules/devices/models/composite_command.dart';
import 'package:fastybird_smart_panel/modules/devices/models/control_state.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_channels_section.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_detail_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_landscape_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_power_button.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/light_group_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/lighting_mode_selector.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/lighting.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/domain_view.dart'
    show HeroButtonData, HeroButtonRow;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

class LightingDeviceDetail extends StatefulWidget {
  final LightingDeviceView _device;
  final String? initialChannelId;
  final DeviceDetailConfig? config;

  const LightingDeviceDetail({
    super.key,
    required LightingDeviceView device,
    this.initialChannelId,
    this.config,
  }) : _device = device;

  @override
  State<LightingDeviceDetail> createState() => _LightingDeviceDetailState();
}

class _LightingDeviceDetailState extends State<LightingDeviceDetail> {
  final DevicesService _devicesService = locator<DevicesService>();
  final ScreenService _screenService = locator<ScreenService>();
  DeviceControlStateService? _deviceControlStateService;
  LightingDeviceController? _controller;
  final Map<String, _DeferredPropertySnapshot>
      _deferredPropertySnapshots = {};
  final Map<String, Object> _trackedPropertyGenerations = {};
  final Map<String, Object> _baselinePropertyMatches = {};
  Object? _trackedColorGeneration;
  final Set<String> _baselineColorMatches = {};
  final Set<String> _authoritativeColorUpdates = {};
  final Set<String> _postAckColorMatches = {};
  final Set<String> _postAckColorDivergences = {};

  // Selected channel index for multi-channel devices
  int _selectedChannelIndex = 0;

  // Selected capability for mode selector
  LightCapability _selectedCapability = LightCapability.brightness;

  // Debounce timers for sliders
  Timer? _brightnessDebounceTimer;
  Timer? _colorDebounceTimer;
  Timer? _temperatureDebounceTimer;
  Timer? _whiteDebounceTimer;

  /// Coalescing timer for secondary UI updates (value display, swatch) during
  /// continuous slider drag. The Flutter Slider tracks the thumb position
  /// internally at full frame rate; this timer throttles parent rebuilds to
  /// ~12 fps so the number display updates without overloading the render tree.
  Timer? _uiCoalesceTimer;
  static const _uiCoalesceInterval = Duration(milliseconds: 80);

  /// Per-slider dragging flags to suppress full-screen rebuilds from external
  /// state updates while the user is actively dragging any slider.
  bool _isDraggingBrightness = false;
  bool _isDraggingColorTemp = false;
  bool _isDraggingColor = false;
  bool _isDraggingWhite = false;

  /// Notifier for channels bottom sheet; notify to refresh list when channel state changes.
  late final ValueNotifier<int> _channelListVersion;

  // --------------------------------------------------------------------------
  // LIFE CYCLE
  // --------------------------------------------------------------------------

  @override
  void initState() {
    _channelListVersion = ValueNotifier(0);
    super.initState();

    // Initialize selected channel index from initialChannelId if provided
    if (widget.initialChannelId != null) {
      final index = widget._device.lightChannels
          .indexWhere((c) => c.id == widget.initialChannelId);
      if (index >= 0) {
        _selectedChannelIndex = index;
      }
    }

    try {
      _deviceControlStateService = locator<DeviceControlStateService>();
      _reconcileExistingControlState(_deviceControlStateService!);
      _deviceControlStateService?.addListener(_onControlStateChanged);
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
            '[LightingDeviceDetail] Failed to get DeviceControlStateService: $e');
      }
    }

    _initController();
  }

  void _initController() {
    final controlState = _deviceControlStateService;
    if (controlState != null) {
      _controller = LightingDeviceController(
        device: widget._device,
        controlState: controlState,
        devicesService: _devicesService,
        onError: _onControllerError,
      );

      // Ensure selected index is valid
      final controllers = _controller?.lights ?? [];
      if (_selectedChannelIndex >= controllers.length) {
        _selectedChannelIndex = 0;
      }

      // Initialize selected capability
      _initSelectedCapability();
    }
  }

  void _initSelectedCapability() {
    final caps = _enabledCapabilities;
    if (caps.isNotEmpty && !caps.contains(_selectedCapability)) {
      _selectedCapability = caps.first;
    }
  }

  void _onControllerError(String propertyId, Object error) {
    if (kDebugMode) {
      debugPrint(
          '[LightingDeviceDetail] Controller error for $propertyId: $error');
    }

    if (mounted) {
      final localizations = AppLocalizations.of(context)!;
      Toast.showError(context, message: localizations.action_failed);
      setState(() {});
    }
  }

  @override
  void dispose() {
    _brightnessDebounceTimer?.cancel();
    _colorDebounceTimer?.cancel();
    _temperatureDebounceTimer?.cancel();
    _whiteDebounceTimer?.cancel();
    _uiCoalesceTimer?.cancel();
    _channelListVersion.dispose();
    _deviceControlStateService?.removeListener(_onControlStateChanged);
    super.dispose();
  }

  bool get _isAnyDragging =>
      _isDraggingBrightness || _isDraggingColorTemp || _isDraggingColor || _isDraggingWhite;

  /// Schedule a coalesced setState for secondary UI elements (value display,
  /// swatch colour). If a timer is already pending the new request is a no-op
  /// so at most one rebuild is queued per [_uiCoalesceInterval].
  void _scheduleUIUpdate() {
    _uiCoalesceTimer ??= Timer(_uiCoalesceInterval, () {
      _uiCoalesceTimer = null;
      if (mounted) setState(() {});
    });
  }

  void _onControlStateChanged() {
    _consumeDeferredSnapshots();
    // The square's channel sheet shows the channels' states too, also when a
    // write is rolled back.
    _channelListVersion.value++;
    if (mounted && !_isAnyDragging) {
      setState(() {});
    }
  }

  bool _valuesConverged(dynamic desired, dynamic actual) {
    if (desired is num && actual is num) {
      return (desired - actual).abs() <= 0.5;
    }
    return desired == actual;
  }

  void _reconcileExistingControlState(
    DeviceControlStateService controlState,
  ) {
    final currentValues = <String, dynamic>{};
    final currentLastUpdated = <String, DateTime?>{};

    for (final channel in widget._device.lightChannels) {
      for (final property in channel.properties) {
        final propertyKey = '${channel.id}:${property.id}';
        final actualValue = property.value?.value;
        currentValues[propertyKey] = actualValue;
        currentLastUpdated[propertyKey] = property.lastUpdated;
        if (property.lastUpdated == null) continue;

        final state = controlState.getState(
          widget._device.id,
          channel.id,
          property.id,
        );
        if ((state?.isPending ?? false) ||
            (state?.isSettling ?? false)) {
          _deferPropertySnapshot(
            propertyKey,
            widget._device.id,
            channel.id,
            property.id,
            state!.generation,
            actualValue,
          );
        } else if (state?.isMixed ?? false) {
          controlState.checkPropertyConvergence(
            widget._device.id,
            channel.id,
            property.id,
            actualValue,
          );
        }
      }
    }

    final colorState = controlState.getGroupState(
      widget._device.id,
      LightChannelController.colorGroupId,
    );
    if (colorState == null ||
        (!colorState.isPending &&
            !colorState.isSettling &&
            !colorState.isMixed)) {
      return;
    }

    _trackColorGeneration(
      colorState,
      widget._device,
      captureBaseline: false,
    );
    for (final property in colorState.properties) {
      final propertyKey = '${property.channelId}:${property.propertyId}';
      if (currentLastUpdated[propertyKey] == null ||
          !currentValues.containsKey(propertyKey)) {
        continue;
      }
      if (_valuesConverged(
        property.desiredValue,
        currentValues[propertyKey],
      )) {
        _authoritativeColorUpdates.add(propertyKey);
        if (!colorState.isPending) {
          _postAckColorMatches.add(propertyKey);
        }
        _postAckColorDivergences.remove(propertyKey);
      } else {
        _baselineColorMatches.remove(propertyKey);
        _authoritativeColorUpdates.remove(propertyKey);
        _postAckColorMatches.remove(propertyKey);
        _postAckColorDivergences.add(propertyKey);
      }
    }
    _clearColorStateIfComplete(
      controlState,
      widget._device.id,
      colorState,
      currentValues,
    );
  }

  void _checkConvergence(
    LightingDeviceView oldDevice,
    LightingDeviceView newDevice,
  ) {
    final controlState = _deviceControlStateService;
    if (controlState == null) return;

    final oldValues = <String, dynamic>{
      for (final channel in oldDevice.lightChannels)
        for (final property in channel.properties)
          '${channel.id}:${property.id}': property.value?.value,
    };
    final oldLastUpdated = <String, DateTime?>{
      for (final channel in oldDevice.lightChannels)
        for (final property in channel.properties)
          '${channel.id}:${property.id}': property.lastUpdated,
    };
    final newValues = <String, dynamic>{};
    final newLastUpdated = <String, DateTime?>{};
    final changedProperties = <String>{};

    for (final channel in newDevice.lightChannels) {
      for (final property in channel.properties) {
        final propertyKey = '${channel.id}:${property.id}';
        final actualValue = property.value?.value;
        final actualLastUpdated = property.lastUpdated;
        newValues[propertyKey] = actualValue;
        newLastUpdated[propertyKey] = actualLastUpdated;
        if (oldValues.containsKey(propertyKey) &&
            oldValues[propertyKey] == actualValue &&
            oldLastUpdated[propertyKey] == actualLastUpdated) {
          continue;
        }

        changedProperties.add(propertyKey);

        final propertyState = controlState.getState(
          newDevice.id,
          channel.id,
          property.id,
        );
        if (propertyState == null) {
          _trackedPropertyGenerations.remove(propertyKey);
          _baselinePropertyMatches.remove(propertyKey);
        }
        if (actualLastUpdated == null) {
          // ChannelPropertiesRepository emits a local optimistic copy without
          // measurement metadata before dispatching the command. It is UI
          // feedback, not provider confirmation.
          continue;
        }
        final baselineGeneration = _baselinePropertyMatches[propertyKey];
        if (propertyState != null &&
            identical(baselineGeneration, propertyState.generation) &&
            !_valuesConverged(propertyState.desiredValue, actualValue)) {
          _baselinePropertyMatches.remove(propertyKey);
        }
        if (propertyState?.isPending ?? false) {
          // A provider snapshot received before this command is acknowledged
          // may belong to an older command generation, even when its value
          // matches (for example on -> off -> on). Keep it associated with
          // this generation, but never let it complete pending state.
          _deferPropertySnapshot(
            propertyKey,
            newDevice.id,
            channel.id,
            property.id,
            propertyState!.generation,
            actualValue,
          );
          continue;
        }

        if (propertyState?.isSettling ?? false) {
          // A matching provider snapshot received after acknowledgment can
          // still be a delayed event from an older ABA command. Keep the
          // newest snapshot generation-scoped for the full settling window so
          // subsequent delayed events cannot update an unprotected UI.
          _deferPropertySnapshot(
            propertyKey,
            newDevice.id,
            channel.id,
            property.id,
            propertyState!.generation,
            actualValue,
          );
          continue;
        }

        _deferredPropertySnapshots.remove(propertyKey);
        controlState.checkPropertyConvergence(
          newDevice.id,
          channel.id,
          property.id,
          actualValue,
        );
      }
    }

    final colorState = controlState.getGroupState(
      newDevice.id,
      LightChannelController.colorGroupId,
    );
    if (colorState == null) {
      _trackedColorGeneration = null;
      _baselineColorMatches.clear();
      _authoritativeColorUpdates.clear();
      _postAckColorMatches.clear();
      _postAckColorDivergences.clear();
      return;
    }

    if (!identical(_trackedColorGeneration, colorState.generation)) {
      _trackColorGeneration(colorState, newDevice);
    }

    if (colorState.isPending || colorState.isSettling || colorState.isMixed) {
      for (final property in colorState.properties) {
        final propertyKey = '${property.channelId}:${property.propertyId}';
        if (newLastUpdated[propertyKey] == null ||
            !changedProperties.contains(propertyKey)) {
          continue;
        }
        final actualValue = newValues[propertyKey];
        if (_valuesConverged(property.desiredValue, actualValue)) {
          _authoritativeColorUpdates.add(propertyKey);
          if (!colorState.isPending) {
            _postAckColorMatches.add(propertyKey);
          }
          _postAckColorDivergences.remove(propertyKey);
        } else {
          // Divergence cannot be assigned to this command immediately: even
          // before acknowledgment it may be delayed state from the previous
          // color. Accept a complete divergent set only after settling expires.
          _authoritativeColorUpdates.remove(propertyKey);
          _baselineColorMatches.remove(propertyKey);
          _postAckColorMatches.remove(propertyKey);
          _postAckColorDivergences.add(propertyKey);
        }
      }

      _clearColorStateIfComplete(
        controlState,
        newDevice.id,
        colorState,
        newValues,
      );
    }
  }

  void _consumeDeferredSnapshots() {
    final controlState = _deviceControlStateService;
    if (controlState == null) return;

    _trackPropertyGenerations(controlState);

    for (final entry in _deferredPropertySnapshots.entries.toList()) {
      final snapshot = entry.value;
      final state = controlState.getState(
        snapshot.deviceId,
        snapshot.channelId,
        snapshot.propertyId,
      );
      if (state == null ||
          !identical(state.generation, snapshot.generation)) {
        _deferredPropertySnapshots.remove(entry.key);
        continue;
      }
      if (!state.isMixed) continue;

      _deferredPropertySnapshots.remove(entry.key);
      controlState.checkPropertyConvergence(
        snapshot.deviceId,
        snapshot.channelId,
        snapshot.propertyId,
        snapshot.actualValue,
      );
    }

    _clearBaselinePropertyStates(controlState);

    final colorState = controlState.getGroupState(
      widget._device.id,
      LightChannelController.colorGroupId,
    );
    if (colorState == null) {
      _trackedColorGeneration = null;
      _baselineColorMatches.clear();
      _authoritativeColorUpdates.clear();
      _postAckColorMatches.clear();
      _postAckColorDivergences.clear();
      return;
    }
    if (!identical(_trackedColorGeneration, colorState.generation)) {
      _trackColorGeneration(colorState, widget._device);
      return;
    }
    if (!colorState.isSettling && !colorState.isMixed) return;

    final currentValues = <String, dynamic>{
      for (final channel in widget._device.lightChannels)
        for (final property in channel.properties)
          '${channel.id}:${property.id}': property.value?.value,
    };
    _clearColorStateIfComplete(
      controlState,
      widget._device.id,
      colorState,
      currentValues,
    );
  }

  void _trackPropertyGenerations(
    DeviceControlStateService controlState,
  ) {
    final activePropertyKeys = <String>{};

    for (final channel in widget._device.lightChannels) {
      for (final property in channel.properties) {
        final propertyKey = '${channel.id}:${property.id}';
        activePropertyKeys.add(propertyKey);
        final state = controlState.getState(
          widget._device.id,
          channel.id,
          property.id,
        );
        if (state == null) {
          _trackedPropertyGenerations.remove(propertyKey);
          _baselinePropertyMatches.remove(propertyKey);
          continue;
        }
        if (identical(
          _trackedPropertyGenerations[propertyKey],
          state.generation,
        )) {
          continue;
        }

        _trackedPropertyGenerations[propertyKey] = state.generation;
        _baselinePropertyMatches.remove(propertyKey);
        if (state.isPending &&
            _valuesConverged(
              state.desiredValue,
              property.value?.value,
            )) {
          _baselinePropertyMatches[propertyKey] = state.generation;
        }
      }
    }

    for (final propertyKey in _trackedPropertyGenerations.keys.toList()) {
      if (!activePropertyKeys.contains(propertyKey)) {
        _trackedPropertyGenerations.remove(propertyKey);
        _baselinePropertyMatches.remove(propertyKey);
        _deferredPropertySnapshots.remove(propertyKey);
      }
    }
  }

  void _clearBaselinePropertyStates(
    DeviceControlStateService controlState,
  ) {
    for (final channel in widget._device.lightChannels) {
      for (final property in channel.properties) {
        final propertyKey = '${channel.id}:${property.id}';
        final state = controlState.getState(
          widget._device.id,
          channel.id,
          property.id,
        );
        if (state == null ||
            !state.isMixed ||
            _deferredPropertySnapshots.containsKey(propertyKey) ||
            !identical(
              _baselinePropertyMatches[propertyKey],
              state.generation,
            ) ||
            !_valuesConverged(
              state.desiredValue,
              property.value?.value,
            )) {
          continue;
        }

        _trackedPropertyGenerations.remove(propertyKey);
        _baselinePropertyMatches.remove(propertyKey);
        controlState.clear(
          widget._device.id,
          channel.id,
          property.id,
        );
      }
    }
  }

  void _deferPropertySnapshot(
    String propertyKey,
    String deviceId,
    String channelId,
    String propertyId,
    Object generation,
    dynamic actualValue,
  ) {
    _deferredPropertySnapshots[propertyKey] =
        _DeferredPropertySnapshot(
      deviceId: deviceId,
      channelId: channelId,
      propertyId: propertyId,
      generation: generation,
      actualValue: actualValue,
    );
  }

  void _trackColorGeneration(
    DeviceControlState colorState,
    LightingDeviceView device,
    {bool captureBaseline = true}
  ) {
    _trackedColorGeneration = colorState.generation;
    _baselineColorMatches.clear();
    _authoritativeColorUpdates.clear();
    _postAckColorMatches.clear();
    _postAckColorDivergences.clear();

    final currentValues = <String, dynamic>{
      for (final channel in device.lightChannels)
        for (final property in channel.properties)
          '${channel.id}:${property.id}': property.value?.value,
    };
    if (!captureBaseline) return;

    for (final property in colorState.properties) {
      final propertyKey = '${property.channelId}:${property.propertyId}';
      if (currentValues.containsKey(propertyKey) &&
          _valuesConverged(
            property.desiredValue,
            currentValues[propertyKey],
          )) {
        _baselineColorMatches.add(propertyKey);
      }
    }
  }

  void _clearColorStateIfComplete(
    DeviceControlStateService controlState,
    String deviceId,
    DeviceControlState colorState,
    Map<String, dynamic> actualValues,
  ) {
    if (colorState.isPending || colorState.isSettling) return;

    final colorComplete = colorState.properties.every((property) {
      final propertyKey = '${property.channelId}:${property.propertyId}';
      if (!actualValues.containsKey(propertyKey)) return false;

      return (_baselineColorMatches.contains(propertyKey) ||
              _postAckColorMatches.contains(propertyKey)) &&
          _valuesConverged(
            property.desiredValue,
            actualValues[propertyKey],
          );
    });
    final divergentComplete = colorState.isMixed &&
        colorState.properties.every((property) {
          final propertyKey = '${property.channelId}:${property.propertyId}';
          return actualValues.containsKey(propertyKey) &&
              (_authoritativeColorUpdates.contains(propertyKey) ||
                  _baselineColorMatches.contains(propertyKey) ||
                  _postAckColorDivergences.contains(propertyKey));
        });
    if ((_baselineColorMatches.isEmpty &&
            _authoritativeColorUpdates.isEmpty &&
            _postAckColorDivergences.isEmpty) ||
        (!colorComplete && !divergentComplete)) {
      return;
    }

    controlState.clearGroup(
      deviceId,
      LightChannelController.colorGroupId,
    );
    _trackedColorGeneration = null;
    _baselineColorMatches.clear();
    _authoritativeColorUpdates.clear();
    _postAckColorMatches.clear();
    _postAckColorDivergences.clear();
  }

  @override
  void didUpdateWidget(covariant LightingDeviceDetail oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!identical(oldWidget._device, widget._device)) {
      _checkConvergence(oldWidget._device, widget._device);
    }
    _initController();
  }

  // --------------------------------------------------------------------------
  // STATE HELPERS
  // --------------------------------------------------------------------------

  bool get _isMultiChannel => (_controller?.lights.length ?? 0) > 1;

  /// The channel the page shows; none for a light without a channel.
  LightChannelController? get _current {
    final controllers = _controller?.lights ?? const [];
    if (controllers.isEmpty) return null;
    return _selectedController ?? controllers.first;
  }

  LightChannelController? get _selectedController {
    final controllers = _controller?.lights ?? [];
    if (controllers.isEmpty) return null;
    if (_selectedChannelIndex < 0 ||
        _selectedChannelIndex >= controllers.length) {
      return null;
    }
    return controllers[_selectedChannelIndex];
  }

  Set<LightCapability> get _capabilities {
    final controller = _current;
    if (controller == null) return {LightCapability.power};

    final caps = <LightCapability>{LightCapability.power};
    if (controller.hasBrightness) caps.add(LightCapability.brightness);
    if (controller.hasColor) {
      caps.add(LightCapability.hue);
      caps.add(LightCapability.saturation);
    }
    if (controller.hasTemperature) caps.add(LightCapability.colorTemp);
    if (controller.hasColorWhite) caps.add(LightCapability.white);
    return caps;
  }

  List<LightCapability> get _enabledCapabilities =>
      LightCapability.orderedFrom(_capabilities);

  // --------------------------------------------------------------------------
  // CHANNEL SELECTION
  // --------------------------------------------------------------------------

  void _handleChannelSelect(int index) {
    if (index != _selectedChannelIndex) {
      setState(() {
        _selectedChannelIndex = index;
        _initSelectedCapability();
      });
      _channelListVersion.value++;
    }
  }

  // --------------------------------------------------------------------------
  // VALUE CHANGE HANDLERS (with debounce)
  // --------------------------------------------------------------------------

  void _handleBrightnessChanged(int value) {
    final controller = _current;
    if (controller == null) return;

    _isDraggingBrightness = true;

    final prop = controller.channel.brightnessProp;
    if (prop != null) {
      _deviceControlStateService?.setPending(
        controller.deviceId,
        controller.channel.id,
        prop.id,
        value,
        silent: true,
      );
    }

    // Coalesce secondary UI updates (value display); the Slider thumb tracks
    // the finger at full frame rate internally.
    _scheduleUIUpdate();

    _brightnessDebounceTimer?.cancel();
    _brightnessDebounceTimer = Timer(
      const Duration(milliseconds: 150),
      () {
        if (!mounted) return;

        _isDraggingBrightness = false;
        _uiCoalesceTimer?.cancel();
        _uiCoalesceTimer = null;

        if (!controller.isOn) {
          controller.setPower(true);
        }

        controller.setBrightness(value);
      },
    );
  }

  void _handleColorTempChanged(int value) {
    final controller = _current;
    if (controller == null) return;

    _isDraggingColorTemp = true;

    final prop = controller.channel.temperatureProp;
    if (prop != null) {
      _deviceControlStateService?.setPending(
        controller.deviceId,
        controller.channel.id,
        prop.id,
        value,
        silent: true,
      );
    }

    _scheduleUIUpdate();

    _temperatureDebounceTimer?.cancel();
    _temperatureDebounceTimer = Timer(
      const Duration(milliseconds: 150),
      () {
        if (!mounted) return;

        _isDraggingColorTemp = false;
        _uiCoalesceTimer?.cancel();
        _uiCoalesceTimer = null;

        if (!controller.isOn) {
          controller.setPower(true);
        }

        controller.setColorTemperature(value);
      },
    );
  }

  void _handleColorChanged(Color color, double saturation) {
    final controller = _current;
    if (controller == null) return;

    final channel = controller.channel;
    final deviceId = controller.deviceId;

    final List<PropertyConfig> colorProperties = [];
    if (channel.hasColorRed && channel.hasColorGreen && channel.hasColorBlue) {
      final redProp = channel.colorRedProp;
      final greenProp = channel.colorGreenProp;
      final blueProp = channel.colorBlueProp;
      if (redProp != null) {
        colorProperties.add(PropertyConfig(
          channelId: channel.id,
          propertyId: redProp.id,
          desiredValue: (color.r * 255).round(),
        ));
      }
      if (greenProp != null) {
        colorProperties.add(PropertyConfig(
          channelId: channel.id,
          propertyId: greenProp.id,
          desiredValue: (color.g * 255).round(),
        ));
      }
      if (blueProp != null) {
        colorProperties.add(PropertyConfig(
          channelId: channel.id,
          propertyId: blueProp.id,
          desiredValue: (color.b * 255).round(),
        ));
      }
    } else if (channel.hasHue && channel.hasSaturation) {
      final hsv = HSVColor.fromColor(color);
      final hueProp = channel.hueProp;
      final satProp = channel.saturationProp;
      if (hueProp != null) {
        colorProperties.add(PropertyConfig(
          channelId: channel.id,
          propertyId: hueProp.id,
          desiredValue: hsv.hue,
        ));
      }
      if (satProp != null) {
        colorProperties.add(PropertyConfig(
          channelId: channel.id,
          propertyId: satProp.id,
          desiredValue: (saturation * 100).round(),
        ));
      }
    }

    _isDraggingColor = true;

    if (colorProperties.isNotEmpty) {
      _deviceControlStateService?.setGroupPending(
        deviceId,
        LightChannelController.colorGroupId,
        colorProperties,
        silent: true,
      );
    }

    _scheduleUIUpdate();

    _colorDebounceTimer?.cancel();
    _colorDebounceTimer = Timer(
      const Duration(milliseconds: 150),
      () {
        if (!mounted) return;

        _isDraggingColor = false;
        _uiCoalesceTimer?.cancel();
        _uiCoalesceTimer = null;

        if (!controller.isOn) {
          controller.setPower(true);
        }

        controller.setColor(color);
      },
    );
  }

  void _handleWhiteChannelChanged(int value) {
    final controller = _current;
    if (controller == null) return;

    _isDraggingWhite = true;

    final prop = controller.channel.colorWhiteProp;
    if (prop != null) {
      _deviceControlStateService?.setPending(
        controller.deviceId,
        controller.channel.id,
        prop.id,
        value,
        silent: true,
      );
    }

    _scheduleUIUpdate();

    _whiteDebounceTimer?.cancel();
    _whiteDebounceTimer = Timer(
      const Duration(milliseconds: 150),
      () {
        if (!mounted) return;

        _isDraggingWhite = false;
        _uiCoalesceTimer?.cancel();
        _uiCoalesceTimer = null;

        if (!controller.isOn) {
          controller.setPower(true);
        }

        controller.setColorWhite(value);
      },
    );
  }

  // --------------------------------------------------------------------------
  // CONTROL FEEDBACK
  // --------------------------------------------------------------------------

  /// The feedback state of [capability] (or of the power when null) on
  /// [controller]: Setting while a change is pending or settling, Not
  /// confirmed once the settling window passed without the device
  /// confirming it (docs/display-app-design-spec.md §17).
  ControlState _controlStateOf(
    LightChannelController controller,
    LightCapability? capability,
  ) {
    final service = _deviceControlStateService;
    if (service == null) return ControlState.idle;

    final channel = controller.channel;
    final DeviceControlState? state = switch (capability) {
      LightCapability.hue || LightCapability.saturation => _colorState(
          service, controller),
      LightCapability.brightness => _propertyState(
          service, controller, channel.brightnessProp?.id),
      LightCapability.colorTemp => _propertyState(
          service, controller, channel.temperatureProp?.id),
      LightCapability.white => _propertyState(
          service, controller, channel.colorWhiteProp?.id),
      _ => _propertyState(service, controller, channel.onProp.id),
    };
    if (state == null) return ControlState.idle;
    if (state.isMixed) return ControlState.unconfirmed;
    if (state.isPending || state.isSettling) return ControlState.pending;

    return ControlState.idle;
  }

  /// The colour group's state, when its write is to [controller]'s channel:
  /// the group is kept per device, not per channel.
  DeviceControlState? _colorState(
    DeviceControlStateService service,
    LightChannelController controller,
  ) {
    final state = service.getGroupState(
        controller.deviceId, LightChannelController.colorGroupId);
    if (state == null) return null;
    final isOwn =
        state.properties.any((p) => p.channelId == controller.channel.id);

    return isOwn ? state : null;
  }

  DeviceControlState? _propertyState(
    DeviceControlStateService service,
    LightChannelController controller,
    String? propertyId,
  ) =>
      propertyId == null
          ? null
          : service.getState(
              controller.deviceId,
              controller.channel.id,
              propertyId,
            );

  /// The power's state, then the shown property's: a pending power change
  /// is what the hero waits on first.
  ControlState _heroControlState(
    LightChannelController controller,
    LightCapability? capability,
  ) {
    final power = _controlStateOf(controller, null);
    if (power != ControlState.idle || capability == null) return power;

    return _controlStateOf(controller, capability);
  }

  // --------------------------------------------------------------------------
  // BUILD METHODS
  // --------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    final localizations = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final showHeader = widget.config?.showHeader ?? true;

    return ListenableBuilder(
      listenable: _screenService,
      builder: (context, _) {
        final sizeClass = _screenService.sizeClass;
        final pad = DeviceLayoutMetrics.pad(sizeClass);

        // A lighting device without a light channel has nothing to control.
        if (controller == null || controller.lights.isEmpty) {
          final empty = Center(
            child: SingleChildScrollView(
              padding: EdgeInsets.all(pad),
              child: StateTemplate(
                state: AppScreenState.empty,
                icon: MdiIcons.lightbulbOutline,
                domain: ThemeColors.lights,
                title: localizations.device_detail_no_controls,
              ),
            ),
          );
          if (!showHeader) return empty;

          return _page(theme, [
            _buildHeader(context, localizations, null),
            Expanded(child: empty),
          ]);
        }

        final lastSeenText = widget._device.lastStateChange != null
            ? DatetimeUtils.formatTimeAgo(
                widget._device.lastStateChange!, localizations)
            : null;

        final Widget content = widget._device.isCompositeGroup
            ? LightGroupControls(
                key: ValueKey(
                    '${widget._device.id}:${_current!.channel.id}'),
                deviceId: widget._device.id,
                channel: _current!.channel,
                service: _devicesService,
              )
            : DeviceDetailLayout(
                sizeClass: sizeClass,
                hero: _buildHero(context, sizeClass),
                sections: _buildSections(context, sizeClass),
              );

        final body = Stack(
          children: [
            Padding(
              padding: EdgeInsets.only(top: showHeader ? 0 : pad),
              child: content,
            ),
            if (!widget._device.isOnline)
              DeviceOfflineState(
                isDark: theme.brightness == Brightness.dark,
                lastSeenText: lastSeenText,
              ),
          ],
        );

        final composite = _devicesService.compositeCommands;
        final Widget? compositeStatus =
            widget._device.isCompositeGroup && composite != null
                ? AnimatedBuilder(
                    animation: composite,
                    builder: (context, _) => _buildCompositeStatus(
                      context,
                      composite.latestFor(widget._device.id),
                      pad,
                    ),
                  )
                : null;

        if (!showHeader) {
          return Column(
            children: [?compositeStatus, Expanded(child: body)],
          );
        }

        return _page(theme, [
          _buildHeader(context, localizations, lastSeenText),
          ?compositeStatus,
          Expanded(child: body),
        ]);
      },
    );
  }

  Widget _page(ThemeData theme, List<Widget> children) => Scaffold(
        backgroundColor: theme.neutrals.surfacePage,
        body: SafeArea(child: Column(children: children)),
      );

  // --------------------------------------------------------------------------
  // GROUP COMMAND OUTCOME
  // --------------------------------------------------------------------------

  /// A light group's last command (spec §7, "Outcome vocabulary"): one
  /// outcome indicator, with each member's result behind Details.
  Widget _buildCompositeStatus(
    BuildContext context,
    CompositeCommandOutcome? outcome,
    double pad,
  ) {
    if (outcome == null) return const SizedBox.shrink();
    final localizations = AppLocalizations.of(context)!;
    final result = lightingCompositeOutcome(outcome);

    return Padding(
      padding: EdgeInsets.fromLTRB(pad, 0, pad, pad),
      child: Align(
        alignment: AlignmentDirectional.centerStart,
        child: Semantics(
          liveRegion: true,
          child: OutcomeIndicator(
            key: const ValueKey('lighting-group-outcome'),
            outcome: result,
            label: outcomeLine([
              localizations.lighting_group_command,
              outcomeLabel(localizations, result),
            ]),
            onDetails: outcome.children.isEmpty
                ? null
                : () => showOutcomeDetailsSheet(
                      context,
                      title: localizations.lighting_group_command,
                      rows: [
                        for (final child in outcome.children)
                          lightingCompositeChildRow(localizations, child),
                      ],
                    ),
          ),
        ),
      ),
    );
  }

  // --------------------------------------------------------------------------
  // HERO
  // --------------------------------------------------------------------------
  // [HeroCard.slots]: the value of the light property shown, its name (or
  // the command's outcome), the property selector, the property's slider
  // and its presets. Presets are dropped on Compact (spec §4); the slider
  // remains.

  Widget _buildHero(BuildContext context, ScreenSizeClass sizeClass) {
    final localizations = AppLocalizations.of(context)!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final controller = _current!;
    final isOn = controller.isOn;
    final caps = _enabledCapabilities;
    final capability = caps.isEmpty
        ? null
        : (caps.contains(_selectedCapability) ? _selectedCapability : caps.first);
    final controlState = _heroControlState(controller, capability);
    final groupUnknown = widget._device.isCompositeGroup &&
        controller.channel.onProp.value == null;

    final Widget feedback = switch (controlState) {
      ControlState.unconfirmed => const OutcomeIndicator(
          key: ValueKey('lighting-hero-outcome'),
          outcome: AppOutcome.notConfirmed,
        ),
      ControlState.pending => HeroFeedback(
          key: const ValueKey('lighting-hero-outcome'),
          text: localizations.outcome_setting,
          icon: MdiIcons.refresh,
        ),
      _ => HeroFeedback(
          key: const ValueKey('lighting-hero-property'),
          text: capability == null
              ? controller.channel.name
              : LightingHeroValue.label(capability, localizations),
        ),
    };

    // The header's power button switches the light; without the header the
    // hero offers Off and On.
    final powerToggle = _bodyPowerToggle;
    final powerButtons = powerToggle == null
        ? const <HeroButtonData>[]
        : [
            HeroButtonData(
              key: const ValueKey('lighting-power-off'),
              label: localizations.light_state_off,
              selected: !isOn,
              onTap: isOn ? powerToggle : null,
            ),
            HeroButtonData(
              key: const ValueKey('lighting-power-on'),
              label: localizations.light_state_on,
              selected: isOn,
              onTap: isOn ? null : powerToggle,
            ),
          ];

    // Without the header on the square, the hero opens the channels that the
    // header button opens otherwise.
    final showsHeader = widget.config?.showHeader ?? true;
    final channelsButton = !showsHeader &&
            _isMultiChannel &&
            !DeviceDetailLayout.showsSections()
        ? HeroButtonData(
            key: const ValueKey('lighting-channels'),
            label: localizations.device_channels,
            icon: MdiIcons.lightbulbGroup,
            onTap: widget._device.isOnline ? _showChannelsSheet : null,
          )
        : null;
    final leading = [...powerButtons, ?channelsButton];

    // A power-only light: the value is its state.
    if (capability == null) {
      return HeroCard.slots(
        key: const ValueKey('lighting-hero'),
        fill: true,
        sizeClass: sizeClass,
        value: groupUnknown
            ? localizations.filter_status_unknown
            : (isOn ? localizations.on_state_on : localizations.on_state_off),
        dimmed: !isOn || controlState == ControlState.pending,
        feedback: feedback,
        buttons: leading.isEmpty
            ? null
            : HeroButtonRow(
                color: ThemeColors.lights,
                sizeClass: sizeClass,
                buttons: leading,
              ),
      );
    }

    final value = LightingHeroValue.of(controller, capability, isDark);
    final sliderState = isOn ? controlState : ControlState.disabled;

    return HeroCard.slots(
      key: const ValueKey('lighting-hero'),
      fill: true,
      sizeClass: sizeClass,
      value: value.text,
      unit: value.unit,
      swatch: value.swatch,
      dimmed: !isOn || controlState == ControlState.pending,
      feedback: feedback,
      rows: [
        if (caps.length > 1)
          ModeSelector<LightCapability>(
            key: const ValueKey('lighting-property'),
            modes: [
              for (final cap in caps)
                ModeOption(
                  value: cap,
                  icon: LightingHeroValue.icon(cap),
                  label: LightingHeroValue.label(cap, localizations),
                ),
            ],
            selectedValue: capability,
            color: ThemeColors.lights,
            minButtonWidth: AppSpacings.scale(
              LightingDetailMetrics.propertyLabelMinWidth,
            ),
            segmentMinHeight: LightingDetailMetrics.propertyHeight,
            onChanged: (cap) {
              HapticFeedback.selectionClick();
              setState(() => _selectedCapability = cap);
            },
          ),
      ],
      rowsHeight: caps.length > 1 ? LightingDetailMetrics.propertyHeight : 0,
      slider: AppSlider(
        key: const ValueKey('lighting-hero-slider'),
        value: value.position,
        hero: true,
        sizeClass: sizeClass,
        color: ThemeColors.lights,
        trackGradient: value.track,
        state: sliderState,
        semanticLabel: LightingHeroValue.label(capability, localizations),
        semanticFormatter: (v) => LightingHeroValue.format(
          capability,
          LightingHeroValue.toActual(capability, v),
        ),
        onChanged: isOn
            ? (v) => _setCapability(
                  capability,
                  LightingHeroValue.toActual(capability, v),
                  value.saturation,
                  value.hue,
                )
            : null,
      ),
      // Presets are dropped on Compact; Off and On (and the channels), without
      // the header, are kept, the presets then going first when the row is
      // narrow.
      buttons: sizeClass == ScreenSizeClass.compact && leading.isEmpty
          ? null
          : HeroButtonRow(
              key: ValueKey(
                sizeClass == ScreenSizeClass.compact
                    ? 'lighting-power'
                    : 'lighting-presets',
              ),
              color: ThemeColors.lights,
              sizeClass: sizeClass,
              buttons: [
                ...leading,
                if (sizeClass != ScreenSizeClass.compact)
                  for (final preset
                      in LightingHeroValue.presets(capability, localizations))
                    HeroButtonData(
                      key: ValueKey('lighting-preset-${capability.name}-${preset.value}'),
                      label: preset.label,
                      optional: preset.optional || leading.isNotEmpty,
                      selected: isOn && preset.matches(value.actual),
                      onTap: () {
                        HapticFeedback.selectionClick();
                        _setCapability(
                          capability,
                          preset.value.toDouble(),
                          value.saturation,
                          value.hue,
                        );
                      },
                    ),
              ],
            ),
    );
  }

  /// Sends [actual] (in the property's unit) for [capability]; colour keeps
  /// the light's current [saturation] (0–1) and [hue] (degrees).
  void _setCapability(
    LightCapability capability,
    double actual,
    double saturation,
    double hue,
  ) {
    switch (capability) {
      case LightCapability.brightness:
        _handleBrightnessChanged(actual.round());
      case LightCapability.colorTemp:
        _handleColorTempChanged(actual.round());
      case LightCapability.hue:
        _handleColorChanged(
          HSVColor.fromAHSV(1, actual.clamp(0, 360), saturation, 1).toColor(),
          saturation,
        );
      case LightCapability.saturation:
        final s = (actual / 100).clamp(0.0, 1.0);
        _handleColorChanged(HSVColor.fromAHSV(1, hue, s, 1).toColor(), s);
      case LightCapability.white:
        _handleWhiteChannelChanged(actual.round());
      case LightCapability.power:
        break;
    }
  }

  // --------------------------------------------------------------------------
  // CHANNELS
  // --------------------------------------------------------------------------

  /// The list beside or under the hero: the light's channels, when it has
  /// more than one. Tapping a row shows that channel in the hero; its switch
  /// turns it on or off.
  List<DeviceSideSection> _buildSections(
    BuildContext context,
    ScreenSizeClass sizeClass,
  ) {
    if (!_isMultiChannel) return const [];
    final localizations = AppLocalizations.of(context)!;

    return [
      DeviceSideSection(
        label: localizations.device_channels,
        rows: [
          for (final channel in _buildChannelsList())
            _buildChannelRow(context, channel, sizeClass),
        ],
      ),
    ];
  }

  Widget _buildChannelRow(
    BuildContext context,
    LightingChannelData channel,
    ScreenSizeClass sizeClass, {
    bool closeOnSelect = false,
  }) {
    final localizations = AppLocalizations.of(context)!;
    final online = channel.isOnline;

    return AppListRow(
      key: ValueKey('lighting-channel-${channel.id}'),
      title: channel.name,
      subtitle: channel.getStatusText(localizations),
      selected: channel.isSelected,
      warning: !online,
      enabled: online,
      sizeClass: sizeClass,
      onTap: () {
        _handleChannelTileTap(channel);
        if (closeOnSelect && Navigator.of(context).canPop()) {
          Navigator.of(context).pop();
        }
      },
      trailing: AppSwitch(
        value: channel.isOn,
        color: ThemeColors.lights,
        semanticLabel: channel.name,
        onChanged: online ? (_) => _toggleChannel(channel.id) : null,
      ),
    );
  }

  void _toggleChannel(String channelId) {
    final controllers = _controller?.lights ?? [];
    final index = controllers.indexWhere((c) => c.channel.id == channelId);
    if (index == -1) return;
    HapticFeedback.mediumImpact();
    controllers[index].togglePower();
    setState(() {});
    _channelListVersion.value++;
  }

  void _handleChannelTileTap(LightingChannelData channelData) {
    final controllers = _controller?.lights ?? [];
    final index = controllers.indexWhere((c) => c.channel.id == channelData.id);
    if (index != -1 && index != _selectedChannelIndex) {
      _handleChannelSelect(index);
    }
  }

  List<LightingChannelData> _buildChannelsList() {
    final controllers = _controller?.lights ?? [];
    return controllers.asMap().entries.map((entry) {
      final index = entry.key;
      final controller = entry.value;

      return LightingChannelData(
        id: controller.channel.id,
        name: controller.channel.name,
        isOn: controller.isOn,
        brightness: controller.hasBrightness ? controller.brightness : 100,
        hasBrightness: controller.hasBrightness,
        isOnline: widget._device.isOnline,
        isSelected: index == _selectedChannelIndex,
      );
    }).toList();
  }

  /// On the square the channels sit behind a header button.
  void _showChannelsSheet() {
    final localizations = AppLocalizations.of(context)!;
    DeviceChannelsSection.showChannelsSheet(
      context,
      title: localizations.device_channels,
      icon: MdiIcons.lightbulbGroup,
      itemCount: _buildChannelsList().length,
      tileBuilder: (c, i) => _buildChannelRow(
        c,
        _buildChannelsList()[i],
        _screenService.sizeClass,
        closeOnSelect: true,
      ),
      listenable: _channelListVersion,
    );
  }

  // --------------------------------------------------------------------------
  // HEADER
  // --------------------------------------------------------------------------

  Widget _buildHeader(
    BuildContext context,
    AppLocalizations localizations,
    String? lastSeenText,
  ) {
    final controller = _current;
    final isOnline = widget._device.isOnline;
    final isOn = controller?.isOn ?? false;
    final title = _isMultiChannel
        ? (_selectedController?.channel.name ?? widget._device.name)
        : widget._device.name;
    final iconData = widget.config?.iconOverride ??
        buildDeviceIcon(widget._device.category, widget._device.icon);
    final iconColor = isOnline ? ThemeColors.lights : ThemeColors.neutral;
    final warningText = Theme.of(context).status(AppStatus.warning).text;
    final controlState = controller == null
        ? ControlState.idle
        : _heroControlState(controller, null);

    final String subtitle;
    var warning = false;
    if (!isOnline) {
      subtitle = lastSeenText == null
          ? localizations.device_status_offline
          : localizations.device_offline_line(lastSeenText);
      warning = true;
    } else if (controlState == ControlState.unconfirmed) {
      subtitle = localizations.outcome_not_confirmed;
      warning = true;
    } else if (widget._device.isCompositeGroup &&
        controller?.channel.onProp.value == null) {
      subtitle = localizations.filter_status_unknown;
    } else if (!isOn || controller == null) {
      subtitle = localizations.on_state_off;
    } else {
      subtitle = outcomeLine([
        localizations.on_state_on,
        if (controller.hasBrightness) '${controller.brightness} %',
      ]);
    }

    final showBack = widget.config?.showBackButton ?? true;

    return PageHeader(
      title: widget.config?.titleOverride ?? title,
      subtitle: subtitle,
      subtitleIcon: warning ? MdiIcons.alert : null,
      subtitleColor: warning ? warningText : null,
      onBack: showBack ? () => Navigator.of(context).pop() : null,
      icon: iconData,
      iconColor: iconColor,
      trailing: buildCombinedTrailing(
        config: widget.config,
        deviceTrailing: _buildHeaderTrailing(context, localizations),
      ),
    );
  }

  /// The power toggle; none while the device is offline.
  VoidCallback? get _powerToggle => widget._device.isOnline
      ? () {
          final controller = _current;
          if (controller != null) {
            controller.togglePower();
            setState(() {});
          }
        }
      : null;

  /// The body's power toggle, only when the header (and its power button) is
  /// hidden.
  VoidCallback? get _bodyPowerToggle =>
      (widget.config?.showHeader ?? true) ? null : _powerToggle;

  Widget _buildHeaderTrailing(
    BuildContext context,
    AppLocalizations localizations,
  ) {
    final showChannels = _isMultiChannel &&
        !widget._device.isCompositeGroup &&
        !DeviceDetailLayout.showsSections();
    final controller = _current;

    return Row(
      mainAxisSize: MainAxisSize.min,
      spacing: AppSpacings.pMd,
      children: [
        if (showChannels)
          HeaderIconButton(
            key: const ValueKey('lighting-channels'),
            icon: MdiIcons.lightbulbGroup,
            semanticLabel: localizations.device_channels,
            onTap: widget._device.isOnline ? _showChannelsSheet : null,
          ),
        if (controller != null)
          DevicePowerButton(
            isOn: controller.isOn,
            themeColor: ThemeColors.lights,
            onTap: _powerToggle,
          ),
      ],
    );
  }
}

class _DeferredPropertySnapshot {
  final String deviceId;
  final String channelId;
  final String propertyId;
  final Object generation;
  final dynamic actualValue;

  const _DeferredPropertySnapshot({
    required this.deviceId,
    required this.channelId,
    required this.propertyId,
    required this.generation,
    required this.actualValue,
  });
}

// --------------------------------------------------------------------------
// TYPES
// --------------------------------------------------------------------------

/// The lighting detail's sizes, in design px (design canvas
/// "9 · Device details").
class LightingDetailMetrics {
  LightingDetailMetrics._();

  /// The property selector's row.
  static const double propertyHeight = 36;

  /// A property segment narrower than this shows its icon alone.
  static const double propertyLabelMinWidth = 96;
}

/// Data for a single channel in the channels list.
class LightingChannelData {
  final String id;
  final String name;
  final bool isOn;
  final int brightness;
  final bool hasBrightness;
  final bool isOnline;
  final bool isSelected;

  const LightingChannelData({
    required this.id,
    required this.name,
    required this.isOn,
    this.brightness = 100,
    this.hasBrightness = true,
    this.isOnline = true,
    this.isSelected = false,
  });

  String getStatusText(AppLocalizations localizations) {
    if (!isOnline) return localizations.device_status_offline;
    if (isOn) {
      return hasBrightness ? '$brightness %' : localizations.on_state_on;
    }
    return localizations.on_state_off;
  }
}

/// A light group command's outcome in the spec §7 vocabulary.
@visibleForTesting
AppOutcome lightingCompositeOutcome(CompositeCommandOutcome outcome) {
  if (!outcome.terminal) return AppOutcome.pending;

  return switch (outcome.status) {
    'confirmed' => AppOutcome.completed,
    'partial' => AppOutcome.partial,
    'failed' => AppOutcome.failed,
    'pending' || 'accepted' => AppOutcome.pending,
    _ => AppOutcome.notConfirmed,
  };
}

/// A light group member's row in the outcome details: its outcome, and the
/// gateway's reason when it gave one.
OutcomeDetailRow lightingCompositeChildRow(
  AppLocalizations localizations,
  CompositeChildOutcome child,
) {
  final outcome = lightingCompositeChildOutcome(child);
  final reason = child.reason;

  return OutcomeDetailRow(
    icon: MdiIcons.lightbulbOutline,
    label: child.memberIdentity ?? child.memberId,
    outcome: outcome,
    status: reason == null || reason.isEmpty
        ? null
        : outcomeLine([outcomeLabel(localizations, outcome), reason]),
  );
}

/// One member's result of a light group command.
@visibleForTesting
AppOutcome lightingCompositeChildOutcome(CompositeChildOutcome child) =>
    switch (child.status) {
      'confirmed' => AppOutcome.completed,
      'accepted' => AppOutcome.pending,
      'failed' => AppOutcome.failed,
      'superseded' => AppOutcome.superseded,
      'unavailable' => AppOutcome.unavailable,
      _ => AppOutcome.notConfirmed,
    };

/// A preset of the hero: a value in the property's unit and its label.
@immutable
class LightingPreset {
  const LightingPreset(
    this.value,
    this.label, {
    required this.tolerance,
    this.optional = false,
    this.circular = false,
  });

  final int value;
  final String label;

  /// How close the light's value must be for the preset to read as chosen.
  final int tolerance;

  /// Dropped first on a narrow row.
  final bool optional;

  /// A hue: 359° is next to 0°.
  final bool circular;

  bool matches(double actual) {
    var distance = (actual - value).abs();
    if (circular) distance = distance % 360;
    if (circular && distance > 180) distance = 360 - distance;

    return distance < tolerance;
  }
}

/// What the lighting hero shows for a light property: the numeral and its
/// unit, a colour swatch, the slider's track and position.
@immutable
class LightingHeroValue {
  const LightingHeroValue({
    required this.text,
    required this.actual,
    required this.position,
    required this.track,
    required this.saturation,
    required this.hue,
    this.unit,
    this.swatch,
  });

  final String text;
  final String? unit;
  final Color? swatch;

  /// The value in the property's unit.
  final double actual;

  /// The slider's position, 0–1.
  final double position;
  final List<Color> track;

  /// The light's saturation (0–1) and hue (degrees), kept when the other
  /// is set.
  final double saturation;
  final double hue;

  /// The colour temperature range the slider spans, in kelvin.
  static const int minColorTemp = 2700;
  static const int maxColorTemp = 6500;

  static LightingHeroValue of(
    LightChannelController controller,
    LightCapability capability,
    bool isDark,
  ) {
    final color = controller.hasColor ? controller.color : null;
    final hsv = color == null ? null : HSVColor.fromColor(color);
    final saturation = controller.hasSaturation
        ? controller.saturation / 100.0
        : (hsv?.saturation ?? 1.0);
    final hue = (hsv?.hue ?? 0).clamp(0.0, 360.0);
    final hueColor = HSVColor.fromAHSV(1, hue, 1, 1).toColor();

    LightingHeroValue make(
      double actual,
      double position,
      List<Color> track, {
      String? unit,
      Color? swatch,
    }) =>
        LightingHeroValue(
          text: NumberUtils.formatInteger(actual.round()),
          actual: actual,
          position: position.clamp(0.0, 1.0),
          track: track,
          saturation: saturation.clamp(0.0, 1.0),
          hue: hue,
          unit: unit,
          swatch: swatch,
        );

    switch (capability) {
      case LightCapability.colorTemp:
        final t = (controller.colorTemperature - minColorTemp) /
            (maxColorTemp - minColorTemp);
        return make(
          controller.colorTemperature.toDouble(),
          t,
          AppHeroTracks.colorTemperature,
          unit: ' K',
          swatch: AppHeroTracks.sample(AppHeroTracks.colorTemperature, t),
        );
      case LightCapability.hue:
        return make(hue, hue / 360, AppHeroTracks.hue,
            unit: '°', swatch: hueColor);
      case LightCapability.saturation:
        return make(
          saturation * 100,
          saturation,
          AppHeroTracks.saturation(hueColor),
          unit: ' %',
          swatch: HSVColor.fromAHSV(1, hue, saturation.clamp(0.0, 1.0), 1)
              .toColor(),
        );
      case LightCapability.white:
        return make(
          controller.colorWhite.toDouble(),
          controller.colorWhite / 100,
          AppHeroTracks.white,
          unit: ' %',
        );
      case LightCapability.brightness:
      case LightCapability.power:
        return make(
          controller.brightness.toDouble(),
          controller.brightness / 100,
          AppHeroTracks.brightness(
            isDark ? Brightness.dark : Brightness.light,
          ),
          unit: ' %',
        );
    }
  }

  /// A slider position (0–1) in the property's unit.
  static double toActual(LightCapability capability, double v) =>
      switch (capability) {
        LightCapability.colorTemp =>
          minColorTemp + (maxColorTemp - minColorTemp) * v,
        LightCapability.hue => v * 360,
        _ => v * 100,
      };

  /// [actual] for a screen reader.
  static String format(LightCapability capability, double actual) =>
      switch (capability) {
        LightCapability.colorTemp => '${actual.round()} K',
        LightCapability.hue => '${actual.round()}°',
        _ => '${actual.round()} %',
      };

  static String label(LightCapability capability, AppLocalizations l) =>
      switch (capability) {
        LightCapability.brightness => l.light_mode_brightness,
        LightCapability.colorTemp => l.light_mode_temperature,
        LightCapability.hue => l.light_mode_color,
        LightCapability.saturation => l.light_mode_saturation,
        LightCapability.white => l.light_mode_white,
        LightCapability.power => l.light_mode_on,
      };

  static IconData icon(LightCapability capability) => switch (capability) {
        LightCapability.brightness => MdiIcons.weatherSunny,
        LightCapability.colorTemp => MdiIcons.thermometer,
        LightCapability.hue => MdiIcons.paletteOutline,
        LightCapability.saturation => MdiIcons.opacity,
        LightCapability.white => MdiIcons.squareRounded,
        LightCapability.power => MdiIcons.lightbulbOutline,
      };

  /// The property's presets, the same values the detail always offered.
  static List<LightingPreset> presets(
    LightCapability capability,
    AppLocalizations l,
  ) {
    LightingPreset pct(int v, {bool optional = false}) =>
        LightingPreset(v, '$v%', tolerance: 5, optional: optional);

    return switch (capability) {
      LightCapability.brightness => [pct(25), pct(50), pct(75), pct(100)],
      LightCapability.colorTemp => [
          LightingPreset(2700, l.light_preset_candle, tolerance: 200),
          LightingPreset(3200, l.light_preset_warm, tolerance: 200),
          LightingPreset(5000, l.light_preset_daylight, tolerance: 200),
          LightingPreset(6500, l.light_preset_cool, tolerance: 200),
        ],
      LightCapability.hue => [
          LightingPreset(0, l.light_color_red, tolerance: 15, circular: true),
          LightingPreset(30, l.light_color_orange,
              tolerance: 15, circular: true, optional: true),
          LightingPreset(60, l.light_color_yellow,
              tolerance: 15, circular: true, optional: true),
          LightingPreset(120, l.light_color_green,
              tolerance: 15, circular: true),
          LightingPreset(180, l.light_color_cyan,
              tolerance: 15, circular: true, optional: true),
          LightingPreset(240, l.light_color_blue,
              tolerance: 15, circular: true),
          LightingPreset(270, l.light_color_purple,
              tolerance: 15, circular: true, optional: true),
          LightingPreset(330, l.light_color_pink,
              tolerance: 15, circular: true, optional: true),
        ],
      LightCapability.saturation => [
          pct(25),
          pct(50),
          pct(75),
          pct(85, optional: true),
          pct(100),
        ],
      LightCapability.white => [pct(25), pct(50), pct(75), pct(100)],
      LightCapability.power => const [],
    };
  }
}
