import 'dart:async';
import 'dart:io';

import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/runtime_counters.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/audio_recording_service.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/buddy_microphone.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_activation_service.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_pcm.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/wake_word.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/wake_word_native.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:record/record.dart';

class _Display extends ChangeNotifier implements DisplayRepository {
  @override
  final choices = SettingChoices();
  @override
  bool hasMicrophoneEnabled = true;
  @override
  bool audioInputSupported = true;

  void mute() {
    hasMicrophoneEnabled = false;
    notifyListeners();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// No platform registration, microphone input or network access. Only the
/// explicit manual WAV test supplies a temporary file writer.
class _Recorder extends Fake implements RecordPlatform {
  int created = 0;
  int disposed = 0;
  int peakOwners = 0;
  int starts = 0;
  int stops = 0;
  int prompts = 0;
  int files = 0;
  int encoderChecks = 0;
  bool supported = true;
  bool granted = true;
  bool missingTool = false;
  bool failStop = false;
  Completer<void>? starting;
  Completer<void>? stopping;
  Completer<bool>? permission;
  late StreamController<RecordState> states;
  late StreamController<Uint8List> audio;
  RecordConfig? config;
  void Function(String)? onFile;

  @override
  Future<void> create(String recorderId) async {
    created++;
    if (created - disposed > peakOwners) peakOwners = created - disposed;
    states = StreamController(sync: true, onCancel: () async {});
  }

  @override
  Stream<RecordState> onStateChanged(String recorderId) => states.stream;

  @override
  Future<bool> hasPermission(String recorderId, {bool request = true}) async {
    if (request) prompts++;
    return permission?.future ?? granted;
  }

  @override
  Future<bool> isEncoderSupported(
    String recorderId,
    AudioEncoder encoder,
  ) async {
    encoderChecks++;
    return supported;
  }

  @override
  Future<Stream<Uint8List>> startStream(
    String recorderId,
    RecordConfig config,
  ) async {
    starts++;
    this.config = config;
    if (missingTool) throw const ProcessException('parecord', []);
    audio = StreamController(sync: true, onCancel: () async {});
    await starting?.future;
    return audio.stream;
  }

  @override
  Future<void> start(
    String recorderId,
    RecordConfig config, {
    required String path,
  }) async {
    files++;
    onFile!(path);
    await starting?.future;
  }

  @override
  Future<String?> stop(String recorderId) async {
    stops++;
    await stopping?.future;
    if (failStop) throw StateError('stop failed');
    return null;
  }

  @override
  Future<void> dispose(String recorderId) async {
    disposed++;
  }
}

const _optIn = VoiceActivationConfig(
  enabled: true,
  model: WakeWordModel.okayNabuV2,
);
const _tick = Duration(milliseconds: 100);
final _silence = Uint8List(3200);
Uint8List _pcm(int length, int value) =>
    Uint8List(length)..fillRange(0, length, value);

/// Tests of recorder lifecycle use an exact byte marker, independently of
/// native qualification. Arbitrary loud PCM does not match.
class _Marker extends WakeWordDetector {
  int consecutive = 0;
  bool disposed = false;

  @override
  bool detect(Uint8List frame) {
    if (disposed) throw StateError('Stale detector');
    consecutive = frame.every((byte) => byte == 0x7f) ? consecutive + 1 : 0;
    return consecutive == 6;
  }

  @override
  void dispose() {
    super.dispose();
    disposed = true;
  }
}

class _Broken extends _Marker {
  @override
  bool detect(Uint8List frame) => throw StateError('Inference failed');
}

class _Fixture {
  _Fixture(
    this.time, {
    bool linux = false,
    WakeWordLoader? load = _Marker.new,
  }) {
    service =
        VoiceActivationService.withLoader(
            BuddyMicrophone(
              display,
              platform: recorder,
              linux: linux,
              elapsed: () => time.elapsed,
              temporaryDirectory: () async {
                tempRequests++;
                throw StateError('Unexpected temporary file');
              },
            ),
            load,
          )
          ..onSpeechDetected = () {
            wakes++;
          }
          ..onPrepare = () async {
            preparations++;
          }
          ..onCapture = (result) async {
            durations.add(result.duration);
            sent.add(Uint8List.fromList(result.audioBytes));
          };
  }

  final FakeAsync time;
  final display = _Display();
  final recorder = _Recorder();
  late final VoiceActivationService service;
  int wakes = 0;
  int preparations = 0;
  int tempRequests = 0;
  final sent = <Uint8List>[];
  final durations = <Duration>[];

  void start() {
    service.updateConfig(_optIn);
    time.flushMicrotasks();
    expect(service.isListening, isTrue);
  }

  void command() {
    recorder.audio.add(_pcm(1920, 0x7f));
    for (var i = 0; i < 4; i++) {
      time.elapse(_tick);
      recorder.audio.add(_pcm(3200, 0x35));
    }
    expect(service.isRecording, isTrue);
  }

  void silence() {
    for (var i = 0; i < 15; i++) {
      recorder.audio.add(_silence);
      time.elapse(_tick);
    }
  }

  Future<bool> startWithPendingCheck(AudioRecordingService manual) {
    recorder.starting = Completer<void>();
    final started = manual.startRecording();
    time.flushMicrotasks(); // Initial prompt granted, waiting for startStream.
    recorder.permission = Completer<bool>();
    recorder.starting!.complete();
    time.flushMicrotasks();
    expect(recorder.audio.hasListener, isTrue);
    return started;
  }

  void dispose() {
    service.dispose();
    time.flushMicrotasks();
    expect(recorder.peakOwners, lessThanOrEqualTo(1));
    expect(recorder.created, recorder.disposed);
    expect(recorder.files, 0);
    expect(tempRequests, 0);
    expect(service.retainedPcmBytes, 0);
    expect(time.pendingTimers, isEmpty);
  }
}

void main() {
  const library = String.fromEnvironment('FB_WAKE_TEST_LIBRARY');
  const samples = String.fromEnvironment('FB_WAKE_TEST_SAMPLES');
  if (library.isNotEmpty || samples.isNotEmpty) {
    group('microWakeWord', () => _nativeTests(library, samples));
  }
  test(
    'default, legacy enabled and invalid duration cannot start listening',
    () {
      fakeAsync((time) {
        final f = _Fixture(time);
        f.service.start();
        f.service.updateConfig(const VoiceActivationConfig(enabled: true));
        f.service.updateConfig(
          const VoiceActivationConfig(
            enabled: true,
            model: WakeWordModel.okayNabuV2,
            maxRecordingDurationSec: 11,
          ),
        );
        time.flushMicrotasks();
        expect(f.service.config.enabled, isFalse);
        expect(f.recorder.created, 0);
        f.display.mute();
        f.service.updateConfig(_optIn);
        time.flushMicrotasks();
        expect(f.recorder.created, 0);
        f.dispose();
      });
    },
  );

  test(
    'unqualified builds never load a library or prompt, even for an explicit model',
    () {
      fakeAsync((time) {
        final f = _Fixture(time, load: null);
        expect(qualifiedWakeWord, isNull);
        expect(f.service.supportedModel, isNull);
        f.service.updateConfig(_optIn);
        time.elapse(const Duration(minutes: 1));
        expect(f.recorder.created, 0);
        expect(f.service.config.enabled, isFalse);
        expect(f.sent, isEmpty);
        f.dispose();
      });
    },
  );

  test(
    'a missing library or inference failure disarms without sound fallback',
    () {
      for (final duringLoad in [true, false]) {
        fakeAsync((time) {
          final broken = _Broken();
          final f = _Fixture(
            time,
            load: () => duringLoad
                ? MicroWakeWord.open('/missing/buddy_wake_word')
                : broken,
          );
          f.service.updateConfig(_optIn);
          time.flushMicrotasks();
          if (!duringLoad) {
            f.recorder.audio.add(_pcm(32000, 0x7f));
            expect(broken.disposed, isTrue);
          }
          time.elapse(const Duration(minutes: 1));
          expect(f.service.failure, VoiceActivationFailure.model);
          expect(f.service.config.enabled, isFalse);
          expect(f.recorder.prompts, duringLoad ? 0 : 1);
          expect(f.recorder.starts, duringLoad ? 0 : 1);
          expect(f.sent, isEmpty);
          expect(f.wakes, 0);
          f.dispose();
        });
      }
    },
  );

  test('a partial keyword is discarded on mute and on a stream retry', () {
    fakeAsync((time) {
      final detectors = <_Marker>[];
      final f = _Fixture(
        time,
        load: () {
          final marker = _Marker();
          detectors.add(marker);
          return marker;
        },
      )..start();
      f.recorder.audio.add(_pcm(1919, 0x7f));
      f.recorder.audio.addError(StateError('input'));
      expect(detectors.single.disposed, isTrue);
      time.elapse(const Duration(seconds: 1));
      f.recorder.audio.add(_pcm(1, 0x7f));
      expect(f.wakes, 0);
      f.display.mute();
      expect(detectors, hasLength(2));
      expect(detectors.last.disposed, isTrue);
      expect(f.sent, isEmpty);
      f.dispose();
    });
  });

  test(
    'one synthetic hour, 115,200,000 bytes, one fixed ring and no handoff',
    () {
      fakeAsync((time) {
        final f = _Fixture(time)..start();
        final config = f.recorder.config!;
        expect(config.encoder, AudioEncoder.pcm16bits);
        expect(config.sampleRate, 16000);
        expect(config.numChannels, 1);
        var peak = 0;
        for (var i = 0; i < 36000; i++) {
          f.recorder.audio.add(_silence);
          time.elapse(_tick);
          if (f.service.retainedPcmBytes > peak) {
            peak = f.service.retainedPcmBytes;
          }
        }
        expect(time.elapsed, const Duration(hours: 1));
        expect(peak, WakeWordDetector.frameBytes);
        expect(f.service.isListening, isTrue);
        expect(f.recorder.starts, 1);
        expect(f.recorder.prompts, 1);
        expect(f.wakes, 0);
        expect(f.preparations, 0);
        expect(f.sent, isEmpty);
        f.dispose();
        expect(f.recorder.stops, 1);
        expect(f.recorder.audio.hasListener, isFalse);
        expect(f.recorder.states.hasListener, isFalse);
      });
    },
  );

  test(
    'split samples, short bursts and stale frames cannot leak into a command',
    () {
      fakeAsync((time) {
        final f = _Fixture(time)..start();
        final stream = f.recorder.audio;
        for (var i = 0; i < 20; i++) {
          stream.add(_pcm(1280, 0x65)); // 40 ms
          stream.add(_silence);
        }
        expect(f.wakes, 0);
        stream.add(_pcm(1919, 0x7f));
        expect(f.wakes, 0);
        stream.add(Uint8List.fromList([0x7f, ..._pcm(640, 0x21)]));
        expect(f.wakes, 1);
        expect(f.service.retainedPcmBytes, 320000);
        for (var i = 0; i < 4; i++) {
          time.elapse(_tick);
          stream.add(_pcm(3200, 0x35));
        }
        f.silence();
        expect(f.wakes, 1);
        expect(f.preparations, 1);
        expect(f.recorder.stops, 1);
        expect(f.service.retainedPcmBytes, 0);
        expect(f.durations.single, const Duration(milliseconds: 1900));
        final wav = f.sent.single;
        final data = ByteData.sublistView(wav);
        expect(String.fromCharCodes(wav.take(4)), 'RIFF');
        expect(data.getUint32(4, Endian.little), wav.length - 8);
        expect(data.getUint16(22, Endian.little), 1);
        expect(data.getUint32(24, Endian.little), 16000);
        expect(data.getUint16(34, Endian.little), 16);
        expect(data.getUint32(40, Endian.little), wav.length - 44);
        expect(wav.skip(44).take(640), everyElement(0x21));
        expect(wav[684], 0x35);
        expect(wav.skip(44), isNot(contains(anyOf(0x65, 0x7f))));
        time.elapse(const Duration(seconds: 2));
        expect(f.service.isListening, isTrue);
        expect(f.recorder.starts, 2);
        stream.add(_pcm(1920, 0x7f));
        expect(f.wakes, 1);
        f.dispose();
      });
    },
  );

  test('a lone trigger followed by silence never sends ambient history', () {
    fakeAsync((time) {
      final f = _Fixture(time)..start();
      f.recorder.audio.add(_pcm(1920, 0x7f));
      f.silence();
      expect(f.sent, isEmpty);
      expect(f.preparations, 0);
      f.dispose();
    });
  });

  test(
    'both elapsed time and sample count bound one command to ten seconds',
    () {
      for (final overfeed in [false, true]) {
        fakeAsync((time) {
          final f = _Fixture(time)
            ..start()
            ..command();
          if (overfeed) {
            f.recorder.audio.add(_pcm(1200000, 0x12));
            time.flushMicrotasks();
            expect(f.sent.single.length, 320044);
          } else {
            for (var i = 0; i < 96; i++) {
              f.recorder.audio.add(_pcm(1600, 0x12));
              time.elapse(_tick);
            }
            expect(f.durations.single, const Duration(seconds: 10));
            expect(f.sent.single.length, lessThan(320044));
          }
          expect(f.recorder.stops, 1);
          f.dispose();
        });
      }
    },
  );

  test(
    'a delayed progress tick cannot extend a command or accept late audio',
    () {
      fakeAsync((time) {
        final f = _Fixture(time)
          ..start()
          ..command();
        time.elapseBlocking(const Duration(seconds: 12));
        expect(f.service.recordingDuration, const Duration(seconds: 10));
        f.recorder.audio.add(_pcm(3200, 0x7f));
        time.flushMicrotasks();
        expect(f.sent.single.length, 44 + 12800);
        f.dispose();
      });
    },
  );

  for (final event in [
    'pending mute',
    'display mute',
    'permission',
    'dispose',
    'stream error',
    'state error',
    'stop',
  ]) {
    test('$event interrupts a command and prevents stale audio or restart', () {
      fakeAsync((time) {
        final f = _Fixture(time)
          ..start()
          ..command();
        switch (event) {
          case 'pending mute':
            f.display.choices.choose(SettingChoices.microphone, false);
            expect(f.display.hasMicrophoneEnabled, isTrue);
            f.display.choices.clear();
          case 'display mute':
            f.display.mute();
          case 'permission':
            f.recorder.granted = false;
            time.elapse(const Duration(milliseconds: 100));
          case 'dispose':
            f.service.dispose();
          case 'stream error':
            f.recorder.audio.addError(StateError('input'));
          case 'state error':
            f.recorder.states.addError(StateError('input'));
          case 'stop':
            f.service.stop();
        }
        expect(f.service.retainedPcmBytes, 0);
        f.recorder.audio.add(_pcm(16000, 0x7f));
        time.elapse(const Duration(minutes: 1));
        expect(f.service.config.enabled, isFalse);
        expect(f.recorder.starts, 1);
        expect(f.recorder.stops, 1);
        expect(f.sent, isEmpty);
        f.dispose();
      });
    });
  }

  test('permission timeout drops all audio and never prompts again', () {
    fakeAsync((time) {
      final f = _Fixture(time)
        ..start()
        ..command();
      f.recorder.permission = Completer<bool>();
      time.elapse(const Duration(milliseconds: 1100));
      expect(f.service.retainedPcmBytes, 0);
      f.recorder.permission!.complete(true);
      time.elapse(const Duration(seconds: 5));
      expect(f.recorder.prompts, 1);
      expect(f.recorder.starts, 1);
      expect(f.sent, isEmpty);
      f.dispose();
    });
  });

  test(
    'a fresh opt-in is required after mute, even if a stale enabled flag comes back',
    () {
      fakeAsync((time) {
        final f = _Fixture(time)..start();
        f.display.choices.choose(SettingChoices.microphone, false);
        f.display.choices.clear();
        expect(f.service.config.model, isNull);
        f.service.updateConfig(const VoiceActivationConfig(enabled: true));
        time.elapse(const Duration(seconds: 5));
        expect(f.service.config.enabled, isFalse);
        expect(f.recorder.starts, 1);
        f.dispose();
      });
    },
  );

  test(
    'permission loss during manual capture also disarms suspended automatic listening',
    () {
      fakeAsync((time) {
        final f = _Fixture(time, linux: true)..start();
        final manual = AudioRecordingService(f.service.microphone);
        manual.startRecording();
        time.flushMicrotasks();
        expect(manual.isRecording, isTrue);
        f.recorder.granted = false;
        time.elapse(const Duration(milliseconds: 500));
        expect(manual.isRecording, isFalse);
        expect(manual.wasAutoStopped, isFalse);
        f.recorder.granted = true;
        time.elapse(const Duration(seconds: 5));
        expect(f.service.config.enabled, isFalse);
        expect(f.recorder.starts, 2);
        manual.dispose();
        f.dispose();
      });
    },
  );

  test('manual cancellation during native start releases the late session', () {
    fakeAsync((time) {
      final f = _Fixture(time, linux: true);
      final manual = AudioRecordingService(f.service.microphone);
      f.recorder.starting = Completer<void>();
      manual.startRecording();
      time.flushMicrotasks();
      manual.cancelRecording();
      f.recorder.starting!.complete();
      time.elapse(const Duration(seconds: 40));
      expect(manual.isRecording, isFalse);
      expect(manual.wasAutoStopped, isFalse);
      expect(f.recorder.stops, 1);
      manual.dispose();
      f.dispose();
    });
  });

  test('cancel while permission or start is pending, then enable again', () {
    for (final prompt in [false, true]) {
      fakeAsync((time) {
        final f = _Fixture(time);
        if (prompt) {
          f.recorder.permission = Completer<bool>();
        } else {
          f.recorder.starting = Completer<void>();
        }
        f.service.updateConfig(_optIn);
        time.flushMicrotasks();
        f.service.stop();
        f.service.updateConfig(_optIn);
        time.flushMicrotasks();
        expect(f.recorder.created, 1);
        f.recorder.permission?.complete(true);
        f.recorder.starting?.complete();
        time.flushMicrotasks();
        expect(f.service.isListening, isTrue);
        expect(f.recorder.created, 2);
        expect(f.recorder.starts, prompt ? 1 : 2);
        f.dispose();
      });
    }
  });

  test(
    'synchronous cancellation from the trigger callback drops the rest of the chunk',
    () {
      fakeAsync((time) {
        final f = _Fixture(time)..start();
        f.service.onSpeechDetected = f.service.stop;
        f.recorder.audio.add(_pcm(160000, 0x7f));
        expect(f.service.retainedPcmBytes, 0);
        expect(f.service.isRunning, isFalse);
        f.dispose();
      });
    },
  );

  test(
    'stop, permission loss or mute during command preparation prevents delivery',
    () {
      for (final event in ['stop', 'permission', 'mute', 'stop failure']) {
        fakeAsync((time) {
          final f = _Fixture(time)
            ..start()
            ..command();
          final pending = Completer<void>();
          f.service.onPrepare = () => pending.future;
          f.recorder.failStop = event == 'stop failure';
          if (event == 'stop') f.recorder.stopping = Completer<void>();
          f.silence();
          switch (event) {
            case 'stop':
              f.service.stop();
              f.recorder.stopping!.complete();
            case 'permission':
              f.recorder.granted = false;
            case 'mute':
              f.display.mute();
          }
          pending.complete();
          time.elapse(const Duration(seconds: 10));
          expect(f.sent, isEmpty);
          expect(f.recorder.starts, 1);
          expect(f.service.retainedPcmBytes, 0);
          f.dispose();
        });
      }
    },
  );

  test(
    'mute aborts an in-flight handoff, wipes bytes and prevents cooldown restart',
    () {
      fakeAsync((time) {
        final f = _Fixture(time)
          ..start()
          ..command();
        final pending = Completer<void>();
        late VoiceActivationCaptureResult handoff;
        f.service.onCapture = (result) {
          handoff = result;
          return pending.future;
        };
        f.silence();
        expect(handoff.audioBytes[0], 0x52);
        f.display.mute();
        expect(handoff.cancelToken.isCancelled, isTrue);
        expect(handoff.audioBytes, everyElement(0));
        pending.complete();
        time.elapse(const Duration(seconds: 10));
        expect(f.recorder.starts, 1);
        f.dispose();
      });
    },
  );

  test('a failed callback is not retried', () {
    fakeAsync((time) {
      final f = _Fixture(time)
        ..start()
        ..command();
      f.service.onCapture = (_) async => throw StateError('callback');
      f.silence();
      time.elapse(const Duration(seconds: 10));
      expect(f.service.config.enabled, isFalse);
      expect(f.recorder.starts, 1);
      f.dispose();
    });
  });

  test('EOF, errors and a stalled stream share a finite retry budget', () {
    fakeAsync((time) {
      final f = _Fixture(time)..start();
      f.recorder.audio.addError(StateError('stream'));
      expect(f.service.retainedPcmBytes, 0);
      time.elapse(const Duration(milliseconds: 999));
      expect(f.recorder.starts, 1);
      time.elapse(const Duration(milliseconds: 1));
      expect(f.recorder.starts, 2);
      f.recorder.audio.close();
      time.elapse(const Duration(seconds: 2));
      expect(f.recorder.starts, 3);
      time.elapse(const Duration(hours: 1));
      expect(f.recorder.starts, 3);
      expect(f.recorder.prompts, 1);
      expect(f.service.config.enabled, isFalse);
      f.dispose();
    });
  });

  test(
    'mute during retry and a late permission check cannot re-enable the engine',
    () {
      fakeAsync((time) {
        final f = _Fixture(time)..start();
        f.recorder.permission = Completer<bool>();
        time.elapse(const Duration(milliseconds: 500));
        f.recorder.states.add(RecordState.pause);
        f.display.mute();
        f.recorder.permission!.complete(true);
        time.elapse(const Duration(minutes: 1));
        expect(f.recorder.starts, 1);
        f.dispose();
      });
    },
  );

  test(
    'permission denial, unsupported Android PCM and missing parecord fail closed',
    () {
      for (final cause in ['denied', 'unsupported', 'missing']) {
        fakeAsync((time) {
          final f = _Fixture(time, linux: cause == 'missing');
          f.recorder.granted = cause != 'denied';
          f.recorder.supported = false;
          f.recorder.missingTool = cause == 'missing';
          f.service.updateConfig(_optIn);
          time.elapse(const Duration(minutes: 1));
          expect(f.service.config.enabled, isFalse);
          expect(f.service.failure, VoiceActivationFailure.microphone);
          expect(f.recorder.starts, cause == 'missing' ? 1 : 0);
          expect(f.recorder.disposed, 1);
          expect(f.sent, isEmpty);
          f.dispose();
        });
      }
    },
  );

  test('manual Linux capture keeps early PCM and counts its elapsed time', () {
    fakeAsync((time) {
      final f = _Fixture(time, linux: true);
      final manual = AudioRecordingService(f.service.microphone);
      final starts = <bool>[];
      f.startWithPendingCheck(manual).then(starts.add);
      f.recorder.audio.add(Uint8List.fromList([1, 2, 3]));
      time.elapse(const Duration(milliseconds: 600));
      expect(starts, isEmpty);
      f.recorder.permission!.complete(true);
      time.flushMicrotasks();
      expect(starts, [true]);
      f.recorder.audio.add(Uint8List.fromList([4, 5, 6]));
      final results = <RecordedAudio?>[];
      manual.stopRecording().then(results.add);
      time.flushMicrotasks();
      expect(results.single!.bytes.skip(44), [1, 2, 3, 4, 5, 6]);
      expect(results.single!.duration, const Duration(milliseconds: 600));
      manual.dispose();
      f.dispose();
    });
  });

  test('a full startup buffer waits for permission and stays bounded', () {
    fakeAsync((time) {
      final f = _Fixture(time, linux: true);
      final manual = AudioRecordingService(f.service.microphone);
      final starts = <bool>[];
      f.startWithPendingCheck(manual).then(starts.add);
      f.recorder.audio.add(_pcm(960002, 0x21));
      f.recorder.audio.add(_pcm(2, 0x42));
      time.flushMicrotasks();
      expect(f.recorder.stops, 0);
      expect(manual.wasAutoStopped, isFalse);
      expect(starts, isEmpty);
      f.recorder.permission!.complete(true);
      time.flushMicrotasks();
      expect(starts, [true]);
      expect(manual.wasAutoStopped, isTrue);
      final results = <RecordedAudio?>[];
      manual.stopRecording().then(results.add);
      time.flushMicrotasks();
      expect(results.single!.bytes.length, 44 + 960000);
      expect(results.single!.bytes.last, 0x21);
      expect(f.recorder.stops, 1);
      manual.dispose();
      f.dispose();
    });
  });

  for (final event in [
    'denied',
    'permission error',
    'timeout',
    'stream error',
    'mute',
    'cancel',
    'stop',
    'dispose',
  ]) {
    test('manual startup discards pending PCM on $event', () {
      fakeAsync((time) {
        final f = _Fixture(time, linux: true);
        final manual = AudioRecordingService(f.service.microphone);
        final starts = <bool>[];
        final results = <RecordedAudio?>[];
        f.startWithPendingCheck(manual).then(starts.add);
        f.recorder.audio.add(_pcm(event == 'denied' ? 960000 : 3200, 0x22));
        final check = f.recorder.permission!;
        switch (event) {
          case 'denied':
            check.complete(false);
          case 'permission error':
            check.completeError(StateError('permission'));
          case 'timeout':
            time.elapse(const Duration(seconds: 1));
          case 'stream error':
            f.recorder.audio.addError(StateError('input'));
          case 'mute':
            f.display.choices.choose(SettingChoices.microphone, false);
            f.display.choices.clear();
          case 'cancel':
            manual.cancelRecording();
          case 'stop':
            manual.stopRecording().then(results.add);
          case 'dispose':
            manual.dispose();
        }
        if (!check.isCompleted) check.complete(true);
        time.flushMicrotasks();
        expect(starts, [false]);
        expect(manual.wasAutoStopped, isFalse);
        expect(manual.isRecording, isFalse);
        expect(f.recorder.stops, 1);
        expect(f.recorder.disposed, 1);
        if (event != 'dispose') {
          manual.stopRecording().then(results.add);
          time.flushMicrotasks();
          expect(results, event == 'stop' ? [null, null] : [null]);
          f.recorder.permission = null;
          manual.startRecording();
          time.flushMicrotasks();
          f.recorder.audio.add(_pcm(2, 0x43));
          manual.stopRecording().then(results.add);
          time.flushMicrotasks();
          expect(results.last!.bytes.skip(44), [0x43, 0x43]);
          manual.dispose();
        }
        f.dispose();
      });
    });
  }

  for (final event in [
    'success',
    'mute',
    'permission',
    'stop failure',
    'dispose',
  ]) {
    test('manual send joins the pending 30 s stop ($event)', () {
      fakeAsync((time) {
        final f = _Fixture(time, linux: true);
        final manual = AudioRecordingService(f.service.microphone);
        f.recorder.stopping = Completer<void>();
        manual.startRecording();
        time.flushMicrotasks();
        for (var i = 0; i < 30; i++) {
          f.recorder.audio.add(_pcm(2, 0x42));
          time.elapse(const Duration(seconds: 1));
        }
        expect(f.recorder.stops, 1);
        expect(manual.wasAutoStopped, isFalse);
        final results = <RecordedAudio?>[];
        manual.stopRecording().then(results.add);
        time.flushMicrotasks();
        expect(results, isEmpty);
        switch (event) {
          case 'mute':
            f.display.mute();
          case 'permission':
            f.recorder.granted = false;
          case 'stop failure':
            f.recorder.failStop = true;
          case 'dispose':
            manual.dispose();
        }
        f.recorder.stopping!.complete();
        time.flushMicrotasks();
        if (event == 'success') {
          expect(results.single!.duration, const Duration(seconds: 30));
          expect(results.single!.bytes.skip(44), _pcm(60, 0x42));
          manual.stopRecording().then(results.add);
          time.flushMicrotasks();
          expect(results.last, isNull);
        } else {
          expect(results, [null]);
        }
        expect(manual.wasAutoStopped, isFalse);
        expect(f.recorder.stops, 1);
        if (event != 'dispose') manual.dispose();
        f.dispose();
      });
    });
  }

  test(
    'Linux raw streaming and push-to-talk share a single recorder with a 30 s manual cap',
    () {
      fakeAsync((time) {
        final f = _Fixture(time, linux: true);
        f.recorder.supported = false;
        f.start();
        f.command();
        final manual = AudioRecordingService(f.service.microphone);
        f.recorder.stopping = Completer<void>();
        manual.startRecording();
        time.flushMicrotasks();
        expect(f.recorder.starts, 1);
        expect(f.service.retainedPcmBytes, 0);
        f.recorder.stopping!.complete();
        time.flushMicrotasks();
        expect(f.recorder.starts, 2);
        expect(f.recorder.encoderChecks, 0);
        // Deliver complete chunks after their sample time. The deadline
        // should fire before the next 100 ms chunk arrives.
        for (var i = 0; i < 299; i++) {
          time.elapse(_tick);
          f.recorder.audio.add(_silence);
        }
        expect(manual.wasAutoStopped, isFalse);
        time.elapse(_tick);
        expect(manual.wasAutoStopped, isTrue);
        RecordedAudio? recorded;
        manual.stopRecording().then((result) => recorded = result);
        time.flushMicrotasks();
        expect(recorded?.duration, const Duration(seconds: 30));
        expect(recorded?.bytes.length, 44 + 299 * 3200);
        expect(manual.wasAutoStopped, isFalse);
        expect(f.sent, isEmpty);
        time.elapse(const Duration(seconds: 2));
        expect(f.service.isListening, isTrue);
        expect(f.recorder.prompts, 2);
        manual.dispose();
        f.dispose();
      });
    },
  );

  test(
    'manual WAV works without PCM support, deleting its only temporary file on every exit',
    () async {
      final directory = await Directory.systemTemp.createTemp('buddy-ptt-');
      addTearDown(() => directory.delete(recursive: true));
      for (final event in [
        'send',
        'start failure',
        'stop failure',
        'cancel',
        'mute',
        'dispose',
      ]) {
        final display = _Display();
        final recorder = _Recorder()
          ..supported = false
          ..failStop = event == 'stop failure'
          ..onFile = (path) {
            File(path).writeAsBytesSync(_pcm(1000, 0x42));
            if (event == 'start failure') throw StateError('start');
          };
        final service = VoiceActivationService(
          BuddyMicrophone(
            display,
            linux: false,
            platform: recorder,
            temporaryDirectory: () async => directory,
          ),
        );
        await service.updateConfig(_optIn);
        expect(service.config.enabled, isFalse);
        expect(recorder.files, 0);
        final manual = AudioRecordingService(service.microphone);
        expect(await manual.startRecording(), event != 'start failure');
        expect(recorder.files, 1);
        switch (event) {
          case 'cancel':
            await manual.cancelRecording();
          case 'mute':
            display.mute();
          case 'dispose':
            service.dispose();
        }
        final result = await manual.stopRecording();
        expect(result?.bytes.length, event == 'send' ? 1000 : null);
        manual.dispose();
        service.dispose();
        // The void dispose path releases asynchronously.
        await service.microphone.releasing;
        expect(await directory.list().toList(), isEmpty);
        expect(recorder.peakOwners, 1);
      }
    },
  );
}

// A separate, explicit host qualification run. Normal tests require no C++
// toolchain, shared object, speech synthesizer or audio assets.
void _nativeTests(String library, String samples) {
  MicroWakeWord load() => MicroWakeWord.open(library);
  Uint8List read(String name) => File('$samples/$name.pcm').readAsBytesSync();

  test('positive and louder unrelated speech, news and bursts', () {
    final misses = <String>[];
    for (final voice in [0, 1, 2]) {
      for (final speed in [120, 140, 160, 180, 200]) {
        final id = '$voice-$speed';
        for (final positive in [false, true]) {
          final input = read(positive ? 'wake-$id' : 'other-$id');
          fakeAsync((time) {
            final f = _Fixture(time, load: load)..start();
            f.recorder.audio.add(input);
            if (positive && f.wakes == 0) misses.add(id);
            if (!positive) expect(f.wakes, 0, reason: id);
            f.silence();
            expect(f.sent, isEmpty);
            expect(f.preparations, 0);
            expect(f.service.failure, isNull);
            f.dispose();
          });
        }
      }
    }
    debugPrint('DRO7 misses out of 15: $misses');
    expect(misses.length, lessThanOrEqualTo(3));
    final news = read('news');
    fakeAsync((time) {
      final f = _Fixture(time, load: load)..start();
      for (var i = 0; i < news.length; i += 3200) {
        f.recorder.audio.add(
          Uint8List.sublistView(news, i, (i + 3200).clamp(0, news.length)),
        );
        time.elapse(_tick);
      }
      for (var i = 0; i < 10; i++) {
        f.recorder.audio.add(_pcm(3200, 0x7f));
        time.elapse(_tick);
        f.recorder.audio.add(_silence);
        time.elapse(_tick);
      }
      expect(f.wakes, 0);
      expect(f.sent, isEmpty);
      expect(f.service.isListening, isTrue);
      f.dispose();
    });
  });

  test('measure command onset and check the WAV at four speech gaps', () {
    final command = read('command');
    for (final gapMs in [0, 100, 200, 300]) {
      final clipped = <int>[];
      var missed = 0;
      var intact = 0;
      for (final voice in [0, 1, 2]) {
        for (final speed in [120, 140, 160, 180, 200]) {
          final wake = read('wake-$voice-$speed');
          // Keep the requested part of the one-second trailing silence.
          final onset =
              wake.length - (1000 - gapMs) * voiceBytesPerSecond ~/ 1000;
          final input = Uint8List(onset + command.length)
            ..setRange(0, onset, wake)
            ..setRange(onset, onset + command.length, command);
          final detector = load();
          final int? boundary;
          try {
            boundary = detector.consume(input);
          } finally {
            detector.dispose();
          }
          fakeAsync((time) {
            final f = _Fixture(time, load: load)..start();
            try {
              f.recorder.audio.add(input);
              f.silence();
              if (boundary == null) {
                missed++;
                expect(f.wakes, 0);
                expect(f.sent, isEmpty);
                return;
              }
              expect(f.wakes, 1);
              final pcm = Uint8List.sublistView(f.sent.single, 44);
              final remaining = Uint8List.sublistView(input, boundary);
              // No history before the positive frame, no dropped tail.
              expect(pcm.take(remaining.length), orderedEquals(remaining));
              if (boundary <= onset) {
                intact++;
                expect(pcm.take(onset - boundary).every((b) => b == 0), isTrue);
              } else {
                clipped.add(boundary - onset);
              }
            } finally {
              f.dispose();
            }
          });
        }
      }
      debugPrint(
        'DRO7 gap ${gapMs}ms: $missed missed, $intact intact, clipped bytes $clipped',
      );
      expect(missed + intact + clipped.length, 15);
      if (gapMs == 300) {
        expect(intact, greaterThanOrEqualTo(12));
        expect(clipped, isEmpty);
      }
    }
  });

  test('native trigger byte, command onset, repeated phrase and cooldown', () {
    final wake = read('wake-0-160');
    final command = read('command');
    // Locate the positive frame independently, then split its last sample.
    final detector = load();
    final boundary = detector.consume(wake)!;
    detector.dispose();
    debugPrint('DRO7 positive boundary in bytes: $boundary');
    expect(boundary % WakeWordDetector.frameBytes, 0);
    expect(boundary, greaterThan(32000)); // One second of leading silence.
    fakeAsync((time) {
      final f = _Fixture(time, load: load)..start();
      final stream = f.recorder.audio;
      stream.add(Uint8List.sublistView(wake, 0, boundary - 1));
      expect(f.wakes, 0);
      // The first command sample straddles the next two recorder chunks.
      stream.add(Uint8List.fromList([wake[boundary - 1], command.first]));
      expect(f.wakes, 1);
      expect(f.service.isRecording, isTrue);
      time.elapse(_tick);
      stream.add(Uint8List.sublistView(command, 1));
      time.elapse(_tick);
      stream.add(wake);
      expect(f.wakes, 1);
      f.silence();
      expect(f.preparations, 1);
      expect(
        f.sent.single.skip(44).take(command.length),
        orderedEquals(command),
      );
      expect(f.sent.single.length, lessThanOrEqualTo(320044));
      stream.add(wake);
      time.elapse(const Duration(milliseconds: 1999));
      expect(f.recorder.starts, 1);
      expect(f.wakes, 1);
      time.elapse(const Duration(milliseconds: 1));
      expect(f.recorder.starts, 2);
      f.recorder.audio.add(wake);
      expect(f.wakes, 2);
      f.display.mute();
      time.elapse(const Duration(seconds: 15));
      expect(f.sent.length, 1);
      f.dispose();
    });
  });

  test(
    'native command is discarded on permission loss and capped at ten seconds',
    () {
      final wake = read('wake-0-160');
      final command = read('command');
      for (final revoked in [true, false]) {
        fakeAsync((time) {
          final f = _Fixture(time, load: load)..start();
          f.recorder.audio.add(wake);
          expect(f.service.isRecording, isTrue);
          for (var i = 0; i < 10; i++) {
            f.recorder.audio.add(command);
            if (revoked) f.recorder.granted = false;
            time.elapse(const Duration(seconds: 1));
          }
          expect(f.wakes, 1);
          if (revoked) {
            expect(f.service.failure, VoiceActivationFailure.microphone);
            expect(f.sent, isEmpty);
          } else {
            expect(f.sent.single.length, 320044);
            expect(
              f.durations.single,
              lessThanOrEqualTo(const Duration(seconds: 10)),
            );
          }
          f.dispose();
        });
      }
    },
  );

  test(
    'one accelerated hour through the real frontend and model',
    () {
      fakeAsync((time) {
        final f = _Fixture(time, load: load)..start();
        for (var i = 0; i < 36000; i++) {
          f.recorder.audio.add(_silence);
          time.elapse(_tick);
        }
        expect(f.service.isListening, isTrue);
        expect(f.recorder.starts, 1);
        expect(f.wakes, 0);
        expect(f.preparations, 0);
        expect(f.sent, isEmpty);
        f.dispose();
      });
    },
    timeout: const Timeout(Duration(minutes: 5)),
  );

  test(
    'paced synthetic idle, whole process and one-core CPU denominator',
    () async {
      final recorder = _Recorder();
      final service = VoiceActivationService.withLoader(
        BuddyMicrophone(_Display(), platform: recorder, linux: false),
        load,
      );
      addTearDown(service.dispose);
      await service.updateConfig(_optIn);
      expect(service.isListening, isTrue);
      Future<void> pace(int chunks) async {
        final clock = Stopwatch()..start();
        for (var i = 1; i <= chunks; i++) {
          await Future<void>.delayed(_tick * i - clock.elapsed);
          recorder.audio.add(_silence);
        }
      }

      await pace(30);
      for (var i = 0; i < 3; i++) {
        final start = RuntimeCounters.capture();
        final clock = Stopwatch()..start();
        await pace(100);
        final elapsed = clock.elapsed;
        final end = RuntimeCounters.capture();
        debugPrint(
          'DRO7 idle ${elapsed.inMicroseconds} us ${start.changesTo(end, elapsed)}',
        );
        expect(service.isListening, isTrue);
        expect(recorder.starts, 1);
      }
      await service.stop();
    },
    timeout: const Timeout(Duration(minutes: 2)),
  );
}
