import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/media_input_source_label.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/media_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/set_top_box.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

class SetTopBoxDeviceDetail extends StatefulWidget {
	final SetTopBoxDeviceView _device;
	final VoidCallback? onBack;
	final DeviceDetailConfig? config;

	const SetTopBoxDeviceDetail({
		super.key,
		required SetTopBoxDeviceView device,
		this.onBack,
		this.config,
	}) : _device = device;

	@override
	State<SetTopBoxDeviceDetail> createState() => _SetTopBoxDeviceDetailState();
}

class _SetTopBoxDeviceDetailState extends State<SetTopBoxDeviceDetail> {
	final DevicesService _devicesService = locator<DevicesService>();
	DeviceControlStateService? _deviceControlStateService;

	Timer? _volumeDebounceTimer;
	Timer? _playbackSettleTimer;
	bool _isDragging = false;
	MediaPlaybackStatusValue? _optimisticPlaybackStatus;
	static const _debounceDuration = Duration(milliseconds: 300);

	@override
	void initState() {
		super.initState();
		_devicesService.addListener(_onDeviceChanged);

		try {
			_deviceControlStateService = locator<DeviceControlStateService>();
			_deviceControlStateService?.addListener(_onControlStateChanged);
		} catch (e) {
			if (kDebugMode) {
				debugPrint('[SetTopBoxDeviceDetail] Failed to get DeviceControlStateService: $e');
			}
		}
	}

	@override
	void dispose() {
		_volumeDebounceTimer?.cancel();
		_playbackSettleTimer?.cancel();
		_devicesService.removeListener(_onDeviceChanged);
		_deviceControlStateService?.removeListener(_onControlStateChanged);
		super.dispose();
	}

	void _onDeviceChanged() {
		if (!mounted) return;
		if (_playbackSettleTimer != null && _playbackSettleTimer!.isActive) return;
		_checkConvergence();
		if (!_isDragging) setState(() {});
	}

	void _onControlStateChanged() {
		if (mounted && !_isDragging) setState(() {});
	}

	void _checkConvergence() {
		final controlState = _deviceControlStateService;
		if (controlState == null) return;

		final speakerChannel = _device.speakerChannel;
		if (speakerChannel == null) return;

		final volumeProp = speakerChannel.volumeProp;
		if (volumeProp != null) {
			controlState.checkPropertyConvergence(
				_device.id,
				speakerChannel.id,
				volumeProp.id,
				speakerChannel.volume,
				tolerance: 1.0,
			);
		}

		if (speakerChannel.hasMute) {
			final muteProp = speakerChannel.muteProp!;
			controlState.checkPropertyConvergence(
				_device.id,
				speakerChannel.id,
				muteProp.id,
				speakerChannel.isMuted,
			);
		} else if (speakerChannel.hasActive) {
			controlState.checkPropertyConvergence(
				_device.id,
				speakerChannel.id,
				speakerChannel.activeProp.id,
				speakerChannel.isActive,
			);
		}
	}

	SetTopBoxDeviceView get _device {
		final updated = _devicesService.getDevice(widget._device.id);
		if (updated is SetTopBoxDeviceView) {
			return updated;
		}
		return widget._device;
	}

	// --------------------------------------------------------------------------
	// COMMAND HELPERS
	// --------------------------------------------------------------------------

	void _togglePower() {
		final switcherChannel = _device.switcherChannel;
		if (switcherChannel == null) return;

		_devicesService.setPropertyValueWithContext(
			deviceId: _device.id,
			channelId: switcherChannel.id,
			propertyId: switcherChannel.onProp.id,
			value: !_device.isSwitcherOn,
		);
	}

	void _setSource(String source) {
		final mediaInput = _device.mediaInputChannel;
		if (mediaInput == null) return;

		_devicesService.setPropertyValueWithContext(
			deviceId: _device.id,
			channelId: mediaInput.id,
			propertyId: mediaInput.sourceProp.id,
			value: source,
		);
	}

	void _setVolume(int volume) {
		final speakerChannel = _device.speakerChannel;
		if (speakerChannel == null) return;
		final prop = speakerChannel.volumeProp;
		if (prop == null) return;

		_isDragging = true;
		final clamped = volume.clamp(_device.speakerMinVolume, _device.speakerMaxVolume);

		_deviceControlStateService?.setPending(
			_device.id,
			speakerChannel.id,
			prop.id,
			clamped,
		);
		setState(() {});

		_volumeDebounceTimer?.cancel();
		_volumeDebounceTimer = Timer(_debounceDuration, () {
			if (!mounted) return;

			_isDragging = false;

			_devicesService.setPropertyValueWithContext(
				deviceId: _device.id,
				channelId: speakerChannel.id,
				propertyId: prop.id,
				value: clamped,
			);

			_deviceControlStateService?.setSettling(
				_device.id,
				speakerChannel.id,
				prop.id,
			);
			setState(() {});
		});
	}

	int get _effectiveVolume {
		final speakerChannel = _device.speakerChannel;
		if (speakerChannel == null) return 0;
		final prop = speakerChannel.volumeProp;
		final controlState = _deviceControlStateService;

		if (controlState != null && prop != null &&
			controlState.isLocked(_device.id, speakerChannel.id, prop.id)) {
			final desired = controlState.getDesiredValue(_device.id, speakerChannel.id, prop.id);
			if (desired is num) return desired.toInt();
		}

		return _device.speakerVolume;
	}

