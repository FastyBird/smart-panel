import 'dart:math' as math;
import 'dart:typed_data';

/// Signed little-endian PCM16, 16 kHz, one channel.
const voiceSampleRate = 16000;
const voiceBytesPerSecond = voiceSampleRate * 2;

/// Three consecutive loud 20 ms frames qualify a sound. This 60 ms ring
/// (1,920 bytes) never leaves the detector. In particular it is not pre-roll.
class SoundThreshold {
  static const frameBytes = voiceBytesPerSecond ~/ 50;
  final _ring = Uint8List(frameBytes * 3);
  int get capacity => _ring.lengthInBytes;
  int _cursor = 0;
  int _loudFrames = 0;
  double _energyThreshold = 0;

  SoundThreshold(double dbfs) {
    threshold = dbfs;
  }

  set threshold(double dbfs) {
    _energyThreshold =
        math.pow(10, dbfs / 10).toDouble() * 32768 * 32768 * (frameBytes ~/ 2);
    _loudFrames = 0;
  }

  /// Consume up to the end of one frame, even across split samples.
  /// The caller can switch to command capture at exactly that byte offset.
  int consume(Uint8List data, int offset) {
    final count = math.min(
      frameBytes - _cursor % frameBytes,
      data.length - offset,
    );
    _ring.setRange(_cursor, _cursor + count, data, offset);
    _cursor += count;
    if (_cursor % frameBytes == 0) {
      final samples = ByteData.sublistView(
        _ring,
        _cursor - frameBytes,
        _cursor,
      );
      var energy = 0;
      for (var i = 0; i < frameBytes; i += 2) {
        final sample = samples.getInt16(i, Endian.little);
        energy += sample * sample;
      }
      _loudFrames = energy > _energyThreshold
          ? math.min(3, _loudFrames + 1)
          : 0;
      if (_cursor == capacity) _cursor = 0;
    }
    return offset + count;
  }

  bool get triggered => _loudFrames == 3;
  bool get loud => _loudFrames > 0 && _cursor % frameBytes == 0;

  void clear() {
    _ring.fillRange(0, capacity, 0);
    _cursor = _loudFrames = 0;
  }
}

/// One intentional command. Reserve the header in the same allocation so
/// sealing the WAV never duplicates the PCM and cancellation can wipe it.
class PcmCommand {
  static const _header = 44;
  final Uint8List _bytes;
  int length = 0;

  PcmCommand(Duration limit)
    : _bytes = Uint8List(_header + limit.inSeconds * voiceBytesPerSecond);

  int get capacity => _bytes.lengthInBytes - _header;
  bool get full => _header + length == _bytes.length;

  void add(Uint8List data, int start, int end) {
    final offset = _header + length;
    final count = math.min(end - start, _bytes.length - offset);
    _bytes.setRange(offset, offset + count, data, start);
    length += count;
  }

  Uint8List wav() {
    final size = length & ~1; // Never send half a sample.
    ByteData.sublistView(_bytes)
      ..setUint32(0, 0x52494646) // RIFF
      ..setUint32(4, size + 36, Endian.little)
      ..setUint32(8, 0x57415645) // WAVE
      ..setUint32(12, 0x666d7420) // fmt
      ..setUint32(16, 16, Endian.little)
      ..setUint16(20, 1, Endian.little)
      ..setUint16(22, 1, Endian.little)
      ..setUint32(24, voiceSampleRate, Endian.little)
      ..setUint32(28, voiceBytesPerSecond, Endian.little)
      ..setUint16(32, 2, Endian.little)
      ..setUint16(34, 16, Endian.little)
      ..setUint32(36, 0x64617461) // data
      ..setUint32(40, size, Endian.little);
    return Uint8List.sublistView(_bytes, 0, _header + size);
  }

  void clear() {
    _bytes.fillRange(0, _header + length, 0);
    length = 0;
  }
}
