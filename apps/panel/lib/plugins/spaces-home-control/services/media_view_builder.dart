// Turns a room's media activity into what the Media view draws.

import 'package:flutter/foundation.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/core/widgets/outcome_details_sheet.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/utils/lighting.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/media_activity/media_activity.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/media_activity_service.dart';

/// What the devices of the running activity report, plus what the panel just
/// asked of them.
@immutable
class MediaPlaybackSnapshot {
  const MediaPlaybackSnapshot({
    this.volume = 0,
    this.muted = false,
    this.state,
    this.track,
    this.artist,
    this.album,
    this.position,
    this.duration,
    this.canSeek = false,
    this.commands = defaultCommands,
  });

  /// The commands of a device that does not list its own.
  static const Set<String> defaultCommands = {
    'play',
    'pause',
    'stop',
    'previous',
    'next',
  };

  /// From 0 to 100.
  final int volume;
  final bool muted;

  /// 'playing', 'paused' or 'stopped'; null while not known.
  final String? state;
  final String? track;
  final String? artist;
  final String? album;

  /// In seconds.
  final double? position;
  final double? duration;
  final bool canSeek;

  /// The playback commands the device takes.
  final Set<String> commands;
}

/// The words of the view: the language, and the names of devices and inputs.
@immutable
class MediaLabels {
  const MediaLabels({
    required this.l,
    required this.nameOf,
    required this.inputOf,
    this.roomName,
  });

  final AppLocalizations l;

  /// Names a device; null for one the panel does not know.
  final String? Function(String deviceId) nameOf;

  /// Names an input ("hdmi1" to "HDMI 1").
  final String Function(String input) inputOf;

  /// Dropped from the front of device names: the page is already the room's.
  final String? roomName;
}

/// Builds the view's data for [state].
///
/// - [status] is set while the page has nothing to show for [state]: it
///   loads, failed, has no devices or no live connection.
/// - [input] is the running input, and [isOnline] says whether a device is
///   connected.
/// - [hasRemote] says whether the remote device takes any key.
MediaViewData buildMediaViewData({
  required MediaLabels labels,
  required MediaActiveStateModel? state,
  required List<MediaActivityKey> activities,
  required ActiveControlTargets targets,
  required List<MediaCompositionEntry> composition,
  required MediaPlaybackSnapshot playback,
  required bool Function(String deviceId) isOnline,
  MediaViewStatus? status,
  String? input,
  bool hasDevices = true,
  bool hasRemote = true,
}) {
  final startable = [
    for (final activity in activities)
      if (activity != MediaActivityKey.off) activity,
  ];
  final resolvedStatus = status ?? _statusFor(state);

  if (status != null ||
      state == null ||
      resolvedStatus == MediaViewStatus.off ||
      resolvedStatus == MediaViewStatus.turningOff) {
    return MediaViewData(
      status: resolvedStatus,
      activities: startable,
      hasDevices: hasDevices,
    );
  }

  final deviceIds = {for (final entry in composition) entry.deviceId};
  final isActive = resolvedStatus == MediaViewStatus.active;
  final remote = targets.remoteTarget;
  final volume = targets.volumeTarget;

  return MediaViewData(
    status: resolvedStatus,
    activity: state.activityKey == MediaActivityKey.off
        ? null
        : state.activityKey,
    activities: startable,
    started: _hasStarted(state),
    isUnconfirmed: state.isUnconfirmed || _isStartUnknown(state),
    steps: mediaSteps(labels, state),
    nowPlaying: MediaNowPlaying(
      title: _orNull(playback.track),
      line: _orNull(
        [
          playback.artist,
          playback.album,
        ].whereType<String>().where((part) => part.isNotEmpty).join(' · '),
      ),
      position: playback.position,
      duration: playback.duration,
      canSeek: playback.canSeek,
    ),
    transport: isActive && targets.hasPlayback
        ? mediaTransport(playback)
        : const [],
    volume: isActive && volume != null
        ? MediaVolumeData(
            value: playback.volume.clamp(0, 100),
            muted: playback.muted,
            canMute: volume.links.mutePropertyId != null,
          )
        : null,
    devices: [
      for (final id in deviceIds)
        labels.nameOf(id) ??
            composition.firstWhere((e) => e.deviceId == id).endpointName,
    ],
    source: input == null ? null : labels.inputOf(input),
    noAnswer: _silentDevices(state).length,
    offline: isActive ? deviceIds.where((id) => !isOnline(id)).length : 0,
    hasNotes:
        isActive &&
        (_notes(state).isNotEmpty || (state.lastResult?.hasWarnings ?? false)),
    remoteName: remote == null || !hasRemote
        ? null
        : labels.nameOf(remote.deviceId) ?? remote.name,
    hasDevices: hasDevices,
    hasDetails: mediaOutcomeRows(labels, state).isNotEmpty,
  );
}

