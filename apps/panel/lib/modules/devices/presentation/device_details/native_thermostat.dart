import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/utils/number.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/circular_control_dial.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/panel_visibility.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/thermostat.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:uuid/uuid.dart';

/// Probes the dedicated native contract. Only an initial 404 selects guarded UI.
/// Requests are explicit UUID/CAS operations; HTTP acceptance is never activity.
///
/// The screen is the one thermostat layout (docs/display-ui-design-spec.md §6):
/// the dial sends a setpoint when it is let go or after minus and plus, the
/// modes send a mode, and the requested and reported values, the last request
/// and the link are in the read-only Details layer. Nothing is typed.
class NativeThermostatDeviceDetail extends StatefulWidget {
  final ThermostatDeviceView device;

  const NativeThermostatDeviceDetail({super.key, required this.device});

  @override
  State<NativeThermostatDeviceDetail> createState() =>
      _NativeThermostatDeviceDetailState();
}

class _NativeThermostatDeviceDetailState
    extends State<NativeThermostatDeviceDetail>
    with PanelVisibility<NativeThermostatDeviceDetail> {
  static const _deadline = Duration(seconds: 10);
  static const _freshness = Duration(seconds: 15);

  /// The setpoint a request is on its way with, shown on the dial until the
  /// answer brings the new requested value.
  double? _heatDraft;
  double? _coolDraft;

  /// The Details layer is open in place of the controls.
  bool _showDetails = false;

  /// Bumped to put the dial back after an edit that was not sent.
  int _dialReset = 0;

  /// Targets set on the dial while a range is started: held here, not sent,
  /// until both are set.
  double? _chosenHeat;
  double? _chosenCool;

  /// The unit state the held target was chosen in: [_startKey] then.
  String? _chosenFor;

  /// The data was fresh at the last clock tick.
  bool _seenFresh = false;

  /// The state the dial's edits were made against: [_editKey] of the last
  /// snapshot taken.
  String? _seenRequest;
  Timer? _poll;
  Timer? _clock;
  SocketService? _socket;
  CancelToken? _readToken;
  CancelToken? _writeToken;
  Map<String, dynamic>? _snapshot;
  bool _guarded = false;
  bool _knownNative = false;
  bool _busy = false;
  bool _connected = true;
  bool _failed = false;
  bool _uncertain = false;
  bool _refused = false;
  int _scope = 0;
  int _readGeneration = 0;
  Duration _age = Duration.zero;
  final _stopwatch = Stopwatch()..start();
  Duration _receivedAt = Duration.zero;

  String get _path =>
      '/plugins/devices-virtual/producers/thermostats/native/${widget.device.id}';
  bool get _fresh =>
      _snapshot != null &&
      _age < _freshness &&
      _stopwatch.elapsed - _receivedAt < _freshness;

  @override
  void initState() {
    super.initState();
    if (locator.isRegistered<SocketService>()) {
      _socket = locator<SocketService>();
      _connected = _socket!.isConnected;
      _socket!.addConnectionListener(_connectionChanged);
    }
  }

  @override
  void onPanelVisibilityChanged(bool visible) {
    _poll?.cancel();
    _clock?.cancel();
    if (!visible) return;
    if (_seenFresh && !_fresh) _dropUnknown();
    _seenFresh = _fresh;
    if (_readToken == null) unawaited(_refresh());
    _poll = Timer.periodic(const Duration(seconds: 5), (_) {
      if (!_guarded && !_busy && _readToken == null) unawaited(_refresh());
    });
    _clock = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && !_guarded) {
        setState(() {
          _age += const Duration(seconds: 1);
          // Also data that went stale while the timers did not run.
          if (_seenFresh && !_fresh) _dropUnknown();
          _seenFresh = _fresh;
        });
      }
    });
  }

  void _fence() {
    _scope++;
    _readGeneration++;
    _readToken?.cancel();
    _writeToken?.cancel();
    _readToken = null;
    _writeToken = null;
    _snapshot = null;
    _busy = false;
    // A fenced write never answers here: its preview must not outlive it and
    // become the base of the next edit.
    _heatDraft = null;
    _coolDraft = null;
    _chosenHeat = null;
    _chosenCool = null;
    _chosenFor = null;
    _seenRequest = null;
  }

  /// The request state a dial edit is made against: the request revision,
  /// the provider, the requested state and the capabilities.
  String _requestKey() => jsonEncode([
    _snapshot?['revision'],
    _snapshot?['provider'],
    _snapshot?['requested'],
    _snapshot?['capabilities'],
  ]);

  /// What a held range target was chosen against: the request state and
  /// the targets the unit reports, which decide whether the range is still
  /// being started. The room temperature is left out, so a poll with a new
  /// one keeps it.
  String _startKey() {
    final observed = _map(_snapshot?['observed']);

    return jsonEncode([
      _requestKey(),
      observed['available'],
      observed['heatingSetpoint'],
      observed['coolingSetpoint'],
    ]);
  }

  /// Drops a held range target once the unit state it was chosen in is
  /// gone (a new request, mode, target or capabilities), so a range is
  /// only sent with two targets chosen against the same state. Called with
  /// each new snapshot, inside its setState.
  void _dropStaleChoice() {
    if (_chosenHeat == null && _chosenCool == null) return;
    if (_snapshot == null || _chosenFor == _startKey()) return;
    _chosenHeat = null;
    _chosenCool = null;
    _chosenFor = null;
    _dialReset++;
  }

  /// The unit state became unknown (a failed read, or data that is no
  /// longer fresh): a held range target and an edit still dragged or
  /// waiting on the button debounce were made before it and are dropped,
  /// so nothing is sent across a time the panel did not know the unit.
  /// Called inside a setState.
  void _dropUnknown() {
    _chosenHeat = null;
    _chosenCool = null;
    _chosenFor = null;
    _dialReset++;
  }

  /// What a dial edit is made against: the request state and, for a
  /// branch with no requested target, the target the unit reports, which
  /// the dial then shows and a range edit sends along.
  String _editKey() {
    final observed = _map(_snapshot?['observed']);

    return jsonEncode([
      _requestKey(),
      observed['available'],
      if (_requested('heating') == null) observed['heatingSetpoint'],
      if (_requested('cooling') == null) observed['coolingSetpoint'],
    ]);
  }

  /// A read whose edit state is not the one before it (another revision,
  /// mode, target or capabilities, set elsewhere, or a new report of a
  /// target the panel holds no request for) puts the dial back: an edit
  /// still being dragged or waiting on the button debounce was made against
  /// the old state and is dropped, never sent with the new one. Called with
  /// each read snapshot, inside its setState.
  void _fenceStaleEdit() {
    final key = _editKey();
    if (_seenRequest != null && _seenRequest != key) _dialReset++;
    _seenRequest = key;
  }

  @override
  void didUpdateWidget(covariant NativeThermostatDeviceDetail oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.device.id == widget.device.id) return;
    _fence();
    _knownNative = false;
    _guarded = false;
    _failed = false;
    _uncertain = false;
    _refused = false;
    if (panelVisible) unawaited(_refresh());
  }

  void _connectionChanged(bool connected) {
    if (!mounted || _guarded) return;
    // Disconnect revokes stale observations and every pending completion too.
    setState(() {
      _connected = connected;
      if (_busy) _uncertain = true;
      _fence();
    });
    if (connected && panelVisible) unawaited(_refresh());
  }

  @override
  void dispose() {
    _fence();
    _poll?.cancel();
    _clock?.cancel();
    _stopwatch.stop();
    _socket?.removeConnectionListener(_connectionChanged);
    super.dispose();
  }

  Map<String, dynamic> _decode(
    Response<Map<String, dynamic>> response,
    String controller,
  ) {
    final data = Map<String, dynamic>.from(
      response.data?['data'] as Map? ?? {},
    );
    final revision = data['revision'];
    if (data['controller'] != controller ||
        data['control_strategy'] != 'native_unit' ||
        revision is! int ||
        revision < 1) {
      throw const FormatException('Invalid native thermostat response');
    }
    return data;
  }

  Future<void> _refresh() async {
    if (_busy || _guarded || !_connected || !locator.isRegistered<Dio>()) {
      return;
    }
    final scope = _scope;
    final generation = ++_readGeneration;
    final id = widget.device.id;
    _readToken?.cancel();
    final token = CancelToken();
    setState(() => _readToken = token);
    try {
      final response = await locator<Dio>()
          .get<Map<String, dynamic>>(
            _path,
            cancelToken: token,
            options: Options(receiveTimeout: _deadline, sendTimeout: _deadline),
          )
          .timeout(
            _deadline,
            onTimeout: () {
              token.cancel('Read deadline');
              throw TimeoutException('Native thermostat read deadline');
            },
          );
      if (!mounted || scope != _scope || generation != _readGeneration) return;
      final snapshot = _decode(response, id);
      setState(() {
        _snapshot = snapshot;
        _dropStaleChoice();
        _fenceStaleEdit();
        _knownNative = true;
        _failed = false;
        _uncertain = false;
        _age = Duration.zero;
        _receivedAt = _stopwatch.elapsed;
      });
    } catch (error) {
      if (!mounted || scope != _scope || generation != _readGeneration) return;
      setState(() {
        _snapshot = null;
        _dropUnknown();
        if (!_knownNative &&
            error is DioException &&
            error.response?.statusCode == 404) {
          _guarded = true;
        } else {
          _failed = true;
        }
      });
    } finally {
      if (mounted && scope == _scope && generation == _readGeneration) {
        setState(() => _readToken = null);
      }
    }
  }

  /// A request may be sent: fresh data, connected, nothing in flight or
  /// unknown, and a bound unit.
  bool get _admissible =>
      _fresh &&
      _connected &&
      !_busy &&
      !_uncertain &&
      _snapshot?['binding_state'] == 'bound';

  Future<void> _request(Map<String, dynamic> patch) async {
    if (!_admissible) return;
    final revision = _snapshot!['revision'];
    final scope = _scope;
    final id = widget.device.id;
    final path = _path;
    _readGeneration++;
    _readToken?.cancel();
    _readToken = null;
    final token = CancelToken();
    _writeToken = token;
    setState(() {
      _busy = true;
      _refused = false;
      // Any request (a range, a mode) ends a range being started.
      _chosenHeat = null;
      _chosenCool = null;
      _chosenFor = null;
      // The dial shows the targets being sent until the answer.
      _heatDraft = _number(patch['heating_setpoint']);
      _coolDraft = _number(patch['cooling_setpoint']);
    });
    try {
      final response = await locator<Dio>()
          .post<Map<String, dynamic>>(
            '$path/requests',
            data: {
              'request_id': const Uuid().v4(),
              'expected_revision': revision,
              ...patch,
            },
            cancelToken: token,
            options: Options(receiveTimeout: _deadline, sendTimeout: _deadline),
          )
          .timeout(
            _deadline,
            onTimeout: () {
              token.cancel('Write deadline');
              throw TimeoutException('Native thermostat request deadline');
            },
          );
      if (!mounted || scope != _scope) return;
      final snapshot = _decode(response, id);
      setState(() {
        _snapshot = snapshot;
        _dropStaleChoice();
        // The panel's own request: the answer is the new state.
        _seenRequest = _editKey();
        _age = Duration.zero;
        _receivedAt = _stopwatch.elapsed;
        _failed = false;
      });
    } catch (error) {
      if (!mounted || scope != _scope) return;
      // Never resend an unknown request. Only an authoritative GET can restore
      // command admission after a lost response, refusal or revision conflict.
      setState(() {
        _snapshot = null;
        _uncertain = true;
        final status = error is DioException
            ? error.response?.statusCode
            : null;
        _refused =
            status != null && status >= 400 && status < 500 && status != 408;
      });
    } finally {
      if (mounted && scope == _scope) {
        setState(() {
          _busy = false;
          // An answer that does not hold the targets sent (refused, unknown
          // or changed) puts the dial back, also when the requested target
          // it shows did not change between two builds.
          if (_unlike(_heatDraft, _requested('heating')) ||
              _unlike(_coolDraft, _requested('cooling'))) {
            _dialReset++;
          }
          _heatDraft = null;
          _coolDraft = null;
        });
        _writeToken = null;
        unawaited(_refresh());
      }
    }
  }

  Map<String, dynamic> _map(Object? value) =>
      value is Map ? Map<String, dynamic>.from(value) : <String, dynamic>{};
  double? _number(Object? value) =>
      value is num && value.isFinite ? value.toDouble() : null;

  bool _validTarget(Object? bounds, double? target) {
    final range = _map(bounds);
    final minimum = _number(range['minimum']);
    final maximum = _number(range['maximum']);
    final step = _number(range['step']);
    if (target == null ||
        !target.isFinite ||
        minimum == null ||
        maximum == null ||
        step == null ||
        step <= 0 ||
        target < minimum ||
        target > maximum) {
      return false;
    }
    final steps = (target - minimum) / step;
    return (steps - steps.round()).abs() < 0.000001;
  }

  /// A branch's bounds are complete: minimum, maximum and a positive step,
  /// with the maximum above the minimum.
  bool _qualified(Object? bounds) {
    final range = _map(bounds);
    final minimum = _number(range['minimum']);
    final maximum = _number(range['maximum']);
    final step = _number(range['step']);

    return minimum != null &&
        maximum != null &&
        step != null &&
        step > 0 &&
        maximum > minimum;
  }

  /// The requested setpoint of a branch: never a synthetic default or an
  /// observation.
  double? _requested(String branch) =>
      _number(_map(_snapshot?['requested'])['${branch}Setpoint']);

  /// A reading of the unit on fresh data from an available unit.
  double? _reported(String key) {
    if (!_fresh) return null;
    final observed = _map(_snapshot?['observed']);
    if (observed['available'] != true) return null;

    return _number(observed[key]);
  }

  /// The target the unit reports for [branch], only when it can be sent
  /// unchanged: on the branch's grid and inside its bounds. An off-grid
  /// report is never moved onto the grid behind the user's back.
  double? _observedTarget(String branch, Map<String, dynamic> capabilities) {
    final value = _reported('${branch}Setpoint');

    return _validTarget(capabilities[branch], value) ? value : null;
  }

  /// Where the dial starts for [branch] when the panel holds no target for
  /// it that it can send unchanged: the requested target (or, without one,
  /// the unit's report) put on the grid, the first step past the other
  /// target, the room temperature on the grid, or
  /// the branch minimum. A range start keeps to the side of the other
  /// target ([ordered]); a single-branch one does not need to. Nothing is
  /// sent until the dial is moved, and then only the target it shows.
  double? _startFor(
    String branch,
    Map<String, dynamic> capabilities, {
    bool ordered = true,
  }) {
    final bounds = capabilities[branch];
    final heating = branch == 'heating';
    final other = ordered
        ? _rangeTarget(heating ? 'cooling' : 'heating', capabilities)
        : null;
    bool apart(double v) => other == null || (heating ? v < other : v > other);

    final report = _requested(branch) ?? _reported('${branch}Setpoint');
    final snappedReport = report == null ? null : _snap(bounds, report);
    if (snappedReport != null && apart(snappedReport)) return snappedReport;
    if (other != null) {
      final past = _past(branch, other, capabilities);
      if (past != null) return past;
    }
    final start = _reported('temperature') ?? _number(_map(bounds)['minimum']);

    return start == null ? null : _snap(bounds, start);
  }

  /// An Auto-only Home Assistant unit: every target edit is a range, also
  /// while it is off.
  bool _rangeOnly(Map<String, dynamic> capabilities) {
    final modes = capabilities['modes'] as List? ?? const [];

    return _snapshot?['provider'] == 'home-assistant' &&
        capabilities['supportsCompound'] == true &&
        capabilities['heating'] is Map &&
        capabilities['cooling'] is Map &&
        modes.contains('auto') &&
        !modes.contains('heat') &&
        !modes.contains('cool');
  }

  /// Every edit is a range edit: Auto with both branches and compound
  /// writes, or an Auto-only unit in any mode.
  bool _rangeEditsFor(Map<String, dynamic> capabilities) =>
      capabilities['heating'] is Map &&
      capabilities['cooling'] is Map &&
      ((_map(_snapshot?['requested'])['mode'] == 'auto' &&
              capabilities['supportsCompound'] == true) ||
          _rangeOnly(capabilities));

  /// Where both thumbs start when range edits hold no target at all:
  /// heating from [_startFor], and cooling from its own start when that is
  /// above heating, otherwise one step above heating. Null when a target is
  /// held or no ordered pair fits.
  (double, double)? _rangeStart(Map<String, dynamic> capabilities) {
    if (!_rangeEditsFor(capabilities) ||
        _rangeTarget('heating', capabilities) != null ||
        _rangeTarget('cooling', capabilities) != null) {
      return null;
    }
    var heat = _startFor('heating', capabilities);
    // A heating start with no cooling step above it (a warm room against a
    // cooling top of 25) moves down to the last heating step under the top
    // cooling step, so both thumbs fit.
    if (heat != null && _past('cooling', heat, capabilities) == null) {
      final coolMaximum = _number(_map(capabilities['cooling'])['maximum']);
      final coolTop = coolMaximum == null
          ? null
          : _snap(capabilities['cooling'], coolMaximum);
      heat = coolTop == null ? null : _past('heating', coolTop, capabilities);
    }
    if (heat == null) return null;
    final coolFrom = _startFor('cooling', capabilities, ordered: false);
    final cool = coolFrom != null && coolFrom > heat
        ? coolFrom
        : _past('cooling', heat, capabilities);

    return cool == null ? null : (heat, cool);
  }

  /// A thumb set while a range is started. The first one is held, not sent;
  /// once the other is set too, the range goes out with both chosen
  /// targets, so the panel never sends a target nobody picked.
  void _chooseStart(
    String branch,
    double target,
    Map<String, dynamic> capabilities,
  ) {
    final heating = branch == 'heating';
    final heat = heating ? target : _chosenHeat;
    final cool = heating ? _chosenCool : target;
    if (heat == null || cool == null) {
      setState(() {
        _chosenFor = _startKey();
        if (heating) {
          _chosenHeat = target;
        } else {
          _chosenCool = target;
        }
      });
      return;
    }
    _sendSetpoint(_rangeAction(heat, cool, capabilities));
  }

  /// The target the dial holds for [branch]: the requested one, or, without
  /// one, the one the unit reports. The panel never makes one up.
  double? _heldTarget(String branch, Map<String, dynamic> capabilities) =>
      _requested(branch) ?? _observedTarget(branch, capabilities);

  /// The target a range edit keeps for [branch]: the held one, only when it
  /// can be sent unchanged. A requested target off the grid or out of bounds
  /// is not replaced by the report: it is unset, so the dial shows it to be
  /// set again.
  double? _rangeTarget(String branch, Map<String, dynamic> capabilities) {
    final requested = _requested(branch);
    if (requested == null) return _observedTarget(branch, capabilities);

    return _validTarget(capabilities[branch], requested) ? requested : null;
  }

  /// A target was sent ([sent]) and the unit does not hold it.
  static bool _unlike(double? sent, double? held) =>
      sent != null && (held == null || (sent - held).abs() > 1e-9);

  /// One combined Auto range request, only with qualified ordered bounds.
  Map<String, dynamic>? _rangeAction(
    double? heat,
    double? cool,
    Map<String, dynamic> capabilities,
  ) {
    final modes = capabilities['modes'] as List? ?? const [];
    if (capabilities['supportsCompound'] != true ||
        !modes.contains('auto') ||
        !_validTarget(capabilities['heating'], heat) ||
        !_validTarget(capabilities['cooling'], cool) ||
        heat! >= cool!) {
      return null;
    }
    return {'mode': 'auto', 'heating_setpoint': heat, 'cooling_setpoint': cool};
  }

  /// One target of an Auto range on a unit without range writes: sent on
  /// its own, and only while it stays apart from the other target the unit
  /// holds (requested, or reported without a request). An edit onto or past
  /// it is refused, never sent. With no other target, nothing is crossed.
  Map<String, dynamic>? _pairedTarget(
    String branch,
    double? target,
    Map<String, dynamic> capabilities,
  ) {
    final heating = branch == 'heating';
    final other = _heldTarget(heating ? 'cooling' : 'heating', capabilities);
    if (target == null) return null;
    if (other != null && (heating ? target >= other : target <= other)) {
      return null;
    }

    return _targetAction(branch, target, capabilities);
  }

  Map<String, dynamic>? _targetAction(
    String branch,
    double? target,
    Map<String, dynamic> capabilities,
  ) {
    if (!_validTarget(capabilities[branch], target)) return null;
    final action = <String, dynamic>{'${branch}_setpoint': target};
    if (_snapshot?['provider'] != 'home-assistant' ||
        capabilities['heating'] is! Map ||
        capabilities['cooling'] is! Map) {
      return action;
    }
    final modes = capabilities['modes'] as List? ?? const [];
    final mode = branch == 'heating' ? 'heat' : 'cool';
    if (modes.contains(mode)) return {'mode': mode, ...action};
    // Home Assistant without that mode: the whole range.
    return _rangeWith(branch, target!, capabilities);
  }

  /// [value] on a branch's grid: the nearest step from its minimum, inside
  /// its bounds. Null without a qualified range.
  double? _snap(Object? bounds, double value) {
    final range = _map(bounds);
    final minimum = _number(range['minimum']);
    final maximum = _number(range['maximum']);
    final step = _number(range['step']);
    if (minimum == null || maximum == null || step == null || step <= 0) {
      return null;
    }
    if (maximum < minimum) return null;
    final steps = ((value.clamp(minimum, maximum) - minimum) / step).round();
    final snapped = minimum + steps * step;
    if (snapped > maximum + 1e-9) return snapped - step;

    // Rounding can leave the top grid point just over the maximum
    // (16 + 142 × 0.1 against 30.2): it is the maximum.
    return snapped > maximum ? maximum : snapped;
  }

  /// The first value on a branch's grid past [edge]: above it for cooling,
  /// below it for heating. Null when the bounds end first.
  double? _past(String branch, double edge, Map<String, dynamic> capabilities) {
    final range = _map(capabilities[branch]);
    final minimum = _number(range['minimum']);
    final maximum = _number(range['maximum']);
    final step = _number(range['step']);
    if (minimum == null || maximum == null || step == null || step <= 0) {
      return null;
    }
    final up = branch == 'cooling';
    final offset = (edge - minimum) / step;
    var steps = up ? offset.floor() + 1 : offset.ceil() - 1;
    var value = minimum + steps * step;
    // Floating point can leave the grid point on the edge (10 + 2 × 0.1
    // against 10.2): one more step puts it strictly past.
    final tolerance = step * 1e-6;
    while (up ? value <= edge + tolerance : value >= edge - tolerance) {
      steps += up ? 1 : -1;
      value = minimum + steps * step;
    }
    if (value < minimum - 1e-9 || value > maximum + 1e-9) return null;

    return value.clamp(minimum, maximum).toDouble();
  }

  /// The range with [branch] at [target] and the other target kept as it
  /// is. An edit onto or past the other target, or without one, is not
  /// sent: the panel never changes a target the user did not set.
  Map<String, dynamic>? _rangeWith(
    String branch,
    double target,
    Map<String, dynamic> capabilities,
  ) {
    final heating = branch == 'heating';
    final other = _rangeTarget(heating ? 'cooling' : 'heating', capabilities);

    return heating
        ? _rangeAction(target, other, capabilities)
        : _rangeAction(other, target, capabilities);
  }

  /// Sends [action] for a setpoint the dial was set to. A target that cannot
  /// be sent puts the dial back: a new dial drops the local edit, so it never
  /// shows an unsent target or steps from one.
  void _sendSetpoint(Map<String, dynamic>? action) {
    _chosenHeat = null;
    _chosenCool = null;
    _chosenFor = null;
    if (action == null || !_admissible) {
      setState(() => _dialReset++);
      return;
    }
    unawaited(_request(action));
  }

  // --------------------------------------------------------------------------
  // LABELS
  // --------------------------------------------------------------------------

  String _celsius(double value) =>
      '${NumberUtils.formatDecimal(value, decimalPlaces: 1)} °C';

  String _modeLabel(AppLocalizations l, Object? mode) => switch (mode) {
    'off' => l.thermostat_mode_off,
    'heat' => l.thermostat_mode_heat,
    'cool' => l.thermostat_mode_cool,
    'auto' || 'heat_cool' => l.thermostat_mode_auto,
    null => l.outcome_no_data,
    _ => mode.toString(),
  };

  IconData _modeIcon(Object? mode) => switch (mode) {
    'heat' => MdiIcons.fireCircle,
    'cool' => MdiIcons.snowflake,
    'auto' || 'heat_cool' => MdiIcons.autorenew,
    _ => MdiIcons.power,
  };

  String _activityLabel(AppLocalizations l, Object? activity) =>
      switch (activity) {
        'heating' => l.thermostat_state_heating,
        'cooling' => l.thermostat_state_cooling,
        'idle' => l.thermostat_activity_idle,
        _ => l.outcome_no_data,
      };

  String _answerLabel(AppLocalizations l, Object? outcome) => switch (outcome) {
    'accepted' => l.thermostat_answer_accepted,
    'refused' => l.outcome_refused,
    _ => l.thermostat_answer_unknown,
  };

  String _operationLabel(AppLocalizations l, Object? operation) =>
      switch (operation) {
        'mode' => l.thermostat_details_mode,
        'heating_setpoint' || 'heatingSetpoint' => l.thermostat_heating_target,
        'cooling_setpoint' || 'coolingSetpoint' => l.thermostat_cooling_target,
        null => l.thermostat_details_request,
        _ => operation.toString(),
      };

  String _requestLabel(AppLocalizations l, Object? state) => switch (state) {
    'pending' => l.thermostat_sent_waiting,
    'settled' || 'completed' => l.thermostat_request_answered,
    'interrupted' => l.thermostat_request_interrupted,
    null => l.outcome_no_data,
    _ => state.toString(),
  };

  String _linkLabel(AppLocalizations l, Object? state) => switch (state) {
    'bound' => l.thermostat_link_bound,
    'releasing' => l.thermostat_link_releasing,
    'released' => l.thermostat_link_released,
    null => l.outcome_no_data,
    _ => state.toString(),
  };

  /// A reported reason in plain language. The codes are open-ended, so
  /// they are read by family; an unknown one is spelled out as words.
  String _reasonLabel(AppLocalizations l, Object? reason) {
    final code = reason?.toString() ?? '';
    if (code.contains('offline')) return l.thermostat_reason_offline;
    if (code.contains('in_flight')) return l.thermostat_reason_busy;
    if (code.contains('binding')) return l.thermostat_reason_link;
    if (code.contains('stale') || code.contains('expired')) {
      return l.thermostat_reason_stale;
    }
    if (code.contains('unavailable') ||
        code.contains('missing') ||
        code.contains('no_live')) {
      return l.thermostat_reason_no_data;
    }
    final words = code.replaceAll('_', ' ').trim();
    if (words.isEmpty) return '—';

    return '${words[0].toUpperCase()}${words.substring(1)}';
  }

  String _providerLabel(Object? provider) => switch (provider) {
    'home-assistant' => 'Home Assistant',
    'zigbee2mqtt' => 'Zigbee2MQTT',
    _ => provider?.toString() ?? '—',
  };

  // --------------------------------------------------------------------------
  // BUILD
  // --------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    if (_guarded) return VirtualThermostatDeviceDetail(device: widget.device);
    final l = AppLocalizations.of(context) ?? AppLocalizationsEn();
    final theme = Theme.of(context);
    final screen = locator<ScreenService>();

    return ListenableBuilder(
      listenable: screen,
      builder: (context, _) {
        final sizeClass = screen.sizeClass;
        final pad = AppSpacings.scale(ThermostatMetrics.padFor(sizeClass));

        return Scaffold(
          backgroundColor: theme.neutrals.surfacePage,
          body: SafeArea(
            child: Column(
              children: [
                PageHeader(
                  title: widget.device.name,
                  subtitle: _headerLine(l),
                  onBack: () => Navigator.maybePop(context),
                  icon: MdiIcons.thermostat,
                  iconColor: AppTone.climate,
                  trailing: HeaderIconButton(
                    key: const ValueKey('thermostat-details'),
                    icon: MdiIcons.informationOutline,
                    color: _showDetails
                        ? AppTone.accent
                        : AppTone.neutral,
                    semanticLabel: _showDetails
                        ? l.thermostat_details_hide
                        : l.thermostat_details_show,
                    onTap: () => setState(() => _showDetails = !_showDetails),
                  ),
                ),
                Expanded(
                  child: Padding(
                    padding: EdgeInsets.fromLTRB(pad, 0, pad, pad),
                    child: _buildLayout(l, sizeClass, screen.isSquare),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  bool get _stale => !_connected || _failed || (_snapshot != null && !_fresh);

  /// Off, Heating, Cooling, Idle or No data.
  String _headerLine(AppLocalizations l) {
    final data = _snapshot;
    if (_stale || data == null) {
      return _stale ? l.outcome_no_data : l.state_loading;
    }
    final requested = _map(data['requested']);
    if (requested['mode'] == 'off') return l.thermostat_mode_off;
    final observed = _map(data['observed']);

    return _activityLabel(
      l,
      observed['available'] == true ? observed['activity'] : null,
    );
  }

  Widget _buildLayout(
    AppLocalizations l,
    ScreenSizeClass sizeClass,
    bool square,
  ) {
    final data = _snapshot;
    // The first read (or the one after a reconnect) is still out: the
    // layout in skeleton blocks, so nothing moves when it lands (spec §7).
    if (data == null && !_stale && !_uncertain) {
      return _skeleton(l, sizeClass, square);
    }
    final requested = _map(data?['requested']);
    final observed = _map(data?['observed']);
    final capabilities = _map(data?['capabilities']);
    final enabled =
        _fresh &&
        _connected &&
        !_busy &&
        !_uncertain &&
        data?['binding_state'] == 'bound' &&
        capabilities.isNotEmpty;
    final available = _fresh && observed['available'] == true;
    final requestedMode = requested['mode'];
    final heatRange = capabilities['heating'] is Map;
    final coolRange = capabilities['cooling'] is Map;
    final reqHeat = _requested('heating');
    final reqCool = _requested('cooling');
    final rangeAction = _rangeAction(reqHeat, reqCool, capabilities);

    final modes = [
      for (final mode
          in (capabilities['modes'] is List
                  ? capabilities['modes'] as List
                  : const [])
              .whereType<String>())
        // AUTO is a range request, never a mode-only substitute.
        if (mode != 'heat_cool' && (mode != 'auto' || rangeAction != null))
          mode,
    ];

    final note = _note(l, sizeClass, data);
    final status = _status(l, sizeClass, data, requested, observed);
    final controls = <Widget>[
      ?note,
      if (modes.isNotEmpty)
        ThermostatModeRow<String>(
          key: const ValueKey('thermostat-modes'),
          modes: [
            for (final mode in modes)
              ModeOption(
                value: mode,
                icon: _modeIcon(mode),
                label: _modeLabel(l, mode),
              ),
          ],
          selected: requestedMode is String ? requestedMode : null,
          onChanged: (mode) {
            if (!enabled) return;
            if (mode == 'auto') {
              if (rangeAction != null) unawaited(_request(rangeAction));
            } else {
              unawaited(_request({'mode': mode}));
            }
          },
          state: enabled ? ControlState.idle : ControlState.disabled,
          sizeClass: sizeClass,
        ),
      status,
    ];

    final panel = _showDetails
        ? ThermostatDetailsPanel(
            key: const ValueKey('thermostat-details-panel'),
            sections: _detailSections(l, data, requested, observed, available),
            sizeClass: sizeClass,
          )
        : null;

    return ThermostatLayout(
      sizeClass: sizeClass,
      square: square,
      panel: panel,
      controls: controls,
      // One row: a request's outcome (Setting, Sent · waiting, Refused,
      // Result unknown) wins over a note about the targets; a note about the
      // panel's own request or link, with its recovery action, wins over
      // that; else the status line.
      status: _outcomeFirst(data) ? status : note ?? status,
      dial: (size) => _buildDial(
        l,
        size,
        sizeClass,
        capabilities: capabilities,
        observed: observed,
        available: available,
        enabled: enabled,
        heatRange: heatRange,
        coolRange: coolRange,
      ),
      rail: [
        if (modes.isNotEmpty)
          ThermostatRailButton(
            key: const ValueKey('thermostat-rail-mode'),
            icon: _modeIcon(requestedMode),
            tone: requestedMode == 'off' || requestedMode == null
                ? ThermostatRailTone.plain
                : ThermostatRailTone.selected,
            semanticLabel: l.thermostat_rail_mode(_modeLabel(l, requestedMode)),
            onTap: enabled
                ? () async {
                    // The options are this unit's: a choice made after the
                    // screen moved to another unit is dropped.
                    final id = widget.device.id;
                    final mode = await showAppSelectionDialog<String>(
                      context: context,
                      title: l.thermostat_mode_label,
                      currentValue: requestedMode is String
                          ? requestedMode
                          : null,
                      options: [
                        for (final mode in modes)
                          SelectionOption(
                            value: mode,
                            label: _modeLabel(l, mode),
                          ),
                      ],
                    );
                    // Checked against the data read while the dialog was
                    // open: a mode the unit no longer offers, or already
                    // holds, is not sent.
                    final latest = _map(_snapshot?['capabilities']);
                    final offered = latest['modes'] is List
                        ? latest['modes'] as List
                        : const [];
                    if (!mounted ||
                        widget.device.id != id ||
                        mode == null ||
                        !offered.contains(mode) ||
                        mode == _map(_snapshot?['requested'])['mode']) {
                      return;
                    }
                    final range = _rangeAction(
                      _requested('heating'),
                      _requested('cooling'),
                      latest,
                    );
                    if (mode == 'auto') {
                      if (range != null) unawaited(_request(range));
                    } else {
                      unawaited(_request({'mode': mode}));
                    }
                  }
                : null,
          ),
      ],
    );
  }

  Widget _buildDial(
    AppLocalizations l,
    double size,
    ScreenSizeClass sizeClass, {
    required Map<String, dynamic> capabilities,
    required Map<String, dynamic> observed,
    required bool available,
    required bool enabled,
    required bool heatRange,
    required bool coolRange,
  }) {
    final requestedMode = _map(_snapshot?['requested'])['mode'];
    final reqHeat = _requested('heating');
    final reqCool = _requested('cooling');
    // Two thumbs for an ordered requested range that can be sent as it is,
    // in Auto or on an Auto-only unit in any mode: crossed targets are never
    // drawn as a range the unit does not hold, and a target off the grid or
    // out of bounds is set again on its own thumb.
    final twoHeld =
        (requestedMode == 'auto' || _rangeOnly(capabilities)) &&
        heatRange &&
        coolRange &&
        _validTarget(capabilities['heating'], reqHeat) &&
        _validTarget(capabilities['cooling'], reqCool) &&
        reqHeat! < reqCool!;
    // In Auto with both branches, every edit is a range edit, also from
    // crossed targets shown on one thumb: it repairs the range and never
    // leaves Auto for a heat- or cool-only command. An Auto-only unit takes
    // ranges in every mode.
    final rangeEdits =
        heatRange &&
        coolRange &&
        ((requestedMode == 'auto' &&
                capabilities['supportsCompound'] == true) ||
            _rangeOnly(capabilities));
    final heldHeat = rangeEdits ? _rangeTarget('heating', capabilities) : null;
    final heldCool = rangeEdits ? _rangeTarget('cooling', capabilities) : null;
    // With no range target at all, both thumbs show where they start; a
    // thumb the user set shows the chosen target.
    final start = rangeEdits ? _rangeStart(capabilities) : null;
    final startHeat = start == null ? null : _chosenHeat ?? start.$1;
    final startCool = start == null ? null : _chosenCool ?? start.$2;
    final starting = start != null;
    // Auto on a unit without range writes: each thumb sets its own target,
    // so both are offered, a missing one where it would start. Crossed
    // targets stay on one thumb, which puts them right.
    final modes = capabilities['modes'] as List? ?? const [];
    final paired =
        !rangeEdits &&
        requestedMode == 'auto' &&
        heatRange &&
        coolRange &&
        modes.contains('auto');
    final pairHeat = paired ? _heldTarget('heating', capabilities) : null;
    final pairCool = paired ? _heldTarget('cooling', capabilities) : null;
    final pairedTwo =
        paired && (pairHeat == null || pairCool == null || pairHeat < pairCool);
    final two = twoHeld || starting || pairedTwo;

    // Crossed targets show the thumb that can put the range right while the
    // other target stays as it is: heating below cooling, or cooling, when
    // no heating target fits below cooling (a heating bottom of 21 under
    // cooling 20) but a cooling target fits above heating.
    // On an Auto unit without range writes the same holds: each target is
    // set alone and kept apart from the other.
    final repairOnCooling =
        (rangeEdits || paired) &&
        !two &&
        reqHeat != null &&
        reqCool != null &&
        reqHeat >= reqCool &&
        _past('heating', reqCool, capabilities) == null &&
        _past('cooling', reqHeat, capabilities) != null;
    // In Auto with only a cooling target requested, the dial sets cooling.
    final coolOnly = rangeEdits && reqHeat == null && reqCool != null;
    // A range target the panel cannot send unchanged (none, or reported off
    // the grid) is set on the dial first, so a range edit never sends a
    // target the dial does not show.
    final unsetCool = rangeEdits && heldHeat != null && heldCool == null;
    final unsetHeat = rangeEdits && heldCool != null && heldHeat == null;
    final branch = two
        ? 'heating'
        : unsetCool
        ? 'cooling'
        : unsetHeat
        ? 'heating'
        : repairOnCooling ||
              coolOnly ||
              (requestedMode == 'cool' && coolRange) ||
              !heatRange
        ? 'cooling'
        : 'heating';

    final range = _map(capabilities[branch]);
    final other = _map(capabilities['cooling']);
    var minimum = _number(range['minimum']) ?? 10;
    var maximum = _number(range['maximum']) ?? 30;
    final step = _number(range['step']) ?? 0.5;
    // Each thumb's grid starts at its own branch's minimum, also when the
    // arc starts lower for the other branch, and stays inside its own
    // branch's bounds.
    final origin = minimum;
    final ownMaximum = maximum;
    double? secondStep;
    double? secondOrigin;
    double? secondMaximum;
    if (two) {
      // One arc for both thumbs; each thumb steps on its own branch's grid,
      // and its value is put on that grid before it is sent.
      final otherMin = _number(other['minimum']);
      final otherMax = _number(other['maximum']);
      final otherStep = _number(other['step']);
      if (otherMin != null && otherMin < minimum) minimum = otherMin;
      if (otherMax != null && otherMax > maximum) maximum = otherMax;
      if (otherStep != null && otherStep > 0) secondStep = otherStep;
      secondOrigin = otherMin;
      secondMaximum = otherMax;
    }
    // A request needs real bounds: without them the dial shows a fallback
    // range but stays off, so no edit snaps back unexplained.
    final qualified =
        _qualified(capabilities[branch]) &&
        (!(two || rangeEdits) ||
            (_qualified(capabilities['heating']) &&
                _qualified(capabilities['cooling'])));
    final validRange = maximum > minimum && step > 0;
    if (!validRange) {
      minimum = 10;
      maximum = 30;
    }

    // The held target, or where a missing one starts: a single-branch unit
    // with no target can set one too.
    final requestedValue = starting
        ? startHeat
        : (rangeEdits
                  ? _rangeTarget(branch, capabilities)
                  : _heldTarget(branch, capabilities)) ??
              _startFor(branch, capabilities, ordered: rangeEdits || paired);
    final draft = branch == 'heating' ? _heatDraft : _coolDraft;
    final value = (draft ?? requestedValue ?? minimum)
        .clamp(minimum, maximum)
        .toDouble();
    final second = two
        ? (_coolDraft ??
                  (starting
                      ? startCool
                      : _heldTarget('cooling', capabilities) ??
                            _startFor('cooling', capabilities)) ??
                  value)
              .clamp(value, maximum)
              .toDouble()
        : null;

    final activity = available ? observed['activity'] : null;
    final off = requestedMode == 'off';
    final accent = off
        ? DialAccentColor.neutral
        : activity == 'heating'
        ? DialAccentColor.warning
        : activity == 'cooling'
        ? DialAccentColor.info
        : activity == 'idle'
        ? DialAccentColor.success
        : branch == 'cooling'
        ? DialAccentColor.info
        : DialAccentColor.warning;
    final temperature = available ? _number(observed['temperature']) : null;

    double snapped(String branch, double v) =>
        _snap(capabilities[branch], v) ?? v;

    // Each thumb tops out at the last point of its own grid, so an off-grid
    // maximum is never shown as a target that is then sent one step lower.
    final ownTop = _snap(capabilities[branch], ownMaximum) ?? ownMaximum;
    final secondTop = secondMaximum == null
        ? null
        : _snap(capabilities['cooling'], secondMaximum) ?? secondMaximum;

    // A new dial when the screen shows another unit, the thumbs change
    // branch or an edit was not sent: an edit still waiting is dropped,
    // never sent to the other unit or target.
    return KeyedSubtree(
      key: ValueKey((
        'thermostat-dial-branch',
        widget.device.id,
        branch,
        two,
        _dialReset,
      )),
      child: CircularControlDial(
        key: const ValueKey('thermostat-dial'),
        value: value,
        secondValue: second,
        currentValue: temperature,
        minValue: minimum,
        maxValue: maximum,
        step: validRange ? step : 0.5,
        secondStep: validRange ? secondStep : null,
        stepOrigin: validRange ? origin : null,
        secondStepOrigin: validRange ? secondOrigin : null,
        thumbMinValue: validRange ? origin : null,
        thumbMaxValue: validRange ? ownTop : null,
        secondMinValue: validRange ? secondOrigin : null,
        secondMaxValue: validRange ? secondTop : null,
        size: size,
        accentType: accent,
        isActive: !off,
        // The dial steps from the held target, or from where a missing one
        // starts; it never sends a target it does not show.
        enabled: enabled && validRange && qualified && requestedValue != null,
        modeLabel: off ? l.thermostat_mode_off : _activityLabel(l, activity),
        displayFormat: DialDisplayFormat.temperature,
        temperatureUnitSymbol: '°C',
        state: _busy
            ? ControlState.pending
            : _uncertain
            ? ControlState.unconfirmed
            : ControlState.idle,
        sizeClass: sizeClass,
        onChanged: (v) => starting
            ? _chooseStart('heating', snapped('heating', v), capabilities)
            : _sendSetpoint(
                rangeEdits
                    ? _rangeWith(branch, snapped(branch, v), capabilities)
                    : two || paired
                    ? _pairedTarget(branch, snapped(branch, v), capabilities)
                    : _targetAction(branch, snapped(branch, v), capabilities),
              ),
        onSecondChanged: two
            ? (v) => starting
                  ? _chooseStart('cooling', snapped('cooling', v), capabilities)
                  : _sendSetpoint(
                      rangeEdits
                          ? _rangeWith(
                              'cooling',
                              snapped('cooling', v),
                              capabilities,
                            )
                          : _pairedTarget(
                              'cooling',
                              snapped('cooling', v),
                              capabilities,
                            ),
                    )
            : null,
      ),
    );
  }

  /// The layout while the first read is out: the dial, the mode row and the
  /// status line as skeleton blocks, announced once as loading.
  Widget _skeleton(AppLocalizations l, ScreenSizeClass sizeClass, bool square) {
    final row = AppSpacings.scale(ThermostatMetrics.rowFor(sizeClass));
    final line = AppSpacings.scale(ThermostatMetrics.statusHeight);

    return Semantics(
      key: const ValueKey('thermostat-loading'),
      container: true,
      liveRegion: true,
      label: l.state_loading,
      child: ThermostatLayout(
        sizeClass: sizeClass,
        square: square,
        dial: (size) => Center(
          child: SkeletonBlock(width: size, height: size, radius: size / 2),
        ),
        controls: [
          SkeletonBlock(height: row),
          SkeletonBlock(height: line),
        ],
      ),
    );
  }

  /// The note above the controls: no data, the last request's result, an
  /// unlinked unit, or a change made elsewhere.
  Widget? _note(
    AppLocalizations l,
    ScreenSizeClass sizeClass,
    Map<String, dynamic>? data,
  ) {
    final canRead = _connected && !_busy && _readToken == null;
    final checkAgain = canRead ? () => unawaited(_refresh()) : null;

    if (_stale) {
      return ThermostatNote(
        key: const ValueKey('thermostat-note'),
        text: l.thermostat_note_stale,
        tone: ThermostatNoteTone.warning,
        actionLabel: l.thermostat_check_again,
        onAction: checkAgain,
        sizeClass: sizeClass,
      );
    }
    if (_refused) {
      return ThermostatNote(
        key: const ValueKey('thermostat-note'),
        text: l.thermostat_note_refused,
        tone: ThermostatNoteTone.warning,
        sizeClass: sizeClass,
      );
    }
    if (_uncertain) {
      return ThermostatNote(
        key: const ValueKey('thermostat-note'),
        text: l.thermostat_note_unknown,
        tone: ThermostatNoteTone.warning,
        actionLabel: l.thermostat_check_again,
        onAction: checkAgain,
        sizeClass: sizeClass,
      );
    }
    if (data == null) return null;
    if (data['binding_state'] != 'bound') {
      return ThermostatNote(
        key: const ValueKey('thermostat-note'),
        text: l.thermostat_note_unlinked,
        sizeClass: sizeClass,
      );
    }
    final requested = _map(data['requested']);
    final capabilities = _map(data['capabilities']);
    final heat = _requested('heating');
    final cool = _requested('cooling');
    if (requested['mode'] == 'auto' &&
        capabilities['heating'] is Map &&
        capabilities['cooling'] is Map &&
        heat != null &&
        cool != null &&
        heat >= cool) {
      return ThermostatNote(
        key: const ValueKey('thermostat-note'),
        text: l.thermostat_note_crossed,
        tone: ThermostatNoteTone.warning,
        sizeClass: sizeClass,
      );
    }
    if (_rangeStart(capabilities) != null) {
      return ThermostatNote(
        key: const ValueKey('thermostat-note'),
        text: l.thermostat_note_start_range,
        sizeClass: sizeClass,
      );
    }
    final drift = data['drift'] is List ? data['drift'] as List : const [];
    final latest = _map(data['latest_request']);
    if (drift.isNotEmpty && latest['state'] != 'pending' && !_busy) {
      return ThermostatNote(
        key: const ValueKey('thermostat-note'),
        text: l.thermostat_note_changed,
        sizeClass: sizeClass,
      );
    }

    return null;
  }

  /// The square's one row shows the status line over the note: a request is
  /// in flight, or the latest request is waiting, refused or unknown, and
  /// the note is only about the targets (crossed, changed outside).
  bool _outcomeFirst(Map<String, dynamic>? data) {
    if (_busy) return true;
    if (_stale || _refused || _uncertain || data == null) return false;
    if (data['binding_state'] != 'bound') return false;
    final latest = _map(data['latest_request']);
    if (latest['state'] == 'pending') return true;
    final operations = latest['operations'] is List
        ? (latest['operations'] as List).whereType<Map>()
        : const <Map>[];

    return operations.any(
      (op) => op['outcome'] == 'refused' || op['outcome'] == 'unknown',
    );
  }

  /// The status line (spec §7, §8): Setting, Sent · waiting for the
  /// thermostat, Refused, Result unknown, No data, or what it does.
  Widget _status(
    AppLocalizations l,
    ScreenSizeClass sizeClass,
    Map<String, dynamic>? data,
    Map<String, dynamic> requested,
    Map<String, dynamic> observed,
  ) {
    ThermostatStatusLine line(String text, [AppOutcome? outcome]) =>
        ThermostatStatusLine(
          key: const ValueKey('thermostat-status'),
          text: text,
          outcome: outcome,
          sizeClass: sizeClass,
          onDetails:
              outcome == null ||
                  !OutcomeStyle.of(Theme.of(context), outcome).opensDetails
              ? null
              : () => setState(() => _showDetails = true),
        );

    if (_busy) return line(l.outcome_setting, AppOutcome.pending);
    if (_refused) return line(l.outcome_refused, AppOutcome.failed);
    if (_uncertain) {
      return line(l.thermostat_result_unknown, AppOutcome.notConfirmed);
    }
    if (_stale) return line(l.outcome_no_data, AppOutcome.unavailable);
    if (data == null) return line(l.state_loading, AppOutcome.pending);

    final latest = _map(data['latest_request']);
    final operations = latest['operations'] is List
        ? (latest['operations'] as List).whereType<Map>()
        : const <Map>[];
    if (latest['state'] == 'pending') {
      return line(l.thermostat_sent_waiting, AppOutcome.pending);
    }
    if (operations.any((op) => op['outcome'] == 'refused')) {
      return line(l.outcome_refused, AppOutcome.failed);
    }
    if (operations.any((op) => op['outcome'] == 'unknown')) {
      return line(l.thermostat_result_unknown, AppOutcome.notConfirmed);
    }

    final mode = requested['mode'];
    if (mode == 'off') return line(l.thermostat_mode_off);
    final activity = observed['available'] == true
        ? observed['activity']
        : null;
    final heat = _requested('heating');
    final cool = _requested('cooling');
    if (activity == 'heating' && heat != null) {
      return line(l.thermostat_state_heating_to(_celsius(heat)));
    }
    if (activity == 'cooling' && cool != null) {
      return line(l.thermostat_state_cooling_to(_celsius(cool)));
    }
    if (activity == 'idle') {
      if (mode == 'auto') return line(l.thermostat_inside_range);
      final target = mode == 'cool' ? cool : heat;
      if (target != null) {
        return line(l.thermostat_state_idle_at(_celsius(target)));
      }
    }

    return line(_modeLabel(l, mode));
  }

  List<ThermostatDetailSection> _detailSections(
    AppLocalizations l,
    Map<String, dynamic>? data,
    Map<String, dynamic> requested,
    Map<String, dynamic> observed,
    bool available,
  ) {
    String value(double? number) =>
        number == null ? l.outcome_no_data : _celsius(number);
    final heat = _requested('heating');
    final cool = _requested('cooling');
    final mode = requested['mode'];
    final target = mode == 'auto' && heat != null && cool != null
        ? '${_celsius(heat)} – ${_celsius(cool)}'
        : mode == 'cool'
        ? value(cool)
        : value(heat);
    final observedAt = available
        ? DateTime.tryParse(observed['observedAt']?.toString() ?? '')
        : null;
    final latest = _map(data?['latest_request']);
    final operations = latest['operations'] is List
        ? (latest['operations'] as List).whereType<Map>()
        : const <Map>[];
    // Why it is unavailable: shown also when nothing else is.
    final reasons = _fresh && observed['reasons'] is List
        ? (observed['reasons'] as List)
        : const [];
    final capabilities = _map(data?['capabilities']);
    final locale = Localizations.localeOf(context).toString();

    return [
      ThermostatDetailSection(
        title: l.thermostat_details_now,
        rows: [
          ThermostatDetailRow(
            label: l.thermostat_details_doing,
            value: _activityLabel(l, available ? observed['activity'] : null),
          ),
          ThermostatDetailRow(
            label: l.thermostat_details_room,
            value: value(available ? _number(observed['temperature']) : null),
          ),
          ThermostatDetailRow(
            label: l.thermostat_details_mode,
            value: _modeLabel(l, mode),
          ),
          ThermostatDetailRow(
            label: l.thermostat_details_target,
            value: mode == 'off' ? l.thermostat_mode_off : target,
          ),
          ThermostatDetailRow(
            label: l.thermostat_details_reported_mode,
            value: _modeLabel(l, available ? observed['mode'] : null),
          ),
          if (capabilities['heating'] is Map)
            ThermostatDetailRow(
              label: l.thermostat_details_reported_heating,
              value: value(
                available ? _number(observed['heatingSetpoint']) : null,
              ),
            ),
          if (capabilities['cooling'] is Map)
            ThermostatDetailRow(
              label: l.thermostat_details_reported_cooling,
              value: value(
                available ? _number(observed['coolingSetpoint']) : null,
              ),
            ),
          ThermostatDetailRow(
            label: l.thermostat_details_last_report,
            value: observedAt == null
                ? l.outcome_no_data
                : thermostatClock(
                    observedAt,
                    now: DateTime.now(),
                    locale: locale,
                    twelveHour: thermostatUsesTwelveHourClock(),
                  ),
            warning: !available,
          ),
        ],
      ),
      ThermostatDetailSection(
        title: l.thermostat_details_last_command,
        rows: [
          if (latest.isNotEmpty)
            ThermostatDetailRow(
              label: l.thermostat_details_request,
              value: _requestLabel(l, latest['state']),
            ),
          for (final op in operations)
            ThermostatDetailRow(
              label: _operationLabel(l, op['operation']),
              value: op['reason'] == null
                  ? _answerLabel(l, op['outcome'])
                  : '${_answerLabel(l, op['outcome'])} · ${op['reason']}',
              warning: op['outcome'] != 'accepted',
            ),
        ],
      ),
      ThermostatDetailSection(
        title: l.thermostat_details_installers,
        rows: [
          ThermostatDetailRow(
            label: l.thermostat_details_link,
            value: _linkLabel(l, data?['binding_state']),
            warning: data != null && data['binding_state'] != 'bound',
          ),
          if (data?['provider'] != null)
            ThermostatDetailRow(
              label: l.thermostat_details_integration,
              value: _providerLabel(data?['provider']),
            ),
          ThermostatDetailRow(
            label: l.thermostat_details_regulation,
            value: l.thermostat_regulation_native,
          ),
          for (final reason in reasons)
            ThermostatDetailRow(
              label: l.thermostat_details_reported,
              value: _reasonLabel(l, reason),
              warning: true,
            ),
        ],
      ),
    ];
  }
}
