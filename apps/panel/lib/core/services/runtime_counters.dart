import 'dart:async';
import 'dart:ffi';
import 'dart:io';

/// Cumulative process / interface counters and instantaneous gauges. A missing
/// or inaccessible source must not look like a quiet panel.
class RuntimeCounters {
  const RuntimeCounters({
    this.cpuUs,
    this.rssBytes,
    this.rxBytes,
    this.txBytes,
    this.writeBytes,
    this.zone0MilliC,
  });

  final int? cpuUs;
  final int? rssBytes;
  final int? rxBytes;
  final int? txBytes;
  final int? writeBytes;
  final int? zone0MilliC;

  static const interface = String.fromEnvironment(
    'FB_RUNTIME_INTERFACE',
    defaultValue: 'wlan0',
  );

  // POSIX clock() counts user + system CPU for all threads in millionths
  // of a second on bionic, glibc and Darwin. A 32-bit wrap invalidates a run.
  static final _clock = DynamicLibrary.process()
      .lookupFunction<Long Function(), int Function()>('clock');

  static int? _read(String path) {
    try {
      return int.tryParse(File(path).readAsStringSync().trim());
    } on FileSystemException {
      return null;
    }
  }

  static int? _writes() {
    try {
      for (final line in File('/proc/self/io').readAsLinesSync()) {
        if (line.startsWith('write_bytes:')) {
          return int.tryParse(line.substring('write_bytes:'.length).trim());
        }
      }
    } on FileSystemException {
      return null;
    }
    return null;
  }

  factory RuntimeCounters.capture() {
    int? cpu;
    int? rss;
    if (Platform.isAndroid || Platform.isLinux || Platform.isMacOS) {
      try {
        cpu = _clock();
      } on ArgumentError {
        // The embedder does not expose clock().
      }
    }
    try {
      rss = ProcessInfo.currentRss;
    } on UnsupportedError {
      // The VM cannot read the resident set on this target.
    }

    final linux = Platform.isAndroid || Platform.isLinux;
    final network = linux && (interface == 'wlan0' || interface == 'eth0');
    const net = '/sys/class/net/$interface/statistics';
    return RuntimeCounters(
      cpuUs: cpu,
      rssBytes: rss != null && rss > 0 ? rss : null,
      rxBytes: network ? _read('$net/rx_bytes') : null,
      txBytes: network ? _read('$net/tx_bytes') : null,
      writeBytes: linux ? _writes() : null,
      zone0MilliC: linux
          ? _read('/sys/class/thermal/thermal_zone0/temp')
          : null,
    );
  }

  Map<String, Object?> changesTo(RuntimeCounters end, Duration elapsed) {
    int? delta(int? start, int? finish) =>
        start == null || start < 0 || finish == null || finish < start
        ? null
        : finish - start;

    final cpu = delta(cpuUs, end.cpuUs);
    return {
      'cpu_us': cpu,
      'cpu_pct_one_core': cpu == null || elapsed.inMicroseconds <= 0
          ? null
          : cpu * 100 / elapsed.inMicroseconds,
      'rss_bytes': [rssBytes, end.rssBytes],
      'interface':
          (Platform.isAndroid || Platform.isLinux) &&
              (interface == 'wlan0' || interface == 'eth0')
          ? interface
          : null,
      'rx_bytes': delta(rxBytes, end.rxBytes),
      'tx_bytes': delta(txBytes, end.txBytes),
      'process_write_bytes': delta(writeBytes, end.writeBytes),
      'zone0_mC': [zone0MilliC, end.zone0MilliC],
    };
  }
}

/// Counts notifications, including changes to files removed between samples.
/// The OS can coalesce writes. Never retain the event or the path.
class TempWriteProbe {
  StreamSubscription<FileSystemEvent>? _subscription;
  int? _changes;

  TempWriteProbe(Directory? directory) {
    if (directory == null || !FileSystemEntity.isWatchSupported) return;
    try {
      _changes = 0;
      _subscription = directory
          .watch(events: FileSystemEvent.modify)
          .listen(
            (event) {
              if (event is FileSystemModifyEvent &&
                  event.contentChanged &&
                  !event.isDirectory &&
                  _changes != null) {
                _changes = _changes! + 1;
              }
            },
            onError: (Object _) => _changes = null,
            onDone: () => _changes = null,
            cancelOnError: true,
          );
    } on FileSystemException {
      _changes = null;
    } on UnsupportedError {
      _changes = null;
    }
  }

  int? get changes => _changes;

  Future<void> stop() async {
    await _subscription?.cancel();
  }
}

/// Direct regular files only. Read metadata, never file contents. Net growth
/// cannot detect writes deleted between snapshots or in-place overwrites.
typedef TempFootprint = ({int bytes, int monitors, int monitorBytes});

Future<TempFootprint?> measureTemp(Directory directory) async {
  var entries = 0;
  var bytes = 0;
  var monitors = 0;
  var monitorBytes = 0;
  try {
    final entriesStream = directory
        .list(followLinks: false)
        .timeout(const Duration(seconds: 1));
    await for (final entry in entriesStream) {
      if (++entries > 128) return null;
      if (entry is! File) continue;
      final length = entry.lengthSync();
      bytes += length;
      if (entry.uri.pathSegments.last.startsWith('ww_monitor_')) {
        monitors++;
        monitorBytes += length;
      }
    }
    return (bytes: bytes, monitors: monitors, monitorBytes: monitorBytes);
  } on TimeoutException {
    return null;
  } on FileSystemException {
    return null;
  }
}
