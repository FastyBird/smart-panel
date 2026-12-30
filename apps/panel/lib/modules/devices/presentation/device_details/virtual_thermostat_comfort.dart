import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:flutter/foundation.dart';

/// Why the last comfort action did not go through.
enum VirtualThermostatComfortError {
  /// The request failed or the server refused it.
  failed,

  /// The comfort state changed after the choice was made (another panel, a
  /// newer revision, a reconnect): nothing was sent, or the server refused
  /// the stale revision. The current state was read again.
  conflict,
}

/// A choice in progress (a preset sheet, the override picker): the comfort
/// state it was made against. A choice is sent only while that state still
/// holds.
@immutable
class VirtualThermostatComfortIntent {
  const VirtualThermostatComfortIntent._(
    this.controller,
    this.revision,
    this.graph,
    this.epoch,
  );

  final String controller;
  final Object? revision;
  final Object? graph;
  final int epoch;
}

/// The server-owned comfort state of one virtual thermostat: the presets,
/// the selected baseline, the user OFF latch and the temporary override
/// (docs/climate-architecture.md, "Thermostat comfort intent").
///
/// The thermostat screen and the Climate view share it. Every write carries
/// the revisions it was read at; a choice made against an older state is
/// refused here and the state is read again, never replayed. A countdown or
/// an accepted request is not evidence of heating or cooling.
class VirtualThermostatComfortController extends ChangeNotifier {
  VirtualThermostatComfortController({
    required String deviceId,
    this.onChanged,
    bool poll = true,
    bool visible = true,
  }) : _deviceId = deviceId,
       _poll = poll {
    if (locator.isRegistered<SocketService>()) {
      _socket = locator<SocketService>();
      _socket!.registerEventHandler(event, _hint);
      _socket!.addConnectionListener(_connection);
    }
    this.visible = visible;
  }

  final bool _poll;
  bool _visible = false;

  /// Visibility only owns the periodic work. Hints, revision fences and
  /// command completions must still be handled under a lock or an alert.
  set visible(bool value) {
    if (_disposed || _visible == value) return;
    _visible = value;
    _timer?.cancel();
    if (!value) return;
    _ticks = 0;
    if (!_reading && !_editing) unawaited(read());
    if (_poll) {
      _timer = Timer.periodic(const Duration(seconds: 1), (_) => _tick());
    }
  }

  static const event = 'DevicesVirtualPlugin.Thermostat.RuntimeChanged';

  /// Called after a write the server accepted, so the owner reads its own
  /// state again (the effective setpoints, the requested mode).
  VoidCallback? onChanged;

  String _deviceId;
  Map<String, dynamic>? _snapshot;
  VirtualThermostatComfortError? _error;
  bool _readFailed = false;
  bool _pending = false;
  bool _reading = false;
  bool _ready = false;
  bool _editing = false;
  bool _disabled = false;
  bool _disposed = false;
  int? _revision;
  int _epoch = 0;
  int _generation = 0;
  int _operation = 0;
  int _minimumRevision = 0;
  int _ticks = 0;
  String? _expiredHint;
  Timer? _timer;
  CancelToken? _readToken;
  SocketService? _socket;

  String get deviceId => _deviceId;

  String get _path =>
      '/plugins/devices-virtual/producers/thermostats/$_deviceId/comfort';

  /// The last accepted read; null before the first one.
  Map<String, dynamic>? get snapshot => _snapshot;

  /// A read was accepted for this thermostat.
  bool get loaded => _snapshot != null;

  /// The comfort configuration; null when comfort is not set up (manual
  /// behaviour only).
  Map<String, dynamic>? get configuration => _map(_snapshot?['configuration']);

  bool get configured => configuration != null;

  /// The latest override, also a retained terminal one.
  Map<String, dynamic>? get latestOverride =>
      _map(configuration?['temporary_override']);

  /// The override in force: active, or held while the server clock is not
  /// confirmed. Both can be cancelled.
  Map<String, dynamic>? get runningOverride {
    final current = latestOverride;

    return const ['active', 'clock_uncertain'].contains(current?['status'])
        ? current
        : null;
  }

  Map<String, dynamic>? get effective => _map(_snapshot?['effective']);

  List<Map<String, dynamic>> get presets => [
    for (final raw in (configuration?['presets'] as List? ?? const []))
      if (raw is Map && raw['preset'] is String) Map<String, dynamic>.from(raw),
  ];

  /// The selected baseline preset; null for Manual.
  String? get selectedPreset => configuration?['selected_preset']?.toString();

  /// Turned off by the user: presets and automation cannot resume output.
  bool get userOff => configuration?['user_off'] == true;

  /// A preset, an override or the automation decides the targets: a dial
  /// edit then becomes an override instead of changing the manual setpoint,
  /// and the automation takes over again when it ends.
  bool get holds =>
      selectedPreset != null ||
      runningOverride != null ||
      effective?['source'] == 'automation';

  VirtualThermostatComfortError? get error => _error;

