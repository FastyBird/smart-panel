// The Media view (docs/display-ui-design-spec.md §4, §6; design canvas
// "7 · Media, Sensors, Energy"): the presentational widget of the room's
// Media page.
//
// - Header: the Media icon tile, a state line ("Watch · TV and Soundbar",
//   "Watch · 1 device did not answer") and the header buttons.
// - Hero: what plays with its progress, transport and volume; the activity
//   picker while nothing plays; the steps while an activity starts or after
//   it started with a problem.
// - Secondary: the activity tiles, and in landscape the devices that play.
//   Left of the hero in landscape, under it in portrait, none on the square:
//   there a header button opens the activity list.
//
// The page owns the data (see media_view_builder.dart): this widget only
// draws it.

import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/base_card.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/media_activity/media_activity.dart';

// =============================================================================
// METRICS
// =============================================================================

/// The Media view's sizes per class, in design px (scale them with
/// `AppSpacings.scale`).
class MediaViewMetrics {
  MediaViewMetrics._();

  static double _byClass(
    ScreenSizeClass sizeClass,
    double compact,
    double regular,
    double expanded,
  ) => switch (sizeClass) {
    ScreenSizeClass.compact => compact,
    ScreenSizeClass.regular => regular,
    ScreenSizeClass.expanded => expanded,
  };

  /// Page padding: 6 / 8 / 12.
  static double padFor(ScreenSizeClass c) => _byClass(c, 6, 8, 12);

  /// The gap between cards and tiles: 4, 6 from Regular.
  static double gapFor(ScreenSizeClass c) => _byClass(c, 4, 6, 6);

  /// The gap between the hero's rows: 4 / 8 / 12.
  static double heroGapFor(ScreenSizeClass c) => _byClass(c, 4, 8, 12);

  // --- Now playing ---
  static double trackFor(ScreenSizeClass c) => _byClass(c, 16, 20, 28);
  static double artistFor(ScreenSizeClass c) => _byClass(c, 12, 12, 14);
  static double transportFor(ScreenSizeClass c) => _byClass(c, 44, 52, 64);
  static double transportGapFor(ScreenSizeClass c) => _byClass(c, 8, 16, 16);
  static double transportIconFor(ScreenSizeClass c) => _byClass(c, 22, 22, 26);

  /// Play and pause are this much wider than the other buttons.
  static const double transportPrimaryExtra = 16;

  /// Between the track and its artist.
  static const double titleGap = 2;

  /// The least a control takes to touch.
  static const double touch = 36;

  /// A hero lower than this, inside its padding, has no room for the pill
  /// that says what went wrong.
  static const double problemPillMinHeight = 190;

  static const double progressBar = 4;
  static const double progressTime = 10;

  /// A bar that seeks is one touch target high.
  static const double seekHeight = 36;

  /// How far a screen reader's step seeks, in seconds.
  static const double seekStep = 10;

  static const double volumeRow = 36;
  static const double volumeIcon = 18;
  static const double volumeValue = 18;
  static const double volumeValueWidth = 30;

  /// Between the parts of a row.
  static const double rowGap = 8;

  // --- Activities ---
  static double pickerTextFor(ScreenSizeClass c) => _byClass(c, 12, 12, 14);
  static double pickerIconFor(ScreenSizeClass c) => _byClass(c, 20, 24, 32);
  static double pickerLabelFor(ScreenSizeClass c) => _byClass(c, 12, 12, 16);

  /// A Compact picker button puts its icon beside its label when it is
  /// this wide; a narrower one would cut the label.
  static const double pickerRowMinWidth = 112;

  static double tileHeightFor(ScreenSizeClass c, {required bool landscape}) =>
      landscape ? _byClass(c, 36, 40, 52) : _byClass(c, 40, 48, 56);
  static const double tileIcon = 16;
  static const double tilePadding = 10;

  /// A tile in the portrait row shows its label from this width.
  static const double tileLabelMinWidth = 84;

  // --- Steps ---
  static double stepsTitleFor(ScreenSizeClass c) => _byClass(c, 14, 16, 20);
  static double stepFor(ScreenSizeClass c) => _byClass(c, 28, 36, 44);
  static const double stepIcon = 14;
  static const double stepGap = 4;
  static const double stepPadding = 8;

  /// The most of a step's row its status may take.
  static const double statusShare = 0.5;

  static const double skeletonRow = 36;
  static const double skeletonLastShare = 0.6;

  /// Landscape: the secondary column's and the hero's shares.
  static const int secondaryFlex = 1;
  static const int heroFlex = 2;
}

// =============================================================================
// DATA
// =============================================================================

/// What the view shows under its header.
enum MediaViewStatus {
  /// The first load: the skeleton.
  loading,

  /// The load failed: the error card with Try again.
  failed,

  /// The room has no media devices.
  noDevices,

  /// No activity has devices yet.
  notConfigured,

  /// The panel has no live connection.
  blocked,

  /// Nothing plays: the activity picker.
  off,

  /// [off], while everything is being turned off.
  turningOff,

  /// An activity is starting: its steps.
  starting,

  /// An activity started with a problem: its steps, Details and Retry.
  problem,

  /// An activity is running.
  active,
}

/// How far a step of a starting activity is.
enum MediaStepState { done, working, waiting, noAnswer, skipped }

/// One step of a starting activity.
@immutable
class MediaStepData {
  const MediaStepData({required this.label, required this.state});

  final String label;
  final MediaStepState state;
}

enum MediaTransport { previous, play, pause, stop, next }

/// What plays and how far it is.
@immutable
class MediaNowPlaying {
  const MediaNowPlaying({
    this.title,
    this.line,
    this.position,
    this.duration,
    this.canSeek = false,
  });

  /// The track; the activity's name shows without one.
  final String? title;

  /// The artist and album.
  final String? line;

  /// In seconds. The progress row needs a [duration].
  final double? position;
  final double? duration;
  final bool canSeek;

  bool get hasProgress => duration != null && duration! > 0;
}

/// The volume of the running activity.
@immutable
class MediaVolumeData {
  const MediaVolumeData({
    required this.value,
    this.muted = false,
    this.canMute = false,
  });

  /// From 0 to 100.
  final int value;
  final bool muted;
  final bool canMute;
}

