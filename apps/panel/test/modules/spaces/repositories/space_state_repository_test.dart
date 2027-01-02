import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/core/interceptors/token_refresh_interceptor.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart'
    show DeviceView, DevicesModuleDeviceCategory;
import 'package:fastybird_smart_panel/api/models/spaces_module_req_covers_intent.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/api/devices_module/devices_module_client.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_res_devices.dart';
import 'package:fastybird_smart_panel/modules/devices/module.dart';
import 'package:fastybird_smart_panel/modules/devices/constants.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/devices.dart';

import 'package:fastybird_smart_panel/api/models/spaces_module_res_climate_state.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_res_lighting_state.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_res_suggestion.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_res_undo_state.dart';
import 'package:fastybird_smart_panel/api/spaces_home_control_plugin/spaces_home_control_plugin_client.dart';
import 'package:fastybird_smart_panel/core/services/command_dispatch.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/intents/models/intents/intent.dart';
import 'package:fastybird_smart_panel/modules/intents/repositories/intents.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/climate_state/climate_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/lighting_state/lighting_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/suggestion/suggestion.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/undo/undo_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/space_state.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retrofit/retrofit.dart';

class UnknownDevices extends Mock implements DevicesService {}

class CoverDisplay extends Mock implements DisplayRepository {}

class FakeCoverRequest extends Fake implements SpacesModuleReqCoversIntent {}

class CoverApiClient extends Mock implements ApiClient {}

class CoverDevicesClient extends Mock implements DevicesModuleClient {}

class FakeDevicesResponse extends Fake implements DevicesModuleResDevices {}