  /// The last read failed or was refused; actions wait for a good one.
  bool get readFailed => _readFailed;

  bool get pending => _pending;

  /// An override status this panel does not know is never acted on.
  bool get _known =>
      latestOverride == null ||
      const [
        'active',
        'clock_uncertain',
        'expired',
        'cancelled',
      ].contains(latestOverride?['status']);

  bool get canAct => _ready && !_pending && !_disabled && _known;

  /// The configured range of [branch] ('heating' or 'cooling'), as
  /// (minimum, maximum); null when that branch is not configured.
  (double, double)? range(String branch) {
    final raw = configuration?['${branch}_range'];
    if (raw is! Map) return null;
    final minimum = raw['minimum'];
    final maximum = raw['maximum'];
    if (minimum is! num || maximum is! num || minimum > maximum) return null;

    return (minimum.toDouble(), maximum.toDouble());
  }

  /// The setpoints of [preset] ('heating_setpoint', 'cooling_setpoint').
  Map<String, dynamic>? presetSetpoints(String preset) {
    for (final entry in presets) {
      if (entry['preset'] == preset) return _map(entry['setpoints']);
    }

    return null;
  }

  Map<String, dynamic>? _map(Object? raw) =>
      raw is Map ? Map<String, dynamic>.from(raw) : null;

  /// Moves to another thermostat: everything known about the old one is
  /// dropped, and a choice made for it can no longer be sent.
  set deviceId(String value) {
    if (value == _deviceId) return;
    _deviceId = value;
    _readToken?.cancel('comfort controller replaced');
    _epoch++;
    _generation++;
    _operation++;
    _snapshot = null;
    _pending = false;
    _ready = false;
    _reading = false;
    _editing = false;
    _minimumRevision = 0;
    _expiredHint = null;
    _error = null;
    _readFailed = false;
    _notify();
    unawaited(read());
  }

  /// The thermostat's configuration revision as its owner read it: a new
  /// one invalidates open choices and is read again.
  set revision(int? value) {
    if (value == _revision) return;
    _revision = value;
    _invalidate();
  }

  /// The owner's controls are off (locked, a command running): no action
  /// starts, and open choices are dropped.
  set disabled(bool value) {
    if (value == _disabled) return;
    _disabled = value;
    // Off before the first answer: no choice was made against a state, so
    // the read already out stays and shows the state.
    if (value && _snapshot == null && _reading) {
      _epoch++;
      _notify();
      return;
    }
    _invalidate();
  }

  void _invalidate() {
    _epoch++;
    _generation++;
    _ready = false;
    _reading = false;
    _notify();
    // Disabled, it still reads once: the state shows while no action can
    // start.
    if (!_disabled || _snapshot == null) unawaited(read());
  }

  /// A sheet or the picker is open: no background read replaces the state
  /// the choice is made against.
  set editing(bool value) => _editing = value;

  /// The state a choice is made against, for [intentHolds].
  VirtualThermostatComfortIntent intent() => VirtualThermostatComfortIntent._(
    _deviceId,
    _snapshot?['revision'],
    _snapshot?['graph_revision'],
    _epoch,
  );

  /// [intent] still holds: same thermostat, same revisions, nothing read or
  /// reconnected in between.
  bool intentHolds(VirtualThermostatComfortIntent intent) =>
      intent.controller == _deviceId &&
      intent.revision == _snapshot?['revision'] &&
      intent.graph == _snapshot?['graph_revision'] &&
      intent.epoch == _epoch &&
      (_snapshot?['revision'] as num? ?? -1) >= _minimumRevision;

  void _tick() {
    if (_disposed) return;
    final current = latestOverride;
    final end = DateTime.tryParse(current?['expires_at']?.toString() ?? '');
    final expired =
        current?['status'] == 'active' &&
        end != null &&
        !DateTime.now().isBefore(end);
    if (expired && _expiredHint != current?['id']) {
      // The countdown only asks the server; it never ends the override here.
      _expiredHint = current?['id']?.toString();
      unawaited(read());
    } else if (++_ticks % 5 == 0 && !_editing && !_disabled) {
      // Off, the state read last stays until the controls are back on.
      unawaited(read(background: _ready));
    }
  }

  void _connection(bool connected) {
    if (_disposed) return;
    _epoch++;
    _generation++;
    _ready = false;
    _reading = false;
    _notify();
    if (connected) unawaited(read());
  }

  void _hint(String name, Map<String, dynamic> payload) {
    if (_disposed || payload['controller'] != _deviceId) return;
    final revision = payload['configuration_revision'];
    if (revision is! num) return;
    if (revision.toInt() > _minimumRevision) {
      _epoch++;
      _minimumRevision = revision.toInt();
    }
    if ((_snapshot?['revision'] as num? ?? -1) < _minimumRevision) {
      _ready = false;
      _notify();
      if (!_reading) unawaited(read());
    }
  }

