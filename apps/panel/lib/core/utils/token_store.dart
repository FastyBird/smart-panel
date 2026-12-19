/// The token of the display, kept in memory and in the secure storage.
///
/// Reads, writes and deletes of the stored token run one after another, in the
/// order they were asked for. [clear] and [save] take effect in memory at once,
/// so a token that is still being written can not come back after a reset.
class TokenStore {
  final Future<String?> Function() _read;
  final Future<void> Function(String token) _write;
  final Future<void> Function() _delete;

  String? _value;

  /// Changes with every [save] and [clear], so a running operation can tell that
  /// its result is not wanted any more.
  int _revision = 0;
  Future<void> _last = Future<void>.value();

  TokenStore({
    required Future<String?> Function() read,
    required Future<void> Function(String token) write,
    required Future<void> Function() delete,
  })  : _read = read,
        _write = write,
        _delete = delete;

  String? get value => _value;

  Future<void> load() {
    final revision = _revision;

    return _enqueue(() async {
      final token = await _read();

      if (_revision == revision) {
        _value = token;
      }
    });
  }

  /// Stores the token of a new pairing.
  Future<void> save(String token) {
    final revision = ++_revision;
    _value = token;

    return _enqueue(() async {
      try {
        await _write(token);
      } catch (_) {
        if (_revision == revision) {
          _value = null;
        }
        rethrow;
      }
    });
  }

  /// Stores the successor of the current token. It is dropped when the token was
  /// cleared or saved anew before it is stored.
  Future<void> replace(String token) {
    final revision = _revision;

    return _enqueue(() async {
      if (_value == null || _revision != revision) {
        return;
      }

      await _write(token);

      // Otherwise the clear or save that came meanwhile is next in the queue,
      // and takes care of what was just written
      if (_revision == revision) {
        _value = token;
      }
    });
  }

  Future<void> clear() {
    _revision++;
    _value = null;

    return _enqueue(_delete);
  }

  Future<void> _enqueue(Future<void> Function() operation) {
    final result = _last.then((_) => operation());
    _last = result.catchError((Object _) {});

    return result;
  }
}
