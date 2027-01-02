import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/core/services/local_preferences.dart';
import 'package:fastybird_smart_panel/core/utils/secure_storage.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import '../display_fixtures.dart';

class _ApiClient extends Mock implements ApiClient {}

class _ReadOnlyStorage extends Fake implements SecureStorageFallback {
  _ReadOnlyStorage(this.oldValue);
  final String? oldValue;

  @override
  Future<String?> read({required String key}) async =>
      key == 'microphone_locally_blocked' ? oldValue : null;

  @override
  Future<void> write({
    required String key,
    required String value,
    bool throwOnFailure = false,
  }) async => throw const FileSystemException('read only');
}

/// Answers the saves, which are not sent through the generated client.
class _Backend implements HttpClientAdapter {
  final List<Object?> sent = [];
  int status = 200;

  // When set, a request is answered only when the test does so.
  List<Completer<void>>? held;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    expect(
      '${options.method} ${options.path}',
      'PATCH /modules/displays/displays/me',
    );
    sent.add(options.data);
    if (held case final held?) {
      final answer = Completer<void>();
      held.add(answer);
      await answer.future;
    }
    if (status == 0) throw DioException(requestOptions: options);

    return ResponseBody.fromString('', status);
  }

  @override
  void close({bool force = false}) {}
}

/// The whole body: a save that named another setting could put it back.
Map<String, Object?> _only(bool enabled) => {
  'data': {'doorbell_overlay': enabled},
};

