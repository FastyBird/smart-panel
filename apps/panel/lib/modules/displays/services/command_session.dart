import 'dart:async';

import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/command_executor.dart';
import 'package:flutter/foundation.dart';

typedef _Grant = ({
  DisplayChannel channel,
  String? identifier,
  DisplayFunction function,
});

/// Snapshot the same evidence sent by DHI-3, before the asynchronous ACK.
/// A required active/on slot can be readable or writable.
class DisplayWriteGrants {
  final _slots = <(String, String), _Grant>{};

  DisplayWriteGrants(HardwareCapabilities capabilities) {
    for (final channel in capabilities.channels) {
      final requiredSlot = switch (channel.category) {
        DisplayChannel.speaker ||
        DisplayChannel.microphone => DisplayProperty.active,
        DisplayChannel.indicator => DisplayProperty.valueOn,
        _ => null,
      };
      if (requiredSlot != null &&
          !channel.properties.any(
            (p) =>
                p.category == requiredSlot &&
                (p.write == Evidence.supported || p.read == Evidence.supported),
          )) {
        continue;
      }
      final name = channel.category.json!;
      final key = channel.identifier == null
          ? name
          : '$name:${channel.identifier}';
      for (final property in channel.properties) {
        if (property.write != Evidence.supported) continue;
        _slots[(key, property.category.json!)] = (
          channel: channel.category,
          identifier: channel.identifier,
          function: DisplayFunction(
            property.category,
            write: property.write,
            brightness: property.brightness,
            values: List.unmodifiable(property.values),
          ),
        );
      }
    }
  }

  _Grant? _lookup(
    String channel,
    String property,
    Object value,
    String source,
  ) {
    final grant = _slots[(channel, property)];
    if (grant == null) return null;
    if (grant.channel == DisplayChannel.microphone &&
        !const {'admin', 'panel', 'reconcile'}.contains(source)) {
      return null;
    }
    final valid = switch ((grant.channel, grant.function.category)) {
      (
        DisplayChannel.speaker || DisplayChannel.microphone,
        DisplayProperty.active,
      ) ||
      (
        DisplayChannel.indicator || DisplayChannel.screen,
        DisplayProperty.valueOn,
      ) => value is bool,
      (DisplayChannel.indicator, DisplayProperty.brightness) =>
        value is int && value >= 0 && value <= 255,
      (DisplayChannel.screen, DisplayProperty.brightness) ||
      (
        DisplayChannel.speaker || DisplayChannel.microphone,
        DisplayProperty.volume,
      ) => value is int && value >= 0 && value <= 100,
      (DisplayChannel.indicator, DisplayProperty.colorRed) ||
      (
        DisplayChannel.screen,
        DisplayProperty.command,
      ) => value is String && grant.function.values.contains(value),
      _ => false,
    };
    return valid ? grant : null;
  }
}

/// One socket's order survives a capability refresh. The epoch and pending
/// commands below belong to just one accepted revision of that socket.
class DisplayCommandSession {
  DisplayCommandSession(
    this.socket,
    this.executor, {
    Duration Function()? elapsed,
  }) {
    final clock = Stopwatch()..start();
    _elapsed = elapsed ?? () => clock.elapsed;
  }

  final SocketService socket;
  final DisplayCommandExecutor executor;
  late final Duration Function() _elapsed;

  static const _prefix = 'DisplaysModule.DisplayCommand.';
  static const _ready = '${_prefix}Ready';
  static const _execute = '${_prefix}Execute';
  static const _result = '${_prefix}Result';
  static const _wait = Duration(seconds: 5);
  static const _maxPending = 64;
  static final _id = RegExp(r'^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$');
  final _seen = <String>{};
  final _latest = <String, int>{};
  final _pending = <String, Timer>{};
  final _levels = <String, String>{};
  (String, String)? _connection;
  bool Function()? _current;
  late void Function() _retry;
  late DisplayWriteGrants _grants;
  late Map<String, dynamic> _header;
  Duration? _origin;
  bool _received = false;

  bool get _live => _current?.call() == true;

  void stop() {
    if (_current != null) socket.unregisterEventHandler(_execute, _receive);
    _current = null;
    _origin = null;
    for (final timer in _pending.values) {
      timer.cancel();
    }
    _pending.clear();
    _levels.clear();
  }

  void start({
    required String displayId,
    required String sessionId,
    required int sequence,
    required DisplayWriteGrants grants,
    required bool Function() current,
    required void Function() legacy,
    required void Function() retry,
  }) {
    stop();
    final connection = (displayId, sessionId);
    if (_connection != connection) {
      _latest.clear();
      _seen.clear();
      _connection = connection;
    }
    _current = current;
    _retry = retry;
    _grants = grants;
    _received = false;
    _header = {
      'version': 1,
      'display_id': displayId,
      'session_id': sessionId,
      'capability_sequence': sequence,
    };
    socket.registerEventHandler(_execute, _receive);
    unawaited(_announce(current, legacy: legacy));
  }

