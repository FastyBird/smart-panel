# Stock wall panel inventory

Use this form for [AWP-2](../tasks/technical/TECH-ANDROID-WALL-PANEL-PROBE.md) before planning an Android pilot.
A unit qualifies for further testing only on its recorded stock firmware. A fixture, a similar product and an
older installation are insufficient evidence.

## Candidate register

Every row is **unverified**. Keep separate records for the two Gen1 units. Copy the blank form below once per unit
and repeat after a firmware change.

| Anonymous label | Candidate | Decision | Evidence still needed |
| --- | --- | --- | --- |
| A | Sonoff NSPanel Pro Gen1 | unknown | Confirm variant, format, firmware, OS, API, ABI, permitted install path and all readings. Baseline both units before a pilot on A. |
| B | Sonoff NSPanel Pro Gen1 | unknown | Confirm the same facts independently. Preserve B as the reference until recovery on A has been verified. |
| P | Portworld | unknown | Identify exact model and current build, then recheck the complete form. A previous Android trial has no verified measurements here. |
| M | MOES / Tuya | unknown | Establish exact product, OS and permitted installation route first. Leave Android fields unknown until confirmed. |

## Before running a diagnostic

1. Read the product label, stock About page and applicable vendor or administrator policy locally. Confirm OS,
   SKU, hardware revision, screen variant and public firmware version. Keep the vendor launcher and existing data.
2. Stop for another OS, an unknown OS, a blocked or uncertain install path or a risk to the existing installation.
   Record the reason below. Never enable debugging, sideloading or a vendor service to work around restrictions.
3. For an authorized Android test, check API 24 or later and the ABI against the actual candidate package.
   The diagnostic uses its own application ID, `com.fastybird.smartpanel.inventory`. It can coexist with
   `com.fastybird.smartpanel`. It has its own data and permissions, so the microphone permission shown in
   the report applies to the diagnostic only. Do not replace a provisioned app, clear data, change the
   reference build or change startup settings. If no approved route is available, leave readings unverified.

## Run the diagnostic

Build the [separate entry point](../apps/panel/lib/main_wall_panel_probe.dart) from the repository root with the
project Flutter SDK and the normal Android toolchain. The debug example builds a local artifact only.

```sh
cd apps/panel
flutter pub get --enforce-lockfile
dart tools/build_display_grid_spec.dart
flutter build apk --debug --no-pub --target lib/main_wall_panel_probe.dart
```

Before installation, use Android SDK `apkanalyzer manifest application-id build/app/outputs/flutter-apk/app-debug.apk`
and check that the package is `com.fastybird.smartpanel.inventory`. Stop if it differs or if the installer offers
to replace Smart Panel. The diagnostic and main debug builds share an output filename.

Open **FastyBird Panel Probe** from the ordinary launcher. Tap **Show details** under **Device Details**
to take one reading, then scroll through the report. **Check again** takes a new reading. Use Android Back
to exit. The normal display entry point never starts this probe. The diagnostic skips pairing, backend discovery,
persistent device identity, audio recording and control actions. The shared audio plugin declares the microphone
permission in the APK manifest. The probe only checks its grant state and never asks for runtime permissions.
The report stays in memory on screen. There is no file, clipboard, log or network export.

Record only the fields below. Transcribe public product/version codes after checking them for unit-specific text.
Replace ambiguous values with `unknown`. Exclude serials, QR codes, device IDs, build fingerprints, network names,
MAC and IP addresses, tokens, names, locations, account data, raw logs, screenshots and exception text.
Use a short reason such as “vendor policy” or “variant unconfirmed” for a gap.

## Reusable unit form

| Field | Entry |
| --- | --- |
| Anonymous label and test date | unknown |
| Product family, exact SKU, screen format, hardware revision | unknown |
| Stock firmware version and evidence source (label, About or vendor documentation) | unknown |
| OS family and release, Android API when applicable | unknown |
| Permitted install routes and restrictions (vendor store, managed distribution, local APK, authorized ADB) | unknown |
| Diagnostic build/version, ABI list in preference order and candidate ABI match | unknown |
| RAM class, total RAM and free data space in MiB | unknown |
| Physical mode width × height, usable width × height in px, orientation and density in dpi | unknown |
| Input (touch, multi-touch, keyboard, buttons, observed edge response) | unknown |
| Discoverable sensor types, advertised light and proximity | unknown |
| Light reading in lux and proximity reading in cm, each with its own state | unknown |
| Audio output, media volume index, microphone advertisement and record permission | unknown |
| Window brightness, keep-screen-on flag, interactive state and wake API | unknown |
| Ordinary launcher, Android Home role, vendor startup selector and safe return route | unknown |
| Decision and evidence still needed | unknown — unqualified |

## Reading the report

- `advertised` means a feature flag or API exists. `readable` includes a validated value. Zero and false are
  valid samples. `granted` and `denied` describe access only. The microphone check reads the current
  permission state without testing capture.
- `missing` means the specific feature or sensor was absent from the queried interface. `unsupported` means
  the API is unavailable. `noSample` means discovery succeeded but registration failed or no usable event
  arrived before timeout or pause. `unknown` covers missing, malformed or inaccessible evidence.
- `memoryClassMiB` is the app heap class. `totalRamMiB` is OS-visible RAM. `freeDataMiB` is available space on
  the app data volume. `physicalPx` is the active display mode. `usablePx` is the Flutter view minus safe
  insets at the tap. Record this before rotation and repeat in each relevant orientation. The full panel app
  may have different insets in immersive mode. `densityDpi` is Android's logical density.
- `sensorTypes` lists public Android types, with private types grouped under `other`. An empty list means no
  sensors were listed. AWP-3 can compare `light` and `proximity` with `lightLux` and `proximityCm`. Only these
  two types are sampled, for up to two seconds. A single event cannot establish calibration or near/far semantics.
- `musicVolumeIndex` reads the media stream. `windowBrightness` ranges from 0 to 1, with −1 following the system.
  `keepScreenOn` and `interactive` are current flags. `turnScreenOnApi` requires API 27. Verify actual speaker,
  brightness and wake behavior separately.
- AWP-4 can use `homeRole` for standard role availability from API 29. Older launchers, vendor startup selectors,
  current defaults, automatic recovery and user exit require separate checks. No role is requested.

The [Flutter adapter](../apps/panel/lib/features/wall_panel_probe/probe.dart) calls
`com.fastybird.smartpanel/inventory` → `capture` with no arguments. The
[model](../apps/panel/lib/features/wall_panel_probe/inventory.dart) exposes `os` and `readings[InventoryField.…]`
with `state` and `sample`. A four-second Flutter timeout leaves unavailable fields unknown. Non-Android platforms
skip the channel entirely. Keep this one-shot diagnostic separate from continuous reporting and startup logic.

## Decision per unit

| Decision | Required evidence |
| --- | --- |
| different OS | Confirmed non-Android OS. Mark Android-only fields inapplicable and stop. |
| blocked by installation policy | Confirmed Android and explicit evidence that policy forbids the required installation. |
| Android pilot | Verified stock variant and firmware, Android API and ABI match, permitted installation, adequate resources, usable display and input, and a safe return path. Record peripheral limitations. This permits evaluation only. |
| unknown | Anything unresolved, including unconfirmed OS, incompatible or unverified API/ABI, or missing permission evidence. Keep unqualified and list the gap. |

## Fixture checks

From `apps/panel` after the grid generation step above, run
`flutter test --no-pub test/features/wall_panel_probe`. The fake API 27 record, partial data, redaction cases,
non-Android paths and square widget checks provide no physical unit evidence.
