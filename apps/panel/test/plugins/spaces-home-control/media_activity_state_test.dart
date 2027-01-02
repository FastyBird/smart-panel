import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot_domains.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/media_activity/media_activity.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/media_activity.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class _Dio extends Mock implements Dio {}

const _base = '/modules/spaces/spaces/room/media';

Response<dynamic> _ok(Object? data) => Response(
  requestOptions: RequestOptions(),
  statusCode: 200,
  data: {'data': data},
);

/// A request that failed with [status]; null got no answer.
DioException _error(int? status) => DioException(
  requestOptions: RequestOptions(),
  response: status == null
      ? null
      : Response(requestOptions: RequestOptions(), statusCode: status),
);

Map<String, dynamic> _failure(int step, {bool critical = false}) => {
  'step_index': step,
  'critical': critical,
  'reason': 'no answer',
  'target_device_id': 'bar',
};

Map<String, dynamic> _summary(
  List<Map<String, dynamic>> failures, {
  int total = 3,
}) => {
  'steps_total': total,
  'steps_succeeded': total - failures.length,
  'steps_failed': failures.length,
  'failures': failures,
};

Map<String, dynamic> _event(
  String state, {
  String activity = 'watch',
  List<String> steps = const [],
  Map<String, dynamic>? summary,
}) => {
  'activity_key': activity,
  'state': state,
  if (steps.isNotEmpty)
    'steps': [
      for (final (index, label) in steps.indexed)
        {'index': index, 'label': label},
    ],
  'summary': ?summary,
};

