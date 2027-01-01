import 'dart:math' as math;
import 'dart:typed_data';

/// Signed little-endian PCM16, 16 kHz, one channel.
const voiceSampleRate = 16000;
const voiceBytesPerSecond = voiceSampleRate * 2;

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

  /// Silence endpointing only, after the keyword has already been recognized.
  /// Evaluate complete 20 ms frames, including one split across two chunks.
  bool hasActivitySince(int previousLength) {
    const frameBytes = voiceBytesPerSecond ~/ 50;
    const threshold = 0.001 * 32768 * 32768 * (frameBytes ~/ 2); // -30 dBFS
    final samples = ByteData.sublistView(_bytes, _header);
    for (
      var start = previousLength - previousLength % frameBytes;
      start + frameBytes <= length;
      start += frameBytes
    ) {
      var energy = 0;
      for (var i = start; i < start + frameBytes; i += 2) {
        final sample = samples.getInt16(i, Endian.little);
        energy += sample * sample;
      }
      if (energy > threshold) return true;
    }
    return false;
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
