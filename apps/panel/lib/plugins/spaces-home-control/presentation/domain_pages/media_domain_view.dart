// Media domain view: what plays in the room.
//
// **Purpose:** the room's Media page ([MediaView]): start an activity (Watch,
// Listen, Gaming, Background), follow its steps, control what plays and its
// volume, and open the remote and the room's media devices.
//
// **Data flow:**
// - [MediaActivityService] holds the room's activities, the running one and
//   the devices that take its volume, playback and remote commands;
//   websocket events update it.
// - [DevicesService] holds those devices' values and takes the commands.
// - [SocketService] says whether the panel has a live connection; without
//   one the page is blocked.
// - Volume, mute, playback and position show at once what was asked for.
//   Volume is sent once the finger rests ([_volumeDebounce]). Each property
//   keeps the value asked of it for [_playbackSettle], then the device's.

import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_switch.dart';
import 'package:fastybird_smart_panel/core/widgets/bottom_sheet_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/offline_note.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_details_sheet.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/deck_item_drawer.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/deck_item_sheet.dart';
import 'package:fastybird_smart_panel/modules/deck/services/bottom_nav_mode_notifier.dart';
import 'package:fastybird_smart_panel/modules/deck/types/deck_page_activated_event.dart';
import 'package:fastybird_smart_panel/modules/deck/utils/lighting.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_detail_page.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/media_input_source_label.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/media_activity/media_activity.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_remote_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/media_activity_service.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/media_view_builder.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/spaces_service.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';

/// The volume is sent once the finger rests this long.
const Duration _volumeDebounce = Duration(milliseconds: 150);

/// How long the value asked of a property shows before the device's.
const Duration _playbackSettle = Duration(seconds: 3);

/// Media domain page for a room.
class MediaDomainViewPage extends StatefulWidget {
  final DomainViewItem viewItem;

  const MediaDomainViewPage({super.key, required this.viewItem});

  @override
  State<MediaDomainViewPage> createState() => _MediaDomainViewPageState();
}

class _MediaDomainViewPageState extends State<MediaDomainViewPage> {
  MediaActivityService? _mediaService;
  SpacesService? _spacesService;
  SocketService? _socketService;
  DevicesService? _devicesService;
  StreamSubscription<DeckPageActivatedEvent>? _pageActivatedSubscription;

  /// A fetch the user waits for is running.
  bool _loading = false;

  /// An activity is being started or turned off.
  bool _sending = false;
  bool _connected = true;

  /// What the page shows of the devices' values; see [_syncDeviceState].
  String? _volumePropertyId;
  int _volume = 0;
  bool _muted = false;
  String? _playbackState;
  double? _position;

  Timer? _volumeTimer;
  VoidCallback? _sendVolume;

  /// The property [_sendVolume] sends to.
  String? _sendVolumeTo;
  bool _draggingVolume = false;

  /// What was asked of a device, by property: until the device has had the
  /// time to take it, its last value is older, so the page shows this.
  final Map<String, _Asked> _asked = {};

  String get _roomId => widget.viewItem.roomId;

  ActiveControlTargets get _targets =>
      _mediaService?.resolveControlTargets(_roomId) ??
      const ActiveControlTargets();

  // ---------------------------------------------------------------------------
  // LIFECYCLE
  // ---------------------------------------------------------------------------

