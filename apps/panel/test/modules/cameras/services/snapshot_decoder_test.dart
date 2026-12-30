import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_decoder.dart';
import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('fits the actual source aspect, including portrait doorbells', () {
    for (final (width, height, fit, expected) in [
      (1200, 1600, BoxFit.contain, (540, 720)),
      (1200, 1600, BoxFit.cover, (1200, 1600)),
      (3840, 2160, BoxFit.contain, (1280, 720)),
      (3840, 2160, BoxFit.cover, (1440, 810)),
      (640, 360, BoxFit.cover, (640, 360)),
    ]) {
      final result = SnapshotDecoder.targetSize(
        width,
        height,
        const Size(1440, 720),
        fit,
      );
      expect((result.width, result.height), expected);
    }
  });

  test('caps area and either dimension without upscaling small inputs', () {
    for (final (width, height) in [
      (3840, 2160),
      (1, 20000),
      (10000, 10),
      (8192, 8192),
    ]) {
      final result = SnapshotDecoder.targetSize(
        width,
        height,
        const Size(8000, 6000),
        BoxFit.cover,
      );
      expect(
        result.width! * result.height!,
        lessThanOrEqualTo(SnapshotDecoder.maxPixels),
      );
      expect(result.width, inInclusiveRange(1, SnapshotDecoder.maxSide));
      expect(result.height, inInclusiveRange(1, SnapshotDecoder.maxSide));
      expect(result.width, lessThanOrEqualTo(width));
      expect(result.height, lessThanOrEqualTo(height));
    }
  });
}