/// Everything the view draws.
@immutable
class MediaViewData {
  const MediaViewData({
    required this.status,
    this.activity,
    this.activities = const [],
    this.started = true,
    this.isUnconfirmed = false,
    this.steps = const [],
    this.nowPlaying = const MediaNowPlaying(),
    this.transport = const [],
    this.volume,
    this.devices = const [],
    this.source,
    this.noAnswer = 0,
    this.offline = 0,
    this.hasNotes = false,
    this.remoteName,
    this.hasDevices = false,
    this.hasDetails = false,
  });

  final MediaViewStatus status;

  /// The starting or running activity; null when nothing plays, and after
  /// turning everything off failed.
  final MediaActivityKey? activity;

  /// The activities the room can start, without Off.
  final List<MediaActivityKey> activities;

  /// False for a failed activity none of whose steps ran.
  final bool started;

  /// The gateway's answer never came, so whether it worked is not known.
  final bool isUnconfirmed;

  final List<MediaStepData> steps;
  final MediaNowPlaying nowPlaying;

  /// The buttons, in order. Play, pause or stop is the primary one.
  final List<MediaTransport> transport;

  /// Null without a device that has a volume.
  final MediaVolumeData? volume;

  /// The names of the devices that play.
  final List<String> devices;

  /// The running input ("HDMI 1").
  final String? source;

  /// How many devices of the activity did not answer, and are offline.
  final int noAnswer;
  final int offline;

  /// The activity runs, but the gateway reported something about it.
  final bool hasNotes;

  /// The device the remote drives; null without one.
  final String? remoteName;

  /// The room has media devices to list.
  final bool hasDevices;

  /// There is something to show in the details.
  final bool hasDetails;

  /// Something plays, or tries to.
  bool get isOn =>
      status == MediaViewStatus.starting ||
      status == MediaViewStatus.problem ||
      status == MediaViewStatus.active;
}

// =============================================================================
// COPY
// =============================================================================

String mediaActivityLabel(AppLocalizations l, MediaActivityKey? activity) =>
    switch (activity) {
      MediaActivityKey.watch => l.media_activity_watch,
      MediaActivityKey.listen => l.media_activity_listen,
      MediaActivityKey.gaming => l.media_activity_gaming,
      MediaActivityKey.background => l.media_activity_background,
      MediaActivityKey.off || null => l.media_activity_off,
    };

IconData mediaActivityIcon(MediaActivityKey activity) => switch (activity) {
  MediaActivityKey.watch => MdiIcons.television,
  MediaActivityKey.listen => MdiIcons.musicNote,
  MediaActivityKey.gaming => MdiIcons.gamepadVariant,
  MediaActivityKey.background => MdiIcons.speaker,
  MediaActivityKey.off => MdiIcons.power,
};

/// "TV", "TV and Soundbar", "TV, Console and Soundbar".
String mediaDeviceNames(AppLocalizations l, List<String> names) =>
    names.length < 2
    ? names.join()
    : l.media_names_and(
        names.sublist(0, names.length - 1).join(', '),
        names.last,
      );

/// What went wrong with [data]'s activity, short: "1 device did not answer",
/// "1 device offline". Null when nothing did.
String? mediaProblemText(AppLocalizations l, MediaViewData data) {
  if (data.noAnswer > 0) return l.media_no_answer(data.noAnswer);
  if (data.offline > 0) return l.media_offline_count(data.offline);
  if (data.hasNotes) return l.media_warning_steps_had_issues;

  return null;
}

/// The title over the steps: "Starting Watch", "Watch started with a
/// problem", "Watch did not start", "Watch: start not confirmed".
String mediaStepsTitle(AppLocalizations l, MediaViewData data) {
  final activity = data.activity;
  if (activity == null) {
    return data.isUnconfirmed
        ? l.media_turn_off_unconfirmed
        : l.media_turn_off_failed;
  }
  final name = mediaActivityLabel(l, activity);

  if (data.status != MediaViewStatus.problem) {
    return l.media_starting_activity(name);
  }

  if (data.started) return l.media_activity_failed(name);

  return data.isUnconfirmed
      ? l.media_activity_unconfirmed(name)
      : l.media_activity_not_started(name);
}

/// The header's state line.
String mediaStateLine(AppLocalizations l, MediaViewData data) {
  final name = mediaActivityLabel(l, data.activity);

  switch (data.status) {
    case MediaViewStatus.loading:
      return l.state_loading;
    case MediaViewStatus.failed:
      return l.energy_state_failed;
    case MediaViewStatus.noDevices:
    case MediaViewStatus.notConfigured:
      return l.media_state_unavailable;
    case MediaViewStatus.blocked:
      return l.media_state_reconnecting;
    case MediaViewStatus.off:
      return l.media_activity_off;
    case MediaViewStatus.turningOff:
      return l.media_status_stopping;
    case MediaViewStatus.starting:
      return mediaStepsTitle(l, data);
    case MediaViewStatus.problem:
      final problem = mediaProblemText(l, data);

      return problem == null || data.activity == null
          ? mediaStepsTitle(l, data)
          : '$name · $problem';
    case MediaViewStatus.active:
      final tail =
          mediaProblemText(l, data) ?? mediaDeviceNames(l, data.devices);

      return tail.isEmpty ? name : '$name · $tail';
  }
}

/// "01:24", or "1:02:03" from an hour.
String mediaTimeText(num seconds) {
  String two(int value) => value.toString().padLeft(2, '0');

  final total = math.max(0, seconds.toInt());
  final hours = total ~/ 3600;
  final minutes = (total % 3600) ~/ 60;
  final rest = total % 60;

  return hours > 0
      ? '$hours:${two(minutes)}:${two(rest)}'
      : '${two(minutes)}:${two(rest)}';
}

TextStyle _textStyle(
  double size,
  Color color, {
  FontWeight weight = FontWeight.w400,
}) => TextStyle(
  fontSize: AppSpacings.scale(size),
  fontWeight: weight,
  height: 1.2,
  color: color,
);

ShapeBorder _cardShape(Color line) => RoundedRectangleBorder(
  borderRadius: BorderRadius.circular(AppBorderRadius.base),
  side: BorderSide(color: line, width: AppSpacings.scale(1)),
);

