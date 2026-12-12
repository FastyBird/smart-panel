import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_cs.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/media_activity/media_activity.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/media_activity_service.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/media_view_builder.dart';
import 'package:flutter_test/flutter_test.dart';

final _en = AppLocalizationsEn();

const _names = {'tv': 'TV', 'bar': 'Soundbar'};

MediaLabels _labels({String? roomName}) => MediaLabels(
  l: _en,
  nameOf: (id) => _names[id],
  inputOf: (input) => input == 'hdmi1' ? 'HDMI 1' : input,
  roomName: roomName,
);

MediaEndpointModel _endpoint(
  String device,
  MediaEndpointType type, {
  Map<String, dynamic> links = const {},
}) => MediaEndpointModel(
  endpointId: '$device-$type',
  spaceId: 'room',
  deviceId: device,
  type: type,
  name: '$device endpoint',
  capabilities: const MediaCapabilitiesModel(volume: true, playback: true),
  links: MediaLinksModel(raw: links),
);

final _targets = ActiveControlTargets(
  displayTarget: _endpoint('tv', MediaEndpointType.display),
  volumeTarget: _endpoint('bar', MediaEndpointType.audioOutput),
  playbackTarget: _endpoint('bar', MediaEndpointType.audioOutput),
  remoteTarget: _endpoint('tv', MediaEndpointType.remoteTarget),
);

const _composition = [
  MediaCompositionEntry(
    role: MediaCompositionRole.display,
    deviceId: 'tv',
    endpointName: 'tv endpoint',
  ),
  MediaCompositionEntry(
    role: MediaCompositionRole.audio,
    deviceId: 'bar',
    endpointName: 'bar endpoint',
  ),
  MediaCompositionEntry(
    role: MediaCompositionRole.source,
    deviceId: 'bar',
    endpointName: 'bar endpoint',
  ),
];

MediaActiveStateModel _state(
  MediaActivationState state, {
  MediaActivityKey? activity = MediaActivityKey.watch,
  List<MediaStepFailureModel> failures = const [],
  List<String> warnings = const [],
  List<MediaActivationPlanStepModel> steps = const [],
}) => MediaActiveStateModel(
  spaceId: 'room',
  activityKey: activity,
  state: state,
  lastResult: MediaActivityLastResultModel(
    failures: failures,
    stepsFailed: failures.length,
  ),
  warnings: warnings,
  planSteps: steps,
);

MediaStepFailureModel _failure(String? device, {int step = 0, String? label}) =>
    MediaStepFailureModel(
      stepIndex: step,
      critical: false,
      reason: 'x',
      targetDeviceId: device,
      label: label,
    );

MediaViewData _build(
  MediaActiveStateModel? state, {
  MediaPlaybackSnapshot playback = const MediaPlaybackSnapshot(),
  Set<String> offline = const {},
  MediaViewStatus? status,
  bool hasRemote = true,
  String? input,
  ActiveControlTargets? targets,
}) => buildMediaViewData(
  labels: _labels(),
  state: state,
  activities: MediaActivityKey.values,
  targets: targets ?? _targets,
  composition: _composition,
  playback: playback,
  isOnline: (id) => !offline.contains(id),
  status: status,
  hasRemote: hasRemote,
  input: input,
);

