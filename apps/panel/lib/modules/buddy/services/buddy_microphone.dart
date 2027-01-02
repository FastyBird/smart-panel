import 'dart:async';
import 'dart:io';

import 'package:fastybird_smart_panel/modules/buddy/services/playback_isolation.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_pcm.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';
import 'package:uuid/uuid.dart';

/// One owner for Buddy, including push-to-talk. record_linux shares the native
/// process across recorder IDs, so a new ID must wait even across module resets.
/// Listeners are notified on loss of access, including during a pending send.
class BuddyMicrophone extends ChangeNotifier {
  BuddyMicrophone(
    this._display, {
    PlaybackIsolation? playback,
    RecordPlatform? platform,
    Duration Function()? elapsed,
    bool? linux,
    Future<Directory> Function()? temporaryDirectory,
  }) : playback = playback ?? PlaybackIsolation(),
       linux = linux ?? Platform.isLinux,
       _temporaryDirectory = temporaryDirectory ?? getTemporaryDirectory,
       _platform = platform ?? RecordPlatform.instance {
    final clock = Stopwatch()..start();
    now = elapsed ?? () => clock.elapsed;
    _access.value = allowed;
    _display.addListener(_privacyChanged);
    _display.choices.addListener(_privacyChanged);
  }

  final DisplayRepository _display;
  final PlaybackIsolation playback;
  final RecordPlatform _platform;
  final bool linux;
  final Future<Directory> Function() _temporaryDirectory;
  late final Duration Function() now;
  static final _releasing = Expando<Future<void>>();
  Future<void>? get releasing => _releasing[_platform];
  BuddyRecording? _owner;
  bool _disposed = false;
  ValueChanged<bool>? onManualChanged;

  bool get allowed =>
      !_disposed &&
      _display.audioInputSupported &&
      _display.hasMicrophoneEnabled &&
      _display.choices.shown(SettingChoices.microphone, true);

  bool get manual => _owner?.manual ?? false;

  // Capture listeners treat every notification on the microphone as a
  // revocation. UI consumers also need to observe restored local access.
  final _access = ValueNotifier(false);
  ValueListenable<bool> get access => _access;

  void _privacyChanged() {
    if (!allowed) _revoke();
    if (!_disposed) _access.value = allowed;
  }

  void _revoke() {
    if (!_disposed) notifyListeners();
  }

  BuddyRecording? acquire({
    required bool manual,
    required VoidCallback onStreamError,
  }) {
    if (!allowed || !playback.canRecord || this.manual) return null;
    // The automatic listener relinquishes ownership synchronously. A late
    // platform start is still stopped and disposed before the next start.
    if (manual) onManualChanged?.call(true);
    if (_owner != null || !allowed || !playback.canRecord) return null;
    return _owner = BuddyRecording._(this, manual, onStreamError);
  }

  void _release(BuddyRecording owner, Future<void> closing) {
    if (_owner != owner) return;
    _owner = null;
    _releasing[_platform] = closing;
    closing.whenComplete(() {
      if (releasing == closing) _releasing[_platform] = null;
    });
    if (owner.manual && allowed) onManualChanged?.call(false);
  }

  @override
  void dispose() {
    _disposed = true;
    _display.removeListener(_privacyChanged);
    _display.choices.removeListener(_privacyChanged);
    onManualChanged = null;
    _access.value = false;
    _access.dispose();
    playback.dispose();
    notifyListeners();
    super.dispose();
  }
}

/// One exclusive native session. Logical cancellation happens immediately,
/// including during a permission prompt or startStream.
class BuddyRecording {
  BuddyRecording._(this._mic, this.manual, this._onStreamError);

  final BuddyMicrophone _mic;
  final bool manual;
  final VoidCallback _onStreamError;
  final _id = const Uuid().v4();
  RecordPlatform get _platform => _mic._platform;
  bool get active =>
      _mic._owner == this &&
      _mic.allowed &&
      _mic.playback.canRecord &&
      _closing == null;
  File? _manualFile;
  bool _created = false;
  bool _started = false;
  Future<bool>? _checking;
  Timer? _watch;
  Duration? _lastData;
  StreamSubscription<Uint8List>? _audio;
  StreamSubscription<RecordState>? _states;
  Future<bool>? _opening;
  Future<bool>? _stopping;
  Future<void>? _closing;

