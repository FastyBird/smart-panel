import 'dart:ffi';

// POSIX clock() counts user + system CPU for all threads in millionths
// of a second on bionic, glibc and Darwin. A 32-bit wrap invalidates a run.
final _clock = DynamicLibrary.process()
    .lookupFunction<Long Function(), int Function()>('clock');

int? readProcessClock() {
  try {
    return _clock();
  } on ArgumentError {
    // The embedder does not expose clock().
    return null;
  }
}
