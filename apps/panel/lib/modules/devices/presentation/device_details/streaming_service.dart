import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/media_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/streaming_service.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/material.dart';

class StreamingServiceDeviceDetail extends StatefulWidget {
	final StreamingServiceDeviceView _device;
	final VoidCallback? onBack;
	final DeviceDetailConfig? config;

	const StreamingServiceDeviceDetail({
		super.key,
		required StreamingServiceDeviceView device,
		this.onBack,
		this.config,
	}) : _device = device;

	@override
	State<StreamingServiceDeviceDetail> createState() => _StreamingServiceDeviceDetailState();
}

class _StreamingServiceDeviceDetailState extends State<StreamingServiceDeviceDetail> {
	final DevicesService _devicesService = locator<DevicesService>();

	Timer? _playbackSettleTimer;
	MediaPlaybackStatusValue? _optimisticPlaybackStatus;

	@override
	void initState() {
		super.initState();
		_devicesService.addListener(_onDeviceChanged);
	}

	@override
	void dispose() {
		_playbackSettleTimer?.cancel();
		_devicesService.removeListener(_onDeviceChanged);
		super.dispose();
	}

	void _onDeviceChanged() {
		if (!mounted) return;
		if (_playbackSettleTimer != null && _playbackSettleTimer!.isActive) return;
		setState(() {});
	}

	StreamingServiceDeviceView get _device {
		final updated = _devicesService.getDevice(widget._device.id);
		if (updated is StreamingServiceDeviceView) {
			return updated;
		}
		return widget._device;
	}

	// --------------------------------------------------------------------------
	// COMMAND HELPERS
	// --------------------------------------------------------------------------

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
				playback: mediaDetailPlayback(device, status: _effectivePlaybackStatus),
			),
			icon: buildDeviceIcon(device.category, device.icon),
			sourceLabel: (source) => source,
			config: widget.config,
			onBack: widget.onBack,
			onCommand: _sendPlaybackCommand,
			onSeek: _seekPosition,
		);
	}
}
