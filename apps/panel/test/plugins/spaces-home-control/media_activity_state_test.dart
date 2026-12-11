import 'dart:async';

import 'package:dio/dio.dart';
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

    test('a request that failed shows how far it got', () async {
      final done = repository.activateActivity(
        'room',
        MediaActivityKey.watch,
        localizations: en,
      );
      preview.complete(_ok(plan(['One', 'Two', 'Three'])));
      await pumpEventQueue();
      repository
        ..updateStepProgress('room', {'step_index': 0, 'status': 'succeeded'})
        ..updateStepProgress('room', {'step_index': 1, 'status': 'executing'});

      activate.completeError(DioException(requestOptions: RequestOptions()));
      await done;
      expect(state().isFailed, isTrue);
      expect(statuses(), [
        MediaStepStatus.succeeded,
        MediaStepStatus.failed,
        MediaStepStatus.skipped,
      ]);
    });
  });

  group('isLoaded', () {
    void answer(String path, Object? data) =>
        when(() => dio.get('$_base/$path')).thenAnswer((_) async => _ok(data));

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
  });
}
