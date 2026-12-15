// The media family's device detail (design canvas "9 · Device details", the
// TV board; docs/display-ui-design-spec.md §6): TV, projector, speaker, AV
// receiver, set-top box, game console, streaming service and the generic
// media device share it.
//
// - Header: the device's icon and name, "On · HDMI 1", the Remote (not on
//   the square), the list on the square and the power button.
// - Hero: the volume (or the brightness, or the playback state), the track,
//   the Volume / Brightness selector when the device has both, the progress
//   on wider screens, the slider and Previous, Play or Pause, Next and Mute.
// - List: the sources; on the square it sits in a sheet, with the Remote.
//
// The detail pages keep the commands and their feedback; this view draws
// what they pass and calls them back.

import 'dart:async';

import 'package:flutter/foundation.dart' show listEquals;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_channels_section.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_detail_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_landscape_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_power_button.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/media_input_source_label.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/mixins.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/domain_view.dart'
    show HeroButtonData, HeroButtonRow;
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_remote_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_view.dart'
    show MediaNowPlaying, MediaProgressRow, MediaViewMetrics;
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';

/// The feedback state of a property the detail sets: Setting while a change
/// is pending or settling, Not confirmed once the settling window passed
/// without the device confirming it.
ControlState mediaControlState(
  DeviceControlStateService? service,
  String deviceId,
  String channelId,
  String? propertyId,
) {
  if (service == null || propertyId == null) return ControlState.idle;

  final state = service.getState(deviceId, channelId, propertyId);
  if (state == null) return ControlState.idle;
  if (state.isMixed) return ControlState.unconfirmed;
  if (state.isPending || state.isSettling) return ControlState.pending;

  return ControlState.idle;
}

/// The playback [device] reports, with [status] in place of the reported
/// one while a command is on its way; null without a playback channel. A
/// command only acts, so one the device does not take is left out.
MediaDetailPlayback? mediaDetailPlayback(
  DeviceMediaPlaybackMixin device, {
  MediaPlaybackStatusValue? status,
}) {
  if (!device.hasMediaPlayback) return null;

  return MediaDetailPlayback(
    track: device.isMediaPlaybackTrack,
    artist: device.mediaPlaybackArtist,
    album: device.mediaPlaybackAlbum,
    status: status ?? device.mediaPlaybackStatus,
    commands: device.mediaPlaybackChannel?.commandProp?.isWritable ?? false
        ? device.mediaPlaybackAvailableCommands
        : const [],
    position: device.hasMediaPlaybackPosition
        ? device.mediaPlaybackPosition
        : null,
    duration: device.hasMediaPlaybackDuration
        ? device.mediaPlaybackDuration
        : null,
    canSeek: device.mediaPlaybackChannel?.positionProp?.isWritable ?? false,
  );
}

/// The source [device] plays, as it is shown: its own label, else the
/// source's name.
String? mediaDetailSource(BuildContext context, DeviceMediaInputMixin device) {
  if (device.hasMediaInputSourceLabel) return device.mediaInputSourceLabel;

  final source = device.mediaInputSource;
  if (source == null) return null;

  return device.mediaInputAvailableSources.isNotEmpty
      ? mediaInputSourceLabel(context, source)
      : source;
}

/// Whether [device] takes a source switch: its source property is writable.
bool mediaDetailCanSetSource(DeviceMediaInputMixin device) =>
    device.mediaInputChannel?.sourceProp.isWritable ?? false;

/// The volume of [device], with [volume] and [muted] as the detail shows
/// them (the value asked while it is on its way); null when the device has
/// neither a volume nor a mute. A speaker may mute without a volume.
MediaDetailVolume? mediaDetailVolume(
  DeviceSpeakerMixin device, {
  required String deviceId,
  required DeviceControlStateService? service,
  required int volume,
  required bool muted,
}) {
  final channel = device.speakerChannel;
  if (channel == null) return null;

  final volumeProp = channel.volumeProp;
  final ChannelPropertyView? muteProp = channel.hasMute
      ? channel.muteProp
      : channel.hasActive
      ? channel.activeProp
      : null;
  final muteId = muteProp?.id;
  if (volumeProp == null && muteId == null) return null;

  return MediaDetailVolume(
    value: volume,
    min: device.speakerMinVolume,
    max: device.speakerMaxVolume,
    hasLevel: volumeProp != null,
    writable: volumeProp?.isWritable ?? false,
    state: mediaControlState(service, deviceId, channel.id, volumeProp?.id),
    muted: muted,
    canMute: muteId != null,
    canSetMute: muteProp?.isWritable ?? false,
    muteState: mediaControlState(service, deviceId, channel.id, muteId),
  );
}

/// The worse of two feedback states: Not confirmed, then Setting.
ControlState _worse(ControlState a, ControlState b) {
  if (a == ControlState.unconfirmed || b == ControlState.unconfirmed) {
    return ControlState.unconfirmed;
  }
  if (a == ControlState.pending || b == ControlState.pending) {
    return ControlState.pending;
  }

  return a;
}