// =============================================================================
// MEDIA VIEW
// =============================================================================

/// The Media page: header and body for [data].
class MediaView extends StatelessWidget {
  const MediaView({
    super.key,
    required this.data,
    required this.onReload,
    required this.onTurnOff,
    required this.onRemote,
    required this.onShowDevices,
    required this.onShowPlaying,
    required this.onTransport,
    required this.onSeek,
    required this.onSeekBy,
    required this.onVolume,
    required this.onMute,
    required this.onDetails,
    required this.onRetry,
    this.onActivity,
    this.onVolumeStart,
    this.onVolumeEnd,
    this.sizeClass,
    this.square,
    this.landscape,
  });

  final MediaViewData data;

  /// Loads the room again: Try again and Check again.
  final VoidCallback onReload;

  /// Starts an activity; null while another request runs.
  final ValueChanged<MediaActivityKey>? onActivity;

  /// Turns everything off; null while another request runs.
  final VoidCallback? onTurnOff;

  final VoidCallback onRemote;

  /// Every media device of the room.
  final VoidCallback onShowDevices;

  /// The devices that play.
  final VoidCallback onShowPlaying;

  final ValueChanged<MediaTransport> onTransport;

  /// The new position, in seconds.
  final ValueChanged<double> onSeek;

  /// Seconds to move from where it plays now; back when negative.
  final ValueChanged<double> onSeekBy;

  /// The new volume, 0 to 100.
  final ValueChanged<int> onVolume;
  final VoidCallback? onVolumeStart;
  final VoidCallback? onVolumeEnd;
  final VoidCallback onMute;

  final VoidCallback onDetails;

  /// Starts the failed activity again; null while a request runs.
  final VoidCallback? onRetry;

  /// Overrides for tests and the gallery; default to the screen's.
  final ScreenSizeClass? sizeClass;
  final bool? square;
  final bool? landscape;

  @override
  Widget build(BuildContext context) {
    final screen = locator<ScreenService>();
    final resolvedClass = sizeClass ?? screen.sizeClass;
    final isSquare = square ?? screen.isSquare;
    final isLandscape = landscape ?? screen.isLandscape;
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;
    final pad = AppSpacings.scale(MediaViewMetrics.padFor(resolvedClass));

    final status = data.status;
    final isWarning =
        status == MediaViewStatus.failed ||
        status == MediaViewStatus.blocked ||
        status == MediaViewStatus.problem ||
        (status == MediaViewStatus.active &&
            mediaProblemText(localizations, data) != null);

    return Scaffold(
      backgroundColor: theme.neutrals.surfacePage,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            PageHeader(
              title: localizations.domain_media,
              subtitle: mediaStateLine(localizations, data),
              subtitleColor: isWarning
                  ? theme.status(AppStatus.warning).text
                  : null,
              leading: HeaderMainIcon(
                icon: DomainType.media.icon,
                color: ThemeColors.media,
              ),
              trailing: _actions(
                context,
                localizations,
                square: isSquare,
                narrow:
                    isSquare ||
                    (resolvedClass == ScreenSizeClass.compact && !isLandscape),
              ),
              sizeClass: resolvedClass,
            ),
            Expanded(
              child: Padding(
                padding: EdgeInsets.fromLTRB(pad, 0, pad, pad),
                child: _body(
                  localizations,
                  sizeClass: resolvedClass,
                  square: isSquare,
                  landscape: isLandscape,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// The header buttons. A [narrow] header keeps those the activity needs.
  Widget? _actions(
    BuildContext context,
    AppLocalizations localizations, {
    required bool square,
    required bool narrow,
  }) {
    final status = data.status;
    final isOff =
        status == MediaViewStatus.off || status == MediaViewStatus.turningOff;
    if (!isOff && !data.isOn) return null;

    final buttons = [
      if (data.hasDevices && (isOff || !narrow))
        HeaderIconButton(
          icon: MdiIcons.speakerMultiple,
          semanticLabel: localizations.media_room_devices,
          onTap: onShowDevices,
        ),
      if (square && data.isOn && data.activities.isNotEmpty)
        HeaderIconButton(
          icon: MdiIcons.television,
          semanticLabel: localizations.media_activity_change(
            mediaActivityLabel(localizations, data.activity),
          ),
          onTap: onActivity == null ? null : () => _pickActivity(context),
        ),
      if (data.isOn && data.remoteName != null)
        HeaderIconButton(
          icon: MdiIcons.remote,
          semanticLabel: localizations.media_remote_for(data.remoteName!),
          onTap: onRemote,
        ),
      if (data.isOn)
        HeaderIconButton(
          icon: MdiIcons.power,
          color: ThemeColors.media,
          semanticLabel: localizations.media_turn_everything_off,
          onTap: onTurnOff,
        ),
    ];
    if (buttons.isEmpty) return null;

    return Row(
      mainAxisSize: MainAxisSize.min,
      spacing: AppSpacings.pSm,
      children: buttons,
    );
  }

  Future<void> _pickActivity(BuildContext context) async {
    final localizations = AppLocalizations.of(context)!;
    final picked = await showAppSelectionDialog<MediaActivityKey>(
      context: context,
      title: localizations.media_activity_title,
      options: [
        for (final activity in data.activities)
          SelectionOption(
            value: activity,
            label: mediaActivityLabel(localizations, activity),
          ),
      ],
      currentValue: data.activity,
    );
    // The page may have gone while the dialog was open.
    if (!context.mounted || picked == null) return;
    onActivity?.call(picked);
  }

  Widget _body(
    AppLocalizations localizations, {
    required ScreenSizeClass sizeClass,
    required bool square,
    required bool landscape,
  }) {
    final hero = _hero(localizations, sizeClass: sizeClass, square: square);
    if (square || !data.isOn || data.activities.isEmpty) return hero;

    final gap = AppSpacings.scale(MediaViewMetrics.gapFor(sizeClass));
    final tiles = MediaActivityTiles(
      activities: data.activities,
      selected: data.activity,
      onSelected: onActivity,
      landscape: landscape,
      sizeClass: sizeClass,
    );

    if (!landscape) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: gap,
        children: [
          Expanded(child: hero),
          tiles,
        ],
      );
    }

    return Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: gap,
      children: [
        Expanded(
          flex: MediaViewMetrics.secondaryFlex,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: gap,
              children: [
                tiles,
                if (data.status == MediaViewStatus.active &&
                    data.devices.isNotEmpty &&
                    sizeClass != ScreenSizeClass.compact)
                  MediaPlayingOnCard(
                    devices: data.devices,
                    source: data.source,
                    onTap: onShowPlaying,
                  ),
              ],
            ),
          ),
        ),
        Expanded(flex: MediaViewMetrics.heroFlex, child: hero),
      ],
    );
  }

