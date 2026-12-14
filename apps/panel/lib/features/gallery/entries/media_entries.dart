import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_scope.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_sections.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/media_activity/media_activity.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_view.dart';
import 'package:flutter/material.dart';

/// DR-16: the Media view's now playing, activities and steps.
const List<GalleryEntry> mediaEntries = [
  GalleryEntry(
    title: 'Now playing: playing, with a device that did not answer',
    builder: _nowPlaying,
  ),
  GalleryEntry(
    title: 'Transport and volume: playing, paused, muted',
    builder: _controls,
  ),
  GalleryEntry(
    title: 'Activities: tiles, the picker while nothing plays, playing on',
    builder: _activities,
  ),
  GalleryEntry(
    title: 'Activity steps: starting, started with a problem',
    builder: _steps,
  ),
];

const _keys = [
  MediaActivityKey.watch,
  MediaActivityKey.listen,
  MediaActivityKey.gaming,
  MediaActivityKey.background,
];

ScreenSizeClass _class(BuildContext context) =>
    GalleryScope.of(context).sizeClass;

Widget _column(List<Widget> children) => Align(
  alignment: AlignmentDirectional.topStart,
  child: ConstrainedBox(
    constraints: BoxConstraints(maxWidth: AppSpacings.scale(400)),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: AppSpacings.pMd,
      children: children,
    ),
  ),
);

/// The panels fill the hero they are in: here, [height] design px.
Widget _box(double height, Widget child) =>
    SizedBox(height: AppSpacings.scale(height), child: child);

void _none() {}

Widget _nowPlaying(BuildContext context) {
  Widget panel({int noAnswer = 0}) => _box(
    240,
    MediaNowPlayingPanel(
      data: MediaViewData(
        status: MediaViewStatus.active,
        activity: MediaActivityKey.watch,
        nowPlaying: const MediaNowPlaying(
          title: 'Planet Earth III',
          line: 'BBC · Episode 2',
          position: 84,
          duration: 228,
        ),
        transport: const [
          MediaTransport.previous,
          MediaTransport.pause,
          MediaTransport.next,
        ],
        volume: const MediaVolumeData(value: 34, canMute: true),
        devices: const ['TV', 'Soundbar'],
        noAnswer: noAnswer,
      ),
      onTransport: (_) {},
      onSeek: (_) {},
      onSeekBy: (_) {},
      onVolume: (_) {},
      onMute: _none,
      onDetails: _none,
      sizeClass: _class(context),
    ),
  );

  return _column([panel(), panel(noAnswer: 1)]);
}

Widget _controls(BuildContext context) => _column([
  for (final primary in [MediaTransport.pause, MediaTransport.play])
    MediaTransportRow(
      buttons: [MediaTransport.previous, primary, MediaTransport.next],
      onPressed: (_) {},
      sizeClass: _class(context),
    ),
  for (final muted in [false, true])
    MediaVolumeRow(
      volume: MediaVolumeData(value: 34, muted: muted, canMute: true),
      onChanged: (_) {},
      onMute: _none,
    ),
]);

Widget _activities(BuildContext context) => _column([
  for (final landscape in [true, false])
    MediaActivityTiles(
      activities: _keys,
      selected: MediaActivityKey.watch,
      onSelected: (_) {},
      landscape: landscape,
      sizeClass: _class(context),
    ),
  _box(
    160,
    MediaActivityPicker(
      activities: _keys,
      onSelected: (_) {},
      sizeClass: _class(context),
    ),
  ),
  const MediaPlayingOnCard(
    devices: ['TV', 'Soundbar'],
    source: 'HDMI 1',
    onTap: _none,
  ),
]);

Widget _steps(BuildContext context) {
  Widget panel(MediaViewStatus status, MediaStepState last) => _box(
    260,
    MediaStepsPanel(
      data: MediaViewData(
        status: status,
        activity: MediaActivityKey.watch,
        steps: [
          const MediaStepData(label: 'Turn on TV', state: MediaStepState.done),
          MediaStepData(
            label: 'Turn on Soundbar',
            state: status == MediaViewStatus.problem
                ? MediaStepState.noAnswer
                : MediaStepState.working,
          ),
          MediaStepData(label: 'Set the input to HDMI 1', state: last),
        ],
        hasDetails: true,
      ),
      onDetails: _none,
      onRetry: _none,
      sizeClass: _class(context),
    ),
  );

  return _column([
    panel(MediaViewStatus.starting, MediaStepState.waiting),
    panel(MediaViewStatus.problem, MediaStepState.skipped),
  ]);
}
