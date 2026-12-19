import 'dart:async';

/// Repeats a request to the cameras repository until it is answered, for as
/// long as the widget that started it is there: a camera that could not be
/// looked up must not stay unknown for the whole visit.
class CameraLookup {
  /// The wait after the first failure; it doubles with every other one.
  static const Duration firstDelay = Duration(seconds: 5);

  /// The longest wait between two requests.
  static const Duration maxDelay = Duration(minutes: 1);

  /// Counts the lookups: a failure of an earlier one is not repeated.
  int _lookups = 0;
  Timer? _next;

  /// Sends [request] now, and again while it gives false. Replaces the one
  /// before it.
  void start(Future<bool> Function() request) {
    cancel();
    unawaited(_ask(request, _lookups, firstDelay));
  }

  /// Stops asking.
  void cancel() {
    _lookups++;
    _next?.cancel();
  }

  Future<void> _ask(
    Future<bool> Function() request,
    int lookup,
    Duration delay,
  ) async {
    if (await request() || lookup != _lookups) return;
    final longer = delay * 2;
    _next = Timer(
      delay,
      () => _ask(request, lookup, longer < maxDelay ? longer : maxDelay),
    );
  }
}