  Widget _hero(
    AppLocalizations localizations, {
    required ScreenSizeClass sizeClass,
    required bool square,
  }) {
    Widget card(Widget child) =>
        HeroCard(fill: true, sizeClass: sizeClass, child: child);

    Widget state(StateTemplate template) =>
        _MediaStateCard(sizeClass: sizeClass, child: template);

    return switch (data.status) {
      MediaViewStatus.loading => _MediaSkeleton(sizeClass: sizeClass),
      MediaViewStatus.failed => state(
        StateTemplate(
          state: AppScreenState.error,
          title: localizations.media_load_failed_title,
          message: localizations.energy_load_failed_message,
          actionLabel: localizations.room_overview_try_again,
          onAction: onReload,
          sizeClass: sizeClass,
        ),
      ),
      MediaViewStatus.noDevices => state(
        StateTemplate(
          state: AppScreenState.empty,
          icon: MdiIcons.televisionOff,
          title: localizations.media_no_endpoints_title,
          message: localizations.media_no_endpoints_description,
          actionLabel: localizations.media_check_again,
          onAction: onReload,
          sizeClass: sizeClass,
        ),
      ),
      MediaViewStatus.notConfigured => state(
        StateTemplate(
          state: AppScreenState.notConfigured,
          domain: ThemeColors.media,
          title: localizations.media_not_configured_title,
          message: localizations.media_not_configured_description,
          sizeClass: sizeClass,
        ),
      ),
      // The error state's warning colours, without an action: the panel
      // reconnects on its own.
      MediaViewStatus.blocked => state(
        StateTemplate(
          state: AppScreenState.error,
          icon: MdiIcons.wifiOff,
          title: localizations.media_ws_offline_title,
          message: localizations.media_ws_offline_description,
          sizeClass: sizeClass,
        ),
      ),
      MediaViewStatus.off || MediaViewStatus.turningOff => card(
        MediaActivityPicker(
          activities: data.activities,
          onSelected: data.status == MediaViewStatus.off ? onActivity : null,
          sizeClass: sizeClass,
        ),
      ),
      MediaViewStatus.starting || MediaViewStatus.problem => card(
        MediaStepsPanel(
          data: data,
          onDetails: onDetails,
          onRetry: onRetry,
          sizeClass: sizeClass,
        ),
      ),
      MediaViewStatus.active => card(
        MediaNowPlayingPanel(
          data: data,
          onTransport: onTransport,
          onSeek: onSeek,
          onSeekBy: onSeekBy,
          onVolume: onVolume,
          onVolumeStart: onVolumeStart,
          onVolumeEnd: onVolumeEnd,
          onMute: onMute,
          // The steps say nothing about a device that went offline since.
          onDetails: data.hasDetails && (data.noAnswer > 0 || data.hasNotes)
              ? onDetails
              : onShowPlaying,
          sizeClass: sizeClass,
          square: square,
        ),
      ),
    };
  }
}

// =============================================================================
// NOW PLAYING
// =============================================================================

/// The running activity: what plays, its progress, the transport buttons and
/// the volume, centred in the hero.
class MediaNowPlayingPanel extends StatelessWidget {
  const MediaNowPlayingPanel({
    super.key,
    required this.data,
    required this.onTransport,
    required this.onSeek,
    required this.onSeekBy,
    required this.onVolume,
    required this.onMute,
    required this.onDetails,
    this.onVolumeStart,
    this.onVolumeEnd,
    this.sizeClass,
    this.square = false,
  });

  final MediaViewData data;
  final ValueChanged<MediaTransport> onTransport;
  final ValueChanged<double> onSeek;
  final ValueChanged<double> onSeekBy;
  final ValueChanged<int> onVolume;
  final VoidCallback? onVolumeStart;
  final VoidCallback? onVolumeEnd;
  final VoidCallback onMute;
  final VoidCallback onDetails;
  final ScreenSizeClass? sizeClass;

  /// The square has no room for the progress row.
  final bool square;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final neutrals = Theme.of(context).neutrals;
    final resolvedClass = sizeClass ?? locator<ScreenService>().sizeClass;
    final playing = data.nowPlaying;
    final title =
        playing.title ?? mediaActivityLabel(localizations, data.activity);
    // Without a track, the devices say what runs.
    final line =
        playing.line ?? (playing.title == null ? data.devices.join(' · ') : '');
    final problem = mediaProblemText(localizations, data);
    final volume = data.volume;

    Widget text(String value, double size, Color color, FontWeight weight) =>
        Text(
          value,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          textAlign: TextAlign.center,
          style: _textStyle(size, color, weight: weight),
        );

    final titleText = text(
      title,
      MediaViewMetrics.trackFor(resolvedClass),
      neutrals.textPrimary,
      FontWeight.w500,
    );

