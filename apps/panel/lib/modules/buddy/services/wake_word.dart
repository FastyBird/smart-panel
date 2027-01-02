import 'dart:typed_data';

import 'package:fastybird_smart_panel/modules/buddy/services/voice_pcm.dart';

/// The phrase is model metadata. It is never translated or user editable.
enum WakeWordModel {
  okayNabuV2('Okay Nabu');

  const WakeWordModel(this.phrase);
  final String phrase;
}

typedef WakeWordLoader = WakeWordDetector Function();

/// One stream only. The detector never hands its input to command capture.
abstract class WakeWordDetector {
  static const frameBytes = voiceBytesPerSecond ~/ 100;
  final _frame = Uint8List(frameBytes);
  int _used = 0;

  /// Return the exact end of the positive frame in this chunk, or null if
  /// there was no detection. Recorder chunks can split even a single sample.
  int? consume(Uint8List bytes) {
    var offset = 0;
    while (offset < bytes.length) {
      final count = (bytes.length - offset).clamp(0, frameBytes - _used);
      _frame.setRange(_used, _used + count, bytes, offset);
      _used += count;
      offset += count;
      if (_used == frameBytes) {
        _used = 0;
        if (detect(_frame)) return offset;
      }
    }
    return null;
  }

  bool detect(Uint8List frame);

  void dispose() {
    _frame.fillRange(0, frameBytes, 0);
    _used = 0;
  }
}
