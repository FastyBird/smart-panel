import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:flutter_test/flutter_test.dart';

import '../display_fixtures.dart';

void main() {
  group('the doorbell overlay', () {
    test('is read from the backend', () {
      for (final value in [true, false]) {
        final display = DisplayModel.fromJson(
          displayJson({'doorbell_overlay': value}),
        );
        expect(display.doorbellOverlay, value);
      }
    });

    test('is on when an older backend does not send it', () {
      expect(DisplayModel.fromJson(displayJson()).doorbellOverlay, isTrue);
      expect(
        DisplayModel.fromJson(
          displayJson({'doorbell_overlay': null}),
        ).doorbellOverlay,
        isTrue,
      );
    });

    test('counts when two displays are compared', () {
      final on = DisplayModel.fromJson(displayJson());
      final off = on.copyWith(doorbellOverlay: false);

      expect(off.doorbellOverlay, isFalse);
      expect(off, isNot(on));
      expect(off.hashCode, isNot(on.hashCode));
      expect(off.copyWith().doorbellOverlay, isFalse);
    });
  });
}
