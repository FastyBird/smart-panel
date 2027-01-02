# Buddy local wake phrase (DRO-7)

[Issue #2084](https://github.com/FastyBird/smart-panel/issues/2084) follows the
[bounded PCM service](../tasks/technical/TECH-BUDDY-IN-MEMORY-LISTENING.md) at
`ec1aa6eb7c64d0c6611c311b8ad451120c4007da`. **No display target is qualified yet.**
The normal panel build includes neither the native library nor its embedded model.
[Settings](../apps/panel/lib/features/settings/presentation/pages/voice_activation_settings.dart)
shows that hands-free activation is unavailable and directs the resident to Buddy's microphone.
Push-to-talk still uses the shared recorder independently of wake support.

## Engine and distribution decision

Use **microWakeWord, Okay Nabu v2** (English, Kevin Ahrendt) for offline qualification.
A small, stateful keyword graph fits the existing mono PCM stream. It requires no speech transcript,
access key, network service, second microphone or model download at runtime.

| Candidate | Terms and platform evidence | Resource expectations and decision |
| --- | --- | --- |
| [microWakeWord](https://github.com/kahrendt/microWakeWord) | [Framework](https://github.com/kahrendt/microWakeWord/blob/main/LICENSE) and [ESPHome weights](https://github.com/esphome/micro-wake-word-models/blob/40ff33f57f8fc6ad71a75ef085abbf742495b225/README.md#license) are Apache 2.0. We use a portable [TFLM C++ build](https://github.com/tensorflow/tflite-micro/blob/0afb6241d6e1e08e2f09efc4db2ba9eda538794c/cmake/README.md) behind Dart FFI. | The [v2 manifest](https://github.com/esphome/micro-wake-word-models/blob/40ff33f57f8fc6ad71a75ef085abbf742495b225/models/v2/okay_nabu.json) specifies a 26,080-byte ESPHome tensor arena. The panel allocates 64 KiB for tensors and streaming variables together. Frontend and process costs are additional. |
| [openWakeWord](https://github.com/dscripka/openWakeWord#license) | Apache 2.0 code, CC BY-NC-SA 4.0 bundled models. The [Linux path](https://github.com/dscripka/openWakeWord#installation) uses Python with ONNX or TFLite. No verified Android ARM integration here. | The project [reports](https://github.com/dscripka/openWakeWord#project-goals) 15–20 models in real time per Pi 3 core. The non-commercial model restriction rules these weights out for general distribution. |
| [Vosk](https://github.com/alphacep/vosk-api/blob/master/COPYING) | Apache 2.0 API and [small English US 0.15 model](https://alphacephei.com/vosk/models). Its [build instructions](https://alphacephei.com/vosk/install) include Android ARMv7 and ARM64, Raspbian and ARM64 Linux. | The model is listed at 40 MB. The authors estimate about 300 MB runtime memory for small models. Continuous full recognition is expensive for this single keyword. |

Only [one model](../apps/panel/native/wake_word/okay_nabu.tflite) is present in the source tree.
It is byte-for-byte [upstream](https://github.com/esphome/micro-wake-word-models/blob/40ff33f57f8fc6ad71a75ef085abbf742495b225/models/v2/okay_nabu.tflite),
60,264 bytes, SHA-256 `0689abe1912a95a3318a0d8cb2e67bad0cbcfe3e24dd6e050c75debddfb6f891`.
The [Open Home Foundation notice](../apps/panel/native/wake_word/NOTICE) expressly covers the binary.
Keep it and the [Apache license](../apps/panel/native/wake_word/LICENSE) with any copy.
The phrase identifies the model and implies no endorsement.

The [standalone CMake build](../apps/panel/native/wake_word/CMakeLists.txt) verifies the model digest
and pins the following source archives by SHA-256. It copies the notices next to the library.

- [TensorFlow Lite Micro](https://github.com/tensorflow/tflite-micro/blob/0afb6241d6e1e08e2f09efc4db2ba9eda538794c/LICENSE)
  and [FlatBuffers 25.9.23](https://github.com/google/flatbuffers/blob/v25.9.23/LICENSE) use Apache 2.0.
- The [pymicro-features 2.0.2 source](https://pypi.org/project/pymicro-features/2.0.2/#files)
  supplies the [Apache 2.0](https://github.com/rhasspy/pymicro-features/blob/master/LICENSE)
  TensorFlow microfrontend. We compile only C++ from that package. Its
  [KissFFT](https://github.com/rhasspy/pymicro-features/blob/master/kissfft/kiss_fft.cc) and
  [real transform](https://github.com/rhasspy/pymicro-features/blob/master/kissfft/tools/kiss_fftr.cc)
  require the [BSD 3-Clause notices](../apps/panel/native/wake_word/KISSFFT-LICENSE).
- No compiled libraries are checked in. Before packaging, also include the runtime/toolchain notices
  applicable to that build, including the [NDK C++ runtime](https://developer.android.com/ndk/guides/cpp-support)
  for static Android builds (Apache 2.0 with LLVM exceptions).
- [eSpeak NG](https://github.com/espeak-ng/espeak-ng) is a local formant synthesizer used only by the
  [fixture generator](../apps/panel/tool/benchmarks/wake_word_samples.py). Its
  [GPLv3 section 2](https://github.com/espeak-ng/espeak-ng/blob/master/COPYING#L139-L145)
  distinguishes running the tool from distributing a covered work. The test uses original short text,
  built-in synthetic voices and seeded noise. No synthesizer, voice data or generated PCM is redistributed.

## Consent, detection and capture

The [native allowlist](../apps/panel/lib/modules/buddy/services/wake_word_native.dart) is empty.
There is no production flag to bypass it. A future qualified build must ship the library, validate the
exact model and device combination and expose only its actual phrase. The test constructor takes an
explicit loader, bypassing packaging only inside the harness.

The [service](../apps/panel/lib/modules/buddy/services/voice_activation_service.dart) requires an explicit
enabled switch **and** the supported model ID. A bare enabled flag, a stale label or the former sound
threshold cannot start it. The detector loads before the permission prompt. A missing library, wrong
symbols, a rejected graph or failed inference disarms the service. Permission and local mute still gate
the recorder and pending handoff. A failed automatic session cannot fall back to another trigger.

1. Assemble 160 little-endian PCM16 samples per step (10 ms at 16 kHz, 320 bytes in Dart and
   another 320 in the native input). Split samples carry into the next callback. The
   [native frontend](../apps/panel/native/wake_word/wake_word.cc) uses a 30 ms window, PCAN and
   40 channels, following the [feature configuration](https://github.com/rhasspy/pymicro-features/blob/master/src/micro_features.cpp)
   and [ESPHome int8 scaling](https://github.com/esphome/esphome/blob/dev/esphome/components/micro_wake_word/micro_wake_word.cpp).
   Each invocation consumes three feature rows. The mean of the last five scores must exceed 0.97.
2. On the first positive frame, release the detector and its history, wake the screen and switch to
   command capture without restarting the microphone. Preserve every byte after the frame, including
   the tail of the same callback. Never prepend a room buffer. Wait for **Recording** before speaking.
3. Only the command uses the 20 ms RMS check for activity and silence. The existing minimum of 300 ms,
   1.5 s silence timeout, 10 s elapsed cap and 320,000 PCM-byte cap apply. The existing Buddy callback
   receives at most one WAV with a 44-byte header. The service clears it on return or cancellation.
   A two-second cooldown follows processing. Each restart creates fresh model state. There is no
   ambient file or ambient upload.

## Build and repeat locally

Use the panel's matching ignored clients and dependencies with Flutter 3.41.5 / Dart 3.11.3.
From `apps/panel` on macOS ARM64, with a C++17 compiler and Python 3.12 installed, run the commands below.
Only setup fetches packages and pinned C++ sources. The tests use a fake recorder and in-memory
capture callback. They require no microphone, credentials or live backend.

```sh
set -e
work=$(mktemp -d)
python3.12 -m venv "$work/env"
export PATH="$work/env/bin:$PATH"
python -m pip install cmake==4.5.2 ninja==1.13.2 espeakng-loader==0.2.4
cmake -S native/wake_word -B "$work/build" -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build "$work/build" -j 1
python tool/benchmarks/wake_word_samples.py "$work/samples"
flutter test --no-pub -j 1 -r expanded test/modules/buddy \
  test/features/settings/audio_settings_test.dart test/features/settings/settings_pages_test.dart
flutter test --no-pub -j 1 -r expanded --plain-name microWakeWord \
  --dart-define="FB_WAKE_TEST_LIBRARY=$work/build/libbuddy_wake_word.dylib" \
  --dart-define="FB_WAKE_TEST_SAMPLES=$work/samples" \
  test/modules/buddy/voice_activation_service_test.dart
```

The two defines exist only in the [test file](../apps/panel/test/modules/buddy/voice_activation_service_test.dart).
The ordinary suite uses an exact byte marker for lifecycle tests. The explicit suite runs the actual
library and model. Keep the temporary directory private and discard the generated inputs after testing.

## Host results on 2026-12-30

Apple M1 Max (10 logical cores), macOS 27.3.1 ARM64, Flutter debug JIT test runner,
AppleClang 21 release library. The normal Buddy and audio/settings suite passed 187 tests,
including permission loss, delayed cancellation, manual priority, recorder failure and all six locales.
Six additional native tests passed. A passing test that **measures** misses does not qualify recognition.

| Offline input | Result with the native detector |
| --- | --- |
| 15 isolated phrases, three synthetic voices at 120, 140, 160, 180 and 200 words/min, one second of zeros on each side | 12 detected. All three 120 words/min samples missed. No command delivered from the phrase alone. |
| 15 louder non-keyword phrases with the same voice/rate grid | 0 false activations and 0 handoffs. The generator verifies each distractor's RMS exceeds its paired phrase. |
| One synthetic newscast, 24 spoken lines with seeded noise, 54.22 s, then ten 100 ms bursts separated by silence | 0 false activations and 0 handoffs. This approximates spoken TV only. |
| 36,000 silent 100 ms chunks in accelerated time | 0 activations, 0 file starts, 0 handoffs and 1 stream in 1 audio hour. Digital zeros cannot establish the quiet-room goal of fewer than 1 false activation/hour. |
| US English at 160 words/min, command placed at the measured detection boundary | Positive at byte 64,000. Split the final wake sample and first command sample across callbacks. The WAV began with the complete command byte-for-byte. A second phrase during capture produced no extra wake. One handoff, no restart before 2 s, fresh detection after cooldown. |
| Continuous command data and revoked permission, separate runs | One WAV capped at 320,044 bytes on overfeed. Zero handoffs after permission loss. |

**Open issue with uninterrupted speech.** The native test varies the trailing silence after each
of the same 15 phrases and appends the same spoken command. It finds the positive frame with a
fresh detector, then repeats the input through the service. Each detected phrase must deliver
exactly one WAV containing every byte after that frame and no earlier audio. A miss must send
nothing. The callback stays offline.

| Added silence | Missed | Detected after command onset | Complete command in WAV |
| --- | ---: | ---: | ---: |
| 0 ms | 9 | 6 | 0 |
| 100 ms | 3 | 12 | 0 |
| 200 ms | 3 | 3 | 9 |
| 300 ms | 3 | 0 | 12 |

With no added gap the six detections occurred 4,900–6,126 bytes (153–191 ms) into the command
file. These measurements use file boundaries. They do not establish phoneme timing or a reliable
pause length for real speakers. Retaining audio from before the positive frame could expose
ambient speech. Keep that boundary and require a verified solution for immediate commands before
enabling a target.

**Paced idle.** After a three-second warm-up, send digital silence in 100 ms chunks for three consecutive
10 s windows. The [DRO-1 counters](display-runtime-baseline.md) cover the whole Flutter test process,
including the fake recorder, native detector, permission checks and harness. CPU is 100 × process
CPU time across all threads divided by elapsed time, with 100% equal to one logical core.

| Window | Elapsed µs | CPU µs | CPU % | RSS start → end in bytes |
| --- | ---: | ---: | ---: | ---: |
| 1 | 10,000,755 | 53,065 | 0.531 | 201,621,504 → 132,530,176 |
| 2 | 10,001,925 | 45,907 | 0.459 | 144,506,880 → 139,640,832 |
| 3 | 10,001,077 | 44,485 | 0.445 | 143,474,688 → 140,345,344 |

The host stayed under the earlier 5% CPU target in these windows. RSS includes JIT and GC.
No detector-only RSS, device CPU, installed package size, physical storage, thermal or endurance result
can be inferred. No real microphone, personal recording, broadcast, cloud audio service or upload was used.

## Target build evidence and remaining gates

The [Dart ABI names](https://api.dart.dev/dart-ffi/Abi-class.html) refer to the running process.
Use [Android's ABI definitions](https://developer.android.com/ndk/guides/abis) and the
[panel's API floor](../apps/panel/android/app/build.gradle) for Android. The
[flutter-pi bundle](../.github/workflows/release.yml) targets Linux AArch64 via
[flutterpi_tool](https://pub.dev/packages/flutterpi_tool/versions/0.11.0).
All sizes include the embedded model exactly once and exclude notices and package overhead.

| Output | Library bytes | Evidence |
| --- | ---: | --- |
| macOS ARM64 | 394,072 | Unstripped Mach-O dylib. Actual inference through Flutter FFI with synthetic input only. |
| Android `arm64-v8a` | 470,264 | Stripped ELF64, NDK 28.2.13676358, API 24. Build only. |
| Android `armeabi-v7a` | 320,244 | Stripped ELF32 EABI5, same NDK and API. Build only. |
| Linux AArch64 | 415,136 | Stripped ELF64, Zig 0.14.1 targeting `aarch64-linux-gnu.2.31`. Build only. |

Use the same CMake invocation with a separate build directory per target. To reproduce the cross-builds
on this host, set `ndk` to the NDK root and reuse the temporary environment above.

```sh
llvm="$ndk/toolchains/llvm/prebuilt/darwin-x86_64/bin"
for abi in arm64-v8a armeabi-v7a; do
  cmake -S native/wake_word -B "$work/$abi" -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_TOOLCHAIN_FILE="$ndk/build/cmake/android.toolchain.cmake" \
    -DANDROID_ABI="$abi" -DANDROID_PLATFORM=android-24 -DANDROID_STL=c++_static
  cmake --build "$work/$abi" -j 1
done
python -m pip install ziglang==0.14.1
printf '%s\n' '#!/bin/sh' 'exec python -m ziglang c++ -target aarch64-linux-gnu.2.31 "$@"' > "$work/pi-c++"
chmod +x "$work/pi-c++"
cmake -S native/wake_word -B "$work/pi" -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_SYSTEM_NAME=Linux -DCMAKE_SYSTEM_PROCESSOR=aarch64 \
  -DCMAKE_CXX_COMPILER="$work/pi-c++" -DCMAKE_TRY_COMPILE_TARGET_TYPE=STATIC_LIBRARY \
  -DCMAKE_AR="$llvm/llvm-ar" -DCMAKE_RANLIB="$llvm/llvm-ranlib"
cmake --build "$work/pi" -j 1
for abi in arm64-v8a armeabi-v7a pi; do
  "$llvm/llvm-strip" --strip-unneeded -o "$work/$abi.so" "$work/$abi/libbuddy_wake_word.so"
  wc -c "$work/$abi.so"
  "$llvm/llvm-readelf" -h -d -Ws "$work/$abi.so"
done
```

All three ELF files exported the four `fb_okay_nabu_v2_*` symbols with no unresolved interpreter or
frontend references. The initial Linux archive used a Mach-O archiver and left unresolved symbols.
The corrected build uses LLVM archive tools and enforces `-z defs` for ELF. Android links libc,
libm and libdl. Linux also links libpthread and references glibc versions 2.17 and 2.27.
Each target still needs actual loading, PCM support, frame responsiveness under synchronous inference,
the [voiceIdle run](display-runtime-baseline.md), licensed room and TV trials and installed-size checks.
The [DRO-6 recorder constraints](../tasks/technical/TECH-BUDDY-IN-MEMORY-LISTENING.md) still apply,
especially availability of parecord and a reachable sound server on the Pi.

## DRO-8 handoff

The [playback task](../tasks/technical/TECH-BUDDY-PLAYBACK-ISOLATION.md) can reuse
`VoiceActivationService.withLoader` in tests, the fake recorder and the paired synthetic phrase and
command. Suspend automatic listening **before** playback starts. Reuse the reset path that drops the
detector, command, upload token and retry timer. Guard every restart, including manual release and
cooldown, until playback and its recovery interval have ended. Preserve explicit opt-in only while
permission and mute still allow it. Verify TTS speaking the actual keyword, doorbells and overlapping
playback with no self-trigger, and a fresh user phrase afterwards. No echo cancellation has been qualified.
