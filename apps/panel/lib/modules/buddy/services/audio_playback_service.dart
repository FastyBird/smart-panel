import 'dart:async';

import 'package:fastybird_smart_panel/modules/buddy/services/buddy_microphone.dart';
import 'package:flutter/foundation.dart';
import 'package:just_audio/just_audio.dart';

typedef TokenGetter = String? Function();

/// A player and its callbacks belong to one response. just_audio's state
/// events have no request ID and a completed player can still be "playing".
class _Response {
  _Response(this.release);

  final VoidCallback release;
  final done = Completer<void>();
  AudioPlayer? player;
  StreamSubscription<PlayerState>? states;
  StreamSubscription<PlaybackEvent>? events;
  Timer? deadline;
  bool started = false;
  bool mayBeAudible = false;

  void ended() {
    mayBeAudible = false;
    // A native player may confirm completion after both teardown calls
    // timed out. Its own release cannot affect any replacement.
    if (done.isCompleted) release();
  }

  Future<void> close() async {
    deadline?.cancel();
    unawaited(states?.cancel());
    unawaited(events?.cancel());
    final output = player;
    if (output != null) {
      // Keep input closed until the output has actually stopped. A broken
      // stop still gets a disposal attempt and vice versa.
      const timeout = Duration(seconds: 2);
      try {
        await output.stop().then((_) => release()).timeout(timeout);
      } catch (_) {}
      try {
        await output.dispose().then((_) => release()).timeout(timeout);
      } catch (_) {}
    }
    // If both operations failed, only a confirmed end (or a request
    // cancelled before play) is safe. Never guess that the speaker is quiet.
    if (!mayBeAudible) release();
    done.complete();
  }
}

/// One TTS response at a time. Priority output is owned outside Buddy.
class AudioPlaybackService extends ChangeNotifier {
  // On a cache miss the gateway synthesizes the whole response before
  // sending it. The display has no provider settings, so allow the backend's
  // PROVIDER_TIMEOUT_MAX_MS plus time for transport and buffering.
  static const _synthesisLimit = Duration(minutes: 2);
  static const _transferAllowance = Duration(seconds: 15);

  AudioPlaybackService({
    required BuddyMicrophone microphone,
    TokenGetter? getToken,
    AudioPlayer Function()? createPlayer,
  }) : _microphone = microphone,
       _getToken = getToken,
       _createPlayer = createPlayer ?? AudioPlayer.new {
    _microphone.playback.addListener(_policyChanged);
    _microphone.access.addListener(_policyChanged);
  }

  final BuddyMicrophone _microphone;
  final TokenGetter? _getToken;
  final AudioPlayer Function() _createPlayer;
  _Response? _current;
  Future<void>? _closing;
  bool _disposed = false;
  String? _currentMessageId;
  String? _error;
  bool _loading = false;

  String? get currentMessageId => _currentMessageId;
  bool get isPlaying => _current != null && !_loading;
  bool get isLoading => _loading;
  String? get error => _error;
  bool get canRecord => _microphone.allowed && _microphone.playback.canRecord;

  bool isPlayingMessage(String messageId) =>
      _currentMessageId == messageId && isPlaying;

  bool isLoadingMessage(String messageId) =>
      _currentMessageId == messageId && isLoading;

  void _policyChanged() {
    if (!_microphone.playback.canPlayResponse && _current != null) {
      unawaited(stop());
    } else if (!_disposed) {
      notifyListeners();
    }
  }

  Future<void> playMessageAudio(String messageId, String audioUrl) {
    final isolation = _microphone.playback;
    if (_disposed || _microphone.manual || !isolation.canPlayResponse) {
      return Future.value();
    }
    if (_currentMessageId == messageId && _current != null) return stop();

    // Reserve before any await, including a previous stop or URL load.
    final request = _Response(isolation.beginPlayback(response: true));
    if (_disposed || !isolation.canPlayResponse) return request.close();
    _closeCurrent();
    _current = request;
    _currentMessageId = messageId;
    _loading = true;
    _error = null;
    notifyListeners();
    unawaited(_play(request, audioUrl));
    return request.done.future;
  }

  Future<void> _play(_Response request, String url) async {
    try {
      await _closing;
      if (_current != request) return;
      // Teardown has a deadline. Returning from it alone cannot establish
      // silence. Reject this reply instead of playing it later without consent.
      if (!_microphone.playback.canStartReservedResponse) {
        _finish(request, failed: true);
        return;
      }
      final player = request.player = _createPlayer();
      void failed(Object _) => _finish(request, failed: true);
      // just_audio 0.9 filters platform errors from playerStateStream.
      request.events = player.playbackEventStream.listen(null, onError: failed);
      request.states = player.playerStateStream.listen(
        (state) => _stateChanged(request, state),
        onError: failed,
        onDone: () => _finish(request),
      );
      final token = _getToken?.call();
      request.deadline = Timer(
        _synthesisLimit + _transferAllowance,
        () => _finish(request, failed: true),
      );
      final duration = await player.setUrl(
        url,
        headers: {if (token != null) 'Authorization': 'Bearer $token'},
      );
      if (_current != request) return;
      request.deadline?.cancel();
      request.deadline = Timer(
        (duration ?? const Duration(minutes: 2)) + const Duration(seconds: 15),
        () => _finish(request, failed: true),
      );
      request.mayBeAudible = true;
      await player.play();
      request.ended();
      _finish(request);
    } catch (_) {
      _finish(request, failed: true);
    }
  }

  void _stateChanged(_Response request, PlayerState state) {
    if (_current != request) return;
    if (state.processingState == ProcessingState.completed ||
        (request.started &&
            (!state.playing ||
                state.processingState == ProcessingState.idle))) {
      request.ended();
      _finish(request);
      return;
    }
    if (state.playing) request.started = true;
    final loading =
        !state.playing || state.processingState != ProcessingState.ready;
    if (_loading == loading) return;
    _loading = loading;
    notifyListeners();
  }

  void _finish(_Response request, {bool failed = false}) {
    if (_current != request) return;
    if (failed) _error = 'Failed to play audio';
    unawaited(stop());
  }

  void _closeCurrent() {
    final previous = _current;
    _current = null;
    _loading = false;
    if (previous == null) return;
    final closing = previous.close();
    // A replacement may itself be replaced before its player was created.
    if (previous.player != null) _closing = closing;
  }

  Future<void> stop() {
    _closeCurrent();
    if (!_disposed) notifyListeners();
    return _closing ?? Future.value();
  }

  @override
  void dispose() {
    _disposed = true;
    _microphone.playback.removeListener(_policyChanged);
    _microphone.access.removeListener(_policyChanged);
    _closeCurrent();
    super.dispose();
  }
}
