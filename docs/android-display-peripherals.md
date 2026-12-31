# Android display peripherals

[AWP-3](../tasks/features/FEATURE-ANDROID-DISPLAY-PERIPHERALS.md) uses public Android APIs on API 24 and
later. The [inventory app](android-wall-panel-inventory.md) keeps its separate application ID and one-shot
probe. Only the normal panel registers the live sensor and control channels. Neither path requests a new
permission. There is no model allowlist or stock firmware qualification here.

## Discovery and live evidence

[DisplaysModuleService](../apps/panel/lib/modules/displays/module.dart) selects the
[Android provider](../apps/panel/lib/modules/displays/services/android_hardware_provider.dart) for both
[commands](display-hardware-execution.md) and [observations](display-telemetry.md). The activity owns
[one sensor session](../apps/panel/android/app/src/main/kotlin/com/fastybird/panel/untitled/DisplaySensors.kt)
on `com.fastybird.smartpanel/display_sensors`.

1. The foreground `probe` tries the default light and proximity sensors independently. Each has up to two
   seconds to produce a reliable in-range event. Missing hardware returns `unsupported`, denied access
   returns `permission_denied` and failed registration or no usable sample returns `unavailable`. Unknown
   channel replies grant nothing. Only evidence crosses the bridge during discovery.
2. After an accepted capability revision with a clock reference, `observe` registers fresh listeners for
   supported sources. The native session checks each event against the elapsed-realtime registration
   boundary and converts its age to a wall-clock capture time before buffering. Both sides check session
   identity. Probe values, stale callbacks and cached snapshots cannot seed the new baseline.
3. Pause, engine detach, socket loss or a new revision releases listeners, deadlines and queued readings.
   Pause withdraws grants. A failed subscription withdraws affected sources without an automatic retry
   loop. Resume, reconnect and explicit refresh repeat discovery and permission checks. Quiet sensors
   can expire under DHI-4. No timer turns a previous reading into a new one.

| Source | Published evidence |
| --- | --- |
| Light | Finite 0–100000 lx within the sensor range. Send the first reading immediately and keep the latest change per 500 ms. |
| Proximity | A value in the reported range is near below the smaller of 5 cm and the sensor maximum. The maximum is far, including on 0/1 sensors. Publish a boolean only. Keep up to 16 ordered changes, replacing the tail with the latest state under overload. Drain at most once per 50 ms. |
| Battery | API 26+ with explicit battery presence and valid `BatteryManager` capacity and status queries. Read both on subscription and every ten seconds. Charging takes precedence. Discharging or non-charging at 15% or less maps to `low`. Other known states map to `ok`. Reject an incomplete pair. |

An unchanged sensor value is eligible again after ten seconds only on another measurement. Proximity
does not establish occupancy. The sticky battery intent establishes presence only. Its cached temperature
lacks a fresh capture time, and thermal severity has no temperature unit. Neither produces a diagnostic
temperature. The adapter omits uncalibrated Wi-Fi quality, system keys and indicators. It reads no
network identifiers, device names, input audio or private firmware data.

## Controls and local safety

- Brightness affects this window only. Zero selects the existing minimum visible level. Logical sleep
  and wake stay with the inactivity overlay and screen power service. Touch can restore brightness
  offline. There is no grant for physical power or system brightness.
- An adjustable music stream permits speaker mute and volume. A negotiated zero can mute the stream.
  When Android reports mute, volume commands require an explicit enable first. This includes a
  zero set by the panel because a later external mute can leave the same index and flag.
  Native calls check the resulting window
  attribute, mute flag or volume index. Success creates no telemetry.
- A record permission check can explain a denial. Even with permission, Android's global mute setter
  cannot establish consent or prove a safe remote enable, and it supplies no gain control. The provider
  grants neither microphone operation. Legacy server snapshots can request mute but cannot clear it.
  The app starts with capture blocked. That local default alone leaves Android's global microphone
  state unchanged. A user switching the microphone off locally also requests a hardware mute offline.

## Verification without a device

From `apps/panel` after normal panel code generation, run the following with Flutter 3.41.5 and a Kotlin
compiler. The Kotlin tests have no Android or test-library dependencies.

```sh
flutter test --no-pub -j 1 test/modules/displays/services test/features/wall_panel_probe
kotlinc android/app/src/main/kotlin/com/fastybird/panel/untitled/DisplayReadings.kt \
  test/android/DisplayReadingsTest.kt -include-runtime -d .dart_tool/readings.jar
java -jar .dart_tool/readings.jar
kotlinc android/app/src/main/kotlin/com/fastybird/panel/untitled/SpeakerVolume.kt \
  test/android/SpeakerVolumeTest.kt -include-runtime -d .dart_tool/volume.jar
java -jar .dart_tool/volume.jar
```

[AWP-6](../tasks/technical/TECH-ANDROID-SONOFF-GEN1-ACCEPTANCE.md) still requires a real measurement and a
targeted control on authorized stock hardware. Record actual firmware, reliable ranges, fresh baselines,
mute behavior, and offline touch recovery independently on each unit.