/// A level the detail shows and sets: the volume or the brightness.
@immutable
class MediaDetailLevel {
  const MediaDetailLevel({
    required this.value,
    this.min = 0,
    this.max = 100,
    this.state = ControlState.idle,
    this.writable = true,
  });

  final int value;
  final int min;
  final int max;
  final ControlState state;

  /// Whether the device takes a new value; a read-only level is shown but
  /// its slider does not move.
  final bool writable;

  /// The value's place between [min] and [max], from 0 to 1.
  double get share =>
      max > min ? ((value - min) / (max - min)).clamp(0.0, 1.0) : 0.0;

  /// The value at [share] of the range.
  int valueAt(double share) => (min + share * (max - min)).round();
}

/// The volume, with its mute.
@immutable
class MediaDetailVolume extends MediaDetailLevel {
  const MediaDetailVolume({
    required super.value,
    super.min,
    super.max,
    super.state,
    super.writable,
    this.hasLevel = true,
    this.muted = false,
    this.canMute = false,
    this.canSetMute = true,
    this.muteState = ControlState.idle,
  });

  /// Whether the device has a volume level; without one it only mutes.
  final bool hasLevel;
  final bool muted;

  /// Whether the device has a mute; [canSetMute] whether it takes one.
  final bool canMute;
  final bool canSetMute;
  final ControlState muteState;
}

/// What plays and the commands the device takes.
@immutable
class MediaDetailPlayback {
  const MediaDetailPlayback({
    this.track,
    this.artist,
    this.album,
    this.status,
    this.commands = const [],
    this.position,
    this.duration,
    this.canSeek = false,
  });

  final String? track;
  final String? artist;
  final String? album;
  final MediaPlaybackStatusValue? status;
  final List<MediaPlaybackCommandValue> commands;

  /// In seconds.
  final int? position;
  final int? duration;
  final bool canSeek;

  bool get hasProgress => duration != null && duration! > 0;

  /// What plays, as far as the device says: the track, the artist and the
  /// album it has, in that order.
  List<String> get nowPlaying => [
    track,
    artist,
    album,
  ].whereType<String>().where((part) => part.isNotEmpty).toList();

  /// The hero's line for what plays: the first two of [nowPlaying].
  String? get nowPlayingLine =>
      nowPlaying.isEmpty ? null : outcomeLine(nowPlaying.take(2));
}

/// The two levels the hero switches between.
enum MediaDetailProperty { volume, brightness }

/// Everything the detail draws.
@immutable
class MediaDetailData {
  const MediaDetailData({
    required this.name,
    required this.isOnline,
    this.lastSeenText,
    this.hasPower = false,
    this.canSetPower = true,
    this.isOn = true,
    this.source,
    this.sources = const [],
    this.currentSource,
    this.canSetSource = true,
    this.volume,
    this.brightness,
    this.playback,
    this.remoteKeys = const {},
  });

  final String name;
  final bool isOnline;
  final String? lastSeenText;

  /// The device says whether it is on; [canSetPower] whether it can be
  /// turned on and off here.
  final bool hasPower;
  final bool canSetPower;

  /// Always true for a device without power.
  final bool isOn;

  /// The source playing, as it is shown.
  final String? source;

  /// The sources the device can switch to, and the one it is on.
  final List<String> sources;
  final String? currentSource;

  /// The device takes a source switch; else the sources are only shown.
  final bool canSetSource;

  final MediaDetailVolume? volume;
  final MediaDetailLevel? brightness;
  final MediaDetailPlayback? playback;

  /// The remote keys the device takes; none when it has no remote.
  final Set<TelevisionRemoteKeyValue> remoteKeys;

  /// Whether the controls can be used.
  bool get isActive => isOnline && isOn;

  /// Whether the power can be used.
  bool get isPowerActive => isOnline && canSetPower;
}

/// The media family's device detail.
class MediaDetailView extends StatefulWidget {
  const MediaDetailView({
    super.key,
    required this.data,
    required this.icon,
    required this.sourceLabel,
    this.config,
    this.onBack,
    this.onPower,
    this.onVolume,
    this.onMute,
    this.onBrightness,
    this.onCommand,
    this.onSeek,
    this.onSource,
    this.onRemoteKey,
  });

  final MediaDetailData data;

  /// The device's icon, for the header and the empty state.
  final IconData icon;

  /// A source as it is shown.
  final String Function(String source) sourceLabel;

  final DeviceDetailConfig? config;
  final VoidCallback? onBack;

  final VoidCallback? onPower;
  final ValueChanged<int>? onVolume;
  final VoidCallback? onMute;
  final ValueChanged<int>? onBrightness;
  final ValueChanged<MediaPlaybackCommandValue>? onCommand;

  /// The new position, in seconds.
  final ValueChanged<int>? onSeek;
  final ValueChanged<String>? onSource;
  final ValueChanged<TelevisionRemoteKeyValue>? onRemoteKey;

  @override
  State<MediaDetailView> createState() => _MediaDetailViewState();
}

class _MediaDetailViewState extends State<MediaDetailView> {
  final ScreenService _screenService = locator<ScreenService>();

