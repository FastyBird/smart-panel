import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/buddy_microphone.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_pcm.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/wake_word.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/wake_word_stub.dart'
    if (dart.library.ffi) 'package:fastybird_smart_panel/modules/buddy/services/wake_word_native.dart';
import 'package:flutter/foundation.dart';

/// An enabled flag alone (including a legacy configuration) is not consent.
class VoiceActivationConfig {
  final bool enabled;
  final WakeWordModel? model;
  final int silenceTimeoutMs;
  final int maxRecordingDurationSec;

  const VoiceActivationConfig({
    this.enabled = false,
    this.model,
    this.silenceTimeoutMs = 1500,
    this.maxRecordingDurationSec = 10,
  });
}

enum VoiceActivationFailure { model, microphone }

enum VoiceActivationState { stopped, listening, recording, processing }

/// A short-lived command. The service clears the bytes on return or cancellation.
class VoiceActivationCaptureResult {
  final Uint8List audioBytes;
  final Duration duration;
  final CancelToken cancelToken;
  String get mimeType => 'audio/wav';

  const VoiceActivationCaptureResult({
    required this.audioBytes,
    required this.duration,
    required this.cancelToken,
  });
}

typedef VoiceActivationCaptureCallback =
    Future<void> Function(VoiceActivationCaptureResult result);

class VoiceActivationService extends ChangeNotifier {
  VoiceActivationService(BuddyMicrophone microphone)
    : this.withLoader(microphone, qualifiedWakeWord);

  @visibleForTesting
  VoiceActivationService.withLoader(this.microphone, this._load) {
    microphone.addListener(_onMuted);
    _playbackBlocked = !microphone.playback.canRecord;
    microphone.playback.addListener(_playbackChanged);
    microphone.onManualChanged = _manualChanged;
  }

  final BuddyMicrophone microphone;
  VoiceActivationConfig _config = const VoiceActivationConfig();
  VoiceActivationState _state = VoiceActivationState.stopped;
  BuddyRecording? _session;
  final WakeWordLoader? _load;
  WakeWordDetector? _detector;
  VoiceActivationFailure? _failure;
  VoiceActivationFailure? get failure => _failure;
  WakeWordModel? get supportedModel =>
      _load == null ? null : WakeWordModel.okayNabuV2;
  PcmCommand? _command;
  CancelToken? _upload;
  Duration _started = Duration.zero;
  Duration _lastSound = Duration.zero;
  Duration _duration = Duration.zero;
  Duration _limit = Duration.zero;
  Timer? _progress;
  Timer? _deadline;
  Timer? _restart;
  int _errors = 0;
  bool _disposed = false;
  bool _commandHasSound = false;
  late bool _playbackBlocked;

  /// Resolve the conversation before the last permission check. No command
  /// bytes are handed to the caller while it awaits a new conversation.
  Future<void> Function()? onPrepare;
  VoiceActivationCaptureCallback? onCapture;
  VoidCallback? onSpeechDetected;

  VoiceActivationConfig get config => _config;
  VoiceActivationState get state => _state;
  bool get isListening => _state == VoiceActivationState.listening;
  bool get isRecording => _state == VoiceActivationState.recording;
  bool get isProcessing => _state == VoiceActivationState.processing;
  bool get isRunning => _state != VoiceActivationState.stopped;
  Duration get recordingDuration => isRecording ? _elapsed : _duration;
  Duration get _elapsed {
    final elapsed = microphone.now() - _started;
    return elapsed > _limit ? _limit : elapsed;
  }

  /// Dart buffers only. Native input, frontend and tensor storage are
  /// separately bounded by the compiled detector and released on dispose.
  @visibleForTesting
  int get retainedPcmBytes =>
      (_detector == null ? 0 : WakeWordDetector.frameBytes) +
      (_command?.capacity ?? 0);

  Future<void> updateConfig(VoiceActivationConfig value) async {
    if (_disposed) return;
    if (!value.enabled ||
        value.model == null ||
        value.model != supportedModel ||
        value.silenceTimeoutMs <= 0 ||
        value.maxRecordingDurationSec < 1 ||
        value.maxRecordingDurationSec > 10 ||
        !microphone.allowed) {
      await stop();
      return;
    }
    if (_config.enabled) return;
    _failure = null;
    _config = value;
    _errors = 0;
    // Keep cancellation available while a permission prompt is open.
    notifyListeners();
    await start();
  }

  Future<bool> start() => _listen(requestPermission: true);

  Future<bool> _listen({required bool requestPermission}) async {
    if (_disposed ||
        !_config.enabled ||
        !microphone.playback.canRecord ||
        microphone.manual ||
        _session != null ||
        _restart != null) {
      return false;
    }
    // Load before requesting permission. Never monitor on a model failure.
    try {
      _detector = _load!();
    } catch (_) {
      await _disarm(VoiceActivationFailure.model);
      return false;
    }
    final session = microphone.acquire(
      manual: false,
      onStreamError: _streamError,
    );
    if (session == null) {
      await _disarm(VoiceActivationFailure.microphone);
      return false;
    }
    _session = session;
    final started = await session.start(
      requestPermission: requestPermission,
      onData: _onPcm,
    );
    if (_session != session) return false;
    if (!started || !session.active) {
      await _disarm(VoiceActivationFailure.microphone);
      return false;
    }
    _state = VoiceActivationState.listening;
    notifyListeners();
    return _session == session;
  }

