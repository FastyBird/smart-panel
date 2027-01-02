import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/displays_module/displays_module_client.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/install.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/stream.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/updates.dart';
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
  static final _cancel = Object();

  /// Scope a future stream binding to the generated call, including its
  /// asynchronous interceptor chain. Never change shared Dio headers.
  static Future<T> forRead<T>(
    String? streamId,
    Future<T> Function() read, {
    CancelToken? cancel,
  }) => runZoned(read, zoneValues: {_stream: streamId, _cancel: cancel});

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    if (options.path == '/modules/displays/displays/me') {
      options.connectTimeout = const Duration(seconds: 5);
      options.receiveTimeout = const Duration(seconds: 10);
    }
    if (options.path == path) {
      options.extra[RetryInterceptor.noRetryKey] = true;
      if (Zone.current[_stream] case final String id) {
        options.headers['X-Display-Stream'] = id;
        final cancel = Zone.current[_cancel] as CancelToken?;
        if (cancel != null) {
          options.cancelToken = cancel;
          cancel.requestOptions = options;
          if (cancel.isCancelled) {
            handler.reject(cancel.cancelError!);
            return;
          }
        }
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
  final Future<void> Function(Duration)? _wait;
  Timer? _delay;
  Completer<void>? _sleeping;

  /// Standalone reads are retained for clients without a live transport.
  final bool live;
  final VoidCallback? onBeginRead;
  final VoidCallback? onInvalidate;
  final void Function(String token)? onUnauthorized;
  DisplayStream? _stream;
  DisplayUpdates? _updates;
  Completer<bool>? _connecting;
  bool _started = false;
  bool _queued = false;
  bool _discovering = false;
  bool _needsProfile = false;

  /// Optional standalone transport bindings.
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
    this.live = false,
    this.onBeginRead,
    this.onInvalidate,
    this.onUnauthorized,
    this.streamId,
    this.beforeCommit,
    SnapshotBatch Function(DisplaysModuleDataSnapshot) stage =
        stageDisplaySnapshot,
    Future<void> Function(Duration)? wait,
  }) : _client = client,
       _display = display,
       _socket = socket,
       _stage = stage,
       _wait = wait {
    if (live) {
      _socket.onDisplayScope = _receive;
      _socket.beforeReconnect = discover;
    }
    _assignment = _selection;
    _display.addListener(_displayChanged);
    _socket.addConnectionListener(_connectionChanged);
  }

  DisplaysModuleDataSnapshot? get current => _current;
  DisplaySnapshotResult? get result => _result;
  int get generation => _generation;
  bool get isCurrent =>
      !_invalid &&
      !_disposed &&
      _result == DisplaySnapshotResult.ready &&
      (!live ||
          (_socket.isConnected && _socket.token == _display.getCurrentToken()));

  Future<bool> discover() async {
    final id = _display.display?.id;
    if (_disposed || id == null || _discovering) return false;
    _discovering = true;
    try {
      final token = _display.getCurrentToken();
      final result = await _display.fetchCurrentDisplay(registeredId: id);
      if (!_disposed &&
          result == FetchDisplayResult.authenticationFailed &&
          token != null &&
          token == _display.getCurrentToken()) {
        onUnauthorized?.call(token);
      }
      return !_disposed &&
          result == FetchDisplayResult.success &&
          _display.supportsLive;
    } finally {
      _discovering = false;
    }
  }

  /// Startup awaits admission without opening a second socket.
  Future<DisplaySnapshotResult> initialRead() async {
    // A replacement token or socket can interrupt the first HTTP read.
    // Wait for one replacement admission with the same startup listeners.
    String? refused;
    for (var attempt = 0; attempt < 2; attempt++) {
      if (_disposed) return DisplaySnapshotResult.discarded;
      if (!_socket.isConnected ||
          _socket.token != _display.getCurrentToken() ||
          (refused != null && refused == _socket.token)) {
        final connected = _connecting = Completer<bool>();
        final admitted = await connected.future.timeout(
          const Duration(seconds: 15),
          onTimeout: () => false,
        );
        _connecting = null;
        if (_disposed) return DisplaySnapshotResult.discarded;
        if (!admitted) {
          return refused == null
              ? DisplaySnapshotResult.unavailable
              : DisplaySnapshotResult.unauthorized;
        }
      }
      final token = _socket.token;
      final result = await refresh();
      if (result == DisplaySnapshotResult.unauthorized &&
          onUnauthorized != null &&
          attempt == 0) {
        refused = token;
        continue;
      }
      if (result != DisplaySnapshotResult.discarded) return result;
    }
    return DisplaySnapshotResult.discarded;
  }

  void _receive(Object? frame) {
    if (_disposed ||
        !_socket.isConnected ||
        _socket.token != _display.getCurrentToken()) {
      return;
    }
    final stream = _stream;
    if (stream == null) return;
    stream.receive(frame);
    // Pause commands immediately even if the request is still in flight
    // and its HTTP status is needed to choose the recovery path.
    if (!stream.isValid && identical(stream, _stream)) _pause();
  }

  void _apply(ScopedEvent event) {
    final updates = _updates!;
    final batch = SnapshotBatch();
    updates.stage(batch, event);
    final masterChanged = updates.snapshot.master != _current?.master;
    _current = updates.snapshot;
    batch.commit();
    if (masterChanged) notifyListeners();
  }

  void _lost() {
    final active = _updates != null;
    invalidate();
    if (active) _recover();
  }

  void _recover() {
    if (_disposed ||
        _queued ||
        !_socket.isConnected ||
        _display.display == null) {
      return;
    }
    _queued = true;
    scheduleMicrotask(() {
      _queued = false;
      if (!_disposed && !isCurrent && _socket.isConnected) unawaited(refresh());
    });
  }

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
      if (!_discovering) {
        if (live) {
          _recover();
        } else {
          unawaited(refresh());
        }
      }
    }
  }

  void _connectionChanged(bool connected) {
    if (!live) {
      if (_reading != null) invalidate();
      return;
    }
    if (!connected) {
      _wake();
      invalidate();
      return;
    }
    final connecting = _connecting;
    if (connecting != null && !connecting.isCompleted) {
      connecting.complete(true);
    }
    if (_started) _recover();
  }

  void _retire() {
    _stream?.close();
    _stream = null;
    _updates?.dispose();
    _updates = null;
  }

  /// Invalidate before any handover, including A -> B -> A and token renewal.
  /// Multiple calls during a read or wait share its remaining retry budget.
  void invalidate() {
    _generation++;
    _retire();
    _pause();
  }

  void _pause() {
    final changed = !_invalid;
    _invalid = true;
    if (changed) {
      onInvalidate?.call();
      if (live && !_disposed) notifyListeners();
    }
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
    _started = true;
    return _reading ??= (live ? _read() : _readWithRenewal())
        .then((result) {
          if (_disposed) return DisplaySnapshotResult.discarded;
          // A failure leaves the last coherent maps intact but unavailable to
          // controls. A later refresh must not silently open a failed detail.
          if (result != DisplaySnapshotResult.ready &&
              _room != _current?.master?.openRoomId) {
            _room = null;
          }
          if (live && result != DisplaySnapshotResult.ready) invalidate();
          _result = result;
          notifyListeners();
          return result;
        })
        .whenComplete(() {
          _reading = null;
          // Rotation may have connected a replacement before the retired
          // HTTP request completed.
          if (live &&
              (_result == DisplaySnapshotResult.discarded ||
                  (_result == DisplaySnapshotResult.ready && !isCurrent)) &&
              _socket.token == _display.getCurrentToken()) {
            _recover();
          }
        });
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
    final active = _stream;
    if (active != null && _updates != null) {
      final ok = await active.checkStatus();
      if (!ok && identical(active, _stream)) invalidate();
    }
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
      if (live && (!_socket.isConnected || _socket.token != token)) {
        return DisplaySnapshotResult.discarded;
      }
      if (_needsProfile) {
        _needsProfile = !await discover();
        if (_disposed) return DisplaySnapshotResult.discarded;
        if (_needsProfile) return DisplaySnapshotResult.unavailable;
        continue;
      }
      if (!_display.supportsSnapshot || (live && !_display.supportsLive)) {
        return DisplaySnapshotResult.unsupported;
      }
      final generation = ++_generation;
      final room = _room;
      if (_invalid) revision = null;
      bool stale() =>
          _disposed ||
          generation != _generation ||
          token != _display.getCurrentToken();
      (DisplaysModuleDataSnapshot, SnapshotBatch)? prepared;
      _retire();
      // The old ticket no longer receives changes. Keep its revision as
      // a read precondition, but suspend commands until the new batch commits.
      if (live) _pause();
      final stream = _stream = live ? DisplayStream(_socket, _lost) : null;
      bool conflict = false;
      try {
        final ticket = stream == null ? streamId?.call() : await stream.start();
        if (stale() || (live && ticket == null)) {
          throw const FormatException('No ticket');
        }
        onBeginRead?.call();
        final response = await SnapshotRequestOptions.forRead(
          ticket,
          () => _client.getDisplaysModuleSnapshot(
            protocol: '1',
            masterRoomId: room,
            revision: revision,
          ),
          cancel: stream?.cancel,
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
          if (live && data.spaceId != display.spaceId) {
            _needsProfile = true;
            conflict = true;
          }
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
          if (stream != null) {
            final ready = await stream.ready;
            if (stale() || !stream.isValid || ready != data.revision) {
              conflict = true;
              throw const FormatException('Stream revision mismatch');
            }
          }
          final batch = _stage(data);
          final accept = beforeCommit;
          if (!stale() && (accept == null || await accept(data, generation))) {
            if (stream != null) {
              final updates = DisplayUpdates(data);
              for (final event in stream.activate(_apply)) {
                updates.stage(batch, event);
              }
              _updates = updates;
              prepared = (updates.snapshot, batch);
            } else {
              prepared = (data, batch);
            }
          }
        }
      } on DioException catch (error) {
        if (!stale()) {
          final status = error.response?.statusCode;
          if (status == 401 || status == 403) {
            onUnauthorized?.call(token);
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
            conflict = true;
            revision = null;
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
        _result = DisplaySnapshotResult.ready;
        _assignmentChanged = false;
        prepared.$2.commit();
        return DisplaySnapshotResult.ready;
      }
      conflict = conflict || (live && stale());
      if (live) {
        invalidate();
        revision = null;
        if (!_socket.isConnected) return DisplaySnapshotResult.discarded;
      }
      if (conflict && immediateRetry) {
        immediateRetry = false;
        continue;
      }
      if (backoffs == (live ? 3 : 2)) return DisplaySnapshotResult.unavailable;
      await (_wait ?? _backoff)(Duration(seconds: 1 << backoffs++));
    }
    return DisplaySnapshotResult.discarded;
  }

  Future<void> _backoff(Duration duration) {
    final sleeping = _sleeping = Completer<void>();
    _delay = Timer(duration, _wake);
    return sleeping.future;
  }

  void _wake() {
    _delay?.cancel();
    _sleeping?.complete();
    _sleeping = null;
  }

  @override
  void dispose() {
    if (_disposed) return;
    _disposed = true;
    _wake();
    if (live) {
      _socket.onDisplayScope = null;
      _socket.beforeReconnect = null;
      final connecting = _connecting;
      if (connecting != null && !connecting.isCompleted) {
        connecting.complete(false);
      }
    }
    invalidate();
    _display.removeListener(_displayChanged);
    _socket.removeConnectionListener(_connectionChanged);
    super.dispose();
  }
}