class CoverAdapter implements HttpClientAdapter {
  int calls = 0;
  int status = 200;
  bool timeout = false;
  bool composite = true;
  bool success = true;
  bool omitData = false;
  RequestOptions? last;
  Completer<void>? gate;
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    calls++;
    last = options;
    if (gate != null) await gate!.future;
    if (timeout) {
      throw DioException(
        requestOptions: options,
        type: DioExceptionType.receiveTimeout,
      );
    }
    return ResponseBody.fromString(
      jsonEncode({
        'data': omitData
            ? null
            : {
                'success': success,
                'affected_devices': success ? 1 : 0,
                'failed_devices': success ? 0 : 1,
                if (composite)
                  'composites': [
                    {
                      'id': 'parent',
                      'status': success ? 'confirmed' : 'failed',
                      'children': [],
                    },
                  ],
              },
      }),
      status,
      headers: {
        'content-type': ['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

// Mock classes
class MockSpacesHomeControlPluginClient extends Mock
    implements SpacesHomeControlPluginClient {}

/// Fake SocketService that provides minimal implementation for testing
class FakeSocketService extends SocketService {
  int sends = 0;
  bool ackSuccess = true;
  final handlers = <String, void Function(String, Map<String, dynamic>)>{};
  @override
  void registerEventHandler(
    String event,
    void Function(String, Map<String, dynamic>) handler,
  ) {
    handlers[event] = handler;
  }

  @override
  void unregisterEventHandler(
    String event,
    void Function(String, Map<String, dynamic>) handler,
  ) {
    handlers.remove(event);
  }

  @override
  bool get isConnected => true;

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) async {
    sends++;
    onAck?.call(SocketCommandResponseModel(status: ackSuccess, message: 'ok'));
  }
}

/// Fake IntentsRepository that provides minimal implementation for testing
class FakeIntentsRepository extends Fake implements IntentsRepository {
  int _counter = 0;
  int? lastTtlMs;

  @override
  IntentModel createLocalSpaceIntent({
    required String spaceId,
    required IntentType type,
    required dynamic value,
    int ttlMs = 5000,
  }) {
    _counter++;
    lastTtlMs = ttlMs;
    // Generate a valid UUID-like ID for testing
    final fakeId =
        '00000000-0000-4000-8000-${_counter.toString().padLeft(12, '0')}';
    return IntentModel(
      id: fakeId,
      type: type,
      // Don't pass spaceId to context since test IDs aren't valid UUIDs
      context: IntentContext(origin: IntentOrigin.panelSpaces),
      targets: [],
      value: {'space:$spaceId': value},
      status: IntentStatus.pending,
      ttlMs: ttlMs,
      createdAt: DateTime.now(),
      expiresAt: DateTime.now().add(Duration(milliseconds: ttlMs)),
    );
  }
}

class FakeSpacesModuleResLightingState extends Fake
    implements SpacesModuleResLightingState {}

class FakeSpacesModuleResClimateState extends Fake
    implements SpacesModuleResClimateState {}

class FakeSpacesModuleResUndoState extends Fake
    implements SpacesModuleResUndoState {}

class FakeSpacesModuleResSuggestion extends Fake
    implements SpacesModuleResSuggestion {}

/// Creates a mock HttpResponse with the given raw data and status code.
///
/// The repository extracts data from response.response.data['data'],
/// so we create a typed response where the Dio Response contains the raw data.
HttpResponse<T> createMockHttpResponse<T>(
  T data,
  Map<String, dynamic> rawData,
  int statusCode,
) {
  final response = Response<dynamic>(
    requestOptions: RequestOptions(path: ''),
    statusCode: statusCode,
    data: rawData,
  );
  return HttpResponse<T>(data, response);
}

void main() {
  setUpAll(() => registerFallbackValue(FakeCoverRequest()));
  late MockSpacesHomeControlPluginClient mockClient;
  late FakeIntentsRepository fakeIntentsRepository;
  late FakeSocketService fakeSocketService;
  late SpaceStateRepository repository;

  setUp(() {
    mockClient = MockSpacesHomeControlPluginClient();
    fakeIntentsRepository = FakeIntentsRepository();
    fakeSocketService = FakeSocketService();

    repository = SpaceStateRepository(
      apiClient: mockClient,
      intentsRepository: fakeIntentsRepository,
      commandDispatch: CommandDispatchService(socketService: fakeSocketService),
    );
  });

  tearDown(() async {
    await locator.reset();
    repository.dispose();
    reset(mockClient);
  });

  group('single-shot cover classification', () {
    for (final cachedOrdinary in [false, true]) {
      for (final loading in [false, true]) {
        for (final composite in [false, true]) {
          test(
            'unknown targets cachedOrdinary=$cachedOrdinary loading=$loading use one REST request, server composite=$composite, no WebSocket',
            () async {
              if (cachedOrdinary) {
                repository.updateCoversState('room', {'has_covers': true});
              }
              if (loading) {
                final devices = UnknownDevices();
                when(() => devices.devicesLoaded).thenReturn(false);
                locator.registerSingleton<DevicesService>(devices);
              }
              final adapter = CoverAdapter()..composite = composite;
              final dio = Dio()..httpClientAdapter = adapter;
              locator.registerSingleton<Dio>(dio);
              final result = await repository.openCovers('room');
              expect(result?.success, isTrue);
              expect(adapter.calls, 1);
              expect(fakeSocketService.sends, 0);
              expect(adapter.last?.extra['retryExhausted'], isTrue);
              expect(adapter.last?.extra['noActuationReplay'], isTrue);
              expect(adapter.last?.receiveTimeout, const Duration(seconds: 35));
              dio.close();
            },
          );
        }
      }
    }
    for (final status in [200, 401, 500, 0]) {
      test(
        'stale ordinary cache and unloaded newly assigned group HTTP $status never dispatch WebSocket or replay',
        () async {
          repository.updateCoversState('room', {'has_covers': true});
          final devices = UnknownDevices();
          when(() => devices.devicesLoaded).thenReturn(false);
          when(() => devices.devicesList).thenReturn([
            DeviceView(
              id: 'new-group',
              name: 'New group',
              type: 'virtual',
              channels: [],
              isCompositeGroup: true,
              category: DevicesModuleDeviceCategory.windowCovering,
              roomId: 'room',
            ),
          ]);
          locator.registerSingleton<DevicesService>(devices);
          // A failed socket acknowledgement must never trigger composite replay.
          fakeSocketService.ackSuccess = false;
          final adapter = CoverAdapter()
            ..status = status
            ..timeout = status == 0;
          final display = CoverDisplay();
          final dio = Dio()..httpClientAdapter = adapter;
          dio.interceptors.addAll([
            RetryInterceptor(dio, config: RetryConfig.testConfig),
            TokenRefreshInterceptor(display),
          ]);
          locator.registerSingleton<Dio>(dio);
          final result = await repository.openCovers('room');
          if (status == 200) {
            expect(result?.success, isTrue);
            expect(result?.composites, hasLength(1));
          } else {
            expect(result, isNull);
          }
          expect(adapter.calls, 1);
          expect(fakeSocketService.sends, 0);
          verifyNever(() => display.refreshToken());
          verifyNever(
            () => mockClient.createSpacesModuleSpaceCoversIntent(
              id: any(named: 'id'),
              body: any(named: 'body'),
            ),
          );
          dio.close();
        },
      );
    }
    testWidgets(
      'unknown REST timeout does not replay or accept a late completion',
      (tester) async {
        final adapter = CoverAdapter()..gate = Completer<void>();
        final dio = Dio()..httpClientAdapter = adapter;
        locator.registerSingleton<Dio>(dio);
        final pending = repository.openCovers('room');
        for (var phase = 0; phase < 10 && adapter.calls == 0; phase++) {
          await tester.pump(Duration.zero);
        }
        expect(adapter.calls, 1);
        expect(fakeSocketService.sends, 0);
        await tester.pump(const Duration(seconds: 35));
        expect(await pending, isNull);
        adapter.gate!.complete();
        // Drain Dio's late response interceptor timers without advancing the deadline.
        for (var phase = 0; phase < 10; phase++) {
          await tester.pump(Duration.zero);
        }
        expect(adapter.calls, 1);
        expect(fakeSocketService.sends, 0);
        dio.close();
      },
    );
    test(
      'loaded ordinary catalogue uses one REST submission without WebSocket fallback',
      () async {
        repository.updateCoversState('room', {'has_covers': true});
        final devices = UnknownDevices();
        when(() => devices.devicesLoaded).thenReturn(true);
        when(() => devices.devicesList).thenReturn([
          DeviceView(
            id: 'physical-cover',
            name: 'Physical cover',
            type: 'ordinary',
            channels: [],
            category: DevicesModuleDeviceCategory.windowCovering,
            roomId: 'room',
          ),
        ]);
        locator.registerSingleton<DevicesService>(devices);
        fakeSocketService.ackSuccess = false;
        final adapter = CoverAdapter()..composite = false;
        final dio = Dio()..httpClientAdapter = adapter;
        locator.registerSingleton<Dio>(dio);
        expect((await repository.openCovers('room'))?.success, isTrue);
        expect(fakeSocketService.sends, 0);
        expect(adapter.calls, 1);
        expect(fakeIntentsRepository.lastTtlMs, 35000);
        verify(
          () => mockClient.getSpacesModuleSpaceUndoState(id: 'room'),
        ).called(1);
        dio.close();
      },
    );
    for (final cachedGroup in [false, true]) {
      test(
        'known group cached=$cachedGroup uses one REST submission without WebSocket',
        () async {
          repository.updateCoversState('room', {
            'has_covers': true,
            if (cachedGroup)
              'group_operations': [
                {'operation': 'open', 'commandable': true},
              ],
          });
          final devices = UnknownDevices();
          when(() => devices.devicesLoaded).thenReturn(true);
          when(() => devices.devicesList).thenReturn([
            DeviceView(
              id: 'group',
              name: 'Group',
              type: 'virtual',
              channels: [],
              isCompositeGroup: true,
              category: DevicesModuleDeviceCategory.windowCovering,
              roomId: 'room',
            ),
          ]);
          locator.registerSingleton<DevicesService>(devices);
          fakeSocketService.ackSuccess = false;
          final adapter = CoverAdapter();
          final dio = Dio()..httpClientAdapter = adapter;
          locator.registerSingleton<Dio>(dio);
          final result = await repository.openCovers('room');
          expect(result?.success, isTrue);
          expect(result?.composites, hasLength(1));
          expect(fakeSocketService.sends, 0);
          expect(adapter.calls, 1);
          dio.close();
        },
      );
    }
    for (final composite in [false, true]) {
      test(
        'server refusal remains failure with composite=$composite',
        () async {
          final adapter = CoverAdapter()
            ..success = false
            ..composite = composite;
          final dio = Dio()..httpClientAdapter = adapter;
          locator.registerSingleton<Dio>(dio);
          final result = await repository.openCovers('room');
          expect(result?.success, isFalse);
          expect(result?.affectedDevices, 0);
          expect(result?.failedDevices, 1);
          expect(result?.composites.length, composite ? 1 : 0);
          if (composite) expect(result?.composites.single.status, 'failed');
          expect(adapter.calls, 1);
          expect(fakeSocketService.sends, 0);
          dio.close();
        },
      );
    }
    test('missing response cannot fabricate success or request undo', () async {
      final adapter = CoverAdapter()..omitData = true;
      final dio = Dio()..httpClientAdapter = adapter;
      locator.registerSingleton<Dio>(dio);
      expect(await repository.openCovers('room'), isNull);
      expect(adapter.calls, 1);
      expect(fakeSocketService.sends, 0);
      verifyNever(() => mockClient.getSpacesModuleSpaceUndoState(id: 'room'));
      dio.close();
    });
    for (final event in [
      DevicesModuleConstants.deviceCreatedEvent,
      DevicesModuleConstants.deviceUpdatedEvent,
    ]) {
      testWidgets(
        'actual $event update precedes loaded catalogue debounce but cannot replay',
        (tester) async {
          const groupId = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
          final devicesClient = CoverDevicesClient();
          when(() => devicesClient.getDevicesModuleDevices()).thenAnswer(
            (_) async => createMockHttpResponse(FakeDevicesResponse(), {
              'data': [],
            }, 200),
          );
          when(
            () => devicesClient.getDevicesModuleDevicesValidation(),
          ).thenThrow(DioException(requestOptions: RequestOptions()));
          final api = CoverApiClient();
          when(() => api.devicesModule).thenReturn(devicesClient);
          final module = DevicesModuleService(
            apiClient: api,
            socketService: fakeSocketService,
          );
          await module.initialize();
          final devices = locator<DevicesService>();
          final rows = locator<DevicesRepository>();
          repository.updateCoversState('room', {'has_covers': true});
          expect(devices.devicesLoaded, isTrue);
          expect(devices.devicesList, isEmpty);
          final payload = <String, dynamic>{
            'id': groupId,
            'type': 'virtual',
            'mode': 'actuator_group',
            'category': 'window_covering',
            'name': 'New cover group',
            'enabled': true,
            'room_id': 'room',
            'channels': [],
          };
          // Updated assignments start from an already mapped group outside this room.
          if (event == DevicesModuleConstants.deviceUpdatedEvent) {
            fakeSocketService.handlers[DevicesModuleConstants
                .moduleWildcardEvent]!(
              DevicesModuleConstants.deviceCreatedEvent,
              {...payload, 'room_id': 'other-room'},
            );
            await tester.pump(const Duration(milliseconds: 50));
            expect(devices.getDevice(groupId)?.roomId, 'other-room');
          }
          // Use the production socket handler, repository notifier and real 50ms view debounce.
          fakeSocketService.handlers[DevicesModuleConstants
              .moduleWildcardEvent]!(event, payload);
          expect(rows.getItem(groupId)?.roomId, 'room');
          expect(devices.devicesLoaded, isTrue);
          expect(devices.getDevicesForRoom('room'), isEmpty);
          final adapter = CoverAdapter();
          final dio = Dio()..httpClientAdapter = adapter;
          locator.registerSingleton<Dio>(dio);
          fakeSocketService.ackSuccess = false;
          final pending = repository.openCovers('room');
          for (var phase = 0; phase < 10 && adapter.calls == 0; phase++) {
            await tester.pump(Duration.zero);
          }
          expect(adapter.calls, 1);
          expect(fakeSocketService.sends, 0);
          expect(devices.getDevicesForRoom('room'), isEmpty);
          for (var phase = 0; phase < 10; phase++) {
            await tester.pump(Duration.zero);
          }
          expect((await pending)?.composites, hasLength(1));
          await tester.pump(const Duration(milliseconds: 50));
          expect(devices.getDevice(groupId)?.isCompositeGroup, isTrue);
          expect(devices.getDevice(groupId)?.roomId, 'room');
          expect(adapter.calls, 1);
          expect(fakeSocketService.sends, 0);
          module.dispose();
          expect(locator.isRegistered<DevicesService>(), isFalse);
          dio.close();
        },
      );
    }
  });
  group('SpaceStateRepository', () {
    group('isLoading', () {
      test('initially returns false', () {
        expect(repository.isLoading, isFalse);
      });
    });

    group('fetchLightingState', () {
      test('returns LightingStateModel on successful API response', () async {
        const spaceId = 'space-123';
        final rawData = {
          'data': {
            'detected_mode': 'work',
            'mode_confidence': 'exact',
            'mode_match_percentage': 95.0,
            'last_applied_mode': 'work',
            'last_applied_at': '2024-01-01T12:00:00Z',
            'total_lights': 5,
            'lights_on': 3,
            'average_brightness': 75.0,
            'roles': <String, dynamic>{},
            'other': {
              'is_on': true,
              'is_on_mixed': false,
              'brightness': 80,
              'devices_count': 2,
              'devices_on': 2,
              'is_brightness_mixed': false,
              'is_color_temperature_mixed': false,
              'is_color_mixed': false,
              'is_white_mixed': false,
            },
          },
        };

        final httpResponse = createMockHttpResponse<SpacesModuleResLightingState>(
          FakeSpacesModuleResLightingState(),
          rawData,
          200,
        );

        when(() => mockClient.getSpacesModuleSpaceLightingState(id: spaceId))
            .thenAnswer((_) async => httpResponse);

        final result = await repository.fetchLightingState(spaceId);

        expect(result, isNotNull);
        expect(result!.spaceId, equals(spaceId));
        expect(result.detectedMode, equals(LightingMode.work));
        expect(result.modeConfidence, equals(ModeConfidence.exact));
        expect(result.totalLights, equals(5));
        expect(result.lightsOn, equals(3));
        verify(() => mockClient.getSpacesModuleSpaceLightingState(id: spaceId))
            .called(1);
      });

      test('returns null on API error', () async {
        const spaceId = 'space-123';

        when(() => mockClient.getSpacesModuleSpaceLightingState(id: spaceId))
            .thenThrow(DioException(requestOptions: RequestOptions(path: '')));

        final result = await repository.fetchLightingState(spaceId);

        expect(result, isNull);
      });

      test('caches lighting state after successful fetch', () async {
        const spaceId = 'space-123';
        final rawData = {
          'data': {
            'detected_mode': 'relax',
            'mode_confidence': 'approximate',
            'total_lights': 3,
            'lights_on': 1,
            'roles': <String, dynamic>{},
            'other': {
              'is_on': false,
              'is_on_mixed': false,
              'devices_count': 0,
              'devices_on': 0,
              'is_brightness_mixed': false,
              'is_color_temperature_mixed': false,
              'is_color_mixed': false,
              'is_white_mixed': false,
            },
          },
        };

        final httpResponse = createMockHttpResponse<SpacesModuleResLightingState>(
          FakeSpacesModuleResLightingState(),
          rawData,
          200,
        );

        when(() => mockClient.getSpacesModuleSpaceLightingState(id: spaceId))
            .thenAnswer((_) async => httpResponse);

        await repository.fetchLightingState(spaceId);

        final cached = repository.getLightingState(spaceId);
        expect(cached, isNotNull);
        expect(cached!.detectedMode, equals(LightingMode.relax));
      });
    });

    group('fetchClimateState', () {
      test('returns ClimateStateModel on successful API response', () async {
        const spaceId = 'space-123';
        final rawData = {
          'data': {
            'has_climate': true,
            'mode': 'heat',
            'current_temperature': 21.5,
            'current_humidity': 45.0,
            'heating_setpoint': 22.0,
            'cooling_setpoint': 24.0,
            'min_setpoint': 15.0,
            'max_setpoint': 30.0,
                        'supports_heating': true,
            'supports_cooling': true,
            'is_mixed': false,
            'devices_count': 2,
          },
        };

        final httpResponse = createMockHttpResponse<SpacesModuleResClimateState>(
          FakeSpacesModuleResClimateState(),
          rawData,
          200,
        );

        when(() => mockClient.getSpacesModuleSpaceClimate(id: spaceId))
            .thenAnswer((_) async => httpResponse);

        final result = await repository.fetchClimateState(spaceId);

        expect(result, isNotNull);
        expect(result!.spaceId, equals(spaceId));
        expect(result.hasClimate, isTrue);
        expect(result.mode, equals(ClimateMode.heat));
        expect(result.currentTemperature, equals(21.5));
        expect(result.heatingSetpoint, equals(22.0));
        verify(() => mockClient.getSpacesModuleSpaceClimate(id: spaceId))
            .called(1);
      });

      test('returns null on API error', () async {
        const spaceId = 'space-123';

        when(() => mockClient.getSpacesModuleSpaceClimate(id: spaceId))
            .thenThrow(DioException(requestOptions: RequestOptions(path: '')));

        final result = await repository.fetchClimateState(spaceId);

        expect(result, isNull);
      });
    });

    group('fetchUndoState', () {
      test('returns UndoStateModel on successful API response', () async {
        const spaceId = 'space-123';
        final rawData = {
          'data': {
            'can_undo': true,
            'action_description': 'Turn off all lights',
            'intent_category': 'lighting',
            'captured_at': '2024-01-01T12:00:00Z',
            'expires_in_seconds': 30,
          },
        };

        final httpResponse = createMockHttpResponse<SpacesModuleResUndoState>(
          FakeSpacesModuleResUndoState(),
          rawData,
          200,
        );

        when(() => mockClient.getSpacesModuleSpaceUndoState(id: spaceId))
            .thenAnswer((_) async => httpResponse);

        final result = await repository.fetchUndoState(spaceId);

        expect(result, isNotNull);
        expect(result!.canUndo, isTrue);
        expect(result.actionDescription, equals('Turn off all lights'));
        expect(result.intentCategory, equals(IntentCategory.lighting));
        expect(result.expiresInSeconds, equals(30));
        verify(() => mockClient.getSpacesModuleSpaceUndoState(id: spaceId))
            .called(1);
      });

      test('returns null when API returns null data', () async {
        const spaceId = 'space-123';
        final rawData = {'data': null};

        final httpResponse = createMockHttpResponse<SpacesModuleResUndoState>(
          FakeSpacesModuleResUndoState(),
          rawData,
          200,
        );

        when(() => mockClient.getSpacesModuleSpaceUndoState(id: spaceId))
            .thenAnswer((_) async => httpResponse);

        final result = await repository.fetchUndoState(spaceId);

        expect(result, isNull);
      });

      test('returns null on API error', () async {
        const spaceId = 'space-123';

        when(() => mockClient.getSpacesModuleSpaceUndoState(id: spaceId))
            .thenThrow(DioException(requestOptions: RequestOptions(path: '')));

        final result = await repository.fetchUndoState(spaceId);

        expect(result, isNull);
      });
    });

    group('fetchSuggestion', () {
      test('returns SuggestionModel on successful API response', () async {
        const spaceId = 'space-123';
        final rawData = {
          'data': {
            'type': 'lighting_relax',
            'title': 'Switch to relax mode',
            'reason': 'It is evening time',
            'intent_type': 'lighting',
            'intent_mode': 'relax',
          },
        };

        final httpResponse = createMockHttpResponse<SpacesModuleResSuggestion>(
          FakeSpacesModuleResSuggestion(),
          rawData,
          200,
        );

        when(() => mockClient.getSpacesModuleSpaceSuggestion(id: spaceId))
            .thenAnswer((_) async => httpResponse);

        final result = await repository.fetchSuggestion(spaceId);

        expect(result, isNotNull);
        expect(result!.type, equals(SuggestionType.lightingRelax));
        expect(result.title, equals('Switch to relax mode'));
        expect(result.reason, equals('It is evening time'));
        expect(result.intentType, equals('lighting'));
        expect(result.intentMode, equals('relax'));
        verify(() => mockClient.getSpacesModuleSpaceSuggestion(id: spaceId))
            .called(1);
      });

      test('returns null when API returns null data', () async {
        const spaceId = 'space-123';
        final rawData = {'data': null};

        final httpResponse = createMockHttpResponse<SpacesModuleResSuggestion>(
          FakeSpacesModuleResSuggestion(),
          rawData,
          200,
        );

        when(() => mockClient.getSpacesModuleSpaceSuggestion(id: spaceId))
            .thenAnswer((_) async => httpResponse);

        final result = await repository.fetchSuggestion(spaceId);

        expect(result, isNull);
      });
    });

    group('updateLightingState', () {
      test('updates cached state from JSON', () {
        const spaceId = 'space-123';
        final json = {
          'detected_mode': 'night',
          'mode_confidence': 'exact',
          'total_lights': 2,
          'lights_on': 0,
          'roles': <String, dynamic>{},
          'other': {
            'is_on': false,
            'is_on_mixed': false,
            'devices_count': 0,
            'devices_on': 0,
            'is_brightness_mixed': false,
            'is_color_temperature_mixed': false,
            'is_color_mixed': false,
            'is_white_mixed': false,
          },
        };

        repository.updateLightingState(spaceId, json);

        final cached = repository.getLightingState(spaceId);
        expect(cached, isNotNull);
        expect(cached!.detectedMode, equals(LightingMode.night));
        expect(cached.totalLights, equals(2));
        expect(cached.lightsOn, equals(0));
      });

      test('notifies listeners when state is updated', () {
        const spaceId = 'space-123';
        final json = {
          'detected_mode': 'work',
          'mode_confidence': 'none',
          'total_lights': 1,
          'lights_on': 1,
          'roles': <String, dynamic>{},
          'other': {
            'is_on': true,
            'is_on_mixed': false,
            'devices_count': 1,
            'devices_on': 1,
            'is_brightness_mixed': false,
            'is_color_temperature_mixed': false,
            'is_color_mixed': false,
            'is_white_mixed': false,
          },
        };

        var notified = false;
        repository.addListener(() => notified = true);

        repository.updateLightingState(spaceId, json);

        expect(notified, isTrue);
      });
    });

    group('updateClimateState', () {
      test('updates cached state from JSON', () {
        const spaceId = 'space-123';
        final json = {
          'has_climate': true,
          'mode': 'cool',
          'current_temperature': 26.0,
          'cooling_setpoint': 24.0,
                    'supports_heating': false,
          'supports_cooling': true,
          'is_mixed': false,
          'devices_count': 1,
          'min_setpoint': 18.0,
          'max_setpoint': 28.0,
        };

        repository.updateClimateState(spaceId, json);

        final cached = repository.getClimateState(spaceId);
        expect(cached, isNotNull);
        expect(cached!.mode, equals(ClimateMode.cool));
        expect(cached.currentTemperature, equals(26.0));
        expect(cached.coolingSetpoint, equals(24.0));
      });
    });

    group('clearAll', () {
      test('clears all cached state', () async {
        const spaceId = 'space-123';

        // Setup and fetch some state
        final rawData = {
          'data': {
            'detected_mode': 'work',
            'mode_confidence': 'exact',
            'total_lights': 1,
            'lights_on': 1,
            'roles': <String, dynamic>{},
            'other': {
              'is_on': true,
              'is_on_mixed': false,
              'devices_count': 1,
              'devices_on': 1,
              'is_brightness_mixed': false,
              'is_color_temperature_mixed': false,
              'is_color_mixed': false,
              'is_white_mixed': false,
            },
          },
        };

        final httpResponse = createMockHttpResponse<SpacesModuleResLightingState>(
          FakeSpacesModuleResLightingState(),
          rawData,
          200,
        );

        when(() => mockClient.getSpacesModuleSpaceLightingState(id: spaceId))
            .thenAnswer((_) async => httpResponse);

        await repository.fetchLightingState(spaceId);
        expect(repository.getLightingState(spaceId), isNotNull);

        // Clear all
        repository.clearAll();

        expect(repository.getLightingState(spaceId), isNull);
        expect(repository.getClimateState(spaceId), isNull);
        expect(repository.getUndoState(spaceId), isNull);
        expect(repository.getSuggestion(spaceId), isNull);
      });

      test('resets loading counter', () async {
        repository.clearAll();
        expect(repository.isLoading, isFalse);
      });
    });

    group('clearForSpace', () {
      test('clears only specified space state', () async {
        const spaceId1 = 'space-1';
        const spaceId2 = 'space-2';

        final json = {
          'detected_mode': 'work',
          'mode_confidence': 'exact',
          'total_lights': 1,
          'lights_on': 1,
          'roles': <String, dynamic>{},
          'other': {
            'is_on': true,
            'is_on_mixed': false,
            'devices_count': 1,
            'devices_on': 1,
            'is_brightness_mixed': false,
            'is_color_temperature_mixed': false,
            'is_color_mixed': false,
            'is_white_mixed': false,
          },
        };

        repository.updateLightingState(spaceId1, json);
        repository.updateLightingState(spaceId2, json);

        expect(repository.getLightingState(spaceId1), isNotNull);
        expect(repository.getLightingState(spaceId2), isNotNull);

        repository.clearForSpace(spaceId1);

        expect(repository.getLightingState(spaceId1), isNull);
        expect(repository.getLightingState(spaceId2), isNotNull);
      });
    });

    group('invalidateUndoState', () {
      test('removes cached undo state for space', () async {
        const spaceId = 'space-123';
        final rawData = {
          'data': {
            'can_undo': true,
            'action_description': 'Test action',
            'intent_category': 'lighting',
            'expires_in_seconds': 30,
          },
        };

        final httpResponse = createMockHttpResponse<SpacesModuleResUndoState>(
          FakeSpacesModuleResUndoState(),
          rawData,
          200,
        );

        when(() => mockClient.getSpacesModuleSpaceUndoState(id: spaceId))
            .thenAnswer((_) async => httpResponse);

        await repository.fetchUndoState(spaceId);
        expect(repository.getUndoState(spaceId), isNotNull);

        repository.invalidateUndoState(spaceId);

        expect(repository.getUndoState(spaceId), isNull);
      });
    });

    group('concurrent loading tracking', () {
      test('tracks multiple concurrent fetches correctly', () async {
        const spaceId = 'space-123';
        final rawData = {
          'data': {
            'detected_mode': 'work',
            'mode_confidence': 'exact',
            'total_lights': 1,
            'lights_on': 1,
            'roles': <String, dynamic>{},
            'other': {
              'is_on': true,
              'is_on_mixed': false,
              'devices_count': 1,
              'devices_on': 1,
              'is_brightness_mixed': false,
              'is_color_temperature_mixed': false,
              'is_color_mixed': false,
              'is_white_mixed': false,
            },
          },
        };

        final httpResponse = createMockHttpResponse<SpacesModuleResLightingState>(
          FakeSpacesModuleResLightingState(),
          rawData,
          200,
        );

        when(() => mockClient.getSpacesModuleSpaceLightingState(id: spaceId))
            .thenAnswer((_) async => httpResponse);

        // Start multiple fetches concurrently
        final future1 = repository.fetchLightingState(spaceId);
        final future2 = repository.fetchLightingState(spaceId);

        // Wait for both to complete
        await Future.wait([future1, future2]);

        // After all fetches complete, loading should be false
        expect(repository.isLoading, isFalse);
      });
    });
  });
}