  Future<bool> start({
    required bool requestPermission,
    ValueChanged<Uint8List>? onData,
  }) => _opening ??= _open(requestPermission, onData);

  Future<bool> _open(bool request, ValueChanged<Uint8List>? onData) async {
    try {
      await _mic.releasing;
      if (!active) return false;
      await _platform.create(_id);
      _created = true;
      if (!active) return false;
      final allowed = await _platform.hasPermission(_id, request: request);
      if (!active) return false;
      if (!allowed) {
        _mic._revoke();
        return false;
      }

      // Native Android failures and interruptions arrive on the state channel.
      _states = _platform
          .onStateChanged(_id)
          .listen(
            (state) {
              if (state != RecordState.record) _failed();
            },
            onError: (Object _) => _failed(),
            onDone: _failed,
          );
      if (onData != null) {
        // record_linux 1.3.0's encoder query checks *file* encoders only.
        // startStream always requests raw s16le from parecord there.
        if (!_mic.linux &&
            !await _platform.isEncoderSupported(_id, AudioEncoder.pcm16bits)) {
          return false;
        }
        if (!active) return false;
        _started = true;
        // record 6.2.0's AudioRecorder proxy drops upstream errors and EOF.
        // Subscribe to the exported platform stream directly.
        final stream = await _platform.startStream(
          _id,
          const RecordConfig(
            encoder: AudioEncoder.pcm16bits,
            sampleRate: voiceSampleRate,
            numChannels: 1,
          ),
        );
        _lastData = _mic.now();
        _audio = stream.listen(
          (bytes) {
            if (!active || _stopping != null || bytes.isEmpty) return;
            _lastData = _mic.now();
            onData(bytes);
          },
          onError: (Object _) => _failed(),
          onDone: _failed,
        );
      } else if (manual) {
        final directory = await _mic._temporaryDirectory();
        if (!active) return false;
        final file = _manualFile = File(
          '${directory.path}/buddy_audio_$_id.wav',
        );
        _started = true;
        await _platform.start(
          _id,
          const RecordConfig(
            encoder: AudioEncoder.wav,
            sampleRate: voiceSampleRate,
            numChannels: 1,
            bitRate: 256000,
          ),
          path: file.path,
        );
      } else {
        return false;
      }
      if (!await permitted() || !active) return false;
      _watch = Timer.periodic(
        const Duration(milliseconds: 500),
        (_) => _check(),
      );
      return true;
    } catch (_) {
      // Includes an unsupported mode, missing plugin or missing parecord.
      return false;
    }
  }

  Future<bool> permitted() => _checking ??= _checkPermission();

  Future<bool> _checkPermission() async {
    var granted = false;
    try {
      if (!active) return false;
      granted = await _platform
          .hasPermission(_id, request: false)
          .timeout(const Duration(seconds: 1));
    } catch (_) {
      // A broken permission channel cannot authorize a command.
    } finally {
      _checking = null;
    }
    if (!granted && active) _mic._revoke();
    return granted && active;
  }

  void _check() {
    if (!active) return;
    if (_stopping == null &&
        _lastData != null &&
        _mic.now() - _lastData! >= const Duration(seconds: 2)) {
      _failed();
      return;
    }
    unawaited(permitted());
  }

  void _failed() {
    if (active && _stopping == null) _onStreamError();
  }

  /// Stop capture, keeping the permission guard until the command is handed off.
  Future<bool> stop() => _stopping ??= _stop();

  Future<bool> _stop() async {
    await _opening;
    try {
      if (_started) await _platform.stop(_id);
      return _started;
    } catch (_) {
      return false;
    } finally {
      try {
        await _audio?.cancel();
      } catch (_) {}
      try {
        await _states?.cancel();
      } catch (_) {}
    }
  }

  /// Only explicit push-to-talk can use the native WAV recorder.
  Future<Uint8List?> readManualFile() async {
    final file = _manualFile;
    if (file == null || !active || !await stop()) return null;
    return file.readAsBytes();
  }

  Future<void> close() {
    if (_closing != null) return _closing!;
    _watch?.cancel();
    final closing = _closing = _dispose();
    _mic._release(this, closing);
    return closing;
  }

  Future<void> _dispose() async {
    await stop();
    if (_created) {
      try {
        await _platform.dispose(_id);
      } catch (_) {}
    }
    try {
      await _manualFile?.delete();
    } on FileSystemException {
      // A failed start may not have created a file.
    }
  }
}
