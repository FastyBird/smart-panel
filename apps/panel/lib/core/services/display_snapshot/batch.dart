import 'package:flutter/foundation.dart';

/// Prepare all models before touching any repository. Only synchronous field
/// swaps, then view rebuilds, then listener notifications run at commit time.
class SnapshotBatch {
  final _writes = <VoidCallback>[];
  final _views = <VoidCallback>[];
  final _notifications = <VoidCallback>[];

  void replace(VoidCallback write, VoidCallback notify) {
    _writes.add(write);
    _notifications.add(notify);
  }

  void commit() {
    for (final write in _writes) {
      write();
    }
    for (final rebuild in _views) {
      rebuild();
    }
    for (final notify in _notifications) {
      notify();
    }
  }
}

/// A service normally debounces changes to its backing repositories. During
/// installation even the first listener must see the new derived maps.
mixin SnapshotViews on ChangeNotifier {
  bool _installing = false;
  bool get installingSnapshot => _installing;

  void stageViews(SnapshotBatch batch, VoidCallback rebuild) {
    batch._views.add(() {
      _installing = true;
      rebuild();
    });
    batch._notifications.add(() {
      _installing = false;
      notifyListeners();
    });
  }
}

void requireSnapshot(bool valid, String field) {
  if (!valid) throw FormatException('Invalid display snapshot ($field)');
}

void addUnique<T>(Map<String, T> rows, String id, T row) {
  requireSnapshot(
    id.isNotEmpty && !rows.containsKey(id),
    'duplicate or missing ID',
  );
  rows[id] = row;
}
