# Buddy playback isolation (DRO-8)

[Issue #2085](https://github.com/FastyBird/smart-panel/issues/2085) builds on the
[local wake phrase](buddy-local-wake-word.md). No Android, flutter-pi or desktop target has
verified acoustic echo cancellation or supports interrupting a reply by voice. All use the
same pause policy. The production wake model allowlist remains empty. Push-to-talk works
without a wake model and follows the same playback guard.

## Input and output states

[BuddyModuleService](../apps/panel/lib/modules/buddy/module.dart) gives the shared microphone
one [PlaybackIsolation](../apps/panel/lib/modules/buddy/services/playback_isolation.dart).
It observes the live socket, local speaker choice and existing overlay manager.
It stores no audio and has no periodic task. The voice indicator reflects actual capture.
Settings shows **Paused** when activation is enabled and the engine is stopped.

| State | Entry and exit |
| --- | --- |
| Idle | With activation off there is no detector or automatic recorder. Explicit push-to-talk can take the microphone when input is allowed and the panel is quiet. |
| Listening | Explicit opt-in, a supported model and microphone permission are required. Only a positive frame starts automatic recording. |
| Recording / processing | A manual recording takes exclusive ownership and cancels automatic capture. Buddy skips ordinary TTS during manual recording. A new output or interruption cancels capture, clears pending audio and cancels a pending send. A successful answer releases the matching recording and clears its bytes before publishing the reply. Playing the reply during message reconciliation leaves the successful send intact. Cancellation cannot recall bytes already delivered. |
| Response playback | The [TTS service](../apps/panel/lib/modules/buddy/services/audio_playback_service.dart) reserves output synchronously before loading. This invalidates the detector, command, upload token and retry or cooldown timer. Old recorder callbacks are ignored even during a slow native stop. Each response owns its player, listeners and idempotent release. |
| Interruption | Disconnect, an accepted doorbell overlay or a security alert stops Buddy TTS and interrupts both input paths. Both overlays keep their existing priority, visibility and dismissal rules. A ring stays active until dismissed or up to 60 seconds after the last ring. A covered ring still counts. Buddy never acknowledges an alert or stops another source. |
| Mute | A local microphone mute takes effect immediately, including while its save is pending. Mute disarms automatic input and cancels manual capture. Unmuting requires a new opt-in. Speaker mute independently stops or rejects Buddy TTS. |
| Recovery | After the last source releases, all priority overlays clear and the socket is connected, wait **2,000 ms**. Another source cancels this timer. No manual start, retry, cooldown or explicit start bypasses recovery. Reopen with fresh detector state only if still enabled, checking permission without prompting. A slow recorder release or native startup can add latency. |

Loading a reply can take up to 135 s. On a cache miss, the gateway can spend up to
[120 s synthesizing speech](../apps/backend/src/modules/buddy/buddy.constants.ts) before
delivery. The panel allows another 15 s for transfer and buffering. Once loaded, playback
has a separate deadline of the reported duration plus 15 s (135 s for unknown duration).
Completion, pause, failure, replacement, cancellation
and page disposal retire the request. Stop and disposal each get 2 s. When neither confirms
silence, the microphone stays closed and Buddy rejects replacement replies, even in a reopened
chat. A late successful stop, disposal or playback completion releases that response. A rejected
reply must be requested again. Priority announcements remain independent.

The Speak button follows effective microphone access while the chat stays open. A pending
local mute disables it immediately. Restoring access can enable the button again when playback
is quiet. It never starts recording by itself. Module disposal cancels recovery and removes observers.

Buddy TTS is the local audio player in this revision. The doorbell and security providers
show overlays and do not synthesize sounds. Their accepted lifetimes provide conservative
interruption signals. Remote media controls do not play music on the panel. Another local
player must call `beginPlayback()` before output and invoke its returned release after silence.
Priority audio must proceed without consulting `canPlayResponse`. External speakers and sounds
that never signal the panel are outside this guard.

## Repeat the offline trace

Use the Flutter version, temporary native build, generator and disposable samples from
[the DRO-7 setup](buddy-local-wake-word.md#build-and-repeat-locally). From `apps/panel` run
one command at a time.

```sh
flutter test --no-pub -j 1 -r expanded test/modules/buddy \
  test/features/settings/audio_settings_test.dart test/features/settings/settings_pages_test.dart \
  test/modules/security/services/doorbell_overlay_provider_test.dart \
  test/modules/security/security_overlay_provider_test.dart
flutter test --no-pub -j 1 -r expanded --plain-name microWakeWord \
  --dart-define="FB_WAKE_TEST_LIBRARY=$work/build/libbuddy_wake_word.dylib" \
  --dart-define="FB_WAKE_TEST_SAMPLES=$work/samples" \
  test/modules/buddy/voice_activation_service_test.dart
```

[The paired trace](../apps/panel/test/modules/buddy/voice_activation_service_test.dart)
uses a fake player, recorder, socket and in-memory handoff. The explicit run loads the real
Okay Nabu v2 detector. The synthetic Buddy reply is the exact US English 160 words/min
“Okay Nabu” sample followed by “Turn off the lights”. Replay identical PCM into the microphone
in 100 ms chunks, holding the first recorder stop open through an entire reply. Deliver three
replies 350 ms apart, a one-second decaying 880 Hz chime, then another copy of the reply
during an overlapping alert. Inject the full echo again at 1,999 ms of recovery.

On macOS ARM64 on 2026-12-30 this gave **zero wakes, preparations and handoffs**.
At 2,000 ms the same input produced one wake and one WAV. Its PCM started at byte 64,000
of the input and contained every byte from the positive frame boundary onward. No pre-roll
was used. The existing DRO-7 continuous-speech limitation remains. On this run, with zero
inserted gap, 10 of 15 phrases were missed and the other five clipped command onset.
With 300 ms of silence 12 commands were intact and three phrases were missed.

### Host cost

Apple M1 Max, macOS 27.3.1, Flutter 3.41.5 debug JIT, Dart 3.11.3, release native library.
After 2 s of warm-up, feed identical synthetic bell chunks at 100 ms intervals for three
5 s windows per state. [RuntimeCounters](../apps/panel/lib/core/services/runtime_counters.dart)
measures the entire test process across all threads. CPU equals 100 times process CPU time
divided by elapsed time, with 100% equal to one logical core.

| State | Elapsed µs | CPU µs | CPU % |
| --- | --- | --- | --- |
| Listening | 5,001,265 | 64,232 | 1.284 |
| Listening | 5,000,593 | 46,311 | 0.926 |
| Listening | 5,000,757 | 26,006 | 0.520 |
| Playback | 5,001,713 | 18,924 | 0.378 |
| Playback | 5,007,902 | 24,282 | 0.485 |
| Playback | 5,001,783 | 27,502 | 0.550 |

During playback there was no recorder subscription, no detector and zero retained command
or detector PCM bytes. After five warm-up cycles, 100 accelerated start, playback, stop
and detector restart cycles used 104,321 µs of process CPU, **1.04 ms per cycle**.
The recovery timer used simulated time in that run. These figures include the fakes, test
runner, model reloads and garbage collection. They exclude hardware capture, decoding
and speaker output. No echo cancellation filter runs in any state.

### Open hardware verification

On each candidate speaker and microphone pair, repeat the trace with an authorized local
fixture and an offline handoff counter. Check actual output termination, echo decay, priority
audibility, time to usable input after recovery and device CPU. No physical test, deployment,
microphone, speaker, network upload or target qualification was part of this host run.
