import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/modules/displays/services/inactivity_overlay_provider.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late OverlayManager overlays;
  late InactivityOverlayProvider provider;

  setUp(() {
    overlays = OverlayManager()
      ..register(
        AppOverlayEntry(
          id: 'full',
          displayType: OverlayDisplayType.fullScreen,
          priority: 90,
        ),
      )
      ..register(
        AppOverlayEntry(
          id: 'banner',
          displayType: OverlayDisplayType.banner,
          priority: 90,
        ),
      );
    provider = InactivityOverlayProvider(overlayManager: overlays);
  });

  bool locked() => overlays.isActive(InactivityOverlayIds.inactivity);

  void withTime(void Function(FakeAsync async) body) => fakeAsync((async) {
    provider
      ..init()
      ..updateConfig(screenLockDuration: 30, hasScreenSaver: true);
    body(async);
    provider.dispose();
    expect(async.pendingTimers, isEmpty);
  });

  test('locks after the time without use', () {
    withTime((async) {
      async.elapse(const Duration(seconds: 29));
      expect(locked(), isFalse);
      async.elapse(const Duration(seconds: 1));
      expect(locked(), isTrue);
    });
  });

  test('never sleeps while it has to stay awake', () {
    var awake = true;
    provider = InactivityOverlayProvider(
      overlayManager: overlays,
      keepAwake: () => awake,
    );

    withTime((async) {
      async.elapse(const Duration(minutes: 5));
      expect(locked(), isFalse);

      // No longer a signage board: it sleeps again.
      awake = false;
      async.elapse(const Duration(seconds: 30));
      expect(locked(), isTrue);
    });
  });

  test('wakes up when it has to stay awake while it sleeps', () {
    var awake = false;
    final changes = ChangeNotifier();
    provider = InactivityOverlayProvider(
      overlayManager: overlays,
      keepAwake: () => awake,
      keepAwakeChanges: changes,
    );

    withTime((async) {
      async.elapse(const Duration(seconds: 30));
      expect(locked(), isTrue);

      // Something else changed: it sleeps on.
      changes.notifyListeners();
      expect(locked(), isTrue);

      // It became a signage board.
      awake = true;
      changes.notifyListeners();
      expect(locked(), isFalse);

      async.elapse(const Duration(minutes: 5));
      expect(locked(), isFalse);
    });
  });

  test('counts from the end of what covered the screen', () {
    withTime((async) {
      overlays.show('full');
      async.elapse(const Duration(seconds: 89));
      expect(locked(), isFalse);

      overlays.hide('full');
      async.elapse(const Duration(seconds: 29));
      expect(locked(), isFalse);
      async.elapse(const Duration(seconds: 1));
      expect(locked(), isTrue);
    });
  });

  test('a banner does not keep the panel in use', () {
    withTime((async) {
      overlays.show('banner');
      async.elapse(const Duration(seconds: 20));
      overlays.hide('banner');
      async.elapse(const Duration(seconds: 10));
      expect(locked(), isTrue);
    });
  });
}
