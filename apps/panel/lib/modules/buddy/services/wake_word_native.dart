import 'dart:ffi';
import 'dart:typed_data';

import 'package:fastybird_smart_panel/modules/buddy/services/wake_word.dart';

/// Only list packaged and device-qualified Okay Nabu v2 libraries here.
/// A matching CPU or the presence of a shared library is insufficient.
WakeWordLoader? get qualifiedWakeWord {
  const libraries = <Abi, String>{};
  final path = libraries[Abi.current()];
  return path == null ? null : () => MicroWakeWord.open(path);
}

/// The pinned library embeds a single graph with a versioned C ABI.
/// It owns the frontend window and streaming tensors until disposal.
final class MicroWakeWord extends WakeWordDetector {
  MicroWakeWord._(
    this._library,
    this._handle,
    this._pcm,
    this._step,
    this._destroy,
  );

  factory MicroWakeWord.open(String path) {
    final library = DynamicLibrary.open(path);
    try {
      return MicroWakeWord._create(library);
    } catch (_) {
      library.close();
      rethrow;
    }
  }

  factory MicroWakeWord._create(DynamicLibrary library) {
    final create = library
        .lookupFunction<Pointer<Void> Function(), Pointer<Void> Function()>(
          'fb_okay_nabu_v2_create',
        );
    final pcm = library
        .lookupFunction<
          Pointer<Uint8> Function(Pointer<Void>),
          Pointer<Uint8> Function(Pointer<Void>)
        >('fb_okay_nabu_v2_pcm');
    final step = library
        .lookupFunction<
          Int32 Function(Pointer<Void>),
          int Function(Pointer<Void>)
        >('fb_okay_nabu_v2_step');
    final destroy = library
        .lookupFunction<
          Void Function(Pointer<Void>),
          void Function(Pointer<Void>)
        >('fb_okay_nabu_v2_destroy');
    final handle = create();
    if (handle == nullptr) throw StateError('Cannot initialize Okay Nabu v2');
    try {
      final buffer = pcm(handle);
      if (buffer == nullptr) throw StateError('Missing PCM input');
      return MicroWakeWord._(
        library,
        handle,
        buffer.asTypedList(WakeWordDetector.frameBytes),
        step,
        destroy,
      );
    } catch (_) {
      destroy(handle);
      rethrow;
    }
  }

  final DynamicLibrary _library;
  Pointer<Void> _handle;
  final Uint8List _pcm;
  final int Function(Pointer<Void>) _step;
  final void Function(Pointer<Void>) _destroy;

  @override
  bool detect(Uint8List frame) {
    if (_handle == nullptr) throw StateError('Detector closed');
    if (frame.length != WakeWordDetector.frameBytes) {
      throw ArgumentError('Expected exactly 10 ms of PCM16');
    }
    _pcm.setAll(0, frame);
    return switch (_step(_handle)) {
      0 => false,
      1 => true,
      _ => throw StateError('Keyword inference failed'),
    };
  }

  @override
  void dispose() {
    super.dispose();
    if (_handle == nullptr) return;
    _destroy(_handle);
    _handle = nullptr;
    _library.close();
  }
}
