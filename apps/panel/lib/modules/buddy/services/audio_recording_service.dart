import 'dart:async';

import 'package:fastybird_smart_panel/modules/buddy/services/buddy_microphone.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_pcm.dart';
import 'package:flutter/foundation.dart';

/// Explicit push-to-talk has priority over automatic listening. Keep the native
/// WAV path independent of PCM stream support. On Linux, record_linux's file
/// mode additionally requires ffmpeg, so use its raw parecord stream instead.
class AudioRecordingService extends ChangeNotifier {
  AudioRecordingService(this._microphone) {
    _microphone.addListener(_onMuted);
  }

  void _onMuted() {
    if (_session != null || wasAutoStopped) unawaited(cancelRecording());
  }

  final BuddyMicrophone _microphone;
  static const maxDuration = Duration(seconds: 30);
  BuddyRecording? _session;
  PcmCommand? _pcm;
  Timer? _progress;
  Timer? _deadline;
  Duration? _start;
  Duration _duration = Duration.zero;
  bool _disposed = false;
  bool _finishing = false;
  RecordedAudio? _autoStopResult;

  bool get isRecording => _session != null && !_finishing;
  bool get wasAutoStopped => _autoStopResult != null;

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
    _clearAutoStop();
    if (_microphone.linux) _pcm = PcmCommand(maxDuration);
    final started = await session.start(
      requestPermission: true,
      onData: _microphone.linux ? _addPcm : null,
    );
    if (_session != session) return false;
    if (!started || !session.active) {
      await cancelRecording();
      return false;
    }

    _start = _microphone.now();
    _deadline = Timer(maxDuration, _autoStop);
    _progress = Timer.periodic(const Duration(milliseconds: 100), (_) {
      if (recordingDuration >= maxDuration) {
        unawaited(_autoStop());
      } else {
        notifyListeners();
      }
    });
    notifyListeners();
    return _session == session;
  }

  void _addPcm(Uint8List bytes) {
    final pcm = _pcm;
    if (pcm == null || _start == null || !isRecording) return;
    pcm.add(bytes, 0, bytes.length);
    if (pcm.full) unawaited(_autoStop());
  }

  Future<void> _autoStop() async {
    if (!isRecording) return;
    await _finish(automatic: true);
  }

  Future<RecordedAudio?> stopRecording() async {
    final saved = _autoStopResult;
    if (saved != null) {
      _autoStopResult = null;
      return saved;
    }
    return _finish(automatic: false);
  }

  Future<RecordedAudio?> _finish({required bool automatic}) async {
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
    if (_session != session || !_microphone.allowed) {
      bytes?.fillRange(0, bytes.length, 0);
      return null;
    }
    _session = null;
    _pcm = null;
    _finishing = false;
    final result = bytes == null || bytes.length <= 44
        ? null
        : RecordedAudio(
            bytes: bytes,
            mimeType: 'audio/wav',
            duration: _duration,
          );
    if (automatic) _autoStopResult = result;
    notifyListeners();
    return result;
  }

  void _stopTimers() {
    _progress?.cancel();
    _deadline?.cancel();
    _duration = recordingDuration;
    _start = null;
  }

  void _clearAutoStop() {
    final bytes = _autoStopResult?.bytes;
    bytes?.fillRange(0, bytes.length, 0);
    _autoStopResult = null;
  }

  Future<void> cancelRecording() {
    final session = _session;
    _session = null;
    _stopTimers();
    _clearAutoStop();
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
    unawaited(cancelRecording());
    super.dispose();
  }
}

class RecordedAudio {
  final Uint8List bytes;
  final String mimeType;
  final Duration duration;

  const RecordedAudio({
    required this.bytes,
    required this.mimeType,
    required this.duration,
  });
}