  void _onPcm(Uint8List bytes) {
    final session = _session;
    if (session == null || !session.active) return;
    var offset = 0;
    if (isListening) {
      final int? boundary;
      try {
        boundary = _detector!.consume(bytes);
      } catch (_) {
        unawaited(_disarm(VoiceActivationFailure.model));
        return;
      }
      if (boundary == null) return;
      offset = boundary;
      _clearDetector();
      _limit = Duration(seconds: _config.maxRecordingDurationSec);
      _command = PcmCommand(_limit);
      _commandHasSound = false;
      _started = _lastSound = microphone.now();
      _state = VoiceActivationState.recording;
      _deadline = Timer(_limit, () => _finish(session));
      _progress = Timer.periodic(const Duration(milliseconds: 100), (_) {
        if (_expired) {
          unawaited(_finish(session));
        } else {
          notifyListeners();
        }
      });
      notifyListeners();
      if (_session != session) return;
      try {
        onSpeechDetected?.call();
      } catch (_) {
        unawaited(stop());
        return;
      }
    }
    if (_session != session || !isRecording) return;
    if (_expired) {
      unawaited(_finish(session));
      return;
    }
    // Preserve all bytes after the positive frame, including a split sample
    // or a command starting in the same recorder callback.
    final command = _command!;
    final previous = command.length;
    command.add(bytes, offset, bytes.length);
    if (command.hasActivitySince(previous)) {
      _lastSound = microphone.now();
      _commandHasSound = true;
    }
    if (command.full) unawaited(_finish(session));
  }

  bool get _expired =>
      _elapsed >= _limit ||
      microphone.now() - _lastSound >=
          Duration(milliseconds: _config.silenceTimeoutMs);

  Future<void> _finish(BuddyRecording session) async {
    if (_session != session || !isRecording) return;
    _duration = _elapsed;
    _state = VoiceActivationState.processing;
    _clearDetector();
    final command = _command!;
    final stopped = await session.stop();
    if (_session != session) return;
    if (!stopped || !await session.permitted()) {
      if (_session == session) await stop();
      return;
    }
    if (_session != session) return;
    notifyListeners();
    if (_session != session) return;
    try {
      // A stalled stream or a tiny click followed by silence isn't a command.
      if (_duration >= const Duration(milliseconds: 300) &&
          command.length >= voiceBytesPerSecond * 3 ~/ 10 &&
          _commandHasSound &&
          onCapture != null) {
        await onPrepare?.call();
        if (_session != session) return;
        if (!await session.permitted()) {
          if (_session == session) await stop();
          return;
        }
        if (_session != session) return;
        _upload = CancelToken();
        await onCapture?.call(
          VoiceActivationCaptureResult(
            audioBytes: command.wav(),
            duration: _duration,
            cancelToken: _upload!,
          ),
        );
      }
    } catch (_) {
      // Never replay a failed handoff.
      if (_session == session) await stop();
      return;
    }
    if (_session != session) return;
    _upload = null;
    command.clear();
    _command = null;
    _session = null;
    unawaited(session.close());
    _scheduleRestart(const Duration(seconds: 2));
  }

  void _clearDetector() {
    _progress?.cancel();
    _deadline?.cancel();
    _detector?.dispose();
    _detector = null;
  }

  void _streamError() {
    // At most two retries per explicit opt-in, even for streams that
    // successfully open and then immediately end. Never re-prompt.
    if (++_errors > 2 || isRecording || isProcessing) {
      unawaited(_disarm(VoiceActivationFailure.microphone));
      return;
    }
    unawaited(_reset());
    if (_config.enabled && !microphone.manual) {
      _scheduleRestart(Duration(seconds: _errors));
    }
  }

  void _playbackChanged() {
    final blocked = !microphone.playback.canRecord;
    if (_playbackBlocked == blocked) return;
    _playbackBlocked = blocked;
    if (_disposed || !_config.enabled) return;
    if (blocked) {
      unawaited(_reset());
    } else {
      // The shared recovery timer has already elapsed. Recheck access
      // without another permission prompt and create a fresh detector.
      unawaited(_listen(requestPermission: false));
    }
  }

  void _scheduleRestart(Duration delay) {
    if (!microphone.playback.canRecord) return;
    _restart?.cancel();
    _restart = Timer(delay, () {
      _restart = null;
      _duration = Duration.zero;
      unawaited(_listen(requestPermission: false));
    });
  }

  void _onMuted() {
    if (!_config.enabled) return;
    // The local switch has its own status. A revoke with it still on means
    // platform permission was denied, lost or could not be checked.
    unawaited(
      microphone.allowed ? _disarm(VoiceActivationFailure.microphone) : stop(),
    );
  }

  void _manualChanged(bool manual) {
    if (!_config.enabled) return;
    if (manual) {
      unawaited(_reset());
    } else {
      _scheduleRestart(const Duration(seconds: 2));
    }
  }

  Future<void> stop() => _disarm();

  Future<void> _disarm([VoiceActivationFailure? failure]) {
    _failure = failure;
    _config = const VoiceActivationConfig();
    return _reset();
  }

  Future<void> _reset() {
    _restart?.cancel();
    _restart = null;
    _clearDetector();
    _upload?.cancel();
    _upload = null;
    _command?.clear();
    _command = null;
    final session = _session;
    _session = null;
    _duration = Duration.zero;
    _state = VoiceActivationState.stopped;
    final released =
        session?.close() ?? microphone.releasing ?? Future<void>.value();
    if (!_disposed) notifyListeners();
    return released;
  }

  @override
  void dispose() {
    if (_disposed) return;
    _disposed = true;
    unawaited(stop());
    microphone.removeListener(_onMuted);
    microphone.playback.removeListener(_playbackChanged);
    microphone.dispose();
    super.dispose();
  }
}