  /// Reads the comfort state. A background read keeps the controls usable
  /// while it is out; any other read stops them until it answers.
  Future<void> read({bool background = false}) async {
    if (_disposed || !locator.isRegistered<Dio>() || _pending) return;
    if (background &&
        (_disabled || !_ready || !_known || _editing || _reading)) {
      return;
    }
    final id = _deviceId;
    final ticket = ++_generation;
    _reading = true;
    if (!background) {
      _epoch++;
      _ready = false;
    }
    _notify();
    try {
      _readToken?.cancel('comfort read superseded');
      final token = CancelToken();
      _readToken = token;
      final response = await locator<Dio>().get<Map<String, dynamic>>(
        _path,
        cancelToken: token,
      );
      if (_disposed || _deviceId != id || ticket != _generation) return;
      final state = _map(response.data?['data']);
      if (state == null ||
          state['controller'] != id ||
          state['revision'] is! num ||
          state['graph_revision'] is! num ||
          (state['revision'] as num) < _minimumRevision ||
          (state['revision'] as num) < (_snapshot?['revision'] as num? ?? -1) ||
          (state['graph_revision'] as num) <
              (_snapshot?['graph_revision'] as num? ?? -1)) {
        _epoch++;
        _ready = false;
        _readFailed = true;
        _notify();
        return;
      }
      if (_snapshot?['revision'] != state['revision'] ||
          _snapshot?['graph_revision'] != state['graph_revision']) {
        _epoch++;
      }
      _snapshot = state;
      _readFailed = false;
      _ready = _known;
      if (!_ready) _epoch++;
      _notify();
    } catch (_) {
      if (!_disposed && _deviceId == id && ticket == _generation) {
        _epoch++;
        _ready = false;
        _readFailed = true;
        _notify();
      }
    } finally {
      if (!_disposed && ticket == _generation) {
        _reading = false;
        _notify();
      }
    }
  }

  Future<bool> _act(
    String endpoint,
    Map<String, dynamic> input,
    VirtualThermostatComfortIntent? intent,
  ) async {
    if (_disposed) return false;
    if (!canAct ||
        _snapshot == null ||
        (intent != null && !intentHolds(intent))) {
      // Chosen against a state that no longer holds: nothing is sent.
      _error = VirtualThermostatComfortError.conflict;
      _notify();
      await read();

      return false;
    }
    final id = _deviceId;
    final operation = ++_operation;
    final body = {
      ...input,
      'expected_revision': _snapshot!['revision'],
      'expected_graph_revision': _snapshot!['graph_revision'],
    };
    _readToken?.cancel('comfort action superseded read');
    _epoch++;
    _pending = true;
    _ready = false;
    _reading = false;
    _generation++;
    _error = null;
    _readFailed = false;
    _notify();
    var accepted = false;
    try {
      await locator<Dio>().post<Map<String, dynamic>>(
        '$_path/$endpoint',
        data: body,
      );
      accepted = true;
      if (!_disposed && _deviceId == id && operation == _operation) {
        onChanged?.call();
      }
    } on DioException catch (error) {
      if (!_disposed && _deviceId == id && operation == _operation) {
        _error = error.response?.statusCode == 409
            ? VirtualThermostatComfortError.conflict
            : VirtualThermostatComfortError.failed;
      }
    } catch (_) {
      if (!_disposed && _deviceId == id && operation == _operation) {
        _error = VirtualThermostatComfortError.failed;
      }
    } finally {
      if (!_disposed && _deviceId == id && operation == _operation) {
        _pending = false;
        _notify();
        // The server's state is the baseline again, also after a conflict.
        await read();
      }
    }

    return accepted;
  }

  /// Selects [preset] as the baseline; null for Manual. The user OFF latch
  /// stays unless [clearUserOff].
  Future<bool> select(
    String? preset, {
    bool clearUserOff = false,
    VirtualThermostatComfortIntent? intent,
  }) => _act('selection', {
    'preset': preset,
    'clear_user_off': clearUserOff,
  }, intent);

  /// Holds [setpoints] (or [preset]) for [duration] from now.
  Future<bool> keep({
    required Duration duration,
    Map<String, double?>? setpoints,
    String? preset,
    VirtualThermostatComfortIntent? intent,
  }) => _act('override', {
    'preset': preset,
    'setpoints': preset == null ? setpoints : null,
    'expires_at': DateTime.now().toUtc().add(duration).toIso8601String(),
  }, intent);

  /// Ends the running override.
  Future<bool> cancelOverride({VirtualThermostatComfortIntent? intent}) {
    final current = runningOverride;
    if (current == null) return Future.value(false);

    return _act('override/cancel', {'override_id': current['id']}, intent);
  }

  /// Forgets the last action's error once it has been seen.
  void clearError() {
    if (_error == null) return;
    _error = null;
    _notify();
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _readToken?.cancel('comfort disposed');
    _generation++;
    _operation++;
    _timer?.cancel();
    _socket?.unregisterEventHandler(event, _hint);
    _socket?.removeConnectionListener(_connection);
    super.dispose();
  }
}
