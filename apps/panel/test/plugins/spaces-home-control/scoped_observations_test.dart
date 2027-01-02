import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot_domains.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/updates.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/intents/repositories/intents.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/module.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/activity_modes.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/media_activity.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/mode_schedule.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/occupancy.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/space_state.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class _Snapshot extends Mock implements DisplaysModuleDataSnapshot {}

class _Snapshots extends Mock
    with ChangeNotifier
    implements DisplaySnapshotService {
  @override
  int generation = 0;
  @override
  bool isCurrent = false;
  @override
  DisplaysModuleDataSnapshot? current;

  @override
  void invalidate() {
    generation++;
    isCurrent = false;
    notifyListeners();
  }

  void publish(String? room) {
    final domains = room == null
        ? null
        : DisplaysModuleDataSnapshotDomains(
            spaceId: room,
            memberDeviceIds: const [],
            energyWidgetRange: null,
            views: const [],
            targets: const [],
            mediaBindings: const [],
          );
    final snapshot = _Snapshot();
    when(() => snapshot.domains).thenReturn(domains);
    current = snapshot;
    generation++;
    isCurrent = true;
    final batch = SnapshotBatch();
    locator<SpaceStateRepository>().stageSelection(batch, room);
    locator<MediaActivityRepository>().stageSnapshot(batch, domains);
    batch.commit();
    notifyListeners();
  }
}

// Use the plugin's real generated clients and record reads before any transport
// guard can mask a request to a room that is no longer admitted.
class _Reads extends Interceptor {
  final paths = <String>[];
  Completer<void>? hold;
  int value = 1;
  bool reject = false;

  @override
  void onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final parts = options.path.split('/');
    final id = parts[4];
    final endpoint = parts.skip(5).join('/');
    paths.add('$id/$endpoint');
    if (reject) {
      handler.reject(DioException(requestOptions: options));
      return;
    }
    const time = '2026-12-30T12:00:00Z';
    final data = switch (endpoint) {
      'activity-modes' || 'media/bindings' => [],
      'suggestion' || 'undo' => null,
      'activity-modes/active' => {
        'id': 'mode',
        'space_id': id,
        'created_at': time,
        'type': 'activity_state',
        'selected_activity_mode': 'work',
        'activation_id': 'activation',
        'selected_activity_revision': 1,
        'activity_status': 'partial',
        'activity_actor': 'display:test',
        'activity_results': [],
      },
      'activity-modes/deactivate' || 'media/activities/active' => null,
      'schedules/state' || 'occupancy/state' => {
        'space_id': id,
        'enabled': true,
        'running': true,
        'manual_override': false,
        'status': endpoint == 'schedules/state' ? 'running' : 'occupied',
      },
      'media/endpoints' => {
        'endpoints': [
          {'endpoint_id': 'tv-$value', 'space_id': id, 'device_id': 'tv'},
        ],
      },
      'lighting/state' => {
        'has_lights': true,
        'mode_confidence': 'none',
        'is_mode_from_intent': false,
        'total_lights': 2,
        'lights_on': value,
        'roles': <String, dynamic>{},
        'lights_by_role': <String, int>{},
        'other': {
          'is_on': true,
          'is_on_mixed': false,
          'is_brightness_mixed': false,
          'is_color_temperature_mixed': false,
          'is_color_mixed': false,
          'is_white_mixed': false,
          'devices_count': 2,
          'devices_on': value,
        },
      },
      'climate' => {
        'temperature_contribution': {
          'status': 'ok',
          'selected_property_ids': [],
          'excluded_property_ids': [],
          'unavailable_property_ids': [],
          'conflicts': [],
        },
        'has_climate': true,
        'mode': 'heat',
        'current_temperature': 20 + value,
        'min_setpoint': 15,
        'max_setpoint': 30,
        'supports_heating': true,
        'supports_cooling': false,
        'is_heating': true,
        'is_cooling': false,
        'is_mixed': false,
        'devices_count': 1,
      },
      'covers' => {
        'has_covers': true,
        'mode_confidence': 'none',
        'is_mode_from_intent': false,
        'average_position': value,
        'is_position_mixed': false,
        'is_tilt_mixed': false,
        'has_tilt': false,
        'any_open': true,
        'all_closed': false,
        'devices_count': 1,
        'roles': <String, dynamic>{},
        'covers_by_role': <String, int>{},
      },
      'sensors' => {
        'has_sensors': true,
        'total_sensors': value,
        'sensors_by_role': <String, int>{},
        'safety_alerts': [],
        'has_safety_alert': false,
        'motion_detected': false,
        'occupancy_detected': false,
        'readings': [],
      },
      _ => throw StateError('Unexpected endpoint $endpoint'),
    };
    if (hold != null) await hold!.future;
    handler.resolve(
      Response<Map<String, dynamic>>(
        requestOptions: options,
        statusCode: 200,
        data: {
          'status': 'success',
          'timestamp': time,
          'request_id': 'read',
          'path': options.path,
          'method': options.method,
          'data': data,
          'metadata': {
            'request_duration_ms': 1,
            'server_time': time,
            'cpu_usage': 0,
          },
        },
      ),
    );
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Dio dio;
  late _Reads reads;
  late _Snapshots snapshots;
  late SpacesHomeControlPluginService module;
  late SpaceStateRepository state;
  late MediaActivityRepository media;