String? _orNull(String? text) => text == null || text.isEmpty ? null : text;

MediaViewStatus _statusFor(MediaActiveStateModel? state) {
  if (state == null) return MediaViewStatus.off;
  final hasActivity =
      state.activityKey != null && state.activityKey != MediaActivityKey.off;

  return switch (state.state) {
    MediaActivationState.deactivated => MediaViewStatus.off,
    MediaActivationState.deactivating => MediaViewStatus.turningOff,
    // Without an activity this is a failed turn-off.
    MediaActivationState.failed => MediaViewStatus.problem,
    MediaActivationState.activating =>
      hasActivity ? MediaViewStatus.starting : MediaViewStatus.off,
    MediaActivationState.active =>
      hasActivity ? MediaViewStatus.active : MediaViewStatus.off,
  };
}

/// Previous, one primary button, next. The primary pauses what plays (stops
/// it where the device cannot pause) and plays everything else.
List<MediaTransport> mediaTransport(MediaPlaybackSnapshot playback) {
  final commands = playback.commands;
  final isPlaying = playback.state == 'playing';
  final primary = [
    if (isPlaying && commands.contains('pause')) MediaTransport.pause,
    if (isPlaying && commands.contains('stop')) MediaTransport.stop,
    if (commands.contains('play')) MediaTransport.play,
    if (commands.contains('pause')) MediaTransport.pause,
    if (commands.contains('stop')) MediaTransport.stop,
  ].firstOrNull;

  return [
    if (commands.contains('previous')) MediaTransport.previous,
    ?primary,
    if (commands.contains('next')) MediaTransport.next,
  ];
}

/// Whether any step of [state]'s activity is known to have run: one that
/// succeeded, or a device's own failure. The gateway can refuse an activity
/// before its first step, or fail on its own before or after any.
bool _hasStarted(MediaActiveStateModel state) {
  final result = state.lastResult;

  return !state.isFailed ||
      (result?.stepsSucceeded ?? 0) > 0 ||
      (result?.failures ?? const <MediaStepFailureModel>[]).any(
        (failure) => failure.targetDeviceId != null,
      ) ||
      state.planSteps.any(
        (step) =>
            step.status != MediaStepStatus.pending &&
            step.status != MediaStepStatus.skipped,
      );
}

/// The gateway failed on its own, on a plan with steps, and the panel heard
/// of none of them: whether any ran is not known.
bool _isStartUnknown(MediaActiveStateModel state) =>
    state.isFailed &&
    (state.lastResult?.stepsTotal ?? 0) > 0 &&
    !_hasStarted(state);

/// The devices of [state]'s activity that did not answer.
Set<String> _silentDevices(MediaActiveStateModel state) =>
    state.isActive || state.isFailed
    ? {
        for (final failure
            in state.lastResult?.failures ?? const <MediaStepFailureModel>[])
          ?failure.targetDeviceId,
      }
    : const {};

// =============================================================================
// STEPS AND DETAILS
// =============================================================================

/// The steps of a starting or failed activity. One that failed before the
/// panel saw its steps shows those that did not answer, and one that ended
/// without word of each step those whose outcome is known.
List<MediaStepData> mediaSteps(
  MediaLabels labels,
  MediaActiveStateModel state,
) {
  if (state.planSteps.isEmpty) {
    return [
      for (final failure
          in state.lastResult?.failures ?? const <MediaStepFailureModel>[])
        ?_failedStep(labels, failure),
    ];
  }

  return [
    for (final step in state.planSteps)
      if (state.isActivating ||
          (step.status != MediaStepStatus.pending &&
              step.status != MediaStepStatus.executing))
        MediaStepData(
          label: mediaStepLabel(labels, step.label),
          state: switch (step.status) {
            MediaStepStatus.pending => MediaStepState.waiting,
            MediaStepStatus.executing => MediaStepState.working,
            MediaStepStatus.succeeded => MediaStepState.done,
            MediaStepStatus.failed => MediaStepState.noAnswer,
            MediaStepStatus.skipped => MediaStepState.skipped,
          },
        ),
  ];
}

