import 'dart:convert';
import 'dart:io';

class SecureStorageFallback {
  late final File _storageFile;
  late Map<String, String> _cache;

  /// Changes run one after another: each writes the whole file, so one that
  /// finished late would bring back the values another has replaced.
  Future<void> _last = Future<void>.value();

  /// Stores in `storage.json` under [directory], by default the
  /// `FB_SECURE_STORAGE_PATH` build value or `/var/smart-panel`.
  SecureStorageFallback({String? directory}) {
    final storageDir = Directory(
      directory ??
          const String.fromEnvironment(
            'FB_SECURE_STORAGE_PATH',
            defaultValue: '/var/smart-panel',
          ),
    );

    try {
      if (!storageDir.existsSync()) {
        storageDir.createSync(recursive: true);
      }

      _storageFile = File('${storageDir.path}/storage.json');
      _cache = {};

      if (_storageFile.existsSync()) {
        final content = _storageFile.readAsStringSync();
        _cache = _parse(content);
      }
    } catch (e) {
      stderr.writeln('[SecureStorageFallback] Failed to initialize: $e');
      rethrow;
    }
  }

  /// A damaged file is the same as none: the panel can be paired again, but it
  /// could not start at all otherwise.
  static Map<String, String> _parse(String content) {
    try {
      final parsed = jsonDecode(content) as Map<String, dynamic>;

      return parsed.map((k, v) => MapEntry(k, v.toString()));
    } catch (e) {
      stderr.writeln(
        '[SecureStorageFallback] The storage file is damaged (${e.runtimeType}), starting without it',
      );

      return {};
    }
  }

  /// Replaces the file in one step, so an interrupted write leaves the old one.
  Future<void> _writeFile([Map<String, String>? values]) async {
    final next = File('${_storageFile.path}.tmp');

    await next.writeAsString(jsonEncode(values ?? _cache), flush: true);
    await next.rename(_storageFile.path);
  }

  /// Stores [value] under [key].
  ///
  /// A failed file write is logged and the value is kept in memory for this
  /// run. With [throwOnFailure], the stored state is left as it was and the
  /// error is rethrown instead, so the caller can report it and retry.
  Future<void> write({
    required String key,
    required String value,
    bool throwOnFailure = false,
  }) {
    return _enqueue(() async {
      final hadKey = _cache.containsKey(key);
      final previous = _cache[key];

      _cache[key] = value;

      try {
        await _writeFile();
      } catch (e) {
        stderr.writeln(
          '[SecureStorageFallback] Failed to write key "$key": $e',
        );

        if (throwOnFailure) {
          if (hadKey) {
            _cache[key] = previous!;
          } else {
            _cache.remove(key);
          }

          rethrow;
        }
      }
    });
  }

  /// Serialize installation identity creation with token and preference writes.
  /// Only publish a new identity in memory once it is durable.
  Future<String> readOrCreate(
    String key,
    Future<String> Function() create,
  ) async {
    late String value;
    await _enqueue(() async {
      final stored = _cache[key];
      if (stored != null) {
        value = stored;
        return;
      }

      value = await create();
      final updated = {..._cache, key: value};
      await _writeFile(updated);
      _cache = updated;
    });

    return value;
  }

  Future<String?> read({required String key}) async {
    try {
      return _cache[key];
    } catch (e) {
      stderr.writeln('[SecureStorageFallback] Failed to read key "$key": $e');
      return null;
    }
  }

  Future<void> delete({required String key, bool throwOnFailure = false}) {
    return _enqueue(() async {
      if (throwOnFailure) {
        // A pairing reset must not appear complete until the rename succeeds.
        final updated = {..._cache}..remove(key);
        await _writeFile(updated);
        _cache = updated;
        return;
      }

      try {
        _cache.remove(key);
        await _writeFile();
      } catch (e) {
        stderr.writeln(
          '[SecureStorageFallback] Failed to delete key "$key": $e',
        );
      }
    });
  }

  Future<void> clear() {
    return _enqueue(() async {
      try {
        _cache.clear();
        await _writeFile();
      } catch (e) {
        stderr.writeln('[SecureStorageFallback] Failed to clear storage: $e');
      }
    });
  }

  Future<void> _enqueue(Future<void> Function() operation) {
    final result = _last.then((_) => operation());
    _last = result.catchError((Object _) {});

    return result;
  }
}