  Future<void> _announce(
    bool Function() current, {
    void Function()? legacy,
  }) async {
    // An ambiguous timeout can mean the server is already synchronizing.
    // Keep the first retry on this revision to preserve the time origin.
    var refused = false;
    for (var attempt = 0; attempt < 2; attempt++) {
      if (!current() || _current != current) return;
      SocketCommandResponseModel? ack;
      try {
        _origin ??= _elapsed();
        await socket
            .sendCommand(
              _ready,
              _header,
              'devices-display',
              onAck: (reply) => ack = reply,
            )
            .timeout(_wait);
      } catch (_) {
        refused = false;
        continue;
      }
      if (!current() || _current != current || ack?.status == true) return;
      if (!_received && ack?.message == "Event '$_ready' is not supported.") {
        stop();
        legacy?.call();
        return;
      }
      refused = ack?.status == false;
    }
    if (!current() || _current != current) return;
    // Keep listening for late Execute after an ambiguous send. Only a
    // definitive refusal without any Execute can retire the handler now.
    if (refused && !_received) stop();
    _retry();
  }

  void _receive(String event, Map<String, dynamic> payload) {
    final origin = _origin;
    if (!_live || origin == null || event != _execute) return;
    final received = _elapsed();
    if (received < origin ||
        payload['version'] is! int ||
        payload['capability_sequence'] is! int ||
        !_header.entries.every((e) => payload[e.key] == e.value)) {
      return;
    }
    final id = payload['command_id'];
    if (id is! String ||
        !_id.hasMatch(id) ||
        _pending.containsKey(id) ||
        !_seen.add(id)) {
      return;
    }
    if (_seen.length > 512) _seen.remove(_seen.first);
    _received = true;
    final order = payload['order'];
    final channel = payload['channel'];
    final property = payload['property'];
    final value = payload['value'];
    final source = payload['source'];
    final timeout = payload['timeout_ms'];
    final deadline = payload['deadline_ms'];
    if (payload.length != 12 ||
        order is! int ||
        order <= 0 ||
        channel is! String ||
        property is! String ||
        value is! Object ||
        source is! String ||
        source.isEmpty ||
        timeout is! int ||
        timeout <= 0 ||
        timeout > 5000 ||
        deadline is! int ||
        deadline < 0) {
      unawaited(_send(id, 'rejected'));
      return;
    }
    final remaining = deadline - (received - origin).inMilliseconds;
    if (remaining <= 0) {
      unawaited(_send(id, 'timed_out'));
      return;
    }
    final grant = _grants._lookup(channel, property, value, source);
    if (grant == null) {
      unawaited(_send(id, 'rejected'));
      return;
    }
    final power =
        channel == 'screen' && (property == 'on' || property == 'command');
    final key = power ? 'screen.power' : '$channel.$property';
    if (order <= (_latest[key] ?? 0)) {
      unawaited(_send(id, 'superseded'));
      return;
    }
    final level = property == 'volume' || property == 'brightness';
    if (_levels[key] case final previous?) {
      _pending.remove(previous)?.cancel();
      unawaited(_send(previous, 'superseded'));
    }
    // Keep the last slot for disabling input, including when a slow
    // unrelated adapter has a backlog of superseded switch commands.
    final muteInput =
        grant.channel == DisplayChannel.microphone &&
        grant.function.category == DisplayProperty.active &&
        value == false;
    if (_pending.length >= (muteInput ? _maxPending : _maxPending - 1)) {
      unawaited(_send(id, 'rejected'));
      return;
    }
    if (level) _levels[key] = id;
    _latest[key] = order;
    final current = _current!;
    bool live() => _current == current && current() && _pending.containsKey(id);
    bool expired() {
      final now = _elapsed();
      return now < received ||
          (now - origin).inMilliseconds >= deadline ||
          (now - received).inMilliseconds >= timeout;
    }

    // A mute is a safety barrier, including when another switch follows.
    final barrier = property == 'active' && value == false;
    bool valid() => live() && !expired() && (barrier || _latest[key] == order);

    void finish(String status) {
      if (!live()) return;
      _pending.remove(id)!.cancel();
      if (_levels[key] == id) _levels.remove(key);
      final result = _send(id, status);
      if (key == 'screen.brightness' && status == 'rejected') {
        executor.inactivity()?.reconcileBrightnessOnWake(() async {
          // DisplayCommandPlatform invalidates session.sync for a rejected
          // preference. Without a confirmed Result, that cache may still
          // be valid, so request a fresh revision instead.
          final confirmed = await result;
          if (_current == current && current() && _latest[key] == order) {
            if (confirmed) {
              await _announce(current);
            } else {
              _retry();
            }
          }
        });
      }
      unawaited(result);
    }

    _pending[id] = Timer(
      Duration(milliseconds: remaining < timeout ? remaining : timeout),
      () => finish('timed_out'),
    );
    unawaited(
      executor
          .apply(
            channel: grant.channel,
            identifier: grant.identifier,
            grant: grant.function,
            value: value,
            current: valid,
          )
          .then((success) {
            if (!live()) return;
            if (expired()) return finish('timed_out');
            if (_latest[key] != order) return finish('superseded');
            finish(success ? 'applied' : 'rejected');
          }, onError: (Object _) => finish('rejected')),
    );
  }

  Future<bool> _send(String id, String status) async {
    if (!_live) return false;
    var confirmed = false;
    try {
      // An absent or negative handler ACK is not evidence of application.
      // Result delivery is never retried, even when the channel stays up.
      await socket
          .sendCommand(
            _result,
            {..._header, 'command_id': id, 'status': status},
            'devices-display',
            onAck: (reply) {
              confirmed = reply?.status == true;
              if (kDebugMode && reply?.status != true) {
                debugPrint(
                  '[DISPLAYS MODULE] Command result was not confirmed',
                );
              }
            },
          )
          .timeout(_wait);
      return confirmed;
    } catch (_) {
      // The server expires missing results independently.
      return false;
    }
  }
}