MediaStepData? _failedStep(MediaLabels labels, MediaStepFailureModel failure) {
  final label = failure.label;
  final deviceId = failure.targetDeviceId;
  final text = label != null
      ? mediaStepLabel(labels, label)
      : deviceId == null
      ? null
      : labels.nameOf(deviceId);

  return text == null
      ? null
      : MediaStepData(label: text, state: MediaStepState.noAnswer);
}

final RegExp _powerStep = RegExp(r'^Power on (.+)$');
final RegExp _inputStep = RegExp(r'^Set (?:\w+ )?input to (.+)$');
final RegExp _volumeStep = RegExp(r'^Set volume to (\d+)\s?%$');
final RegExp _fallbackStep = RegExp(r'^Step (\d+)$');

/// The endpoint's type at the end of its name: "Samsung TV (Display)".
final RegExp _endpointType = RegExp(
  r'\s*\((Display|Audio Output|Source|Remote Target)\)$',
);

/// The gateway's step [label], which is English, in the panel's language. A
/// label it does not know stays as it is.
String mediaStepLabel(MediaLabels labels, String label) {
  final l = labels.l;
  final power = _powerStep.firstMatch(label)?.group(1);
  if (power != null) {
    return l.media_step_power_on(
      stripRoomNameFromDevice(
        power.replaceFirst(_endpointType, ''),
        labels.roomName,
      ),
    );
  }

  final input = _inputStep.firstMatch(label)?.group(1);
  if (input != null) return l.media_step_input(labels.inputOf(input));

  final volume = _volumeStep.firstMatch(label)?.group(1);
  if (volume != null) return l.media_step_volume(volume);

  final index = _fallbackStep.firstMatch(label)?.group(1);
  if (index != null) return l.media_activation_step_fallback(int.parse(index));

  return label;
}

/// The gateway repeats each failed step among the warnings: "Step 2: …".
final RegExp _stepWarning = RegExp(r'^Step \d+: ');

/// Not a problem: what played before was paused for this activity.
final RegExp _pausedWarning = RegExp(r'^Paused playback on ');

/// What the gateway reported about [state], besides its steps.
List<String> _notes(MediaActiveStateModel state) => [
  for (final warning in state.warnings)
    if (!_stepWarning.hasMatch(warning) && !_pausedWarning.hasMatch(warning))
      warning,
];

/// Whether something failed that is no step of [state]'s activity.
bool _gatewayFailed(MediaActiveStateModel state) =>
    (state.isActive || state.isFailed) &&
    (state.lastResult?.failures ?? const <MediaStepFailureModel>[]).any(
      (failure) => failure.targetDeviceId == null && failure.label == null,
    );

/// The rows of the details: every step, or what did not answer, and then
/// anything else the gateway reported.
List<OutcomeDetailRow> mediaOutcomeRows(
  MediaLabels labels,
  MediaActiveStateModel state,
) => [
  for (final step in mediaSteps(labels, state))
    OutcomeDetailRow(
      icon: MdiIcons.playCircleOutline,
      label: step.label,
      outcome: switch (step.state) {
        MediaStepState.done => AppOutcome.completed,
        MediaStepState.noAnswer => AppOutcome.failed,
        MediaStepState.working || MediaStepState.waiting => AppOutcome.pending,
        MediaStepState.skipped => AppOutcome.notSupported,
      },
      status: switch (step.state) {
        MediaStepState.done => labels.l.media_step_done,
        MediaStepState.noAnswer => labels.l.media_step_no_answer,
        MediaStepState.working => labels.l.media_step_working,
        MediaStepState.waiting => labels.l.media_step_waiting,
        MediaStepState.skipped => labels.l.media_step_skipped,
      },
    ),
  if (_gatewayFailed(state))
    OutcomeDetailRow(
      icon: MdiIcons.alertOutline,
      label: labels.l.media_gateway_error,
      outcome: AppOutcome.failed,
    ),
  for (final note in _notes(state))
    OutcomeDetailRow(
      icon: MdiIcons.alertOutline,
      label: note,
      outcome: AppOutcome.partial,
    ),
];