void main() {
  late _Backend backend;
  late DisplayRepository repository;

  setUp(() {
    backend = _Backend();
    repository = DisplayRepository(
      apiClient: _ApiClient(),
      dio: Dio()..httpClientAdapter = backend,
    );
  });

  test(
    'microphone consent survives reconnect only for the same pairing',
    () async {
      final data = displayJson({
        'audio_input_supported': true,
        'microphone': true,
      });
      final model = DisplayModel.fromJson(data);
      repository.setDisplay(model);
      expect(repository.hasMicrophoneEnabled, isFalse);
      expect(await repository.setMicrophoneState(true), isTrue);
      repository.insertDisplay({...data, 'brightness': 30});
      repository.setDisplay(model);
      expect(repository.hasMicrophoneEnabled, isTrue);

      repository.setDisplay(null);
      repository.setDisplay(model);
      expect(repository.hasMicrophoneEnabled, isFalse);
      expect(await repository.setMicrophoneState(true), isTrue);
      repository.insertDisplay({...data, 'id': 'another-display'});
      expect(repository.hasMicrophoneEnabled, isFalse);
    },
  );

  test('a delayed consent reset cannot mute a newly confirmed input', () async {
    final guards = <bool Function()>[];
    final panel = DisplayRepository(
      apiClient: _ApiClient(),
      dio: Dio()..httpClientAdapter = backend,
      muteLocally: (current, {required explicit}) async {
        expect(explicit, isFalse);
        guards.add(current);
        return true;
      },
    )..enforceMicrophoneBlock();
    final data = displayJson({
      'audio_input_supported': true,
      'microphone': true,
    });
    panel.setDisplay(DisplayModel.fromJson(data));
    expect(guards.single(), isTrue);
    expect(await panel.setMicrophoneState(true), isTrue);
    expect(guards.single(), isFalse);
    panel.insertDisplay({...data, 'id': 'another-display'});
    expect(guards, hasLength(2));
    expect(guards.first(), isFalse);
    expect(guards.last(), isTrue);
    expect(await panel.setMicrophoneState(true), isTrue);
    expect(guards.last(), isFalse);
  });

  test(
    'factory reset invalidates a microphone enable still being saved',
    () async {
      final local = LocalPreferencesService();
      final panel =
          DisplayRepository(
            apiClient: _ApiClient(),
            dio: Dio()..httpClientAdapter = backend,
            preferences: local,
          )..insertDisplay(
            displayJson({'audio_input_supported': true, 'microphone': true}),
          );
      final answers = backend.held = [];
      final enabling = panel.setMicrophoneState(true);
      await pumpEventQueue();
      await local.clearAll();
      answers.single.complete();
      expect(await enabling, isTrue);
      expect(panel.hasMicrophoneEnabled, isFalse);
    },
  );

  for (final old in [null, 'false', 'true']) {
    test(
      'a cold start cannot recover a microphone grant from $old on read-only storage',
      () async {
        final storage = _ReadOnlyStorage(old);
        final model = DisplayModel.fromJson(
          displayJson({'audio_input_supported': true, 'microphone': true}),
        );
        Future<DisplayRepository> boot() async {
          final preferences = LocalPreferencesService(
            securedStorageFallback: storage,
          );
          await preferences.load();
          return DisplayRepository(
            apiClient: _ApiClient(),
            dio: Dio()..httpClientAdapter = backend,
            preferences: preferences,
          )..setDisplay(model);
        }

        final panel = await boot();
        expect(panel.hasMicrophoneEnabled, isFalse);
        expect(await panel.setMicrophoneState(true), isTrue);
        expect(panel.hasMicrophoneEnabled, isTrue);
        expect((await boot()).hasMicrophoneEnabled, isFalse);

        final answers = backend.held = [];
        final enable = panel.setMicrophoneState(true);
        await pumpEventQueue();
        final mute = panel.setMicrophoneState(false);
        expect(panel.hasMicrophoneEnabled, isFalse);
        answers.single.complete();
        expect(await enable, isTrue);
        await pumpEventQueue();
        expect(panel.hasMicrophoneEnabled, isFalse);
        backend.status = 503;
        answers.last.complete();
        expect(await mute, isFalse);
        expect(panel.hasMicrophoneEnabled, isFalse);
        expect((await boot()).hasMicrophoneEnabled, isFalse);
      },
    );
  }

  test(
    'a rejected mute stays local through stale updates, reset and restart',
    () async {
      final directory = await Directory.systemTemp.createTemp('panel-privacy');
      addTearDown(() => directory.delete(recursive: true));
      LocalPreferencesService preferences() => LocalPreferencesService(
        securedStorageFallback: SecureStorageFallback(
          directory: directory.path,
        ),
      );
      final local = preferences();
      final data = displayJson({
        'audio_input_supported': true,
        'microphone': true,
      });
      final model = DisplayModel.fromJson(data);
      repository = DisplayRepository(
        apiClient: _ApiClient(),
        dio: Dio()..httpClientAdapter = backend,
        preferences: local,
      )..setDisplay(model);
      expect(await repository.setMicrophoneState(true), isTrue);
      expect(repository.hasMicrophoneEnabled, isTrue);
      backend.status = 403;
      final save = repository.setMicrophoneState(false);
      expect(repository.hasMicrophoneEnabled, isFalse);
      expect(await save, isFalse);
      repository.insertDisplay({...data, 'brightness': 30});
      expect(repository.display!.microphone, isTrue);
      expect(repository.hasMicrophoneEnabled, isFalse);
      repository.setDisplay(null);
      await local.clearAll();
      final restored = preferences();
      await restored.load();
      repository = DisplayRepository(
        apiClient: _ApiClient(),
        dio: Dio()..httpClientAdapter = backend,
        preferences: restored,
      )..setDisplay(model);
      expect(repository.hasMicrophoneEnabled, isFalse);
      expect(await repository.setMicrophoneState(true), isFalse);
      expect(repository.hasMicrophoneEnabled, isFalse);
      backend.status = 200;
      expect(await repository.setMicrophoneState(true), isTrue);
      expect(repository.hasMicrophoneEnabled, isTrue);
    },
  );

  test('the doorbell overlay is on until the backend says otherwise', () {
    expect(repository.hasDoorbellOverlay, isTrue);

    repository.insertDisplay(displayJson({'doorbell_overlay': false}));
    expect(repository.hasDoorbellOverlay, isFalse);

    repository.insertDisplay(displayJson());
    expect(repository.hasDoorbellOverlay, isTrue);
  });

  test('saves the doorbell overlay', () async {
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    var told = 0;
    repository.addListener(() => told++);

    expect(await repository.setDisplayDoorbellOverlay(false), isTrue);
    expect(backend.sent, [_only(false)]);
    expect(repository.hasDoorbellOverlay, isFalse);
    expect(told, 1);

    expect(await repository.setDisplayDoorbellOverlay(true), isTrue);
    expect(backend.sent, [_only(false), _only(true)]);
    expect(repository.hasDoorbellOverlay, isTrue);
  });

  test('keeps the doorbell overlay when saving fails', () async {
    expect(await repository.setDisplayDoorbellOverlay(false), isFalse);
    expect(backend.sent, isEmpty);

    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    for (final failure in [500, 0]) {
      backend.status = failure;
      expect(await repository.setDisplayDoorbellOverlay(false), isFalse);
      expect(repository.hasDoorbellOverlay, isTrue, reason: '$failure');
    }
  });

  test('saves the doorbell overlay one switch after the other', () async {
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    final answers = backend.held = [];

    final off = repository.setDisplayDoorbellOverlay(false);
    final on = repository.setDisplayDoorbellOverlay(true);
    await pumpEventQueue();
    // The second could otherwise overtake the first, here or on the backend.
    expect(backend.sent, [_only(false)]);

    answers.single.complete();
    expect(await off, isTrue);
    await pumpEventQueue();
    expect(backend.sent, [_only(false), _only(true)]);

    answers.last.complete();
    expect(await on, isTrue);
    expect(repository.hasDoorbellOverlay, isTrue);
  });

  test('keeps what the admin chose while a save was on its way', () async {
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    final answers = backend.held = [];

    final off = repository.setDisplayDoorbellOverlay(false);
    await pumpEventQueue();
    // The save went through, then the admin switched it on again, and the
    // answer to the save is the last to arrive.
    repository
      ..insertDisplay(displayJson({'doorbell_overlay': false}))
      ..insertDisplay(displayJson({'doorbell_overlay': true}));
    answers.single.complete();

    expect(await off, isTrue);
    expect(repository.hasDoorbellOverlay, isTrue);
  });

  test('keeps a saved setting when an older display came in between', () async {
    repository.setDisplay(
      DisplayModel.fromJson(displayJson({'doorbell_overlay': false})),
    );
    final answers = backend.held = [];

    final on = repository.setDisplayDoorbellOverlay(true);
    await pumpEventQueue();
    // Sent before the save. It already was on there, so no display follows.
    repository.insertDisplay(
      displayJson({'doorbell_overlay': false, 'brightness': 30}),
    );
    answers.single.complete();

    expect(await on, isTrue);
    expect(repository.hasDoorbellOverlay, isTrue);
    expect(repository.brightness, 30);
  });

  test('a failed save does not hold up the next one', () async {
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    final answers = backend.held = [];
    backend.status = 0;

    final first = repository.setDisplayDoorbellOverlay(false);
    final second = repository.setDisplayDoorbellOverlay(false);
    await pumpEventQueue();
    answers.single.complete();
    expect(await first, isFalse);

    backend.status = 200;
    await pumpEventQueue();
    answers.last.complete();
    expect(await second, isTrue);
    expect(backend.sent, [_only(false), _only(false)]);
    expect(repository.hasDoorbellOverlay, isFalse);
  });

  test('a save that is never answered does not hold up the next one', () {
    fakeAsync((async) {
      final backend = _Backend()..held = [];
      final repository = DisplayRepository(
        apiClient: _ApiClient(),
        dio: Dio()..httpClientAdapter = backend,
      )..setDisplay(DisplayModel.fromJson(displayJson()));

      bool? first;
      bool? second;
      repository
          .setDisplayDoorbellOverlay(false)
          .then((saved) => first = saved);
      repository
          .setDisplayDoorbellOverlay(false)
          .then((saved) => second = saved);
      async.elapse(const Duration(seconds: 9));
      expect(backend.sent, hasLength(1));

      async.elapse(const Duration(seconds: 1));
      expect(first, isFalse);
      expect(repository.hasDoorbellOverlay, isTrue);
      expect(backend.sent, hasLength(2));

      backend.held!.last.complete();
      async.flushMicrotasks();
      async.elapse(Duration.zero);
      expect(second, isTrue);
      expect(repository.hasDoorbellOverlay, isFalse);
      expect(async.pendingTimers, isEmpty);
    });
  });

  test('never sends a failed save again on its own', () async {
    // A later change from the admin could be undone by it.
    final dio = Dio()..httpClientAdapter = backend;
    dio.interceptors.add(RetryInterceptor(dio, config: RetryConfig.testConfig));
    repository = DisplayRepository(apiClient: _ApiClient(), dio: dio)
      ..setDisplay(DisplayModel.fromJson(displayJson()));

    backend.status = 503;
    expect(await repository.setDisplayDoorbellOverlay(false), isFalse);
    expect(backend.sent, [_only(false)]);
  });

  // Each setting with a value, what is sent for it, and how it reads back.
  final settings =
      <
        String,
        (
          Object?,
          Future<bool> Function(DisplayRepository),
          Object? Function(DisplayRepository),
          Object?,
        )
      >{
        'dark_mode': (
          true,
          (r) => r.setDisplayDarkMode(true),
          (r) => r.hasDarkMode,
          true,
        ),
        'brightness': (
          40,
          (r) => r.setDisplayBrightness(40),
          (r) => r.brightness,
          40,
        ),
        'screen_lock_duration': (
          60,
          (r) => r.setDisplayScreenLockDuration(60),
          (r) => r.screenLockDuration,
          60,
        ),
        'screen_saver': (
          false,
          (r) => r.setDisplayScreenSaver(false),
          (r) => r.hasScreenSaver,
          false,
        ),
        'doorbell_overlay': (
          false,
          (r) => r.setDisplayDoorbellOverlay(false),
          (r) => r.hasDoorbellOverlay,
          false,
        ),
        'speaker': (
          true,
          (r) => r.setSpeakerState(true),
          (r) => r.hasSpeakerEnabled,
          true,
        ),
        'speaker_volume': (
          70,
          (r) => r.setSpeakerVolume(70),
          (r) => r.speakerVolume,
          70,
        ),
        'microphone': (
          true,
          (r) => r.setMicrophoneState(true),
          (r) => r.hasMicrophoneEnabled,
          true,
        ),
        'microphone_volume': (
          70,
          (r) => r.setMicrophoneVolume(70),
          (r) => r.microphoneVolume,
          70,
        ),
        'number_format': (
          'dot_comma',
          (r) => r.setNumberFormat(NumberFormatSetting.dotComma),
          (r) => r.numberFormat,
          NumberFormatSetting.dotComma,
        ),
        'temperature_unit': (
          'fahrenheit',
          (r) => r.setTemperatureUnit(TemperatureUnit.fahrenheit),
          (r) => r.temperatureUnit,
          TemperatureUnit.fahrenheit,
        ),
        'wind_speed_unit': (
          'knots',
          (r) => r.setWindSpeedUnit(WindSpeedUnit.knots),
          (r) => r.windSpeedUnit,
          WindSpeedUnit.knots,
        ),
        'pressure_unit': (
          'inhg',
          (r) => r.setPressureUnit(PressureUnit.inchesOfMercury),
          (r) => r.pressureUnit,
          PressureUnit.inchesOfMercury,
        ),
        'precipitation_unit': (
          'inches',
          (r) => r.setPrecipitationUnit(PrecipitationUnit.inches),
          (r) => r.precipitationUnit,
          PrecipitationUnit.inches,
        ),
        'distance_unit': (
          'miles',
          (r) => r.setDistanceUnit(DistanceUnit.miles),
          (r) => r.distanceUnit,
          DistanceUnit.miles,
        ),
        'weather_location_id': (
          'prague',
          (r) => r.setWeatherLocationId('prague'),
          (r) => r.weatherLocationId,
          'prague',
        ),
        'space_id': (
          'kitchen',
          (r) => r.setDisplaySpace('kitchen'),
          (r) => r.display!.spaceId,
          'kitchen',
        ),
      };

  for (final MapEntry(key: name, value: (sent, save, read, stored))
      in settings.entries) {
    test('saves $name and names no other setting', () async {
      // Another one could be older here than what the admin has just chosen.
      repository.setDisplay(DisplayModel.fromJson(displayJson()));
      expect(read(repository), isNot(stored));

      expect(await save(repository), isTrue);
      expect(backend.sent, [
        {
          'data': {name: sent},
        },
      ]);
      expect(read(repository), stored);
    });
  }

  final clears = <String, Future<bool> Function(DisplayRepository)>{
    'number_format': (r) => r.setNumberFormat(null),
    'temperature_unit': (r) => r.setTemperatureUnit(null),
    'wind_speed_unit': (r) => r.setWindSpeedUnit(null),
    'pressure_unit': (r) => r.setPressureUnit(null),
    'precipitation_unit': (r) => r.setPrecipitationUnit(null),
    'distance_unit': (r) => r.setDistanceUnit(null),
    'weather_location_id': (r) => r.setWeatherLocationId(null),
    'space_id': (r) => r.setDisplaySpace(null),
  };

  for (final MapEntry(key: name, value: clear) in clears.entries) {
    test('sets $name back to its default', () async {
      final (sent, _, read, stored) = settings[name]!;
      repository.setDisplay(DisplayModel.fromJson(displayJson({name: sent})));
      expect(read(repository), stored);

      expect(await clear(repository), isTrue);
      expect(backend.sent, [
        {
          'data': {name: null},
        },
      ]);
      expect(read(repository), isNull);
    });
  }

  test('keeps two settings changed right after each other', () async {
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    final answers = backend.held = [];

    final brightness = repository.setDisplayBrightness(40);
    final darkMode = repository.setDisplayDarkMode(true);
    await pumpEventQueue();
    // One setting does not wait for another.
    expect(backend.sent, [
      {
        'data': {'brightness': 40},
      },
      {
        'data': {'dark_mode': true},
      },
    ]);

    answers.last.complete();
    expect(await darkMode, isTrue);
    answers.first.complete();
    expect(await brightness, isTrue);
    expect(repository.brightness, 40);
    expect(repository.hasDarkMode, isTrue);
  });

  test(
    'a setting chosen before a reset does not reach the next pairing',
    () async {
      repository.setDisplay(DisplayModel.fromJson(displayJson()));
      final answers = backend.held = [];

      final sent = repository.setDisplayBrightness(40);
      final waiting = repository.setDisplayBrightness(60);
      final choice = repository.choices.choose('brightness', 80);
      await pumpEventQueue();
      expect(backend.sent, hasLength(1));

      repository
        ..setDisplay(null)
        ..setDisplay(DisplayModel.fromJson(displayJson()));
      expect(await sent, isFalse);
      expect(await waiting, isFalse);
      expect(backend.sent, hasLength(1));
      expect(repository.brightness, 100);
      expect(repository.choices.isLast('brightness', choice), isFalse);

      // The new pairing does not wait for the old one.
      final next = repository.setDisplayBrightness(80);
      await pumpEventQueue();
      answers.last.complete();
      expect(await next, isTrue);
      expect(backend.sent, hasLength(2));
      expect(repository.brightness, 80);
    },
  );
}