  /// Bumped on every new [MediaDetailData], so the open sheet and remote
  /// follow the device.
  final ValueNotifier<int> _version = ValueNotifier(0);

  MediaDetailProperty _property = MediaDetailProperty.volume;

  /// The sheets and the remote opened over the page. They act for this
  /// detail, so they close with it, such as when the device is removed.
  final Set<Route<dynamic>> _routes = {};

  MediaDetailData get _data => widget.data;

  bool get _showsHeader => widget.config?.showHeader ?? true;

  /// The Remote is a header button (design canvas). Without the header, and
  /// on the square and a Compact portrait screen, which have no room for it
  /// there, it sits in the list.
  bool _remoteInList(ScreenSizeClass sizeClass) =>
      !_showsHeader ||
      !DeviceDetailLayout.showsSections() ||
      (sizeClass == ScreenSizeClass.compact && !_screenService.isLandscape);

  /// The position last asked for, in seconds, until the device reports it or
  /// had the time to: it shows, and the next step starts from it.
  int? _askedPosition;
  Timer? _askedPositionTimer;

  /// Whether a bump of [_version] waits for the end of the frame.
  bool _bumpScheduled = false;

  @override
  void didUpdateWidget(covariant MediaDetailView oldWidget) {
    super.didUpdateWidget(oldWidget);
    _checkAskedPosition(oldWidget.data.playback);
    if (oldWidget.data == widget.data || _bumpScheduled) return;

    // The sheets and the remote are other routes: rebuilding them while this
    // page builds is not allowed, so they hear of it after the frame.
    _bumpScheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _bumpScheduled = false;
      if (mounted) _version.value++;
    });
  }

  @override
  void dispose() {
    _askedPositionTimer?.cancel();
    final routes = [..._routes];
    WidgetsBinding.instance.addPostFrameCallback((_) {
      for (final route in routes) {
        if (route.isActive) route.navigator?.removeRoute(route);
      }
    });
    _version.dispose();
    super.dispose();
  }

  /// Keeps the route [routeContext] is in, to close it with the detail.
  void _track(BuildContext routeContext) {
    final route = ModalRoute.of(routeContext);
    if (route != null) _routes.add(route);
  }

  /// The level the hero shows: the volume unless the brightness is chosen or
  /// the device has no volume.
  MediaDetailProperty? get _shown {
    final hasVolume = _data.volume?.hasLevel ?? false;
    final hasBrightness = _data.brightness != null;
    if (hasVolume && hasBrightness) return _property;
    if (hasVolume) return MediaDetailProperty.volume;
    if (hasBrightness) return MediaDetailProperty.brightness;

    return null;
  }

  MediaDetailLevel? get _shownLevel => switch (_shown) {
    MediaDetailProperty.volume => _data.volume,
    MediaDetailProperty.brightness => _data.brightness,
    null => null,
  };

  /// The feedback state of what the hero shows.
  ControlState get _shownState {
    final levelState = _shownLevel?.state ?? ControlState.idle;
    final volume = _data.volume;

    return _showsMute && volume != null
        ? _worse(levelState, volume.muteState)
        : levelState;
  }

  /// Whether the hero shows the mute: with the volume, or on a device that
  /// mutes without a volume level, beside the brightness too.
  bool get _showsMute =>
      (_data.volume?.canMute ?? false) &&
      (_shown != MediaDetailProperty.brightness ||
          !(_data.volume?.hasLevel ?? false));

  /// Whether the hero switches between the volume and the brightness.
  bool get _hasTwoLevels =>
      (_data.volume?.hasLevel ?? false) && _data.brightness != null;

  /// Whether a change waits for a confirmation the device never sent.
  bool get _isUnconfirmed =>
      _data.volume?.state == ControlState.unconfirmed ||
      _data.volume?.muteState == ControlState.unconfirmed ||
      _data.brightness?.state == ControlState.unconfirmed;

  List<MediaPlaybackCommandValue> get _commands =>
      _data.playback?.commands ?? const [];

  /// Whether the device has anything to control or show.
  bool get _hasContent =>
      _data.hasPower ||
      _data.volume != null ||
      _data.brightness != null ||
      _data.playback != null ||
      _data.sources.isNotEmpty ||
      _data.remoteKeys.isNotEmpty;

  String? _statusLabel(AppLocalizations l) => switch (_data.playback?.status) {
    MediaPlaybackStatusValue.playing => l.media_playing,
    MediaPlaybackStatusValue.paused => l.media_status_paused,
    MediaPlaybackStatusValue.stopped => l.media_status_stopped,
    null => null,
  };

  // --------------------------------------------------------------------------
  // BUILD
  // --------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;

    return ListenableBuilder(
      listenable: _screenService,
      builder: (context, _) {
        final sizeClass = _screenService.sizeClass;
        final pad = DeviceLayoutMetrics.pad(sizeClass);

        final Widget content;
        if (!_hasContent) {
          content = Center(
            child: SingleChildScrollView(
              padding: EdgeInsets.all(pad),
              child: StateTemplate(
                key: const ValueKey('media-empty'),
                state: AppScreenState.empty,
                icon: widget.icon,
                domain: ThemeColors.media,
                title: localizations.device_detail_no_controls,
              ),
            ),
          );
        } else {
          content = Padding(
            padding: EdgeInsets.only(top: _showsHeader ? 0 : pad),
            child: DeviceDetailLayout(
              sizeClass: sizeClass,
              hero: _buildHero(context, sizeClass),
              sections: _buildSections(context, sizeClass),
            ),
          );
        }

        // Offline shows over the controls and over the empty state alike.
        final body = Stack(
          children: [
            Positioned.fill(child: content),
            if (!_data.isOnline)
              DeviceOfflineState(
                isDark: theme.brightness == Brightness.dark,
                lastSeenText: _data.lastSeenText,
              ),
          ],
        );

        if (!_showsHeader) return body;

        return Scaffold(
          backgroundColor: theme.neutrals.surfacePage,
          body: SafeArea(
            child: Column(
              children: [
                _buildHeader(context, localizations, sizeClass),
                Expanded(child: body),
              ],
            ),
          ),
        );
      },
    );
  }

  // --------------------------------------------------------------------------
  // HEADER
  // --------------------------------------------------------------------------

  Widget _buildHeader(
    BuildContext context,
    AppLocalizations localizations,
    ScreenSizeClass sizeClass,
  ) {
    final theme = Theme.of(context);
    final data = _data;
    final showBack = widget.config?.showBackButton ?? true;

    final String subtitle;
    var warning = true;
    if (!data.isOnline) {
      final lastSeen = data.lastSeenText;
      subtitle = lastSeen == null
          ? localizations.device_status_offline
          : localizations.device_offline_line(lastSeen);
    } else if (_isUnconfirmed) {
      subtitle = localizations.outcome_not_confirmed;
    } else {
      warning = false;
      final parts = [
        if (data.hasPower)
          data.isOn ? localizations.on_state_on : localizations.on_state_off
        else
          _statusLabel(localizations),
        if (data.isOn) data.source,
      ];
      final line = outcomeLine(parts);
      subtitle = line.isEmpty ? localizations.on_state_on : line;
    }

    return PageHeader(
      title: widget.config?.titleOverride ?? data.name,
      subtitle: subtitle,
      subtitleIcon: warning ? MdiIcons.alert : null,
      subtitleColor: warning ? theme.status(AppStatus.warning).text : null,
      onBack: showBack
          ? (widget.onBack ?? () => Navigator.of(context).pop())
          : null,
      icon: widget.config?.iconOverride ?? widget.icon,
      iconColor: data.isActive ? ThemeColors.media : ThemeColors.neutral,
      trailing: buildCombinedTrailing(
        config: widget.config,
        deviceTrailing: _buildHeaderTrailing(context, localizations, sizeClass),
      ),
    );
  }

  Widget? _buildHeaderTrailing(
    BuildContext context,
    AppLocalizations localizations,
    ScreenSizeClass sizeClass,
  ) {
    final data = _data;
    final square = !DeviceDetailLayout.showsSections();
    // On Compact the Volume / Brightness selector leaves the hero: a header
    // button switches between them.
    final propertyButton =
        data.isOn && _hasTwoLevels && sizeClass == ScreenSizeClass.compact;
    final remoteButton =
        data.remoteKeys.isNotEmpty && !_remoteInList(sizeClass);
    // On the square the list leaves the body: a header button opens it.
    final listButton = square && _buildSections(context, sizeClass).isNotEmpty;
    final powerButton = data.hasPower;
    if (!propertyButton && !remoteButton && !listButton && !powerButton) {
      return null;
    }

    final brightness = _shown == MediaDetailProperty.brightness;

    return Row(
      mainAxisSize: MainAxisSize.min,
      spacing: AppSpacings.pMd,
      children: [
        if (propertyButton)
          HeaderIconButton(
            key: const ValueKey('media-property-toggle'),
            icon: MdiIcons.brightness6,
            color: brightness ? ThemeColors.media : ThemeColors.neutral,
            semanticLabel: brightness
                ? localizations.media_volume
                : localizations.media_brightness,
            onTap: () => setState(
              () => _property = brightness
                  ? MediaDetailProperty.volume
                  : MediaDetailProperty.brightness,
            ),
          ),
        if (remoteButton)
          HeaderIconButton(
            key: const ValueKey('media-remote'),
            icon: MdiIcons.remote,
            semanticLabel: localizations.media_remote,
            onTap: _openRemote,
          ),
        if (listButton)
          HeaderIconButton(
            key: const ValueKey('media-list'),
            icon: MdiIcons.dotsHorizontal,
            semanticLabel: localizations.media_source,
            onTap: _showSectionsSheet,
          ),
        if (powerButton)
          DevicePowerButton(
            key: const ValueKey('media-power'),
            isOn: data.isOn,
            themeColor: ThemeColors.media,
            onTap: data.isPowerActive ? widget.onPower : null,
          ),
      ],
    );
  }

  // --------------------------------------------------------------------------
  // HERO
  // --------------------------------------------------------------------------
  // [HeroCard.slots]: the volume (or the brightness, or the playback state),
  // the track or the command's outcome, the Volume / Brightness selector,
  // the progress, the slider and the transport.

  Widget _buildHero(BuildContext context, ScreenSizeClass sizeClass) {
    final localizations = AppLocalizations.of(context)!;
    final data = _data;
    final isOn = data.isOn;
    final shown = _shown;
    final level = _shownLevel;
    final state = _shownState;
    final volume = data.volume;
    final showsVolume = shown == MediaDetailProperty.volume && volume != null;
    final muted = _showsMute && (volume?.muted ?? false);
    final brightnessShown = shown == MediaDetailProperty.brightness;
    final playback = data.playback;
    final status = _statusLabel(localizations);

    final String value;
    String? unit;
    if (!isOn) {
      value = localizations.on_state_off;
    } else if (level != null) {
      value = '${level.value}';
      unit = shown == MediaDetailProperty.brightness ? ' %' : null;
    } else {
      value = status ?? localizations.on_state_on;
    }

    // What plays, or what the value does not say.
    final trackLine = playback?.nowPlayingLine;
    final String? line = !isOn
        ? null
        : muted
        ? localizations.media_muted
        : trackLine ?? (level != null ? (status ?? data.source) : data.source);

    // The playback sheet holds what the hero leaves out or may drop: the
    // progress on Compact and every command beside the hero's Play or
    // Pause. The track line opens it.
    final hasSheet = _hasPlaybackSheet(sizeClass);

    final Widget? feedback = !isOn
        ? null
        : switch (state) {
            // With the sheet the outcome stays the line that opens it, so
            // the sheet (on Compact the only seek) is never out of reach.
            ControlState.unconfirmed when hasSheet => HeroFeedback(
              key: const ValueKey('media-playback'),
              text: localizations.outcome_not_confirmed,
              warning: true,
              semanticLabel: localizations.media_playback,
              onTap: _showPlaybackSheet,
            ),
            ControlState.pending when hasSheet => HeroFeedback(
              key: const ValueKey('media-playback'),
              text: localizations.outcome_setting,
              icon: MdiIcons.refresh,
              semanticLabel: localizations.media_playback,
              onTap: _showPlaybackSheet,
            ),
            ControlState.unconfirmed => const OutcomeIndicator(
              key: ValueKey('media-hero-outcome'),
              outcome: AppOutcome.notConfirmed,
            ),
            ControlState.pending => HeroFeedback(
              key: const ValueKey('media-hero-outcome'),
              text: localizations.outcome_setting,
              icon: MdiIcons.refresh,
            ),
            _ when hasSheet => HeroFeedback(
              key: const ValueKey('media-playback'),
              text: muted
                  ? localizations.media_muted
                  : trackLine ?? status ?? localizations.media_playback,
              semanticLabel: localizations.media_playback,
              onTap: _showPlaybackSheet,
            ),
            _ =>
              line == null || line.isEmpty
                  ? null
                  : HeroFeedback(
                      key: const ValueKey('media-hero-state'),
                      text: line,
                    ),
          };

    // On Compact the selector is a header button; without the header it
    // stays in the hero.
    final showSelector =
        isOn &&
        _hasTwoLevels &&
        (sizeClass != ScreenSizeClass.compact || !_showsHeader);
    // The progress needs the width: not on Compact.
    final showProgress =
        isOn &&
        playback != null &&
        playback.hasProgress &&
        sizeClass != ScreenSizeClass.compact;

    final Widget? slider = !isOn || level == null
        ? null
        : AppSlider(
            key: const ValueKey('media-hero-slider'),
            value: level.share,
            hero: true,
            sizeClass: sizeClass,
            color: ThemeColors.media,
            state: level.state,
            semanticLabel: showsVolume
                ? localizations.media_volume
                : localizations.media_brightness,
            semanticFormatter: (v) =>
                showsVolume ? '${level.valueAt(v)}' : '${level.valueAt(v)} %',
            onChanged: data.isActive && level.writable
                ? (v) => showsVolume
                      ? widget.onVolume?.call(level.valueAt(v))
                      : widget.onBrightness?.call(level.valueAt(v))
                : null,
          );

    return HeroCard.slots(
      key: const ValueKey('media-hero'),
      fill: true,
      sizeClass: sizeClass,
      value: value,
      unit: unit,
      // Muted dims the volume, not the brightness beside it.
      dimmed:
          !isOn || (muted && !brightnessShown) || state == ControlState.pending,
      feedback: feedback,
      rows: [
        if (showSelector)
          ModeSelector<MediaDetailProperty>(
            key: const ValueKey('media-property'),
            modes: [
              ModeOption(
                value: MediaDetailProperty.volume,
                icon: MdiIcons.volumeHigh,
                label: localizations.media_volume,
              ),
              ModeOption(
                value: MediaDetailProperty.brightness,
                icon: MdiIcons.brightness6,
                label: localizations.media_brightness,
              ),
            ],
            selectedValue: shown ?? MediaDetailProperty.volume,
            color: ThemeColors.media,
            minButtonWidth: AppSpacings.scale(
              MediaDetailMetrics.propertyLabelMinWidth,
            ),
            segmentMinHeight: MediaDetailMetrics.rowHeight,
            onChanged: (value) {
              HapticFeedback.selectionClick();
              setState(() => _property = value);
            },
          ),
        if (showProgress) _progressRow(playback),
      ],
      rowsHeight:
          (showSelector ? MediaDetailMetrics.rowHeight : 0) +
          (showProgress ? MediaViewMetrics.seekHeight : 0),
      slider: slider,
      buttons: _buildButtons(context, localizations, sizeClass),
    );
  }

  /// Previous, Play or Pause, Next and Mute, icons alone (design canvas);
  /// without the header the power too, and on the square the list.
  Widget? _buildButtons(
    BuildContext context,
    AppLocalizations localizations,
    ScreenSizeClass sizeClass,
  ) {
    final data = _data;
    final isOn = data.isOn;
    final active = data.isActive;
    final commands = _commands;
    final volume = data.volume;
    final primary = _primaryCommand;

    HeroButtonData command(
      MediaPlaybackCommandValue value,
      IconData icon,
      String label, {
      bool optional = false,
    }) => HeroButtonData(
      key: ValueKey('media-${value.value}'),
      icon: icon,
      semanticLabel: label,
      optional: optional,
      onTap: active
          ? () {
              HapticFeedback.lightImpact();
              widget.onCommand?.call(value);
            }
          : null,
    );

    final square = !DeviceDetailLayout.showsSections();
    final listButton =
        !_showsHeader &&
        square &&
        _buildSections(context, sizeClass).isNotEmpty;

    final buttons = [
      if (!_showsHeader && data.hasPower)
        HeroButtonData(
          key: const ValueKey('media-power'),
          icon: MdiIcons.power,
          semanticLabel: isOn
              ? localizations.power_hint_tap_to_turn_off
              : localizations.power_hint_tap_to_turn_on,
          selected: isOn,
          onTap: data.isPowerActive
              ? () {
                  HapticFeedback.mediumImpact();
                  widget.onPower?.call();
                }
              : null,
        ),
      if (isOn) ...[
        if (commands.contains(MediaPlaybackCommandValue.previous))
          command(
            MediaPlaybackCommandValue.previous,
            MdiIcons.skipPrevious,
            localizations.media_remote_prev,
            optional: true,
          ),
        if (primary == MediaPlaybackCommandValue.pause)
          command(
            MediaPlaybackCommandValue.pause,
            MdiIcons.pause,
            localizations.media_remote_pause,
          )
        else if (primary == MediaPlaybackCommandValue.stop)
          command(
            MediaPlaybackCommandValue.stop,
            MdiIcons.stop,
            localizations.media_stop,
          )
        else if (primary == MediaPlaybackCommandValue.play)
          command(
            MediaPlaybackCommandValue.play,
            MdiIcons.play,
            localizations.media_remote_play,
          ),
        if (commands.contains(MediaPlaybackCommandValue.next))
          command(
            MediaPlaybackCommandValue.next,
            MdiIcons.skipNext,
            localizations.media_remote_next,
            optional: true,
          ),
        if (volume != null && _showsMute)
          HeroButtonData(
            key: const ValueKey('media-mute'),
            icon: volume.muted ? MdiIcons.volumeOff : MdiIcons.volumeHigh,
            semanticLabel: volume.muted
                ? localizations.media_action_unmute
                : localizations.media_action_mute,
            selected: volume.muted,
            onTap: active && volume.canSetMute
                ? () {
                    HapticFeedback.lightImpact();
                    widget.onMute?.call();
                  }
                : null,
          ),
      ],
      if (listButton)
        HeroButtonData(
          key: const ValueKey('media-list'),
          icon: MdiIcons.dotsHorizontal,
          semanticLabel: localizations.media_source,
          onTap: _showSectionsSheet,
        ),
    ];
    if (buttons.isEmpty) return null;

    return HeroButtonRow(
      color: ThemeColors.media,
      sizeClass: sizeClass,
      buttons: buttons,
    );
  }

  // --------------------------------------------------------------------------
  // PLAYBACK SHEET
  // --------------------------------------------------------------------------

  /// The hero's state command: Pause (or Stop) while it plays, Play
  /// otherwise, and whichever the device takes when it lacks that one.
  MediaPlaybackCommandValue? get _primaryCommand {
    final commands = _commands;
    final preferred = _data.playback?.status == MediaPlaybackStatusValue.playing
        ? const [
            MediaPlaybackCommandValue.pause,
            MediaPlaybackCommandValue.stop,
            MediaPlaybackCommandValue.play,
          ]
        : const [
            MediaPlaybackCommandValue.play,
            MediaPlaybackCommandValue.pause,
            MediaPlaybackCommandValue.stop,
          ];

    return preferred.where(commands.contains).firstOrNull;
  }

  /// Whether the hero leaves out something the sheet has: the progress on
  /// Compact or a command. The hero row is sure to hold only the state
  /// command; a narrow row (Compact, the square, a small landscape screen
  /// beside its list, or the row without the header) may drop Previous and
  /// Next to keep the mute. So any other command opens the sheet, which has
  /// them all. The hero names two of the track, artist and album, so a third
  /// opens the sheet too, which names them all.
  bool _hasPlaybackSheet(ScreenSizeClass sizeClass) {
    final playback = _data.playback;
    if (playback == null || !_data.isOn) return false;
    final primary = _primaryCommand;

    return (playback.hasProgress && sizeClass == ScreenSizeClass.compact) ||
        _commands.any((command) => command != primary) ||
        playback.nowPlaying.length > 2;
  }

  void _showPlaybackSheet() {
    final localizations = AppLocalizations.of(context)!;

    DeviceChannelsSection.showChannelsSheet(
      context,
      title: localizations.media_playback,
      icon: MdiIcons.playCircleOutline,
      itemCount: 1,
      tileBuilder: (c, _) {
        _track(c);

        return _buildPlaybackSheet(c, _screenService.sizeClass);
      },
      listenable: _version,
    );
  }

  /// What plays, its progress and every command the device takes: the
  /// state commands in one row, the moves in another.
  Widget _buildPlaybackSheet(BuildContext context, ScreenSizeClass sizeClass) {
    final localizations = AppLocalizations.of(context)!;
    final data = _data;
    final playback = data.playback;
    if (playback == null) return const SizedBox.shrink();

    final active = data.isActive;
    final commands = playback.commands;
    final nowPlaying = playback.nowPlaying;
    final buttonsHeight = AppSpacings.scale(
      HeroCardMetrics.of(sizeClass).buttonsHeight,
    );

    HeroButtonData command(
      MediaPlaybackCommandValue value,
      IconData icon,
      String label,
    ) => HeroButtonData(
      key: ValueKey('media-sheet-${value.value}'),
      icon: icon,
      semanticLabel: label,
      selected: switch (value) {
        MediaPlaybackCommandValue.play =>
          playback.status == MediaPlaybackStatusValue.playing,
        MediaPlaybackCommandValue.pause =>
          playback.status == MediaPlaybackStatusValue.paused,
        MediaPlaybackCommandValue.stop =>
          playback.status == MediaPlaybackStatusValue.stopped,
        _ => false,
      },
      onTap: active
          ? () {
              HapticFeedback.lightImpact();
              widget.onCommand?.call(value);
            }
          : null,
    );

    final states = [
      if (commands.contains(MediaPlaybackCommandValue.play))
        command(
          MediaPlaybackCommandValue.play,
          MdiIcons.play,
          localizations.media_remote_play,
        ),
      if (commands.contains(MediaPlaybackCommandValue.pause))
        command(
          MediaPlaybackCommandValue.pause,
          MdiIcons.pause,
          localizations.media_remote_pause,
        ),
      if (commands.contains(MediaPlaybackCommandValue.stop))
        command(
          MediaPlaybackCommandValue.stop,
          MdiIcons.stop,
          localizations.media_stop,
        ),
    ];
    final moves = [
      if (commands.contains(MediaPlaybackCommandValue.previous))
        command(
          MediaPlaybackCommandValue.previous,
          MdiIcons.skipPrevious,
          localizations.media_remote_prev,
        ),
      if (commands.contains(MediaPlaybackCommandValue.rewind))
        command(
          MediaPlaybackCommandValue.rewind,
          MdiIcons.rewind,
          localizations.media_remote_rewind,
        ),
      if (commands.contains(MediaPlaybackCommandValue.fastForward))
        command(
          MediaPlaybackCommandValue.fastForward,
          MdiIcons.fastForward,
          localizations.media_remote_fast_forward,
        ),
      if (commands.contains(MediaPlaybackCommandValue.next))
        command(
          MediaPlaybackCommandValue.next,
          MdiIcons.skipNext,
          localizations.media_remote_next,
        ),
    ];

    Widget row(List<HeroButtonData> buttons) => SizedBox(
      height: buttonsHeight,
      child: HeroButtonRow(
        color: ThemeColors.media,
        sizeClass: sizeClass,
        buttons: buttons,
      ),
    );

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: AppSpacings.pMd,
      children: [
        if (nowPlaying.isNotEmpty)
          AppListRow(
            key: const ValueKey('media-sheet-track'),
            title: nowPlaying.first,
            subtitle: nowPlaying.length > 1
                ? outcomeLine(nowPlaying.skip(1))
                : null,
            icon: MdiIcons.music,
            surface: false,
            sizeClass: sizeClass,
          ),
        if (playback.hasProgress) _progressRow(playback, sheet: true),
        if (states.isNotEmpty) row(states),
        if (moves.isNotEmpty) row(moves),
      ],
    );
  }

  /// Asks for the position [seconds].
  void _seek(int seconds) {
    _askedPositionTimer?.cancel();
    _askedPositionTimer = Timer(MediaDetailMetrics.seekSettle, () {
      setState(_forgetAskedPosition);
      _version.value++;
    });
    setState(() => _askedPosition = seconds);
    _version.value++;
    widget.onSeek?.call(seconds);
  }

  void _forgetAskedPosition() {
    _askedPositionTimer?.cancel();
    _askedPositionTimer = null;
    _askedPosition = null;
  }

  /// Lets the asked position go once the device reports it, or plays
  /// something else than [before]. Only a position it did not report yet
  /// counts: another change, such as the volume, repeats the old one, which
  /// may be as near. An earlier step it reports meanwhile is farther away
  /// than the time that can have played.
  void _checkAskedPosition(MediaDetailPlayback? before) {
    final asked = _askedPosition;
    if (asked == null) return;

    final playback = _data.playback;
    final reported = playback?.position;
    final confirmed =
        reported != null &&
        reported != before?.position &&
        (reported - asked).abs() <= MediaDetailMetrics.seekSettle.inSeconds;
    if (confirmed ||
        playback?.duration != before?.duration ||
        !listEquals(playback?.nowPlaying, before?.nowPlaying)) {
      _forgetAskedPosition();
    }
  }

  /// The progress; it seeks when the device takes a position.
  Widget _progressRow(MediaDetailPlayback playback, {bool sheet = false}) =>
      MediaProgressRow(
        key: ValueKey(sheet ? 'media-sheet-progress' : 'media-progress'),
        playing: MediaNowPlaying(
          position: (_askedPosition ?? playback.position)?.toDouble(),
          duration: playback.duration?.toDouble(),
          canSeek: playback.canSeek && _data.isActive,
        ),
        onSeek: (seconds) => _seek(seconds.round()),
        // Steps that come faster than the device reports them add up.
        onSeekBy: (delta) {
          final duration = playback.duration ?? 0;
          final from = _askedPosition ?? playback.position ?? 0;
          _seek((from + delta).clamp(0, duration).round());
        },
      );

  // --------------------------------------------------------------------------
  // LIST: SOURCES AND, ON THE SQUARE, THE REMOTE
  // --------------------------------------------------------------------------

  List<DeviceSideSection> _buildSections(
    BuildContext context,
    ScreenSizeClass sizeClass, {
    bool sheet = false,
  }) {
    final localizations = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final data = _data;
    final active = data.isActive;

    void closeSheet() {
      if (sheet && Navigator.of(context).canPop()) Navigator.of(context).pop();
    }

    return [
      if (data.sources.isNotEmpty)
        DeviceSideSection(
          label: localizations.media_source,
          rows: [
            for (final source in data.sources)
              AppListRow(
                key: ValueKey('media-source-$source'),
                title: widget.sourceLabel(source),
                selected: source == data.currentSource,
                enabled: active && data.canSetSource,
                sizeClass: sizeClass,
                trailing: source == data.currentSource && data.isOn
                    ? Text(
                        localizations.media_playing,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: AppFontSize.small,
                          fontWeight: FontWeight.w500,
                          color: theme.neutrals.textSecondary,
                        ),
                      )
                    : null,
                onTap: () {
                  HapticFeedback.selectionClick();
                  widget.onSource?.call(source);
                  closeSheet();
                },
              ),
          ],
        ),
      if (data.remoteKeys.isNotEmpty && _remoteInList(sizeClass))
        DeviceSideSection(
          label: localizations.media_remote,
          rows: [
            AppListRow(
              key: const ValueKey('media-remote-row'),
              title: localizations.media_remote_control,
              icon: MdiIcons.remote,
              sizeClass: sizeClass,
              onTap: () {
                closeSheet();
                _openRemote();
              },
            ),
          ],
        ),
    ];
  }

  /// On the square the list sits in a sheet.
  void _showSectionsSheet() {
    DeviceChannelsSection.showChannelsSheet(
      context,
      title: _data.name,
      icon: widget.icon,
      itemCount: 1,
      tileBuilder: (c, _) {
        _track(c);

        return DeviceSideSections(
          sections: _buildSections(c, _screenService.sizeClass, sheet: true),
        );
      },
      listenable: _version,
    );
  }

  // --------------------------------------------------------------------------
  // REMOTE
  // --------------------------------------------------------------------------

  /// The remote page (design canvas "7 · Media", the remote boards). It
  /// follows the device and closes once the device no longer lists keys.
  void _openRemote() {
    Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) => ValueListenableBuilder<int>(
          valueListenable: _version,
          builder: (routeContext, _, _) {
            _track(routeContext);
            final data = _data;
            if (data.remoteKeys.isEmpty) _close(routeContext);

            return MediaRemoteView(
              deviceName: data.name,
              keys: data.remoteKeys,
              onKey: data.isActive ? widget.onRemoteKey : null,
              isOn: data.isOn,
              hasPower: data.hasPower,
              onPower: data.hasPower && data.isPowerActive
                  ? widget.onPower
                  : null,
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
}

/// The media detail's sizes, in design px, and times.
class MediaDetailMetrics {
  MediaDetailMetrics._();

  /// The Volume / Brightness selector's row.
  static const double rowHeight = 36;

  /// How long the device has to report a position asked for.
  static const Duration seekSettle = Duration(seconds: 3);

  /// A selector segment narrower than this shows its icon alone.
  static const double propertyLabelMinWidth = 96;
}