  setUp(() async {
    reads = _Reads();
    dio = Dio()..interceptors.add(reads);
    snapshots = _Snapshots();
    locator.registerSingleton<DisplaySnapshotService>(snapshots);
    locator.registerSingleton(IntentsRepository());
    module = SpacesHomeControlPluginService(
      apiClient: ApiClient(dio),
      socketService: SocketService(),
      dio: dio,
    );
    locator.registerSingleton(module);
    await module.initialize(scoped: true);
    state = locator<SpaceStateRepository>();
    media = locator<MediaActivityRepository>();
  });

  tearDown(() async {
    if (locator.isRegistered<SpaceStateRepository>()) module.dispose();
    snapshots.dispose();
    locator<IntentsRepository>().dispose();
    await locator.reset();
    dio.close();
  });

  test(
    'only admitted sessions resume, including timers and Master room closure',
    () {
      fakeAsync((clock) {
        final activity = locator<ActivityModesRegistry>().create();
        final schedule = locator<ModeScheduleRegistry>().create();
        final occupancy = locator<OccupancyRegistry>().create();
        snapshots.publish('a');
        activity.bind('a');
        schedule.bind('a');
        occupancy.bind('a');
        clock.elapse(Duration.zero);
        expect([
          activity.canSubmit,
          schedule.fresh,
          occupancy.fresh,
        ], everyElement(isTrue));

        snapshots.invalidate();
        reads.paths.clear();
        final nextActivity = locator<ActivityModesRegistry>().create()
          ..bind('b');
        final nextSchedule = locator<ModeScheduleRegistry>().create()
          ..bind('b');
        final nextOccupancy = locator<OccupancyRegistry>().create()..bind('b');
        clock.elapse(const Duration(minutes: 1));
        expect(reads.paths, isEmpty);

        snapshots.publish('b');
        clock.elapse(Duration.zero);
        expect(
          reads.paths,
          unorderedEquals([
            'b/activity-modes',
            'b/activity-modes/active',
            'b/schedules/state',
            'b/occupancy/state',
          ]),
        );
        expect([
          nextActivity.canSubmit,
          nextSchedule.fresh,
          nextOccupancy.fresh,
        ], everyElement(isTrue));
        reads.paths.clear();
        activity.refresh();
        schedule.refresh();
        occupancy.refresh();
        clock.elapse(const Duration(minutes: 1));
        expect(
          reads.paths,
          unorderedEquals([
            'b/schedules/state',
            ...List.filled(4, 'b/occupancy/state'),
          ]),
        );
        expect([
          activity.canSubmit,
          activity.fresh,
          schedule.fresh,
          occupancy.fresh,
        ], everyElement(isFalse));

        snapshots.invalidate();
        snapshots.publish(null);
        reads.paths.clear();
        nextActivity.refresh();
        clock.elapse(const Duration(minutes: 1));
        expect(reads.paths, isEmpty);
        expect([
          nextActivity.canSubmit,
          nextSchedule.fresh,
          nextOccupancy.fresh,
        ], everyElement(isFalse));

        snapshots.invalidate();
        snapshots.publish('a');
        clock.elapse(Duration.zero);
        expect([
          activity.canSubmit,
          schedule.fresh,
          occupancy.fresh,
        ], everyElement(isTrue));
        expect(reads.paths, everyElement(startsWith('a/')));
      });
    },
  );