  @override
  void initState() {
    super.initState();

    _mediaService = _tryLocate<MediaActivityService>()
      ?..addListener(_onDataChanged);
    _devicesService = _tryLocate<DevicesService>()
      ?..addListener(_onDataChanged);
    _spacesService = _tryLocate<SpacesService>();
    _socketService = _tryLocate<SocketService>()
      ?..addConnectionListener(_onConnectionChanged);
    // Without the service the page must not block for good.
    _connected = _socketService?.isConnected ?? true;
    _pageActivatedSubscription = _tryLocate<EventBus>()
        ?.on<DeckPageActivatedEvent>()
        .listen(_onPageActivated);

    _syncDeviceState();

    final service = _mediaService;
    if (service == null) return;
    final loaded = service.isLoaded(_roomId);
    if (!loaded || service.getEndpoints(_roomId).isEmpty) {
      _loading = !loaded;
      // The service may notify at once, while this page is being built.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) unawaited(_fetch());
      });
    }
  }

  @override
  void dispose() {
    _pageActivatedSubscription?.cancel();
    // The volume the finger just left still counts.
    _flushVolume();
    _forgetAsked();
    _mediaService?.removeListener(_onDataChanged);
    _devicesService?.removeListener(_onDataChanged);
    _socketService?.removeConnectionListener(_onConnectionChanged);
    super.dispose();
  }

  T? _tryLocate<T extends Object>() =>
      locator.isRegistered<T>() ? locator<T>() : null;

  // ---------------------------------------------------------------------------
  // DATA
  // ---------------------------------------------------------------------------

  /// Fetches the room's media data into the repository, which notifies this
  /// page.
  Future<void> _fetch() async {
    try {
      await _mediaService?.fetchAllForSpace(_roomId);
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[MediaDomainViewPage] Failed to fetch media data: $e');
      }
    }
    if (!mounted) return;
    _syncDeviceState();
    setState(() => _loading = false);
  }

  void _reload() {
    setState(() => _loading = true);
    unawaited(_fetch());
  }

  /// The services may notify while the tree builds.
  void _onDataChanged() {
    if (!mounted) return;
    WidgetsBinding.instance
      ..addPostFrameCallback((_) {
        if (!mounted) return;
        setState(_syncDeviceState);
      })
      ..ensureVisualUpdate();
  }

  void _onConnectionChanged(bool isConnected) {
    if (!mounted) return;
    if (!isConnected) _dropVolume();
    setState(() {
      _connected = isConnected;
      _syncDeviceState();
    });
  }

  /// The page has no mode for the bottom bar.
  void _onPageActivated(DeckPageActivatedEvent event) {
    if (!mounted || event.itemId != widget.viewItem.id) return;
    _tryLocate<BottomNavModeNotifier>()?.clear();
  }

  /// Takes over the devices' values, except those the user is changing.
  void _syncDeviceState() {
    final targets = _targets;

    final volumeLinks = targets.volumeTarget?.links;
    if (volumeLinks?.volumePropertyId != _volumePropertyId) {
      // Another device's volume: nothing of the last one's applies.
      _volumePropertyId = volumeLinks?.volumePropertyId;
      _draggingVolume = false;
      _volume = 0;
      _muted = false;
    }
    if (volumeLinks != null) {
      final volumeId = volumeLinks.volumePropertyId;
      final muteId = volumeLinks.mutePropertyId;
      if (!_draggingVolume) {
        _volume =
            _askedOf<int>(volumeId) ?? _number(volumeId)?.round() ?? _volume;
      }
      _muted = _askedOf<bool>(muteId) ?? _boolean(muteId) ?? _muted;
    }

    final playbackLinks = targets.playbackTarget?.links;
    _playbackState =
        _askedOf<String>(_playbackStateKey(playbackLinks)) ??
        _string(playbackLinks?.playbackStatePropertyId);
    final positionId = playbackLinks?.positionPropertyId;
    _position = _askedOf<double>(positionId) ?? _number(positionId)?.toDouble();
  }

  /// Shows [value] for [propertyId] instead of the device's value for
  /// [duration].
  void _ask(
    String? propertyId,
    Object? value, [
    Duration duration = _playbackSettle,
  ]) {
    if (propertyId == null) return;
    _asked.remove(propertyId)?.timer.cancel();
    _asked[propertyId] = _Asked(
      value,
      Timer(duration, () {
        _asked.remove(propertyId);
        _settle();
      }),
    );
  }

  /// What was asked of [propertyId] that it has not had the time to take.
  T? _askedOf<T>(String? propertyId) {
    final value = _asked[propertyId]?.value;

    return value is T ? value : null;
  }

  void _forgetAsked() {
    for (final asked in _asked.values) {
      asked.timer.cancel();
    }
    _asked.clear();
  }

  /// The property the expected playback state is kept for: the command's
  /// when the device does not report its state.
  String? _playbackStateKey(MediaLinksModel? links) =>
      links?.playbackStatePropertyId ?? links?.playbackCommandId;

  ValueType? _value(String? propertyId) => propertyId == null
      ? null
      : _devicesService?.getChannelProperty(propertyId)?.value;

  String? _string(String? propertyId) {
    final value = _value(propertyId);

    return value is StringValueType ? value.value : null;
  }

  num? _number(String? propertyId) {
    final value = _value(propertyId);

    return value is NumberValueType ? value.value : null;
  }

  bool? _boolean(String? propertyId) {
    final value = _value(propertyId);

    return value is BooleanValueType ? value.value : null;
  }

  /// The values an enum property takes; null when it does not say.
  Set<String>? _options(String? propertyId) {
    if (propertyId == null) return null;
    final format = _devicesService?.getChannelProperty(propertyId)?.format;

    return format is StringListFormatType ? format.value.toSet() : null;
  }

  // ---------------------------------------------------------------------------
  // ACTIVITIES
  // ---------------------------------------------------------------------------

  /// Starts [activity], or turns everything off for
  /// [MediaActivityKey.off].
  Future<void> _start(MediaActivityKey activity) async {
    final service = _mediaService;
    // A picker may still be open when the connection drops.
    if (service == null || _sending || !_connected) return;

    final state = service.getActiveState(_roomId);
    final isRunning =
        state != null &&
        (state.isActive || state.isActivating) &&
        state.activityKey == activity;
    if (isRunning) return;

    // A volume the finger just left still counts, wherever it plays next.
    _flushVolume();
    setState(() {
      _sending = true;
      // The next activity may play on other devices.
      _draggingVolume = false;
      _volume = 0;
      _muted = false;
      _playbackState = null;
      _position = null;
    });

    try {
      if (activity == MediaActivityKey.off) {
        await service.deactivateActivity(_roomId);
      } else {
        await service.activateActivity(
          _roomId,
          activity,
          localizations: AppLocalizations.of(context)!,
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _sending = false;
          _syncDeviceState();
        });
      }
    }
  }

  /// Without an activity, turning everything off is what failed.
  void _retry() => unawaited(
    _start(
      _mediaService?.getActiveState(_roomId)?.activityKey ??
          MediaActivityKey.off,
    ),
  );

  // ---------------------------------------------------------------------------
  // PLAYBACK
  // ---------------------------------------------------------------------------

  /// Whether the panel has a live connection at this moment.
  bool get _isConnectedNow => _socketService?.isConnected ?? true;

  /// Sends [value]; nothing without a connection, which the page may not
  /// show yet.
  void _setProperty(String? propertyId, Object value) {
    if (propertyId == null || !_isConnectedNow) return;
    unawaited(_devicesService?.setPropertyValue(propertyId, value));
  }

  void _setVolume(int volume) {
    if (!_isConnectedNow) return;
    final propertyId = _targets.volumeTarget?.links.volumePropertyId;
    // One still waiting for another device goes out to it now.
    if (propertyId != _sendVolumeTo) _flushVolume();
    setState(() => _volume = volume);
    // Until it is sent, and then has had the time to arrive.
    _ask(propertyId, volume, _volumeDebounce + _playbackSettle);

    _volumeTimer?.cancel();
    _sendVolumeTo = propertyId;
    _sendVolume = () => _setProperty(propertyId, volume);
    _volumeTimer = Timer(_volumeDebounce, () => _sendVolume?.call());
  }

  /// Sends a volume still waiting for the finger to rest.
  void _flushVolume() {
    if (_volumeTimer?.isActive ?? false) _sendVolume?.call();
    _volumeTimer?.cancel();
  }

  /// A volume still to be sent is not, and the page shows the device's.
  void _dropVolume() {
    if (_volumeTimer?.isActive ?? false) {
      _asked.remove(_sendVolumeTo)?.timer.cancel();
    }
    _volumeTimer?.cancel();
    _sendVolume = null;
  }

  /// What was sent has had time to reach the device: the page shows the
  /// device's values again, also when it did not take it.
  void _settle() {
    if (mounted) setState(_syncDeviceState);
  }

  void _toggleMute() {
    if (!_isConnectedNow) return;
    final propertyId = _targets.volumeTarget?.links.mutePropertyId;
    setState(() => _muted = !_muted);
    _ask(propertyId, _muted);
    _setProperty(propertyId, _muted);
  }

  void _sendTransport(MediaTransport button) {
    if (!_isConnectedNow) return;
    final command = switch (button) {
      MediaTransport.previous => 'previous',
      MediaTransport.play => 'play',
      MediaTransport.pause => 'pause',
      MediaTransport.stop => 'stop',
      MediaTransport.next => 'next',
    };

    final links = _targets.playbackTarget?.links;
    setState(() {
      _playbackState = switch (button) {
        MediaTransport.play => 'playing',
        MediaTransport.pause => 'paused',
        MediaTransport.stop => 'stopped',
        MediaTransport.previous || MediaTransport.next => _playbackState,
      };
    });
    _ask(_playbackStateKey(links), _playbackState);
    _setProperty(links?.playbackCommandId, command);
  }

  void _seek(double seconds) {
    if (!_isConnectedNow) return;
    final propertyId = _targets.playbackTarget?.links.positionPropertyId;
    setState(() => _position = seconds);
    _ask(propertyId, seconds);
    _setProperty(propertyId, seconds.toInt());
  }

  /// Moves by [seconds] from the position last asked for: steps that come
  /// faster than the page shows them add up.
  void _seekBy(double seconds) {
    final duration =
        _number(
          _targets.playbackTarget?.links.durationPropertyId,
        )?.toDouble() ??
        0;
    _seek(((_position ?? 0) + seconds).clamp(0.0, duration).toDouble());
  }

  // ---------------------------------------------------------------------------
  // REMOTE, DEVICES AND DETAILS
  // ---------------------------------------------------------------------------

  /// The remote keys [target] takes; none when it does not list them.
  Set<TelevisionRemoteKeyValue> _remoteKeys(MediaEndpointModel? target) {
    final supported = _options(target?.links.remotePropertyId) ?? const {};

    return {
      for (final key in TelevisionRemoteKeyValue.values)
        if (supported.contains(key.value)) key,
    };
  }

  void _openRemote() {
    final target = _targets.remoteTarget;
    final propertyId = target?.links.remotePropertyId;
    final devicesService = _devicesService;
    if (target == null || propertyId == null || devicesService == null) return;

    // Whether the activity still has the remote's device; checked again when
    // a key is pressed, with the connection, as the remote rebuilds only a
    // frame after either changes.
    bool isTarget(MediaEndpointModel? now) =>
        now?.deviceId == target.deviceId &&
        now?.links.remotePropertyId == propertyId;

    void sendKey(TelevisionRemoteKeyValue key) {
      final now = _targets.remoteTarget;
      if (_isConnectedNow && isTarget(now) && _remoteKeys(now).contains(key)) {
        _setProperty(propertyId, key.value);
      }
    }

    void togglePower() {
      if (_isConnectedNow && isTarget(_targets.remoteTarget)) {
        unawaited(devicesService.toggleDeviceOnState(target.deviceId));
      }
    }

    Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) => _LiveBuilder(
          listenable: Listenable.merge([devicesService, ?_mediaService]),
          builder: (routeContext, isConnected) {
            // Another client changed the activity: the remote is for a
            // device it no longer controls. The keys follow the format the
            // device lists now; with none left, there is no remote.
            final now = _targets.remoteTarget;
            final keys = _remoteKeys(now);
            final isGone = !isTarget(now) || keys.isEmpty;
            if (isGone) _close(routeContext);
            final canSend = isConnected && !isGone;
            final hasPower =
                (devicesService.getDevice(target.deviceId)?.isOnline ??
                    false) &&
                devicesService.deviceSupportsPowerOn(target.deviceId);

            return MediaRemoteView(
              deviceName: _deviceName(target.deviceId) ?? target.name,
              keys: keys,
              onKey: canSend ? sendKey : null,
              isOn: devicesService.getDevice(target.deviceId)?.isOn ?? false,
              hasPower: hasPower,
              onPower: hasPower && canSend ? togglePower : null,
            );
          },
        ),
      ),
    );
  }

  /// Closes the route [routeContext] is in, over the page.
  void _close(BuildContext routeContext) {
    final route = ModalRoute.of(routeContext);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (route != null && route.isActive) route.navigator?.removeRoute(route);
    });
  }

  /// The device's name without the room's; null for an unknown one.
  String? _deviceName(String deviceId) {
    final name = _devicesService?.getDevice(deviceId)?.name;

    return name == null
        ? null
        : stripRoomNameFromDevice(
            name,
            _spacesService?.getSpace(_roomId)?.name,
          );
  }

  bool _isOnline(String deviceId) =>
      _devicesService?.getDevice(deviceId)?.isOnline ?? false;

  /// Every media device of the room, with its switch.
  void _showDevices() {
    final localizations = AppLocalizations.of(context)!;
    List<MediaDeviceGroup> groups() =>
        _mediaService?.getDeviceGroups(
          _roomId,
          deviceNameResolver: _deviceName,
        ) ??
        const [];

    _showDeviceList(
      title: localizations.media_room_devices,
      subtitle: () {
        final all = groups();
        final offline = all.where((g) => !_isOnline(g.deviceId)).length;

        return [
          localizations.media_room_devices_count(all.length),
          if (offline > 0) localizations.media_offline_count(offline),
        ].join(' · ');
      },
      count: () => groups().length,
      row: (index) {
        final current = groups();

        return index < current.length
            ? _DeviceRowData(
                deviceId: current[index].deviceId,
                name: current[index].deviceName,
              )
            : null;
      },
    );
  }

  /// The devices of the running activity and what each does.
  void _showPlaying() {
    final localizations = AppLocalizations.of(context)!;
    final service = _mediaService;
    if (service == null) return;
    final activity = service.getActiveState(_roomId)?.activityKey;
    List<MediaCompositionEntry> entries() =>
        service.getActiveCompositionEntries(_roomId);

    _showDeviceList(
      title: mediaActivityLabel(localizations, activity),
      subtitle: () => localizations.media_playing_on,
      count: () => entries().length,
      row: (index) {
        final current = entries();
        if (index >= current.length) return null;
        final entry = current[index];

        return _DeviceRowData(
          deviceId: entry.deviceId,
          name: _deviceName(entry.deviceId) ?? entry.endpointName,
          role: switch (entry.role) {
            MediaCompositionRole.display => localizations.media_role_display,
            MediaCompositionRole.audio => localizations.media_role_audio,
            MediaCompositionRole.source => localizations.media_role_source,
          },
        );
      },
      // Another client changed the activity: the list is of another one.
      isGone: () => service.getActiveState(_roomId)?.activityKey != activity,
    );
  }

  /// A bottom sheet in portrait, a drawer in landscape; its rows follow the
  /// devices and the room's media while it is open. It closes once [isGone].
  void _showDeviceList({
    required String title,
    required String Function() subtitle,
    required int Function() count,
    required _DeviceRowData? Function(int index) row,
    bool Function()? isGone,
  }) {
    final devicesService = _devicesService;
    if (devicesService == null || count() == 0) return;
    final rebuildWhen = Listenable.merge([devicesService, ?_mediaService]);

    Widget build(BuildContext sheetContext, int index) {
      final data = row(index);

      return data == null
          ? const SizedBox.shrink()
          : _deviceRow(sheetContext, devicesService, data);
    }

    // The header follows the devices too.
    final header = ListenableBuilder(
      listenable: rebuildWhen,
      builder: (headerContext, _) {
        if (isGone?.call() ?? false) _close(headerContext);

        return SheetHeader(
          title: title,
          subtitle: subtitle(),
          showCloseButton: false,
        );
      },
    );

    if (locator<ScreenService>().isLandscape) {
      DeckItemDrawer.showItemDrawerWithUpdates(
        context,
        title: title,
        titleWidget: header,
        rebuildWhen: rebuildWhen,
        getItemCount: count,
        itemBuilder: build,
      );
    } else {
      DeckItemSheet.showItemSheetWithUpdates(
        context,
        title: title,
        titleWidget: header,
        rebuildWhen: rebuildWhen,
        getItemCount: count,
        itemBuilder: build,
      );
    }
  }

  Widget _deviceRow(
    BuildContext sheetContext,
    DevicesService devicesService,
    _DeviceRowData data,
  ) {
    final localizations = AppLocalizations.of(sheetContext)!;
    final device = devicesService.getDevice(data.deviceId);
    final isOnline = device?.isOnline ?? false;
    final isOn = device?.isOn ?? false;
    final hasSwitch =
        isOnline &&
        data.role == null &&
        devicesService.deviceSupportsPowerOn(data.deviceId);
    final lastSeen = device?.lastStateChange;

    return AppListRow(
      key: ValueKey('media-device-${data.deviceId}-${data.role}'),
      icon: !isOnline || device == null
          ? MdiIcons.alertOutline
          : buildDeviceIcon(device.category, device.icon),
      warning: !isOnline,
      title: data.name,
      subtitle: [
        ?data.role,
        if (!isOnline)
          offlineLine(
            localizations,
            lastSeen == null
                ? null
                : DatetimeUtils.formatTimeAgo(lastSeen, localizations),
          )
        else if (data.role == null && device?.isOn != null)
          isOn ? localizations.on_state_on : localizations.on_state_off,
      ].join(' · '),
      trailing: hasSwitch
          ? _LiveBuilder(
              builder: (_, isConnected) => AppSwitch(
                value: isOn,
                color: ThemeColors.media,
                semanticLabel: data.name,
                onChanged: isConnected
                    ? (_) {
                        // The switch rebuilds a frame after the connection
                        // is lost.
                        if (!_isConnectedNow) return;
                        unawaited(
                          devicesService.toggleDeviceOnState(data.deviceId),
                        );
                      }
                    : null,
              ),
            )
          : Icon(MdiIcons.chevronRight),
      onTap: () {
        Navigator.pop(sheetContext);
        Navigator.push(
          context,
          MaterialPageRoute<void>(
            builder: (_) => DeviceDetailPage(data.deviceId),
          ),
        );
      },
    );
  }

  void _showDetails() {
    final state = _mediaService?.getActiveState(_roomId);
    if (state == null) return;
    final localizations = AppLocalizations.of(context)!;
    final data = _buildData(localizations);

    unawaited(
      showOutcomeDetailsSheet(
        context,
        title: state.isFailed
            ? mediaStepsTitle(localizations, data)
            : mediaActivityLabel(localizations, state.activityKey),
        subtitle: mediaProblemText(localizations, data),
        rows: mediaOutcomeRows(_labels(localizations), state),
        // A running activity has nothing to start again.
        actionLabel: state.isFailed ? localizations.media_activity_retry : null,
        onAction: state.isFailed
            ? () {
                // The activity may have changed under the open details.
                final now = _mediaService?.getActiveState(_roomId);
                if (now == null || !now.isFailed) return;
                if (now.activityKey == state.activityKey) _retry();
              }
            : null,
      ),
    );
  }

  // ---------------------------------------------------------------------------
  // BUILD
  // ---------------------------------------------------------------------------

  MediaLabels _labels(AppLocalizations localizations) => MediaLabels(
    l: localizations,
    nameOf: _deviceName,
    inputOf: (input) => mediaInputSourceLabel(context, input),
    roomName: _spacesService?.getSpace(_roomId)?.name,
  );

  /// Why the page cannot show the room's activity; null when it can.
  MediaViewStatus? get _blockingStatus {
    final service = _mediaService;
    if (_loading) return MediaViewStatus.loading;
    if (service == null) return MediaViewStatus.failed;
    if (!service.isLoaded(_roomId)) {
      return service.isLoading
          ? MediaViewStatus.loading
          : MediaViewStatus.failed;
    }
    if (service.getEndpoints(_roomId).isEmpty) return MediaViewStatus.noDevices;
    if (service.getBindings(_roomId).isEmpty) {
      return MediaViewStatus.notConfigured;
    }

    return _connected ? null : MediaViewStatus.blocked;
  }

  MediaViewData _buildData(AppLocalizations localizations) {
    final service = _mediaService;
    final targets = _targets;
    final links = targets.playbackTarget?.links;
    final positionId = links?.positionPropertyId;

    return buildMediaViewData(
      labels: _labels(localizations),
      state: service?.getActiveState(_roomId),
      status: _blockingStatus,
      activities: service?.getAvailableActivities(_roomId) ?? const [],
      targets: targets,
      composition: service?.getActiveCompositionEntries(_roomId) ?? const [],
      playback: MediaPlaybackSnapshot(
        volume: _volume,
        muted: _muted,
        state: _playbackState,
        track: _string(links?.trackMetadataPropertyId),
        artist: _string(links?.artistPropertyId),
        album: _string(links?.albumPropertyId),
        position: _position,
        duration: _number(links?.durationPropertyId)?.toDouble(),
        canSeek:
            positionId != null &&
            (_devicesService?.getChannelProperty(positionId)?.isWritable ??
                false),
        commands:
            _options(links?.playbackCommandId) ??
            MediaPlaybackSnapshot.defaultCommands,
      ),
      isOnline: _isOnline,
      hasRemote: _remoteKeys(targets.remoteTarget).isNotEmpty,
      input: _string(targets.inputTarget?.links.inputPropertyId),
    );
  }

  @override
  Widget build(BuildContext context) {
    final data = _buildData(AppLocalizations.of(context)!);
    // A slider that goes away mid-drag never says the drag ended.
    if (data.volume == null) _draggingVolume = false;

    return MediaView(
      data: data,
      onReload: _reload,
      onActivity: _sending ? null : (activity) => unawaited(_start(activity)),
      onTurnOff: _sending
          ? null
          : () => unawaited(_start(MediaActivityKey.off)),
      onRemote: _openRemote,
      onShowDevices: _showDevices,
      onShowPlaying: _showPlaying,
      onTransport: _sendTransport,
      onSeek: _seek,
      onSeekBy: _seekBy,
      onVolume: _setVolume,
      onVolumeStart: () => _draggingVolume = true,
      onVolumeEnd: () => setState(() {
        _draggingVolume = false;
        _syncDeviceState();
      }),
      onMute: _toggleMute,
      onDetails: _showDetails,
      onRetry: _sending ? null : _retry,
    );
  }
}

