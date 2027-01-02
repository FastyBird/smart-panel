import 'dart:async';

import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:fastybird_smart_panel/modules/security/services/doorbell_overlay_provider.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_provider.dart';
import 'package:flutter/foundation.dart';

enum PlaybackState { quiet, playing, interrupted, recovering }

/// No target has a qualified echo reference. Close the input synchronously
/// before output and reopen only after the last source and its acoustic tail.
class PlaybackIsolation extends ChangeNotifier {
  PlaybackIsolation() : _socket = null, _overlays = null, _display = null;

  PlaybackIsolation.forPanel(
    SocketService socket,
    OverlayManager overlays,
    DisplayRepository display,
  ) : _socket = socket,
      _overlays = overlays,
      _display = display {
    socket.addConnectionListener(_connectionChanged);
    overlays.addListener(_overlaysChanged);
    display.addListener(_speakerChanged);
    display.choices.addListener(_speakerChanged);
    _connectionChanged(socket.isConnected);
    _overlaysChanged();
    _speakerChanged();
  }

  static const recovery = Duration(seconds: 2);
  final SocketService? _socket;
  final OverlayManager? _overlays;
  final DisplayRepository? _display;
  bool _connected = true;
  bool _priority = false;
  bool _speaker = true;
  bool _disposed = false;
  int _outputs = 0;
  int _responses = 0;
  Timer? _tail;

  bool get _interrupted => _disposed || !_connected || _priority;
  bool get canPlayResponse => !_interrupted && _speaker;
  // The new reply already holds a reservation. A second reservation means
  // an earlier player (possibly from a closed chat) has not confirmed silence.
  bool get canStartReservedResponse => canPlayResponse && _responses == 1;
  bool get canRecord => state == PlaybackState.quiet;

  PlaybackState get state {
    if (_interrupted) return PlaybackState.interrupted;
    if (_outputs > 0) return PlaybackState.playing;
    if (_tail != null) return PlaybackState.recovering;
    return PlaybackState.quiet;
  }

  /// Each source owns only its own release. Priority announcements never
  /// need permission from Buddy. Only ordinary TTS checks [canPlayResponse].
  VoidCallback beginPlayback({bool response = false}) {
    if (_disposed) return () {};
    _outputs++;
    if (response) _responses++;
    _changed();
    var released = false;
    return () {
      if (_disposed || released) return;
      released = true;
      _outputs--;
      if (response) _responses--;
      _changed();
    };
  }

  void _changed() {
    _tail?.cancel();
    _tail = null;
    if (!_interrupted && _outputs == 0) {
      _tail = Timer(recovery, () {
        _tail = null;
        notifyListeners();
      });
    }
    notifyListeners();
  }

  void _connectionChanged(bool connected) {
    if (_disposed || _connected == connected) return;
    _connected = connected;
    _changed();
  }

  void _overlaysChanged() {
    // Observe both accepted overlays, even when one covers the other.
    // Never hide, acknowledge, silence or delay either one.
    final overlays = _overlays!;
    final active =
        overlays.isActive(DoorbellOverlayProvider.overlayId) ||
        overlays.isActive(SecurityOverlayIds.alert);
    if (_priority == active) return;
    _priority = active;
    _changed();
  }

  void _speakerChanged() {
    final display = _display!;
    final enabled =
        display.audioOutputSupported &&
        display.hasSpeakerEnabled &&
        display.choices.shown(SettingChoices.speaker, true);
    if (_speaker == enabled) return;
    _speaker = enabled;
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _tail?.cancel();
    _socket?.removeConnectionListener(_connectionChanged);
    _overlays?.removeListener(_overlaysChanged);
    _display?.removeListener(_speakerChanged);
    _display?.choices.removeListener(_speakerChanged);
    notifyListeners();
    super.dispose();
  }
}
