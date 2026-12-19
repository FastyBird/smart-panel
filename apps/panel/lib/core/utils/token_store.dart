import 'package:flutter/foundation.dart';

/// The token of the display, kept in memory and in the secure storage.
///
/// [save] and [clear] take effect in memory at once. Their storage operations
/// run one after another, and a save that was followed by another save or a
/// clear is dropped, so a token can not come back after a reset.
class TokenStore {
  final Future<String?> Function() _read;
  final Future<void> Function(String token) _write;
  final Future<void> Function() _delete;

  String? _value;
  bool _isStored = true;

  /// Changes with every [save] and [clear], so a waiting operation can tell that
  /// it is not wanted any more.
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
      // A token that could not be stored yet is newer than the stored one
      if (!_isStored) {
        return;
      }

      final token = await _read();

      if (_revision == revision) {
        _value = token;
      }
    });
  }

  /// Uses [token] from now on, and stores it.
  ///
  /// The backend accepts no older token any more, so the new one is used even
  /// when it can not be written. [storeUnsaved] then writes it later.
  Future<void> save(String token) {
    _revision++;
    _value = token;
    _isStored = false;

    return storeUnsaved();
  }

  /// Writes the token when an earlier write of it failed.
  Future<void> storeUnsaved() {
    final revision = _revision;

    return _enqueue(() async {
      final token = _value;

      if (token == null || _isStored || _revision != revision) {
        return;
      }

      try {
        await _write(token);

        if (_revision == revision) {
          _isStored = true;
        }
      } catch (e) {
        debugPrint('[TOKEN STORE] The display token could not be stored: $e');
      }
    });
  }

  Future<void> clear() {
    _revision++;
    _value = null;
    _isStored = true;

    return _enqueue(_delete);
  }

  Future<void> _enqueue(Future<void> Function() operation) {
    final result = _last.then((_) => operation());
    _last = result.catchError((Object _) {});

    return result;
  }
}
