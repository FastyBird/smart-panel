import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:flutter/painting.dart';

/// One still, at the resolution needed by its view. Using the source's
/// actual aspect ratio also handles portrait doorbells and package cameras.
class SnapshotDecoder {
  SnapshotDecoder._();

  // A full HD frame of RGBA. Limit extreme aspect ratios independently.
  static const maxPixels = 1920 * 1080;
  static const maxSide = 4096;

  static ui.TargetImageSize targetSize(
    int width,
    int height,
    Size box,
    BoxFit fit,
  ) {
    final x = box.width / width;
    final y = box.height / height;
    final scale = switch (fit) {
      BoxFit.contain || BoxFit.scaleDown => math.min(x, y),
      BoxFit.fitWidth => x,
      BoxFit.fitHeight => y,
      BoxFit.none => 1.0,
      BoxFit.cover || BoxFit.fill => math.max(x, y),
    };
    final limit = math.min(
      math.sqrt(maxPixels / (width * height)),
      maxSide / math.max(width, height),
    );
    final ratio = math.min(1.0, math.min(scale, limit));
    return ui.TargetImageSize(
      width: math.max(1, (width * ratio).floor()),
      height: math.max(1, (height * ratio).floor()),
    );
  }

  /// No global cache entry for a single-use snapshot. The caller owns the
  /// image and must dispose it even if the request became stale mid-decode.
  static Future<ui.Image?> decode(
    Uint8List bytes,
    Size box,
    BoxFit fit,
    CancelToken token,
  ) async {
    final buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
    if (token.isCancelled) {
      buffer.dispose();
      return null;
    }
    final codec = await PaintingBinding.instance.instantiateImageCodecWithSize(
      buffer,
      getTargetSize: (width, height) => targetSize(width, height, box, fit),
    );
    try {
      if (token.isCancelled) return null;
      return (await codec.getNextFrame()).image;
    } finally {
      codec.dispose();
    }
  }
}