  for (final writing in [false, true]) {
    test(
      'room eviction blocks the follow-up GET after a pending ${writing ? 'action' : 'read'}',
      () {
        fakeAsync((clock) {
          snapshots.publish('a');
          final session = locator<ActivityModesRegistry>().create()..bind('a');
          clock.elapse(Duration.zero);
          expect(session.canSubmit, isTrue);
          reads.paths.clear();
          final pending = reads.hold = Completer<void>();
          if (writing) {
            session.deactivate();
          } else {
            session.refresh();
          }
          clock.elapse(Duration.zero);
          snapshots.invalidate();
          snapshots.publish('b');
          pending.complete();
          clock.elapse(Duration.zero);
          expect(reads.paths, [
            writing ? 'a/activity-modes/deactivate' : 'a/activity-modes',
          ]);
          expect(session.fresh, isFalse);
          expect(session.busy, isFalse);
        });
      },
    );
  }

  const hints = {
    'LightingStateChanged',
    'ClimateStateChanged',
    'CoversStateChanged',
    'SensorStateChanged',
  };
  void expectLatest() {
    expect(state.getLightingState('a')?.lightsOn, 2);
    expect(state.getClimateState('a')?.currentTemperature, 22);
    expect(state.getCoversState('a')?.averagePosition, 2);
    expect(state.getSensorState('a')?.totalSensors, 2);
  }

  test('a second hint burst wins even when the first replies arrive last', () {
    fakeAsync((clock) {
      snapshots.publish('a');
      final updates = DisplayUpdates(snapshots.current!);
      void burst() {
        final batch = SnapshotBatch();
        for (final hint in hints) {
          updates.stage(batch, (
            name: 'SpacesModule.Space.$hint',
            payload: {'space_id': 'a'},
          ));
        }
        batch.commit();
        clock.elapse(const Duration(milliseconds: 51));
      }

      final first = reads.hold = Completer<void>();
      burst();
      expect(reads.paths, hasLength(4));
      reads.hold = null;
      reads.value = 2;
      burst();
      expect(reads.paths, hasLength(8));
      expectLatest();
      first.complete();
      clock.elapse(Duration.zero);
      expectLatest();
      updates.dispose();
    });
  });

  test(
    'failed newer observations preserve pending successes across domains',
    () {
      fakeAsync((clock) {
        snapshots.publish('a');
        reads.value = 2;
        final earlier = reads.hold = Completer<void>();
        module.refreshObservations('a', hints);
        clock.elapse(Duration.zero);
        reads.hold = null;
        reads.reject = true;
        module.refreshObservations('a', hints);
        clock.elapse(Duration.zero);
        earlier.complete();
        clock.elapse(Duration.zero);
        expect(reads.paths, hasLength(8));
        expectLatest();
      });
    },
  );

  test('a state batch completing after module disposal stays silent', () {
    fakeAsync((clock) {
      snapshots.publish('a');
      final pending = reads.hold = Completer<void>();
      var finished = false;
      state.fetchAllState('a').then((_) => finished = true);
      clock.elapse(Duration.zero);
      expect(reads.paths, hasLength(6));
      module.dispose();
      pending.complete();
      clock.elapse(Duration.zero);
      expect(finished, isTrue);
      expect(state.getLightingState('a'), isNull);
    });
  });

