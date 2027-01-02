import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/displays_module/displays_module_client.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/install.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/foundation.dart';

enum DisplaySnapshotResult {
  ready,
  unsupported,
  unauthorized,
  unavailable,
  discarded,
}

/// Protocol 1 has its own finite retry budget. The generated client does not
/// accept per-call Dio options.
class SnapshotRequestOptions extends Interceptor {
  static const path = '/modules/displays/displays/me/snapshot';
  static final _stream = Object();

  /// Scope a future stream binding to the generated call, including its
  /// asynchronous interceptor chain. Never change shared Dio headers.
  static Future<T> forRead<T>(String? streamId, Future<T> Function() read) =>
      runZoned(read, zoneValues: {_stream: streamId});

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    if (options.path == path) {
      options.extra[RetryInterceptor.noRetryKey] = true;
      if (Zone.current[_stream] case final String id) {
        options.headers['X-Display-Stream'] = id;
      }
      options.connectTimeout = const Duration(seconds: 10);
      options.receiveTimeout = const Duration(seconds: 30);
    }
    handler.next(options);
  }
}

/// One reader per pairing. A revision is an equality precondition for one
/// selection, not an ordering token or evidence of current observations.
class DisplaySnapshotService extends ChangeNotifier {
  final DisplaysModuleClient _client;
  final DisplayRepository _display;
  final SocketService _socket;
  final SnapshotBatch Function(DisplaysModuleDataSnapshot) _stage;
  final Future<void> Function(Duration) _wait;

  /// DDS-8 can bind one read to a stream and wait for its ready event before
  /// publication. Startup deliberately supplies neither hook.
  final VoidCallback? onBeginRead;
  final String? Function()? streamId;
  final Future<bool> Function(DisplaysModuleDataSnapshot data, int generation)?
  beforeCommit;
  Future<DisplaySnapshotResult>? _reading;
  int _generation = 0;
  bool _disposed = false;
  bool _invalid = true;
  bool _assignmentChanged = false;
  bool get assignmentChanged => _assignmentChanged;
  String? _room;
  (String?, String?, String?, String?, bool, String)? _assignment;
  DisplaysModuleDataSnapshot? _current;
  DisplaySnapshotResult? _result;

  DisplaySnapshotService({
    required DisplaysModuleClient client,
    required DisplayRepository display,
    required SocketService socket,
    this.onBeginRead,
    this.streamId,
    this.beforeCommit,
    SnapshotBatch Function(DisplaysModuleDataSnapshot) stage =
        stageDisplaySnapshot,
    Future<void> Function(Duration) wait = Future<void>.delayed,
  }) : _client = client,
       _display = display,
       _socket = socket,
       _stage = stage,
       _wait = wait {
    _assignment = _selection;
    _display.addListener(_displayChanged);
    _socket.addConnectionListener(_connectionChanged);
  }

  DisplaysModuleDataSnapshot? get current => _current;
  DisplaySnapshotResult? get result => _result;
  int get generation => _generation;
  bool get isCurrent =>
      !_invalid && !_disposed && _result == DisplaySnapshotResult.ready;

  (String?, String?, String?, String?, bool, String) get _selection => (
    _display.display?.id,
    _display.display?.spaceId,
    _display.homePageId,
    _display.weatherLocationId,
    _display.hasDoorbellOverlay,
    _display.homeMode.name,
  );

  void _displayChanged() {
    if (_assignment == _selection) return;
    _assignment = _selection;
    _room = null;
    invalidate();
    if (_current != null) {
      _assignmentChanged = true;
      _result = null;
      notifyListeners();
      unawaited(refresh());
    }
  }

  void _connectionChanged(bool connected) {
    if (_reading != null) invalidate();
  }

  /// Invalidate before any handover, including A -> B -> A and token renewal.
  /// Multiple calls during a read or wait share its remaining retry budget.
  void invalidate() {
    _generation++;
    _invalid = true;
  }

  Future<void> releaseMasterRoom(String id) async {
    if (_disposed || _room != id) return;
    await selectMasterRoom(null);
  }

  Future<DisplaySnapshotResult> selectMasterRoom(String? id) {
    if (_room != id) {
      _room = id;
      invalidate();
    }
    return refresh();
  }

  /// A GET in flight at the time of an acknowledgement may predate the write.
  Future<DisplaySnapshotResult> refreshAfterWrite() async {
    final pending = _reading;
    if (pending != null) {
      final result = await pending;
      if (result == DisplaySnapshotResult.unauthorized ||
          result == DisplaySnapshotResult.discarded) {
        return result;
      }
    }
    return refresh();
  }

  Future<DisplaySnapshotResult> refresh() {
    if (_disposed) return Future.value(DisplaySnapshotResult.discarded);
    return _reading ??= _readWithRenewal()
        .then((result) {
          if (_disposed) return DisplaySnapshotResult.discarded;
          // A failure leaves the last coherent maps intact but unavailable to
          // controls. A later refresh must not silently open a failed detail.
          if (result != DisplaySnapshotResult.ready &&
              _room != _current?.master?.openRoomId) {
            _room = null;
          }
          _result = result;
          notifyListeners();
          return result;
        })
        .whenComplete(() => _reading = null);
  }