void main() {
  late _Dio dio;
  late MediaActivityRepository repository;

  MediaActiveStateModel state() => repository.getActiveState('room')!;

  List<MediaStepStatus> statuses() => [
    for (final step in state().planSteps) step.status,
  ];

  setUp(() {
    dio = _Dio();
    repository = MediaActivityRepository(dio: dio);
  });

  group('websocket events', () {
    const steps = ['Power on TV', 'Power on Soundbar', 'Set volume to 25%'];

    test('a result keeps the failures it sends as a summary', () {
      repository.updateActiveState(
        'room',
        _event('active', summary: _summary([_failure(1)])),
      );

      expect(state().lastResult?.failures.single.targetDeviceId, 'bar');
    });

    test('an activity that got running keeps its steps, settled', () {
      repository
        ..updateActiveState('room', _event('activating', steps: steps))
        ..updateStepProgress('room', {'step_index': 0, 'status': 'executing'});
      expect(statuses(), [
        MediaStepStatus.executing,
        MediaStepStatus.pending,
        MediaStepStatus.pending,
      ]);

      repository.updateActiveState(
        'room',
        _event('active', summary: _summary([_failure(1)])),
      );
      expect(statuses(), [
        MediaStepStatus.succeeded,
        MediaStepStatus.failed,
        MediaStepStatus.succeeded,
      ]);
    });

    test('the steps after a critical failure were skipped', () {
      repository
        ..updateActiveState('room', _event('activating', steps: steps))
        ..updateActiveState(
          'room',
          _event('failed', summary: _summary([_failure(1, critical: true)])),
        );

      expect(statuses(), [
        MediaStepStatus.succeeded,
        MediaStepStatus.failed,
        MediaStepStatus.skipped,
      ]);
    });

    test('a plan the gateway did not run leaves no steps behind', () {
      repository
        ..updateActiveState('room', _event('activating', steps: steps))
        ..updateActiveState(
          'room',
          _event('active', summary: {'steps_total': 0}),
        );

      expect(state().planSteps, isEmpty);
    });

    test('a failure of the gateway itself is no step\'s', () {
      repository
        ..updateActiveState('room', _event('activating', steps: steps))
        ..updateStepProgress('room', {'step_index': 0, 'status': 'succeeded'})
        ..updateStepProgress('room', {'step_index': 1, 'status': 'succeeded'})
        ..updateStepProgress('room', {'step_index': 2, 'status': 'succeeded'})
        ..updateActiveState(
          'room',
          _event(
            'failed',
            summary: _summary([
              {'step_index': 0, 'critical': true, 'reason': 'database'},
            ]),
          ),
        );

      expect(statuses().toSet(), {MediaStepStatus.succeeded});
    });

    test('nor does it say how the steps not reported ended', () {
      repository
        ..updateActiveState('room', _event('activating', steps: steps))
        ..updateStepProgress('room', {'step_index': 0, 'status': 'succeeded'})
        ..updateStepProgress('room', {'step_index': 1, 'status': 'executing'})
        ..updateActiveState(
          'room',
          _event(
            'failed',
            summary: _summary([
              {'step_index': 0, 'critical': true, 'reason': 'database'},
            ]),
          ),
        );

      expect(statuses(), [
        MediaStepStatus.succeeded,
        MediaStepStatus.executing,
        MediaStepStatus.pending,
      ]);
    });

    test('a new run starts with its own plan, also an empty one', () {
      repository
        ..updateActiveState('room', _event('activating', steps: steps))
        ..updateActiveState('room', _event('active', summary: _summary([])))
        ..updateActiveState('room', _event('activating'));

      expect(state().planSteps, isEmpty);
    });

    test('another activity does not take over the steps', () {
      repository
        ..updateActiveState('room', _event('activating', steps: steps))
        ..updateActiveState('room', _event('active', activity: 'listen'));

      expect(state().planSteps, isEmpty);
    });
  });

  group('activateActivity', () {
    final en = AppLocalizationsEn();
    late Completer<Response<dynamic>> preview;
    late Completer<Response<dynamic>> activate;

    setUp(() {
      preview = Completer();
      activate = Completer();
      when(
        () => dio.post(
          '$_base/activities/watch/preview',
          data: any(named: 'data'),
        ),
      ).thenAnswer((_) => preview.future);
      when(
        () => dio.post(
          '$_base/activities/watch/activate',
          data: any(named: 'data'),
        ),
      ).thenAnswer((_) => activate.future);
    });

    Map<String, dynamic> plan(List<String> labels) => {
      'plan': [
        for (final label in labels)
          {
            'target_device_id': 'tv',
            'action': <String, dynamic>{},
            'label': label,
          },
      ],
    };

    test('starts at once, and the preview fills in the steps', () async {
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );

      expect(state().isActivating, isTrue);
      expect(state().planSteps, isEmpty);

      preview.complete(_ok(plan(['Power on TV', 'Power on Soundbar'])));
      await pumpEventQueue();
      expect(state().planSteps.map((step) => step.label), [
        'Power on TV',
        'Power on Soundbar',
      ]);

      activate.complete(
        _ok({
          'activity_key': 'watch',
          'state': 'active',
          'summary': _summary([_failure(1)], total: 2),
        }),
      );
      await done;
      expect(state().isActive, isTrue);
      // The gateway builds its plan again: the preview does not say which
      // step the result's index is. The failure names its own.
      expect(state().planSteps, isEmpty);
      expect(state().lastResult?.failures.single.targetDeviceId, 'bar');
    });

    test('the plan of the gateway\'s event settles from the result', () async {
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      preview.complete(_ok(plan(['Power on TV', 'Power on Soundbar'])));
      await pumpEventQueue();
      repository.updateActiveState(
        'room',
        _event('activating', steps: ['Power on TV', 'Power on Soundbar']),
      );

      activate.complete(
        _ok({
          'activity_key': 'watch',
          'state': 'active',
          'summary': _summary([_failure(1)], total: 2),
        }),
      );
      await done;
      expect(statuses(), [MediaStepStatus.succeeded, MediaStepStatus.failed]);
    });

    test('a late preview leaves the steps of the event alone', () async {
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      repository
        ..updateActiveState('room', _event('activating', steps: ['Event']))
        ..updateStepProgress('room', {'step_index': 0, 'status': 'succeeded'});

      preview.complete(_ok(plan(['Preview'])));
      await pumpEventQueue();
      expect(state().planSteps.single.label, 'Event');
      expect(statuses(), [MediaStepStatus.succeeded]);

      activate.complete(_ok({'activity_key': 'watch', 'state': 'active'}));
      await done;
    });

    test('a request without an answer shows how far it got', () async {
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      preview.complete(_ok(plan(['One', 'Two', 'Three'])));
      await pumpEventQueue();
      repository
        ..updateActiveState(
          'room',
          _event('activating', steps: ['One', 'Two', 'Three']),
        )
        ..updateStepProgress('room', {'step_index': 0, 'status': 'succeeded'})
        ..updateStepProgress('room', {'step_index': 1, 'status': 'executing'});

      activate.completeError(DioException(requestOptions: RequestOptions()));
      await done;
      expect(state().isFailed, isTrue);
      expect(state().isUnconfirmed, isTrue);
      // It may still go on: what was not reported stays open.
      expect(statuses(), [
        MediaStepStatus.succeeded,
        MediaStepStatus.executing,
        MediaStepStatus.pending,
      ]);

      // The gateway's late event settles it, with the failures it names.
      repository.updateActiveState(
        'room',
        _event('active', summary: _summary([_failure(1)])),
      );
      expect(state().isUnconfirmed, isFalse);
      expect(statuses(), [
        MediaStepStatus.succeeded,
        MediaStepStatus.failed,
        MediaStepStatus.succeeded,
      ]);
      expect(state().lastResult?.failures, hasLength(1));
    });

    test('only a refusal is sure not to have started', () async {
      for (final (status, isUnconfirmed) in [
        (404, false),
        (422, false),
        (408, true),
        (500, true),
        (504, true),
        (null, true),
      ]) {
        repository.clearAll();
        preview = Completer()..complete(_ok(plan(['One'])));
        activate = Completer()
          ..future.ignore()
          ..completeError(_error(status));
        await repository.activateActivity(
          'room',
          MediaActivityKey.watch,
          localizations: en,
        );

        expect(state().isFailed, isTrue, reason: '$status');
        expect(state().isUnconfirmed, isUnconfirmed, reason: '$status');
        expect(statuses(), [
          isUnconfirmed ? MediaStepStatus.pending : MediaStepStatus.skipped,
        ], reason: '$status');
      }
    });

    test('an answer the panel cannot read confirms nothing', () async {
      preview.complete(_ok(plan([])));
      activate.complete(_ok('nonsense'));
      await repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );

      expect(state().isUnconfirmed, isTrue);
    });

    test('a lost answer does not undo what the event said', () async {
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      preview.complete(_ok(plan(['One'])));
      await pumpEventQueue();
      repository.updateActiveState(
        'room',
        _event('active', summary: _summary([], total: 1)),
      );

      activate.completeError(_error(null));
      await done;
      expect(state().isActive, isTrue);
    });

    test('nor does a late refusal', () async {
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      preview.complete(_ok(plan(['One'])));
      await pumpEventQueue();
      // Someone else started another one meanwhile.
      repository.updateActiveState(
        'room',
        _event('active', activity: 'listen'),
      );

      activate.completeError(_error(409));
      await done;
      expect(state().isActive, isTrue);
      expect(state().activityKey, MediaActivityKey.listen);
    });

    test('the answer to an older request is out of date', () async {
      preview.complete(_ok(plan([])));
      final older = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      await pumpEventQueue();
      final first = activate;
      activate = Completer();
      final newer = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      await pumpEventQueue();

      first.completeError(_error(422));
      await older;
      expect(state().isActivating, isTrue);

      // Nor does an older success count.
      final third = activate;
      activate = Completer();
      final newest = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      await pumpEventQueue();
      third.complete(_ok({'activity_key': 'watch', 'state': 'failed'}));
      await newer;
      expect(state().isActivating, isTrue);
      activate.complete(_ok({'activity_key': 'watch', 'state': 'active'}));
      await newest;
      expect(state().isActive, isTrue);
    });

    test('a request without an answer still takes its steps', () async {
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      preview.complete(_ok(plan(['One', 'Two'])));
      await pumpEventQueue();
      repository.updateActiveState(
        'room',
        _event('activating', steps: ['One', 'Two']),
      );
      activate.completeError(_error(null));
      await done;

      repository.updateStepProgress('room', {
        'activity_key': 'watch',
        'step_index': 0,
        'status': 'succeeded',
      });
      expect(state().isUnconfirmed, isTrue);
      expect(statuses(), [MediaStepStatus.succeeded, MediaStepStatus.pending]);
    });

    test(
      'but not the preview\'s, whose steps the gateway may number otherwise',
      () async {
        final done = repository.activateActivity(
          'room',
          MediaActivityKey.watch,
          localizations: en,
        );
        preview.complete(_ok(plan(['One', 'Two'])));
        await pumpEventQueue();
        activate.completeError(_error(null));
        await done;

        repository.updateStepProgress('room', {
          'activity_key': 'watch',
          'step_index': 0,
          'status': 'succeeded',
        });
        expect(state().isUnconfirmed, isTrue);
        expect(statuses(), [MediaStepStatus.pending, MediaStepStatus.pending]);
      },
    );

    test('the same activity started meanwhile is another client\'s', () async {
      for (final event in [_event('activating'), _event('active')]) {
        repository = MediaActivityRepository(dio: dio);
        preview = Completer();
        final done = repository.activateActivity(
          'room',
          MediaActivityKey.watch,
          localizations: en,
        );
        // Before the panel sent its own start.
        repository.updateActiveState('room', event);
        preview.complete(_ok(plan(['Preview'])));

        expect(await done, isNull, reason: event['state'] as String);
        expect(
          state().state,
          event['state'] == 'active'
              ? MediaActivationState.active
              : MediaActivationState.activating,
        );
        expect(state().planSteps, isEmpty);
      }
      verifyNever(
        () => dio.post(
          '$_base/activities/watch/activate',
          data: any(named: 'data'),
        ),
      );
    });

    test('but not the steps of another activity', () async {
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      preview.complete(_ok(plan(['One', 'Two'])));
      await pumpEventQueue();
      repository.updateActiveState(
        'room',
        _event('activating', steps: ['One', 'Two']),
      );
      activate.completeError(_error(null));
      await done;

      repository.updateStepProgress('room', {
        'activity_key': 'listen',
        'step_index': 0,
        'status': 'succeeded',
      });
      expect(statuses(), [MediaStepStatus.pending, MediaStepStatus.pending]);
    });

    test('a request taken over while its preview loads is not sent', () async {
      final older = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      await pumpEventQueue();
      final newer = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );

      preview.complete(_ok(plan([])));
      activate.complete(_ok({'activity_key': 'watch', 'state': 'active'}));
      expect(await older, isNull);
      await newer;
      verify(
        () => dio.post(
          '$_base/activities/watch/activate',
          data: any(named: 'data'),
        ),
      ).called(1);
    });

    test(
      'a start the gateway overtook while its preview loads is not sent',
      () async {
        final done = repository.activateActivity(
          'room',
          MediaActivityKey.watch,
          localizations: en,
        );
        // Someone else turned everything off meanwhile.
        repository.updateActiveState('room', {'state': 'deactivated'});

        preview.complete(_ok(plan(['One'])));
        expect(await done, isNull);
        verifyNever(
          () => dio.post(
            '$_base/activities/watch/activate',
            data: any(named: 'data'),
          ),
        );
        expect(state().isDeactivated, isTrue);
      },
    );

    test(
      'a refresh left out for a start is asked again once it is over',
      () async {
        final refreshes = <Completer<Response<dynamic>>>[];
        when(() => dio.get('$_base/activities/active')).thenAnswer((_) {
          refreshes.add(Completer());
          return refreshes.last.future;
        });
        final done = repository.activateActivity(
          'room',
          MediaActivityKey.watch,
          localizations: en,
        );
        preview.complete(_ok(plan([])));
        await pumpEventQueue();

        unawaited(repository.fetchActiveState('room'));
        refreshes.single.complete(
          _ok({'activity_key': 'watch', 'state': 'active'}),
        );
        await pumpEventQueue();
        expect(state().isActivating, isTrue);

        // No answer, and the gateway's last event was missed.
        activate.completeError(_error(null));
        await done;
        expect(state().isUnconfirmed, isTrue);

        refreshes.last.complete(
          _ok({'activity_key': 'watch', 'state': 'active'}),
        );
        await pumpEventQueue();
        expect(refreshes, hasLength(2));
        expect(state().isActive, isTrue);
        expect(state().isUnconfirmed, isFalse);
      },
    );

    test('once a start is answered, or not sent, a refresh counts', () async {
      when(() => dio.get('$_base/activities/active')).thenAnswer(
        (_) async => _ok({'activity_key': 'listen', 'state': 'active'}),
      );

      // Answered.
      activate.complete(_ok({'activity_key': 'watch', 'state': 'active'}));
      preview.complete(_ok(plan([])));
      await repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      await repository.fetchActiveState('room');
      expect(state().activityKey, MediaActivityKey.listen);

      // Not sent: the gateway overtook it while its preview loaded.
      preview = Completer();
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      repository.updateActiveState('room', {'state': 'deactivated'});
      preview.complete(_ok(plan([])));
      await done;
      await repository.fetchActiveState('room');
      expect(state().activityKey, MediaActivityKey.listen);
    });

    test('a success does not undo a newer run of the same activity', () async {
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      preview.complete(_ok(plan([])));
      await pumpEventQueue();
      repository
        ..updateActiveState('room', _event('activating', steps: ['One']))
        ..updateActiveState(
          'room',
          _event(
            'failed',
            summary: _summary([_failure(0, critical: true)], total: 1),
          ),
        )
        // Someone else started it again.
        ..updateActiveState('room', _event('activating', steps: ['One']));

      activate.complete(
        _ok({
          'activity_key': 'watch',
          'state': 'failed',
          'summary': _summary([_failure(0, critical: true)], total: 1),
        }),
      );
      await done;
      expect(state().isActivating, isTrue);
    });

    test('nor a second run whose start is all the panel heard', () async {
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      preview.complete(_ok(plan([])));
      await pumpEventQueue();
      // The end of this run got lost; someone else started it again.
      repository
        ..updateActiveState('room', _event('activating', steps: ['One']))
        ..updateActiveState('room', _event('activating', steps: ['Two']));

      activate.complete(_ok({'activity_key': 'watch', 'state': 'failed'}));
      await done;
      expect(state().isActivating, isTrue);
      expect(state().planSteps.single.label, 'Two');
    });

    test('a room cleared meanwhile stays cleared', () async {
      final waiting = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      repository.clearForSpace('room');
      preview.complete(_ok(plan([])));
      expect(await waiting, isNull);
      verifyNever(
        () => dio.post(
          '$_base/activities/watch/activate',
          data: any(named: 'data'),
        ),
      );

      // Nor does an answer that comes after it.
      final answering = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      await pumpEventQueue();
      repository.clearAll();
      activate.complete(_ok({'activity_key': 'watch', 'state': 'active'}));
      await answering;
      expect(repository.getActiveState('room'), isNull);
    });

    test('a success does not undo an event of another activity', () async {
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      preview.complete(_ok(plan([])));
      await pumpEventQueue();
      // Someone else started another one, after this one.
      repository.updateActiveState(
        'room',
        _event('activating', activity: 'listen'),
      );

      activate.complete(_ok({'activity_key': 'watch', 'state': 'active'}));
      await done;
      expect(state().isActivating, isTrue);
      expect(state().activityKey, MediaActivityKey.listen);
    });
  });

  group('deactivateActivity', () {
    late Completer<Response<dynamic>> answer;

    setUp(() {
      answer = Completer();
      when(
        () =>
            dio.post('$_base/activities/deactivate', data: any(named: 'data')),
      ).thenAnswer((_) => answer.future);
    });

    test('only a refusal is sure to have left it on', () async {
      for (final (status, isUnconfirmed) in [
        (404, false),
        (500, true),
        (null, true),
      ]) {
        answer = Completer()
          ..future.ignore()
          ..completeError(_error(status));
        await repository.deactivateActivity('room');

        expect(state().isFailed, isTrue, reason: '$status');
        expect(state().activityKey, isNull, reason: '$status');
        expect(state().isUnconfirmed, isUnconfirmed, reason: '$status');
      }
    });

    test('a success does not undo an activity started since', () async {
      final done = repository.deactivateActivity('room');
      repository.updateActiveState('room', _event('activating'));

      answer.complete(_ok({'state': 'deactivated'}));
      await done;
      expect(state().isActivating, isTrue);
      expect(state().activityKey, MediaActivityKey.watch);
    });

    test('but follows its own event', () async {
      final done = repository.deactivateActivity('room');
      repository.updateActiveState('room', {'state': 'deactivated'});

      answer.complete(
        _ok({'state': 'deactivated', 'summary': _summary([], total: 0)}),
      );
      await done;
      expect(state().isDeactivated, isTrue);
      expect(state().lastResult, isNotNull);
    });

    test('a lost answer does not undo what the event said', () async {
      final done = repository.deactivateActivity('room');
      repository.updateActiveState('room', {'state': 'deactivated'});

      answer.completeError(_error(null));
      await done;
      expect(state().isDeactivated, isTrue);
    });

    test('a refresh left out for it is asked again once it is over', () async {
      for (final isAskedBefore in [true, false]) {
        repository = MediaActivityRepository(dio: dio);
        answer = Completer();
        final refreshes = <Completer<Response<dynamic>>>[];
        when(() => dio.get('$_base/activities/active')).thenAnswer((_) {
          refreshes.add(Completer());
          return refreshes.last.future;
        });
        final reason = isAskedBefore ? 'asked before' : 'answered after';

        if (isAskedBefore) {
          // Asked before the turn-off, answered while it is under way.
          unawaited(repository.fetchActiveState('room'));
          final done = repository.deactivateActivity('room');
          refreshes.single.complete(_ok(null));
          await pumpEventQueue();
          expect(refreshes, hasLength(1), reason: reason);
          answer.complete(_ok({'state': 'deactivated'}));
          await done;
        } else {
          // Asked while it is under way, answered after it.
          final done = repository.deactivateActivity('room');
          unawaited(repository.fetchActiveState('room'));
          answer.complete(_ok({'state': 'deactivated'}));
          await done;
          expect(refreshes, hasLength(1), reason: reason);
          refreshes.single.complete(_ok(null));
        }
        await pumpEventQueue();
        expect(refreshes, hasLength(2), reason: reason);
      }
    });

    test(
      'one left out for it is still asked after a turn-off that followed',
      () async {
        final refreshes = <Completer<Response<dynamic>>>[];
        when(() => dio.get('$_base/activities/active')).thenAnswer((_) {
          refreshes.add(Completer());
          return refreshes.last.future;
        });
        final first = answer;
        final done = repository.deactivateActivity('room');
        unawaited(repository.fetchActiveState('room'));
        refreshes.single.complete(_ok(null));
        await pumpEventQueue();
        expect(refreshes, hasLength(1));

        // Another turn-off before the first is answered.
        answer = Completer();
        final again = repository.deactivateActivity('room');
        first.complete(_ok({'state': 'deactivated'}));
        await done;
        await pumpEventQueue();
        expect(refreshes, hasLength(1));

        answer.complete(_ok({'state': 'deactivated'}));
        await again;
        await pumpEventQueue();
        expect(refreshes, hasLength(2));
      },
    );

    test('a refresh does not undo an event that came in meanwhile', () async {
      final refresh = Completer<Response<dynamic>>();
      when(
        () => dio.get('$_base/activities/active'),
      ).thenAnswer((_) => refresh.future);

      final fetched = repository.fetchActiveState('room');
      repository.updateActiveState(
        'room',
        _event('active', activity: 'listen'),
      );
      refresh.complete(_ok({'activity_key': 'watch', 'state': 'active'}));
      await fetched;
      expect(state().activityKey, MediaActivityKey.listen);
    });

    test('a refresh it may have overtaken does not undo it', () async {
      final listening = _ok({'activity_key': 'listen', 'state': 'active'});
      final refreshes = <Completer<Response<dynamic>>>[];
      when(() => dio.get('$_base/activities/active')).thenAnswer((_) {
        refreshes.add(Completer());
        return refreshes.last.future;
      });
      Future<void> refresh(int index, Response<dynamic> answer) async {
        refreshes[index].complete(answer);
        await pumpEventQueue();
      }

      // Asked before the turn-off, answered while it is under way.
      unawaited(repository.fetchActiveState('room'));
      var done = repository.deactivateActivity('room');
      await refresh(0, listening);
      expect(state().isDeactivating, isTrue);

      // Asked and answered while it is under way.
      unawaited(repository.fetchActiveState('room'));
      await refresh(1, listening);
      expect(state().isDeactivating, isTrue);

      // Asked while it is under way, answered after it.
      unawaited(repository.fetchActiveState('room'));
      answer.complete(_ok({'state': 'deactivated'}));
      await done;
      await refresh(2, listening);
      expect(state().isDeactivated, isTrue);

      // What was left out is asked again once the turn-off is over.
      expect(refreshes, hasLength(4));
      await refresh(3, _ok(null));
      expect(state().isDeactivated, isTrue);

      // Asked before a turn-off that was answered first.
      answer = Completer();
      unawaited(repository.fetchActiveState('room'));
      done = repository.deactivateActivity('room');
      answer.complete(_ok({'state': 'deactivated'}));
      await done;
      await refresh(4, listening);
      expect(state().isDeactivated, isTrue);

      // Once nothing is under way, a refresh says what is going on.
      unawaited(repository.fetchActiveState('room'));
      await refresh(5, listening);
      expect(state().activityKey, MediaActivityKey.listen);
      expect(refreshes, hasLength(6));
    });
  });

  group('isLoaded', () {
    void answer(String path, Object? data) =>
        when(() => dio.get('$_base/$path')).thenAnswer((_) async => _ok(data));

    test(
      'an unchanged snapshot preserves a hydrated room, leaving it drops the details',
      () async {
        void refresh(String space) {
          final batch = SnapshotBatch();
          repository.stageSnapshot(
            batch,
            DisplaysModuleDataSnapshotDomains(
              spaceId: space,
              memberDeviceIds: [],
              energyWidgetRange: null,
              views: [],
              targets: [],
              mediaBindings: [],
            ),
          );
          batch.commit();
        }

        refresh('room');
        answer('endpoints', {'endpoints': []});
        answer('bindings', []);
        answer('activities/active', null);
        await repository.fetchAllForSpace('room');
        refresh('room');
        expect(repository.isLoaded('room'), isTrue);
        refresh('other');
        expect(repository.isLoaded('room'), isFalse);
      },
    );

    test('once the endpoints, bindings and state are all there', () async {
      answer('endpoints', {'endpoints': []});
      answer('bindings', []);
      answer('activities/active', null);

      expect(repository.isLoaded('room'), isFalse);
      await repository.fetchAllForSpace('room');
      expect(repository.isLoaded('room'), isTrue);
      expect(repository.isLoaded('other'), isFalse);
    });

    test('not when one of them did not load', () async {
      answer('endpoints', {'endpoints': []});
      answer('activities/active', null);
      when(
        () => dio.get('$_base/bindings'),
      ).thenThrow(DioException(requestOptions: RequestOptions()));

      await repository.fetchAllForSpace('room');
      expect(repository.isLoaded('room'), isFalse);
    });

    test('not from an older fetch answered after a newer one', () async {
      final answers = {
        for (final path in ['endpoints', 'bindings'])
          path: <Completer<Response<dynamic>>>[],
      };
      for (final path in answers.keys) {
        when(() => dio.get('$_base/$path')).thenAnswer((_) {
          answers[path]!.add(Completer());
          return answers[path]!.last.future;
        });
      }

      final older = Future.wait([
        repository.fetchEndpoints('room'),
        repository.fetchBindings('room'),
      ]);
      final newer = Future.wait([
        repository.fetchEndpoints('room'),
        repository.fetchBindings('room'),
      ]);
      answers['endpoints']![1].complete(
        _ok({
          'endpoints': [
            {
              'endpoint_id': 'tv',
              'space_id': 'room',
              'device_id': 'tv',
              'type': 'display',
              'name': 'TV',
            },
          ],
        }),
      );
      answers['bindings']![1].complete(
        _ok([
          {'id': 'watch', 'space_id': 'room', 'activity_key': 'watch'},
        ]),
      );
      await newer;
      answers['endpoints']![0].complete(_ok({'endpoints': []}));
      answers['bindings']![0].complete(_ok([]));
      await older;

      expect(repository.getEndpoints('room'), hasLength(1));
      expect(repository.getBindings('room'), hasLength(1));
    });

    test('not again from a fetch the room was cleared during', () async {
      for (final clear in [
        () => repository.clearForSpace('room'),
        repository.clearAll,
      ]) {
        final answers = [
          for (final path in ['endpoints', 'bindings', 'activities/active'])
            (path, Completer<Response<dynamic>>()),
        ];
        for (final (path, answer) in answers) {
          when(() => dio.get('$_base/$path')).thenAnswer((_) => answer.future);
        }

        final fetched = repository.fetchAllForSpace('room');
        clear();
        for (final (path, answer) in answers) {
          answer.complete(
            _ok(switch (path) {
              'endpoints' => {
                'endpoints': [
                  {
                    'endpoint_id': 'tv',
                    'space_id': 'room',
                    'device_id': 'tv',
                    'type': 'display',
                    'name': 'TV',
                  },
                ],
              },
              'bindings' => [
                {'id': 'watch', 'space_id': 'room', 'activity_key': 'watch'},
              ],
              _ => {'activity_key': 'watch', 'state': 'active'},
            }),
          );
        }
        await fetched;

        expect(repository.isLoaded('room'), isFalse);
        expect(repository.getEndpoints('room'), isEmpty);
        expect(repository.getBindings('room'), isEmpty);
        expect(repository.getActiveState('room'), isNull);
      }
    });

    test('not when only an event brought the state', () async {
      answer('endpoints', {'endpoints': []});
      answer('bindings', []);
      when(
        () => dio.get('$_base/activities/active'),
      ).thenThrow(DioException(requestOptions: RequestOptions()));

      await repository.fetchAllForSpace('room');
      repository.updateActiveState('room', _event('active'));
      expect(repository.getActiveState('room'), isNotNull);
      expect(repository.isLoaded('room'), isFalse);

      answer('activities/active', null);
      await repository.fetchAllForSpace('room');
      expect(repository.isLoaded('room'), isTrue);
    });
  });
}