	void _toggleMute() {
		final speakerChannel = _device.speakerChannel;
		if (speakerChannel == null) return;

		if (speakerChannel.hasMute) {
			final prop = speakerChannel.muteProp!;
			final newValue = !_effectiveMuted;

			_deviceControlStateService?.setPending(
				_device.id,
				speakerChannel.id,
				prop.id,
				newValue,
			);
			setState(() {});

			_devicesService.setPropertyValueWithContext(
				deviceId: _device.id,
				channelId: speakerChannel.id,
				propertyId: prop.id,
				value: newValue,
			);

			_deviceControlStateService?.setSettling(
				_device.id,
				speakerChannel.id,
				prop.id,
			);
			setState(() {});
		} else if (speakerChannel.hasActive) {
			final prop = speakerChannel.activeProp;
			final newValue = _effectiveMuted;

			_deviceControlStateService?.setPending(
				_device.id,
				speakerChannel.id,
				prop.id,
				newValue,
			);
			setState(() {});

			_devicesService.setPropertyValueWithContext(
				deviceId: _device.id,
				channelId: speakerChannel.id,
				propertyId: prop.id,
				value: newValue,
			);

			_deviceControlStateService?.setSettling(
				_device.id,
				speakerChannel.id,
				prop.id,
			);
			setState(() {});
		}
	}

	void _sendPlaybackCommand(MediaPlaybackCommandValue command) {
		final channel = _device.mediaPlaybackChannel;
		if (!channel.hasCommand) return;

		final optimisticStatus = switch (command) {
			MediaPlaybackCommandValue.play => MediaPlaybackStatusValue.playing,
			MediaPlaybackCommandValue.pause => MediaPlaybackStatusValue.paused,
			MediaPlaybackCommandValue.stop => MediaPlaybackStatusValue.stopped,
			_ => null,
		};

		if (optimisticStatus != null) {
			setState(() => _optimisticPlaybackStatus = optimisticStatus);
		}

		_playbackSettleTimer?.cancel();
		_playbackSettleTimer = Timer(const Duration(seconds: 3), () {
			if (!mounted) return;
			setState(() => _optimisticPlaybackStatus = null);
		});

		_devicesService.setPropertyValueWithContext(
			deviceId: _device.id,
			channelId: channel.id,
			propertyId: channel.commandProp!.id,
			value: command.value,
		);
	}

	void _seekPosition(int position) {
		final channel = _device.mediaPlaybackChannel;
		if (!channel.hasPosition) return;
		final prop = channel.positionProp;
		if (prop == null || !prop.isWritable) return;

		_devicesService.setPropertyValueWithContext(
			deviceId: _device.id,
			channelId: channel.id,
			propertyId: prop.id,
			value: position,
		);
	}

	bool get _effectiveMuted {
		final speakerChannel = _device.speakerChannel;
		if (speakerChannel == null) return false;
		final controlState = _deviceControlStateService;

		if (controlState != null) {
			if (speakerChannel.hasMute) {
				final prop = speakerChannel.muteProp!;
				if (controlState.isLocked(_device.id, speakerChannel.id, prop.id)) {
					final desired = controlState.getDesiredValue(_device.id, speakerChannel.id, prop.id);
					if (desired is bool) return desired;
				}
				return speakerChannel.isMuted;
			} else if (speakerChannel.hasActive) {
				final prop = speakerChannel.activeProp;
				if (controlState.isLocked(_device.id, speakerChannel.id, prop.id)) {
					final desired = controlState.getDesiredValue(_device.id, speakerChannel.id, prop.id);
					if (desired is bool) return !desired;
				}
				return !speakerChannel.isActive;
			}
		}

		return _device.hasSpeakerMute
			? _device.isSpeakerMuted
			: (_device.hasSpeaker ? !_device.isSpeakerActive : false);
	}

	// --------------------------------------------------------------------------
	// BUILD
	// --------------------------------------------------------------------------

	MediaPlaybackStatusValue? get _effectivePlaybackStatus =>
		_optimisticPlaybackStatus ?? _device.mediaPlaybackStatus;

	@override
	Widget build(BuildContext context) {
		final localizations = AppLocalizations.of(context)!;
		final device = _device;
		final lastStateChange = device.lastStateChange;

		return MediaDetailView(
			data: MediaDetailData(
				name: device.name,
				isOnline: device.isOnline,
				lastSeenText: lastStateChange == null
					? null
					: DatetimeUtils.formatTimeAgo(lastStateChange, localizations),
				hasPower: device.hasSwitcher,
				canSetPower: device.switcherChannel?.onProp.isWritable ?? false,
				isOn: device.isOn,
				source: mediaDetailSource(context, device),
				sources: device.mediaInputAvailableSources,
				currentSource: device.mediaInputSource,
				canSetSource: mediaDetailCanSetSource(device),
				volume: mediaDetailVolume(
					device,
					deviceId: device.id,
					service: _deviceControlStateService,
					volume: _effectiveVolume,
					muted: _effectiveMuted,
				),
				playback: mediaDetailPlayback(device, status: _effectivePlaybackStatus),
			),
			icon: buildDeviceIcon(device.category, device.icon),
			sourceLabel: (source) => mediaInputSourceLabel(context, source),
			config: widget.config,
			onBack: widget.onBack,
			onPower: _togglePower,
			onVolume: _setVolume,
			onMute: _toggleMute,
			onCommand: _sendPlaybackCommand,
			onSeek: _seekPosition,
			onSource: _setSource,
		);
	}
}