/// Builds with whether the panel has a live connection, for what opens over
/// the page: that stays open when the connection drops. Also rebuilds with
/// [listenable].
class _LiveBuilder extends StatefulWidget {
  const _LiveBuilder({required this.builder, this.listenable});

  final Widget Function(BuildContext context, bool isConnected) builder;
  final Listenable? listenable;

  @override
  State<_LiveBuilder> createState() => _LiveBuilderState();
}

class _LiveBuilderState extends State<_LiveBuilder> {
  SocketService? _socket;

  @override
  void initState() {
    super.initState();
    if (locator.isRegistered<SocketService>()) {
      _socket = locator<SocketService>()..addConnectionListener(_onChanged);
    }
    widget.listenable?.addListener(_rebuild);
  }

  @override
  void dispose() {
    _socket?.removeConnectionListener(_onChanged);
    widget.listenable?.removeListener(_rebuild);
    super.dispose();
  }

  void _onChanged(bool isConnected) => _rebuild();

  /// The services may notify while the tree builds.
  void _rebuild() {
    WidgetsBinding.instance
      ..addPostFrameCallback((_) {
        if (mounted) setState(() {});
      })
      ..ensureVisualUpdate();
  }

  @override
  Widget build(BuildContext context) =>
      widget.builder(context, _socket?.isConnected ?? true);
}

/// One row of a device list.
@immutable
class _DeviceRowData {
  const _DeviceRowData({required this.deviceId, required this.name, this.role});

  final String deviceId;
  final String name;

  /// What the device does in the running activity.
  final String? role;
}

/// A value asked of a property, shown until [timer] ends.
class _Asked {
  final Object? value;
  final Timer timer;

  const _Asked(this.value, this.timer);
}