  Future<DisplaySnapshotResult> _readWithRenewal() async {
    final displayId = _display.display?.id;
    final token = _display.getCurrentToken();
    final result = await _read();
    final renewed = _display.getCurrentToken();
    // Coalesced callers must wait for the replacement too. Allow one
    // replacement per cycle, never following a reset or another pairing.
    if (!_disposed &&
        result == DisplaySnapshotResult.discarded &&
        displayId != null &&
        displayId == _display.display?.id &&
        token != null &&
        renewed != null &&
        renewed != token) {
      invalidate();
      return _read();
    }
    return result;
  }

  Future<DisplaySnapshotResult> _read() async {
    final pairing = (_display.getCurrentToken(), _display.display?.id);
    var immediateRetry = true;
    var reloadOverview = true;
    var backoffs = 0;
    var revision = _invalid ? null : _current?.revision;
    while (!_disposed) {
      final token = _display.getCurrentToken();
      final display = _display.display;
      if (pairing != (token, display?.id)) {
        return DisplaySnapshotResult.discarded;
      }
      if (token == null || display == null) {
        return DisplaySnapshotResult.unauthorized;
      }
      if (!_display.supportsSnapshot) return DisplaySnapshotResult.unsupported;
      final generation = ++_generation;
      final room = _room;
      if (_invalid) revision = null;
      bool stale() =>
          _disposed ||
          generation != _generation ||
          token != _display.getCurrentToken();
      (DisplaysModuleDataSnapshot, SnapshotBatch)? prepared;
      try {
        onBeginRead?.call();
        final response = await SnapshotRequestOptions.forRead(
          streamId?.call(),
          () => _client.getDisplaysModuleSnapshot(
            protocol: '1',
            masterRoomId: room,
            revision: revision,
          ),
        );
        if (!stale()) {
          final data = response.data.data;
          final raw = response.response.data['data'] as Map;
          // Freezed decodes a missing nullable key as null. Protocol 1
          // distinguishes omitted sections from explicit empty selections.
          requireSnapshot(
            const [
                  'space_id',
                  'setup_room_ids',
                  'domains',
                  'master',
                  'board',
                  'home',
                  'doorbell_device_ids',
                  'security',
                  'default_weather_location_id',
                ].every(raw.containsKey) &&
                (data.home == null ||
                    (raw['home'] as Map).containsKey('page_id')) &&
                (data.master == null ||
                    (raw['master'] as Map).containsKey('open_room_id')),
            'missing section',
          );
          requireSnapshot(
            response.response.statusCode == 200 &&
                response.data.status.json == 'success' &&
                data.protocol == '1' &&
                data.result == 'complete' &&
                data.displayId == display.id &&
                data.spaceId == display.spaceId &&
                data.master?.openRoomId == room &&
                RegExp(r'^[0-9a-f]{64}$').hasMatch(data.revision) &&
                (revision == null || revision == data.revision),
            'selection',
          );
          final batch = _stage(data);
          final accept = beforeCommit;
          if (!stale() && (accept == null || await accept(data, generation))) {
            prepared = (data, batch);
          }
        }
      } on DioException catch (error) {
        if (!stale()) {
          final status = error.response?.statusCode;
          if (status == 401 || status == 403) {
            return DisplaySnapshotResult.unauthorized;
          }
          if (status == 422 && room != null && reloadOverview) {
            reloadOverview = false;
            _room = null;
            invalidate();
            revision = null;
            continue;
          }
          if (status == 409) {
            revision = null;
            if (immediateRetry) {
              immediateRetry = false;
              continue;
            }
          } else if (status != null &&
              status < 500 &&
              status != 408 &&
              status != 429) {
            return DisplaySnapshotResult.unavailable;
          }
        }
      } catch (error) {
        // Never log a response, credential or device data.
        if (kDebugMode) {
          debugPrint('[DISPLAY SNAPSHOT] Invalid read: ${error.runtimeType}');
        }
        revision = null;
      }
      if (_disposed ||
          token != _display.getCurrentToken() ||
          display.id != _display.display?.id) {
        return DisplaySnapshotResult.discarded;
      }
      // No await or application callback can separate this final check
      // from the swaps. An installation bug is not a retryable HTTP failure.
      if (prepared != null && !stale()) {
        _current = prepared.$1;
        _invalid = false;
        _assignmentChanged = false;
        prepared.$2.commit();
        return DisplaySnapshotResult.ready;
      }
      if (backoffs == 2) return DisplaySnapshotResult.unavailable;
      await _wait(Duration(seconds: 1 << backoffs++));
    }
    return DisplaySnapshotResult.discarded;
  }

  @override
  void dispose() {
    if (_disposed) return;
    _disposed = true;
    invalidate();
    _display.removeListener(_displayChanged);
    _socket.removeConnectionListener(_connectionChanged);
    super.dispose();
  }
}