    return LayoutBuilder(
      builder: (context, constraints) {
        // A short hero has no room for the problem's pill: there the problem
        // takes the artist's place, and the two lines open the details.
        final short =
            constraints.maxHeight <
            AppSpacings.scale(MediaViewMetrics.problemPillMinHeight);

        return _FillScroll(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: AppSpacings.scale(
              MediaViewMetrics.heroGapFor(resolvedClass),
            ),
            children: [
              if (problem != null && short)
                _ProblemTitle(
                  title: titleText,
                  problem: problem,
                  onTap: onDetails,
                  sizeClass: resolvedClass,
                )
              else
                Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  spacing: AppSpacings.scale(MediaViewMetrics.titleGap),
                  children: [
                    titleText,
                    if (line.isNotEmpty)
                      text(
                        line,
                        MediaViewMetrics.artistFor(resolvedClass),
                        neutrals.textSecondary,
                        FontWeight.w400,
                      ),
                  ],
                ),
              if (problem != null && !short)
                Center(
                  child: OutcomeIndicator(
                    outcome: data.noAnswer == 0 && data.offline > 0
                        ? AppOutcome.offline
                        : AppOutcome.partial,
                    label: problem,
                    onDetails: onDetails,
                    sizeClass: resolvedClass,
                  ),
                ),
              if (!square && playing.hasProgress)
                MediaProgressRow(
                  playing: playing,
                  onSeek: onSeek,
                  onSeekBy: onSeekBy,
                ),
              if (data.transport.isNotEmpty)
                MediaTransportRow(
                  buttons: data.transport,
                  onPressed: onTransport,
                  sizeClass: resolvedClass,
                ),
              if (volume != null)
                MediaVolumeRow(
                  volume: volume,
                  onChanged: onVolume,
                  onChangeStart: onVolumeStart,
                  onChangeEnd: onVolumeEnd,
                  onMute: onMute,
                ),
            ],
          ),
        );
      },
    );
  }
}

/// The title of what plays over the activity's problem; opens the details.
class _ProblemTitle extends StatelessWidget {
  const _ProblemTitle({
    required this.title,
    required this.problem,
    required this.onTap,
    required this.sizeClass,
  });

  final Widget title;
  final String problem;
  final VoidCallback onTap;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final warning = Theme.of(context).status(AppStatus.warning).text;

