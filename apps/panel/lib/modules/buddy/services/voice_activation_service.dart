import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/buddy_microphone.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_pcm.dart';
import 'package:flutter/foundation.dart';

/// Existing enabled/phrase configurations never imply consent to sound detection.
enum VoiceActivationMode { keyword, soundThreshold }

class VoiceActivationConfig {
  final bool enabled;
  final VoiceActivationMode mode;
  final String wakeWord;
  final double sensitivityThreshold;
  final int silenceTimeoutMs;
  final int maxRecordingDurationSec;

  const VoiceActivationConfig({
    this.enabled = false,
    this.mode = VoiceActivationMode.keyword,
    this.wakeWord = 'Hey panel',
    this.sensitivityThreshold = -30,
    this.silenceTimeoutMs = 1500,
    this.maxRecordingDurationSec = 10,
  });

  VoiceActivationConfig copyWith({
    bool? enabled,
    VoiceActivationMode? mode,
    String? wakeWord,
    double? sensitivityThreshold,
    int? silenceTimeoutMs,
    int? maxRecordingDurationSec,
  }) {
    return VoiceActivationConfig(
      enabled: enabled ?? this.enabled,
      mode:
          mode ?? (wakeWord == null ? this.mode : VoiceActivationMode.keyword),
      wakeWord: wakeWord ?? this.wakeWord,
      sensitivityThreshold: sensitivityThreshold ?? this.sensitivityThreshold,
      silenceTimeoutMs: silenceTimeoutMs ?? this.silenceTimeoutMs,
      maxRecordingDurationSec:
          maxRecordingDurationSec ?? this.maxRecordingDurationSec,
    );
  }
}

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
  VoiceActivationService(this.microphone) {
    microphone.addListener(_onMuted);
    microphone.onManualChanged = _manualChanged;
  }

  final BuddyMicrophone microphone;
  VoiceActivationConfig _config = const VoiceActivationConfig();
  VoiceActivationState _state = VoiceActivationState.stopped;
  BuddyRecording? _session;
  SoundThreshold? _detector;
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

  @visibleForTesting
  int get retainedPcmBytes =>
      (_detector?.capacity ?? 0) + (_command?.capacity ?? 0);

  Future<void> updateConfig(VoiceActivationConfig value) async {
    if (_disposed) return;
    final wasEnabled = _config.enabled;
    _config = value;
    if (!value.enabled ||
        value.mode != VoiceActivationMode.soundThreshold ||
        !value.sensitivityThreshold.isFinite ||
        value.sensitivityThreshold < -50 ||
        value.sensitivityThreshold > -10 ||
        value.silenceTimeoutMs <= 0 ||
        value.maxRecordingDurationSec < 1 ||
        value.maxRecordingDurationSec > 10 ||
        !microphone.allowed) {
      await stop();
    } else if (!wasEnabled) {
      _errors = 0;
      // The switch must allow cancellation while a permission prompt is open.
      notifyListeners();
      await start();
    } else {
      _detector?.threshold = value.sensitivityThreshold;
      notifyListeners();
    }
  }

  Future<bool> start() => _listen(requestPermission: true);

  Future<bool> _listen({required bool requestPermission}) async {
    if (_disposed ||
        !_config.enabled ||
        microphone.manual ||
        _session != null ||
        _restart != null) {
      return false;
    }
    final session = microphone.acquire(
      manual: false,
      onStreamError: _streamError,
    );
    if (session == null) {
      await stop();
      return false;
    }
    _session = session;
    final started = await session.start(
      requestPermission: requestPermission,
      onData: _onPcm,
    );
    if (_session != session) return false;
    if (!started || !session.active) {
      await stop();
      return false;
    }
    _detector = SoundThreshold(_config.sensitivityThreshold);
    _state = VoiceActivationState.listening;
    notifyListeners();
    return _session == session;
  }

  void _onPcm(Uint8List bytes) {
    final session = _session;
    final detector = _detector;
    if (session == null || detector == null) return;
    if (isRecording && _expired) {
      unawaited(_finish(session));
      return;
    }
    var offset = 0;
    while (offset < bytes.length && _session == session) {
      final start = offset;
      offset = detector.consume(bytes, offset);
      if (isListening) {
        if (!detector.triggered) continue;
        detector.clear();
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
        if (_session == session) {
          try {
            onSpeechDetected?.call();
          } catch (_) {
            unawaited(stop());
          }
        }
        // Never prepend the trigger, even if a chunk also contains the command.
        continue;
      }
      if (!isRecording) return;
      final command = _command!;
      command.add(bytes, start, offset);
      if (detector.loud) {
        _lastSound = microphone.now();
        _commandHasSound = true;
      }
      if (command.full) {
        unawaited(_finish(session));
        return;
      }
    }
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
    _detector?.clear();
    _detector = null;
  }

  void _streamError() {
    // At most two retries per explicit opt-in, even for streams that
    // successfully open and then immediately end. Never re-prompt.
    if (++_errors > 2 || isRecording || isProcessing) {
      unawaited(stop());
      return;
    }
    unawaited(_reset());
    if (_config.enabled && !microphone.manual) {
      _scheduleRestart(Duration(seconds: _errors));
    }
  }

  void _scheduleRestart(Duration delay) {
    _restart?.cancel();
    _restart = Timer(delay, () {
      _restart = null;
      _duration = Duration.zero;
      unawaited(_listen(requestPermission: false));
    });
  }

  void _onMuted() {
    if (_config.enabled) unawaited(stop());
  }

  void _manualChanged(bool manual) {
    if (!_config.enabled) return;
    if (manual) {
      unawaited(_reset());
    } else {
      _scheduleRestart(const Duration(seconds: 2));
    }
  }

  Future<void> stop() {
    _config = _config.copyWith(
      enabled: false,
      mode: VoiceActivationMode.keyword,
    );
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
    microphone.dispose();
    super.dispose();
  }
}