void main() {
  group('buildMediaViewData', () {
    test('a running activity shows what plays, on what and how loud', () {
      final data = _build(
        _state(MediaActivationState.active),
        playback: const MediaPlaybackSnapshot(
          volume: 34,
          state: 'playing',
          track: 'Planet Earth III',
          artist: 'BBC',
          album: 'Episode 2',
          position: 84,
          duration: 228,
        ),
        input: 'hdmi1',
      );

      expect(data.status, MediaViewStatus.active);
      expect(data.activity, MediaActivityKey.watch);
      expect(data.activities, isNot(contains(MediaActivityKey.off)));
      expect(data.nowPlaying.title, 'Planet Earth III');
      expect(data.nowPlaying.line, 'BBC · Episode 2');
      expect(data.nowPlaying.hasProgress, isTrue);
      expect(data.volume?.value, 34);
      expect(data.volume?.canMute, isFalse);
      // The soundbar gives both the sound and the source.
      expect(data.devices, ['TV', 'Soundbar']);
      expect(data.source, 'HDMI 1');
      expect(data.remoteName, 'TV');
      expect(mediaStateLine(_en, data), 'Watch · TV and Soundbar');
      expect(data.hasDetails, isFalse);
    });

    test('the gateway states map to what the view shows', () {
      for (final (state, activity, expected) in [
        (MediaActivationState.deactivated, null, MediaViewStatus.off),
        (
          MediaActivationState.active,
          MediaActivityKey.off,
          MediaViewStatus.off,
        ),
        (
          MediaActivationState.deactivating,
          MediaActivityKey.off,
          MediaViewStatus.turningOff,
        ),
        (
          MediaActivationState.activating,
          MediaActivityKey.watch,
          MediaViewStatus.starting,
        ),
        (
          MediaActivationState.failed,
          MediaActivityKey.watch,
          MediaViewStatus.problem,
        ),
        (MediaActivationState.failed, null, MediaViewStatus.problem),
      ]) {
        expect(
          _build(_state(state, activity: activity)).status,
          expected,
          reason: '$state $activity',
        );
      }
      expect(_build(null).status, MediaViewStatus.off);
    });

    test('a blocked page shows nothing of the activity', () {
      final data = _build(
        _state(MediaActivationState.active),
        status: MediaViewStatus.blocked,
      );

      expect(data.status, MediaViewStatus.blocked);
      expect(data.isOn, isFalse);
      expect(data.volume, isNull);
      expect(data.transport, isEmpty);
    });

    test('each device that did not answer counts once', () {
      final data = _build(
        _state(
          MediaActivationState.active,
          failures: [_failure('bar'), _failure('bar', step: 1)],
        ),
        offline: {'tv'},
      );

      expect(data.noAnswer, 1);
      expect(data.offline, 1);
      expect(mediaStateLine(_en, data), 'Watch · 1 device did not answer');
      expect(data.hasDetails, isTrue);
    });

    test('an offline device counts while the activity runs', () {
      expect(
        mediaStateLine(
          _en,
          _build(_state(MediaActivationState.active), offline: {'bar'}),
        ),
        'Watch · 1 device offline',
      );
      expect(
        _build(
          _state(MediaActivationState.activating),
          offline: {'bar'},
        ).offline,
        0,
      );
    });

    test('only a warning that says something new is a problem', () {
      bool hasNotes(String warning) => _build(
        _state(MediaActivationState.active, warnings: [warning]),
      ).hasNotes;

      expect(hasNotes('Step 2: no answer'), isFalse);
      expect(hasNotes('Paused playback on Radio'), isFalse);
      expect(hasNotes('The display has no such input'), isTrue);
    });

    test('a remote that takes no keys is not offered', () {
      expect(
        _build(
          _state(MediaActivationState.active),
          hasRemote: false,
        ).remoteName,
        isNull,
      );
    });

    test('a failed turn-off says so', () {
      final data = _build(_state(MediaActivationState.failed, activity: null));

      expect(mediaStateLine(_en, data), 'Media did not turn off');
    });
  });

  group('mediaTransport', () {
    List<MediaTransport> transport(String? state, Set<String> commands) =>
        mediaTransport(MediaPlaybackSnapshot(state: state, commands: commands));
    const all = MediaPlaybackSnapshot.defaultCommands;

    test('the middle button pauses what plays and plays what does not', () {
      expect(transport('playing', all), [
        MediaTransport.previous,
        MediaTransport.pause,
        MediaTransport.next,
      ]);
      for (final state in ['paused', 'stopped', null]) {
        expect(transport(state, all)[1], MediaTransport.play);
      }
    });

    test('only the commands the device takes', () {
      expect(transport('playing', {'play', 'stop'}), [MediaTransport.stop]);
      expect(transport('paused', {'pause'}), [MediaTransport.pause]);
      expect(transport('playing', {'next'}), [MediaTransport.next]);
      expect(transport('playing', {}), isEmpty);
    });
  });

  group('steps', () {
    test('the gateway\'s labels are translated', () {
      String label(String text) =>
          mediaStepLabel(_labels(roomName: 'Living room'), text);

      expect(label('Power on Living room TV (Display)'), 'Turn on TV');
      expect(label('Set display input to hdmi1'), 'Set the input to HDMI 1');
      expect(label('Set input to hdmi1'), 'Set the input to HDMI 1');
      expect(label('Set volume to 25%'), 'Set the volume to 25 %');
      expect(label('Step 3'), 'Step 3');
      expect(label('Something else'), 'Something else');
    });

    test('a failure without known steps shows what did not answer', () {
      final steps = mediaSteps(
        _labels(),
        _state(
          MediaActivationState.failed,
          failures: [
            _failure('bar', label: 'Power on Soundbar'),
            _failure('tv'),
            _failure(null),
          ],
        ),
      );

      expect(steps.map((step) => step.label), ['Turn on Soundbar', 'TV']);
      expect(steps.map((step) => step.state).toSet(), {
        MediaStepState.noAnswer,
      });
    });

    test('a failure of the gateway itself has a row of its own', () {
      final state = _state(
        MediaActivationState.failed,
        failures: [_failure(null)],
      );

      expect(
        mediaOutcomeRows(
          _labels(),
          state,
        ).map((row) => (row.label, row.status)),
        [('The gateway could not finish', null)],
      );
      expect(_build(state).hasDetails, isTrue);
    });

    test('an activity the gateway refused did not start', () {
      MediaViewData failed({MediaStepStatus? step, int? stepsTotal}) => _build(
        MediaActiveStateModel(
          spaceId: 'room',
          activityKey: MediaActivityKey.watch,
          state: MediaActivationState.failed,
          lastResult: stepsTotal == null
              ? null
              : MediaActivityLastResultModel(
                  stepsTotal: stepsTotal,
                  failures: [_failure(null)],
                ),
          planSteps: [
            if (step != null)
              MediaActivationPlanStepModel(
                index: 0,
                label: 'Power on TV',
                status: step,
              ),
          ],
        ),
      );

      expect(failed().started, isFalse);
      expect(failed(step: MediaStepStatus.skipped).started, isFalse);
      expect(failed(step: MediaStepStatus.failed).started, isTrue);
      expect(mediaStateLine(_en, failed()), 'Watch did not start');
      // The gateway failed on a plan without a single step.
      expect(failed(stepsTotal: 0).started, isFalse);
      expect(mediaStateLine(_en, failed(stepsTotal: 0)), 'Watch did not start');
      // Or on its own, before or after any of its steps.
      expect(failed(stepsTotal: 1).started, isFalse);
      expect(
        mediaStateLine(_en, failed(stepsTotal: 1)),
        'Watch: start not confirmed',
      );
      expect(
        failed(stepsTotal: 1, step: MediaStepStatus.succeeded).started,
        isTrue,
      );
    });

    test('a step that succeeded or a device that failed did start it', () {
      MediaViewData failed(MediaActivityLastResultModel result) => _build(
        MediaActiveStateModel(
          spaceId: 'room',
          activityKey: MediaActivityKey.watch,
          state: MediaActivationState.failed,
          lastResult: result,
        ),
      );

      expect(
        failed(
          const MediaActivityLastResultModel(stepsTotal: 2, stepsSucceeded: 1),
        ).started,
        isTrue,
      );
      final deviceFailed = failed(
        MediaActivityLastResultModel(stepsTotal: 2, failures: [_failure('tv')]),
      );
      expect(deviceFailed.started, isTrue);
      expect(deviceFailed.isUnconfirmed, isFalse);
    });

    test(
      'after a failure of the gateway only the steps reported are known',
      () {
        final state = MediaActiveStateModel(
          spaceId: 'room',
          activityKey: MediaActivityKey.watch,
          state: MediaActivationState.failed,
          lastResult: MediaActivityLastResultModel(
            stepsTotal: 3,
            failures: [_failure(null)],
          ),
          planSteps: const [
            MediaActivationPlanStepModel(
              index: 0,
              label: 'Power on TV',
              status: MediaStepStatus.succeeded,
            ),
            MediaActivationPlanStepModel(
              index: 1,
              label: 'Power on Soundbar',
              status: MediaStepStatus.executing,
            ),
            MediaActivationPlanStepModel(index: 2, label: 'Set volume to 25%'),
          ],
        );

        expect(
          mediaOutcomeRows(
            _labels(),
            state,
          ).map((row) => (row.label, row.status)),
          [('Turn on TV', 'Done'), ('The gateway could not finish', null)],
        );
      },
    );

    test('a request without an answer is not confirmed', () {
      MediaViewData unconfirmed(
        MediaActivityKey? activity, [
        List<MediaStepStatus> steps = const [],
      ]) => _build(
        MediaActiveStateModel(
          spaceId: 'room',
          activityKey: activity,
          state: MediaActivationState.failed,
          isUnconfirmed: true,
          planSteps: [
            for (final (index, status) in steps.indexed)
              MediaActivationPlanStepModel(
                index: index,
                label: 'Step ${index + 1}',
                status: status,
              ),
          ],
        ),
      );

      final waiting = unconfirmed(MediaActivityKey.watch, [
        MediaStepStatus.pending,
      ]);
      expect(mediaStateLine(_en, waiting), 'Watch: start not confirmed');
      expect(waiting.steps, isEmpty);
      expect(
        mediaStateLine(_en, unconfirmed(null)),
        'Turning off not confirmed',
      );

      // A step the gateway reported did start it. Only those that ended are
      // known.
      final underway = unconfirmed(MediaActivityKey.watch, [
        MediaStepStatus.succeeded,
        MediaStepStatus.failed,
        MediaStepStatus.executing,
        MediaStepStatus.pending,
      ]);
      expect(mediaStateLine(_en, underway), 'Watch started with a problem');
      expect(underway.steps.map((step) => step.state), [
        MediaStepState.done,
        MediaStepState.noAnswer,
      ]);
    });

    test('the details list every step and what else was reported', () {
      final rows = mediaOutcomeRows(
        _labels(),
        _state(
          MediaActivationState.active,
          warnings: ['Step 2: no answer', 'The display has no such input'],
          steps: const [
            MediaActivationPlanStepModel(
              index: 0,
              label: 'Power on TV',
              status: MediaStepStatus.succeeded,
            ),
            MediaActivationPlanStepModel(
              index: 1,
              label: 'Set volume to 25%',
              status: MediaStepStatus.failed,
            ),
          ],
        ),
      );

      expect(rows.map((row) => (row.label, row.status, row.outcome)), [
        ('Turn on TV', 'Done', AppOutcome.completed),
        ('Set the volume to 25 %', 'No answer', AppOutcome.failed),
        ('The display has no such input', null, AppOutcome.partial),
      ]);
    });
  });

  group('copy', () {
    test('device names read as a sentence', () {
      expect(mediaDeviceNames(_en, []), '');
      expect(mediaDeviceNames(_en, ['TV']), 'TV');
      expect(mediaDeviceNames(_en, ['TV', 'Bar']), 'TV and Bar');
      expect(mediaDeviceNames(_en, ['TV', 'Box', 'Bar']), 'TV, Box and Bar');
    });

    test('times', () {
      expect(mediaTimeText(84), '01:24');
      expect(mediaTimeText(3723.9), '1:02:03');
      expect(mediaTimeText(-5), '00:00');
    });

    test('counts in the Czech plural forms', () {
      final cs = AppLocalizationsCs();

      expect({
        for (final n in [1, 2, 5]) cs.media_no_answer(n),
      }, hasLength(3));
    });
  });
}
