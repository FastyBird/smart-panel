import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/buddy_microphone.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_pcm.dart';
import 'package:flutter/foundation.dart';

/// Explicit push-to-talk has priority over automatic listening. Keep the native
/// WAV path independent of PCM stream support. On Linux, record_linux's file
/// mode additionally requires ffmpeg, so use its raw parecord stream instead.
class AudioRecordingService extends ChangeNotifier {
  AudioRecordingService(this._microphone) {
    _microphone.addListener(_onMuted);
    _microphone.playback.addListener(_onPlayback);
  }

  void _onPlayback() {
    if (!_microphone.playback.canRecord) _onMuted();
  }

  void _onMuted() {
    if (_session != null || _pending != null) unawaited(cancelRecording());
  }

  final BuddyMicrophone _microphone;
  static const maxDuration = Duration(seconds: 30);
  BuddyRecording? _session;
  Future<RecordedAudio?>? _autoStopInFlight;
  PcmCommand? _pcm;
  Timer? _progress;
  Timer? _deadline;
  Duration? _start;
  Duration _duration = Duration.zero;
  bool _disposed = false;
  bool _finishing = false;
  RecordedAudio? _pending;
  bool _autoStopped = false;

  bool get isRecording => _session != null && !_finishing;
  bool get wasAutoStopped => _autoStopped;

  Duration get recordingDuration {
    final start = _start;
    if (start == null) return _duration;
    final elapsed = _microphone.now() - start;
    return elapsed > maxDuration ? maxDuration : elapsed;
  }

  Future<bool> startRecording() async {
    if (_disposed || _session != null) return false;
    final session = _microphone.acquire(
      manual: true,
      onStreamError: cancelRecording,
    );
    if (session == null) return false;
    _session = session;
    _duration = Duration.zero;
    _clearPending();
    if (_microphone.linux) _pcm = PcmCommand(maxDuration);

    // Linux can deliver samples during the final permission check. Count
    // them towards both limits, but keep _start null until capture is allowed.
    Duration? firstSample;
    void addPcm(Uint8List bytes) {
      final pcm = _pcm;
      if (pcm == null || _session != session || !isRecording) return;
      if (_start == null) {
        firstSample ??= _microphone.now();
      } else if (recordingDuration >= maxDuration) {
        _autoStop();
        return;
      }
      pcm.add(bytes, 0, bytes.length);
      if (pcm.full) _autoStop();
    }

    final started = await session.start(
      requestPermission: true,
      onData: _microphone.linux ? addPcm : null,
    );
    if (_session != session) return false;
    if (!started || !session.active) {
      await cancelRecording();
      return false;
    }

    _start = firstSample ?? _microphone.now();
    final remaining = maxDuration - recordingDuration;
    if (_pcm?.full == true || remaining <= Duration.zero) {
      _autoStop();
      return true;
    }
    _deadline = Timer(remaining, _autoStop);
    _progress = Timer.periodic(const Duration(milliseconds: 100), (_) {
      if (recordingDuration >= maxDuration) {
        _autoStop();
      } else {
        notifyListeners();
      }
    });
    notifyListeners();
    return _session == session;
  }

  void _autoStop() {
    if (_start == null || !isRecording) return;
    _autoStopInFlight = _finish();
  }

  Future<RecordedAudio?> stopRecording() async {
    if (_autoStopped) {
      _autoStopped = false;
      return _pending;
    }
    // A send during native shutdown claims the same result. Do not also
    // publish it to the overlay as an unclaimed automatic stop.
    final pending = _autoStopInFlight;
    if (pending != null) {
      _autoStopInFlight = null;
      return pending;
    }
    return _finish();
  }

  Future<RecordedAudio?> _finish() async {
    final session = _session;
    if (session == null || _finishing) return null;
    if (_start == null) {
      await cancelRecording();
      return null;
    }
    _finishing = true;
    _stopTimers();
    Uint8List? bytes;
    try {
      if (await session.stop() && session.active) {
        bytes = _pcm?.wav() ?? await session.readManualFile();
        if (!await session.permitted()) {
          bytes?.fillRange(0, bytes.length, 0);
          bytes = null;
        }
      }
    } catch (_) {
      bytes = null;
    } finally {
      await session.close();
    }
    if (_session != session ||
        !_microphone.allowed ||
        !_microphone.playback.canRecord) {
      bytes?.fillRange(0, bytes.length, 0);
      return null;
    }
    _session = null;
    final empty = bytes == null || bytes.length <= 44;
    if (empty) _pcm?.clear();
    _pcm = null;
    _finishing = false;
    final automatic = _autoStopInFlight != null;
    _autoStopInFlight = null;
    final result = empty
        ? null
        : RecordedAudio(
            bytes: bytes,
            mimeType: 'audio/wav',
            duration: _duration,
          );
    // Keep cancellation authority until the gateway answers the upload.
    _pending = result;
    _autoStopped = automatic && result != null;
    notifyListeners();
    return result;
  }

  void _stopTimers() {
    _progress?.cancel();
    _deadline?.cancel();
    _duration = recordingDuration;
    _start = null;
  }

  /// Release only this recording before the reply can trigger playback.
  void uploadAnswered(RecordedAudio recording) {
    if (!identical(_pending, recording)) return;
    _pending = null;
    _autoStopped = false;
    recording.clear();
  }

  void _clearPending() {
    _pending?.cancelToken.cancel();
    _pending?.clear();
    _pending = null;
    _autoStopped = false;
  }

  Future<void> cancelRecording() {
    final session = _session;
    _session = null;
    _autoStopInFlight = null;
    _stopTimers();
    _clearPending();
    _duration = Duration.zero;
    _finishing = false;
    _pcm?.clear();
    _pcm = null;
    final closed =
        session?.close() ?? _microphone.releasing ?? Future<void>.value();
    if (!_disposed) notifyListeners();
    return closed;
  }

  @override
  void dispose() {
    _disposed = true;
    _microphone.removeListener(_onMuted);
    _microphone.playback.removeListener(_onPlayback);
    unawaited(cancelRecording());
    super.dispose();
  }
}

class RecordedAudio {
  final Uint8List bytes;
  final String mimeType;
  final Duration duration;

  final cancelToken = CancelToken();

  void clear() => bytes.fillRange(0, bytes.length, 0);

  RecordedAudio({
    required this.bytes,
    required this.mimeType,
    required this.duration,
  });
}