  test('opening media during recovery defers only the selected room', () {
    fakeAsync((clock) {
      snapshots.publish('a');
      snapshots.invalidate();
      media.fetchAllForSpace('a');
      media.fetchAllForSpace('b');
      clock.elapse(Duration.zero);
      expect(reads.paths, isEmpty);
      expect(media.hasRequestedEndpoints('b'), isFalse);
      expect(media.hasRequestedBindings('b'), isFalse);
      expect(media.hasRequestedActiveState('b'), isFalse);
      snapshots.publish('a');
      clock.elapse(Duration.zero);
      expect(
        reads.paths,
        unorderedEquals([
          'a/media/endpoints',
          'a/media/bindings',
          'a/media/activities/active',
        ]),
      );
      expect(media.isLoaded('a'), isTrue);
      reads.paths.clear();
      snapshots.publish('b');
      clock.elapse(Duration.zero);
      expect(reads.paths, isEmpty);
    });
  });

  test('only requested endpoints in the admitted room resume on handover', () {
    fakeAsync((clock) {
      snapshots.publish('a');
      clock.elapse(Duration.zero);
      expect(reads.paths, isEmpty);
      final first = reads.hold = Completer<void>();
      media.fetchEndpoints('a');
      clock.elapse(Duration.zero);
      expect(reads.paths, ['a/media/endpoints']);
      snapshots.invalidate();
      reads.hold = null;
      reads.value = 2;
      snapshots.publish('a');
      clock.elapse(Duration.zero);
      first.complete();
      clock.elapse(Duration.zero);
      expect(media.getEndpoints('a').single.endpointId, 'tv-2');
      reads.value = 3;
      snapshots.publish('a');
      clock.elapse(Duration.zero);
      expect(media.getEndpoints('a').single.endpointId, 'tv-3');
      expect(reads.paths, List.filled(3, 'a/media/endpoints'));
      reads.paths.clear();
      snapshots.publish('b');
      media.fetchEndpoints('a');
      clock.elapse(Duration.zero);
      expect(media.getEndpoints('a'), isEmpty);
      snapshots.publish('a');
      clock.elapse(Duration.zero);
      expect(reads.paths, isEmpty);
    });
  });

  test(
    'recovery retries interrupted first observations only for the same room',
    () {
      fakeAsync((clock) {
        snapshots.publish('a');
        final first = reads.hold = Completer<void>();
        state.fetchLightingState('a');
        state.fetchClimateState('a');
        state.fetchCoversState('a');
        state.fetchSensorState('a');
        media.fetchActiveState('a');
        clock.elapse(Duration.zero);
        expect(reads.paths, hasLength(5));
        snapshots.invalidate();
        first.complete();
        clock.elapse(Duration.zero);
        expect(state.getLightingState('a'), isNull);
        expect(state.getClimateState('a'), isNull);
        expect(state.getCoversState('a'), isNull);
        expect(state.getSensorState('a'), isNull);
        expect(media.getActiveState('a'), isNull);

        reads.paths.clear();
        reads.hold = null;
        reads.value = 2;
        snapshots.publish('a');
        clock.elapse(Duration.zero);
        expect(reads.paths, hasLength(5));
        expectLatest();
        expect(media.getActiveState('a'), isNotNull);

        reads.paths.clear();
        snapshots.invalidate();
        snapshots.publish('b');
        module.refreshObservations('a', {...hints, 'MediaActivity'});
        state.fetchLightingState('a');
        media.fetchActiveState('a');
        clock.elapse(Duration.zero);
        snapshots.invalidate();
        snapshots.publish('a');
        clock.elapse(Duration.zero);
        expect(reads.paths, isEmpty);
        expect(state.getLightingState('a'), isNull);
        expect(media.getActiveState('a'), isNull);
      });
    },
  );
}