    return MergeSemantics(
      child: Semantics(
        button: true,
        hint: AppLocalizations.of(context)!.media_details,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: ConstrainedBox(
            constraints: BoxConstraints(
              minHeight: AppSpacings.scale(MediaViewMetrics.touch),
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              spacing: AppSpacings.scale(MediaViewMetrics.titleGap),
              children: [
                title,
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  spacing: AppSpacings.scale(OutcomeMetrics.gap),
                  children: [
                    Icon(
                      MdiIcons.alertOutline,
                      size: AppSpacings.scale(OutcomeMetrics.icon),
                      color: warning,
                    ),
                    Flexible(
                      child: Text(
                        problem,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: _textStyle(
                          MediaViewMetrics.artistFor(sizeClass),
                          warning,
                          weight: FontWeight.w500,
                        ),
                      ),
                    ),
                    Icon(
                      MdiIcons.chevronRight,
                      size: AppSpacings.scale(OutcomeMetrics.icon),
                      color: warning,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// "01:24 ━━━━──── 03:48". A tap seeks where the device can.
class MediaProgressRow extends StatelessWidget {
  const MediaProgressRow({
    super.key,
    required this.playing,
    required this.onSeek,
    required this.onSeekBy,
  });

  final MediaNowPlaying playing;

  /// The new position, in seconds.
  final ValueChanged<double> onSeek;

  /// A screen reader's step, which may come before the position it moved
  /// from shows: seconds to move from where it plays now.
  final ValueChanged<double> onSeekBy;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;
    final duration = playing.duration ?? 0;
    final position = (playing.position ?? 0).clamp(0.0, duration).toDouble();
    final share = duration > 0 ? position / duration : 0.0;
    final times = _textStyle(
      MediaViewMetrics.progressTime,
      theme.neutrals.textSecondary,
    ).copyWith(fontFeatures: const [FontFeature.tabularFigures()]);
    final bar = AppSpacings.scale(MediaViewMetrics.progressBar);

    final Widget track = ClipRRect(
      borderRadius: BorderRadius.circular(AppBorderRadius.pill),
      child: SizedBox(
        height: bar,
        child: ColoredBox(
          color: theme.neutrals.fillBase,
          child: FractionallySizedBox(
            alignment: AlignmentDirectional.centerStart,
            widthFactor: share,
            child: ColoredBox(color: theme.domain(ThemeColors.media).base),
          ),
        ),
      ),
    );

    final canSeek = playing.canSeek && duration > 0;
    final back = math.max(0.0, position - MediaViewMetrics.seekStep);
    final ahead = math.min(duration, position + MediaViewMetrics.seekStep);

    String value(double at) => localizations.media_progress_value(
      mediaTimeText(at),
      mediaTimeText(duration),
    );

    return Semantics(
      container: true,
      label: localizations.media_progress,
      value: value(position),
      slider: canSeek,
      decreasedValue: canSeek ? value(back) : null,
      increasedValue: canSeek ? value(ahead) : null,
      onDecrease: canSeek ? () => onSeekBy(-MediaViewMetrics.seekStep) : null,
      onIncrease: canSeek ? () => onSeekBy(MediaViewMetrics.seekStep) : null,
      excludeSemantics: true,
      child: Row(
        spacing: AppSpacings.scale(MediaViewMetrics.rowGap),
        children: [
          Text(mediaTimeText(position), style: times),
          Expanded(
            child: !playing.canSeek
                ? track
                : LayoutBuilder(
                    builder: (context, constraints) => GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTapUp: (details) => onSeek(
                        ((details.localPosition.dx / constraints.maxWidth)
                                    .clamp(0.0, 1.0) *
                                duration)
                            .roundToDouble(),
                      ),
                      child: SizedBox(
                        height: AppSpacings.scale(MediaViewMetrics.seekHeight),
                        // Centred, the bar would shrink to its fill.
                        child: Center(
                          child: SizedBox(
                            width: constraints.maxWidth,
                            child: track,
                          ),
                        ),
                      ),
                    ),
                  ),
          ),
          Text(mediaTimeText(duration), style: times),
        ],
      ),
    );
  }
}

/// Previous, play or pause, next. The buttons never lock: a press that is
/// still on its way does not disable them.
class MediaTransportRow extends StatelessWidget {
  const MediaTransportRow({
    super.key,
    required this.buttons,
    required this.onPressed,
    this.sizeClass,
  });

  final List<MediaTransport> buttons;
  final ValueChanged<MediaTransport> onPressed;
  final ScreenSizeClass? sizeClass;

  static bool isPrimary(MediaTransport button) => switch (button) {
    MediaTransport.play || MediaTransport.pause || MediaTransport.stop => true,
    MediaTransport.previous || MediaTransport.next => false,
  };

  static IconData _icon(MediaTransport button) => switch (button) {
    MediaTransport.previous => MdiIcons.skipPrevious,
    MediaTransport.play => MdiIcons.play,
    MediaTransport.pause => MdiIcons.pause,
    MediaTransport.stop => MdiIcons.stop,
    MediaTransport.next => MdiIcons.skipNext,
  };

  static String _label(AppLocalizations l, MediaTransport button) =>
      switch (button) {
        MediaTransport.previous => l.media_remote_prev,
        MediaTransport.play => l.media_remote_play,
        MediaTransport.pause => l.media_remote_pause,
        MediaTransport.stop => l.media_stop,
        MediaTransport.next => l.media_remote_next,
      };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final media = theme.domain(ThemeColors.media);
    final localizations = AppLocalizations.of(context)!;
    final resolvedClass = sizeClass ?? locator<ScreenService>().sizeClass;
    final size = MediaViewMetrics.transportFor(resolvedClass);

    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      spacing: AppSpacings.scale(
        MediaViewMetrics.transportGapFor(resolvedClass),
      ),
      children: [
        for (final button in buttons)
          MediaPressButton(
            label: _label(localizations, button),
            onTap: () => onPressed(button),
            width:
                size +
                (isPrimary(button)
                    ? MediaViewMetrics.transportPrimaryExtra
                    : 0),
            height: size,
            background: isPrimary(button) ? media.soft : neutrals.fillLight,
            shape: StadiumBorder(
              side: BorderSide(
                color: isPrimary(button) ? media.base : neutrals.borderLight,
                width: AppSpacings.scale(1),
              ),
            ),
            child: Icon(
              _icon(button),
              size: AppSpacings.scale(
                MediaViewMetrics.transportIconFor(resolvedClass),
              ),
              color: isPrimary(button) ? media.base : neutrals.textPrimary,
            ),
          ),
      ],
    );
  }
}

/// Mute, the volume slider and its value.
class MediaVolumeRow extends StatelessWidget {
  const MediaVolumeRow({
    super.key,
    required this.volume,
    required this.onChanged,
    required this.onMute,
    this.onChangeStart,
    this.onChangeEnd,
  });

  final MediaVolumeData volume;
  final ValueChanged<int> onChanged;
  final VoidCallback? onChangeStart;
  final VoidCallback? onChangeEnd;
  final VoidCallback onMute;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final media = theme.domain(ThemeColors.media);
    final localizations = AppLocalizations.of(context)!;
    final muted = volume.muted;

    return Row(
      spacing: AppSpacings.scale(MediaViewMetrics.rowGap),
      children: [
        if (volume.canMute)
          MediaPressButton(
            label: muted
                ? localizations.media_action_unmute
                : localizations.media_action_mute,
            selected: muted,
            onTap: onMute,
            width: MediaViewMetrics.volumeRow,
            height: MediaViewMetrics.volumeRow,
            background: muted ? media.soft : neutrals.fillLight,
            shape: _cardShape(muted ? media.base : neutrals.borderLight),
            child: Icon(
              muted ? MdiIcons.volumeOff : MdiIcons.volumeHigh,
              size: AppSpacings.scale(MediaViewMetrics.volumeIcon),
              color: muted ? media.base : neutrals.textPrimary,
            ),
          ),
        Expanded(
          child: AppSlider(
            value: volume.value / 100,
            color: ThemeColors.media,
            semanticLabel: localizations.media_volume,
            onChangeStart: (_) => onChangeStart?.call(),
            onChangeEnd: (_) => onChangeEnd?.call(),
            onChanged: (value) => onChanged((value * 100).round()),
          ),
        ),
        ExcludeSemantics(
          child: ConstrainedBox(
            constraints: BoxConstraints(
              minWidth: AppSpacings.scale(MediaViewMetrics.volumeValueWidth),
            ),
            child: Text(
              '${volume.value}',
              textAlign: TextAlign.end,
              style: TextStyle(
                fontFamily: AppNumeralFont.family,
                fontSize: AppSpacings.scale(MediaViewMetrics.volumeValue),
                fontWeight: AppNumeralFont.value,
                fontFeatures: const [FontFeature.tabularFigures()],
                height: 1,
                color: muted ? neutrals.textSecondary : neutrals.textPrimary,
              ),
            ),
          ),
        ),
      ],
    );
  }
}

// =============================================================================
// ACTIVITIES
// =============================================================================

/// Nothing plays: the activities as big buttons, two in a row.
class MediaActivityPicker extends StatelessWidget {
  const MediaActivityPicker({
    super.key,
    required this.activities,
    required this.onSelected,
    this.sizeClass,
  });

  final List<MediaActivityKey> activities;

  /// Null while everything is being turned off.
  final ValueChanged<MediaActivityKey>? onSelected;
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final localizations = AppLocalizations.of(context)!;
    final resolvedClass = sizeClass ?? locator<ScreenService>().sizeClass;
    final gap = AppSpacings.scale(MediaViewMetrics.gapFor(resolvedClass));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: AppSpacings.scale(MediaViewMetrics.heroGapFor(resolvedClass)),
      children: [
        Text(
          localizations.media_off_subtitle,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: _textStyle(
            MediaViewMetrics.pickerTextFor(resolvedClass),
            neutrals.textSecondary,
          ),
        ),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: gap,
            children: [
              for (var start = 0; start < activities.length; start += 2)
                Expanded(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: gap,
                    children: [
                      // A last one on its own takes the whole row.
                      for (final activity in activities.skip(start).take(2))
                        Expanded(
                          child: _PickerButton(
                            activity: activity,
                            onTap: onSelected == null
                                ? null
                                : () => onSelected!(activity),
                            sizeClass: resolvedClass,
                          ),
                        ),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _PickerButton extends StatelessWidget {
  const _PickerButton({
    required this.activity,
    required this.onTap,
    required this.sizeClass,
  });

  final MediaActivityKey activity;
  final VoidCallback? onTap;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final label = mediaActivityLabel(AppLocalizations.of(context)!, activity);

    return MediaPressButton(
      label: label,
      onTap: onTap,
      background: neutrals.fillLight,
      shape: _cardShape(neutrals.borderLight),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final beside =
              sizeClass == ScreenSizeClass.compact &&
              constraints.maxWidth >=
                  AppSpacings.scale(MediaViewMetrics.pickerRowMinWidth);

          return Padding(
            padding: EdgeInsets.symmetric(horizontal: AppSpacings.pSmMd),
            child: Flex(
              direction: beside ? Axis.horizontal : Axis.vertical,
              mainAxisAlignment: MainAxisAlignment.center,
              spacing: AppSpacings.pSmMd,
              children: [
                Icon(
                  mediaActivityIcon(activity),
                  size: AppSpacings.scale(
                    MediaViewMetrics.pickerIconFor(sizeClass),
                  ),
                  color: theme.domain(ThemeColors.media).base,
                ),
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: _textStyle(
                      MediaViewMetrics.pickerLabelFor(sizeClass),
                      neutrals.textPrimary,
                      weight: FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// The activities beside what plays: a column in landscape, a row in
/// portrait.
class MediaActivityTiles extends StatelessWidget {
  const MediaActivityTiles({
    super.key,
    required this.activities,
    required this.selected,
    required this.onSelected,
    required this.landscape,
    this.sizeClass,
  });

  final List<MediaActivityKey> activities;
  final MediaActivityKey? selected;

  /// Null while a request runs.
  final ValueChanged<MediaActivityKey>? onSelected;
  final bool landscape;
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) {
    final resolvedClass = sizeClass ?? locator<ScreenService>().sizeClass;
    final gap = AppSpacings.scale(MediaViewMetrics.gapFor(resolvedClass));
    final height = AppSpacings.scale(
      MediaViewMetrics.tileHeightFor(resolvedClass, landscape: landscape),
    );

    Widget tile(MediaActivityKey activity) => _ActivityTile(
      activity: activity,
      selected: activity == selected,
      onTap: onSelected == null ? null : () => onSelected!(activity),
      landscape: landscape,
    );

    if (landscape) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        spacing: gap,
        children: [
          for (final activity in activities)
            SizedBox(height: height, child: tile(activity)),
        ],
      );
    }

    return SizedBox(
      height: height,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: gap,
        children: [
          for (final activity in activities) Expanded(child: tile(activity)),
        ],
      ),
    );
  }
}

class _ActivityTile extends StatelessWidget {
  const _ActivityTile({
    required this.activity,
    required this.selected,
    required this.onTap,
    required this.landscape,
  });

  final MediaActivityKey activity;
  final bool selected;
  final VoidCallback? onTap;
  final bool landscape;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final media = theme.domain(ThemeColors.media);
    final label = mediaActivityLabel(AppLocalizations.of(context)!, activity);

    return MediaPressButton(
      label: label,
      selected: selected,
      onTap: onTap,
      background: selected ? media.soft : neutrals.surfaceCard,
      shape: _cardShape(selected ? media.base : neutrals.borderLight),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final icon = Icon(
            mediaActivityIcon(activity),
            size: AppSpacings.scale(MediaViewMetrics.tileIcon),
            color: selected ? media.base : neutrals.textSecondary,
          );
          final showLabel =
              landscape ||
              constraints.maxWidth >=
                  AppSpacings.scale(MediaViewMetrics.tileLabelMinWidth);
          if (!showLabel) return Center(child: icon);

          return Padding(
            padding: EdgeInsets.symmetric(
              horizontal: AppSpacings.scale(MediaViewMetrics.tilePadding),
            ),
            child: Row(
              mainAxisAlignment: landscape
                  ? MainAxisAlignment.start
                  : MainAxisAlignment.center,
              spacing: AppSpacings.scale(MediaViewMetrics.rowGap),
              children: [
                icon,
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: _textStyle(
                      12,
                      neutrals.textPrimary,
                      weight: FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// The devices that play and the running input; opens their list.
class MediaPlayingOnCard extends StatelessWidget {
  const MediaPlayingOnCard({
    super.key,
    required this.devices,
    required this.onTap,
    this.source,
  });

  final List<String> devices;
  final String? source;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final localizations = AppLocalizations.of(context)!;
    final names = devices.join(' · ');
    final sourceLine = source == null
        ? null
        : localizations.media_source_named(source!);

    Widget line(String text, TextStyle style) =>
        Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: style);

    return MediaPressButton(
      label: [localizations.media_playing_on, names, ?sourceLine].join(', '),
      onTap: onTap,
      background: neutrals.surfaceCard,
      shape: _cardShape(neutrals.borderLight),
      child: Padding(
        padding: EdgeInsets.all(AppSpacings.scale(MediaViewMetrics.rowGap)),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: AppSpacings.scale(3),
          children: [
            line(
              localizations.media_playing_on.toUpperCase(),
              _textStyle(
                10,
                neutrals.textSecondary,
                weight: FontWeight.w700,
              ).copyWith(letterSpacing: AppSpacings.scale(0.6)),
            ),
            line(
              names,
              _textStyle(12, neutrals.textPrimary, weight: FontWeight.w500),
            ),
            if (sourceLine != null)
              line(sourceLine, _textStyle(10, neutrals.textSecondary)),
          ],
        ),
      ),
    );
  }
}

// =============================================================================
// STEPS
// =============================================================================

/// An activity that starts, or started with a problem: the title, its steps,
/// and after a problem Details and Retry.
class MediaStepsPanel extends StatelessWidget {
  const MediaStepsPanel({
    super.key,
    required this.data,
    required this.onDetails,
    required this.onRetry,
    this.sizeClass,
  });

  final MediaViewData data;
  final VoidCallback onDetails;

  /// Null while a request runs.
  final VoidCallback? onRetry;
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final neutrals = Theme.of(context).neutrals;
    final resolvedClass = sizeClass ?? locator<ScreenService>().sizeClass;
    final hasProblem = data.status == MediaViewStatus.problem;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: AppSpacings.scale(MediaViewMetrics.heroGapFor(resolvedClass)),
      children: [
        Semantics(
          header: true,
          liveRegion: true,
          child: Text(
            mediaStepsTitle(localizations, data),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: _textStyle(
              MediaViewMetrics.stepsTitleFor(resolvedClass),
              neutrals.textPrimary,
              weight: FontWeight.w500,
            ),
          ),
        ),
        Expanded(
          child: ListView.separated(
            primary: false,
            padding: EdgeInsets.zero,
            itemCount: data.steps.length,
            separatorBuilder: (_, _) =>
                SizedBox(height: AppSpacings.scale(MediaViewMetrics.stepGap)),
            itemBuilder: (_, index) =>
                _StepRow(step: data.steps[index], sizeClass: resolvedClass),
          ),
        ),
        if (hasProblem)
          Row(
            spacing: AppSpacings.scale(MediaViewMetrics.rowGap),
            children: [
              if (data.hasDetails)
                Expanded(
                  child: AppDialogButton(
                    label: localizations.media_details,
                    onTap: onDetails,
                    sizeClass: resolvedClass,
                  ),
                ),
              Expanded(
                child: AppDialogButton(
                  label: localizations.media_activity_retry,
                  primary: true,
                  onTap: onRetry,
                  sizeClass: resolvedClass,
                ),
              ),
            ],
          ),
      ],
    );
  }
}

class _StepRow extends StatelessWidget {
  const _StepRow({required this.step, required this.sizeClass});

  final MediaStepData step;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final warning = theme.status(AppStatus.warning);
    final l = AppLocalizations.of(context)!;
    final isWarning = step.state == MediaStepState.noAnswer;

    final (IconData icon, Color color, String status) = switch (step.state) {
      MediaStepState.done => (
        MdiIcons.check,
        theme.status(AppStatus.ok).text,
        l.media_step_done,
      ),
      MediaStepState.working => (
        MdiIcons.refresh,
        theme.domain(ThemeColors.media).base,
        l.media_step_working,
      ),
      MediaStepState.waiting => (
        MdiIcons.clockOutline,
        neutrals.textSecondary,
        l.media_step_waiting,
      ),
      MediaStepState.noAnswer => (
        MdiIcons.alertOutline,
        warning.text,
        l.media_step_no_answer,
      ),
      MediaStepState.skipped => (
        MdiIcons.clockOutline,
        neutrals.textSecondary,
        l.media_step_skipped,
      ),
    };

    return Semantics(
      container: true,
      label: '${step.label}, $status',
      excludeSemantics: true,
      child: Container(
        height: AppSpacings.scale(MediaViewMetrics.stepFor(sizeClass)),
        padding: EdgeInsets.symmetric(
          horizontal: AppSpacings.scale(MediaViewMetrics.stepPadding),
        ),
        decoration: BoxDecoration(
          color: isWarning ? warning.soft : neutrals.fillLight,
          borderRadius: BorderRadius.circular(AppBorderRadius.base),
        ),
        child: LayoutBuilder(
          builder: (context, constraints) => Row(
            spacing: AppSpacings.scale(MediaViewMetrics.rowGap),
            children: [
              Icon(
                icon,
                size: AppSpacings.scale(MediaViewMetrics.stepIcon),
                color: color,
              ),
              Expanded(
                child: Text(
                  step.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: _textStyle(
                    12,
                    neutrals.textPrimary,
                    weight: FontWeight.w500,
                  ),
                ),
              ),
              ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: constraints.maxWidth * MediaViewMetrics.statusShare,
                ),
                child: Text(
                  status,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: _textStyle(10, color, weight: FontWeight.w500),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// =============================================================================
// SHARED PARTS
// =============================================================================

/// A pressable surface with one label for screen readers.
class MediaPressButton extends StatelessWidget {
  const MediaPressButton({
    super.key,
    required this.label,
    required this.onTap,
    required this.background,
    required this.shape,
    required this.child,
    this.width,
    this.height,
    this.selected,
  });

  final String label;

  /// Null disables it.
  final VoidCallback? onTap;
  final Color background;
  final ShapeBorder shape;
  final Widget child;

  /// In design px.
  final double? width;
  final double? height;
  final bool? selected;

  @override
  Widget build(BuildContext context) {
    final width = this.width;
    final height = this.height;
    final onTap = this.onTap == null
        ? null
        : () {
            HapticFeedback.lightImpact();
            this.onTap!();
          };

    return Semantics(
      container: true,
      button: true,
      enabled: onTap != null,
      selected: selected,
      label: label,
      excludeSemantics: true,
      onTap: onTap,
      child: SizedBox(
        width: width == null ? null : AppSpacings.scale(width),
        height: height == null ? null : AppSpacings.scale(height),
        child: Material(
          color: background,
          shape: shape,
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            customBorder: shape,
            child: width == null ? child : Center(child: child),
          ),
        ),
      ),
    );
  }
}

/// Gives [child] at least the height there is, and scrolls it when it needs
/// more.
class _FillScroll extends StatelessWidget {
  const _FillScroll({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) => SingleChildScrollView(
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: constraints.maxHeight),
        child: child,
      ),
    ),
  );
}

/// The first load: a card and three rows (spec §7).
class _MediaSkeleton extends StatelessWidget {
  const _MediaSkeleton({required this.sizeClass});

  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final row = AppSpacings.scale(MediaViewMetrics.skeletonRow);

    return Semantics(
      container: true,
      liveRegion: true,
      label: AppLocalizations.of(context)!.state_loading,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: AppSpacings.scale(MediaViewMetrics.gapFor(sizeClass)),
        children: [
          Expanded(
            child: ExcludeSemantics(
              child: BaseCard(sizeClass: sizeClass, child: const SizedBox()),
            ),
          ),
          SkeletonBlock(height: row),
          SkeletonBlock(height: row),
          FractionallySizedBox(
            alignment: AlignmentDirectional.centerStart,
            widthFactor: MediaViewMetrics.skeletonLastShare,
            child: SkeletonBlock(height: row),
          ),
        ],
      ),
    );
  }
}

/// A state template in a card that fills the body, centred.
class _MediaStateCard extends StatelessWidget {
  const _MediaStateCard({required this.sizeClass, required this.child});

  final ScreenSizeClass sizeClass;
  final Widget child;

  @override
  Widget build(BuildContext context) => BaseCard(
    width: double.infinity,
    sizeClass: sizeClass,
    child: _FillScroll(child: Center(child: child)),
  );
}
