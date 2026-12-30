# Task: Android Wall Panel Support

ID: EPIC-ANDROID-WALL-PANEL-SUPPORT
Type: epic
Scope: panel, backend, ci, installer, website, docs
Size: large
Parent: (none)
Status: planned
Priority: P1
Created: 2026-12-30
GitHub: [#2050](https://github.com/FastyBird/smart-panel/issues/2050) · [Android Wall Panel Support](https://github.com/FastyBird/smart-panel/milestone/25) milestone

Deliver an updatable Android app and verify stock wall panels by exact model and firmware.

## 1. Business goal

Install the Flutter display on a stock Android wall panel, connect it to a separate Smart Panel backend and
return to the assigned room after a power outage or an app upgrade. A user should know which exact hardware
was tested and how to get back to the vendor interface.

## 2. Context

The [Android project](../../apps/panel/android/app/build.gradle) targets a minimum API of 24. Inspection of
[alpha.73](https://github.com/FastyBird/smart-panel/releases/tag/v1.1.0-alpha.73) and
[alpha.74](https://github.com/FastyBird/smart-panel/releases/tag/v1.1.0-alpha.74) found ARM32 and ARM64
libraries and different debug signing certificates. Both have a normal launcher entry. This establishes
neither in-place upgrade compatibility nor unattended startup on a specific vendor build.

The [Sonoff firmware notes](https://sonoff.tech/blogs/news/sonoff-nspanel-pro-version-update-information-and-faq)
describe a vendor Home App option. Check it separately from the standard Android Home role. The
[existing update plan](../features/FEATURE-PANEL-APP-UPDATES.md) describes a wider remote updater. These tasks
cover signed delivery, local upgrade and validation independently of remote OTA work.

## 3. Scope

| Candidate | First check | Evidence required before a support claim |
| --- | --- | --- |
| Sonoff NSPanel Pro Gen1 A | Identify format, stock firmware, API and ABI | Install, launch, recovery, actual layout and real peripherals |
| Sonoff NSPanel Pro Gen1 B | Keep as reference while A is being evaluated | Independent identity, concurrent pairing, isolation and upgrade |
| Portworld | Identify model and Android build previously tried | Repeat the same applicable checks on that exact build |
| MOES / Tuya | Identify SKU, OS and permitted install path first | Run Android checks only if applicable. Record unknowns explicitly. |

Build one Android adapter with feature detection. Keep ordinary tablet operation, manual recovery and a useful
fallback when an OEM exposes only part of its hardware. Use the existing square and compact layouts and measure
the usable canvas on each unit. This epic excludes firmware replacement, a custom Linux image, root-only
workarounds, unlocking restricted devices, Zigbee firmware changes and an ESP32 client.

## 4. Acceptance criteria

- [ ] Release artifacts have a verifiable stable signing identity and increasing version codes. Installation checks
      reject a mismatched upgrade without clearing user data.
- [ ] Record stock OS and app versions, capabilities and unsupported functions by model. Distinguish ordinary
      launcher, vendor auto-start and Android Home behavior.
- [ ] Both Gen1 units have separate evidence for installation, upgrade with registration preserved, power recovery
      and simultaneous use with one external backend.
- [ ] Document permissions, safe exit, known limitations and recovery. No untested model inherits a support claim
      from a similar panel.
- [ ] The published guide separates functional testing from sustained runtime results and identifies outstanding
      checks on secondary devices.

## 5. Tasks

| ID | Issue | Task | Scope | Size | Depends on | Status |
| --- | --- | --- | --- | --- | --- | --- |
| AWP-1 | [#2072](https://github.com/FastyBird/smart-panel/issues/2072) | [Keep the Android application identity across releases](../bugs/BUG-ANDROID-RELEASE-SIGNING.md) | panel, ci, docs | medium | — | planned |
| AWP-2 | [#2073](https://github.com/FastyBird/smart-panel/issues/2073) | [Capture a privacy-safe hardware inventory on stock Android](../technical/TECH-ANDROID-WALL-PANEL-PROBE.md) | panel, docs | small | — | planned |
| AWP-3 | [#2074](https://github.com/FastyBird/smart-panel/issues/2074) | [Read wall panel sensors and apply supported Android controls](../features/FEATURE-ANDROID-DISPLAY-PERIPHERALS.md) | panel | medium | [AWP-2](../technical/TECH-ANDROID-WALL-PANEL-PROBE.md), [DHI-4](../features/FEATURE-DISPLAY-SENSOR-REPORTING.md), [DHI-7](../features/FEATURE-PANEL-HARDWARE-EXECUTION.md) | planned |
| AWP-4 | [#2075](https://github.com/FastyBird/smart-panel/issues/2075) | [Support optional home-screen operation and recovery after power loss](../features/FEATURE-ANDROID-WALL-PANEL-STARTUP.md) | panel | medium | [AWP-2](../technical/TECH-ANDROID-WALL-PANEL-PROBE.md) | planned |
| AWP-5 | [#2076](https://github.com/FastyBird/smart-panel/issues/2076) | [Make Android install and upgrade checks reproducible](../technical/TECH-ANDROID-PANEL-INSTALLATION.md) | installer, backend, docs | medium | [AWP-1](../bugs/BUG-ANDROID-RELEASE-SIGNING.md) | planned |
| AWP-6 | [#2077](https://github.com/FastyBird/smart-panel/issues/2077) | [Qualify two Sonoff NSPanel Pro Gen1 units on stock firmware](../technical/TECH-ANDROID-SONOFF-GEN1-ACCEPTANCE.md) | panel, backend, docs | medium | [AWP-3](../features/FEATURE-ANDROID-DISPLAY-PERIPHERALS.md), [AWP-4](../features/FEATURE-ANDROID-WALL-PANEL-STARTUP.md), [AWP-5](../technical/TECH-ANDROID-PANEL-INSTALLATION.md), [DHI-10](../technical/TECH-DISPLAY-HARDWARE-ACCEPTANCE.md), [DRO-1](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md) | planned |
| AWP-7 | [#2078](https://github.com/FastyBird/smart-panel/issues/2078) | [Publish a tested Android wall panel compatibility guide](../technical/TECH-ANDROID-WALL-PANEL-COMPATIBILITY.md) | panel, website, docs | medium | [AWP-6](../technical/TECH-ANDROID-SONOFF-GEN1-ACCEPTANCE.md) | planned |

## 6. Delivery and verification

AWP-1 and AWP-2 can start immediately. AWP-3 uses the generic
[hardware contract](EPIC-DISPLAY-HARDWARE-INTEGRATION.md). Keep startup and installation tests independent of
sensor support. AWP-6 records a functional pilot on the paired units using the measurement protocol from
[DRO-1](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md). Only the later
[endurance task](../technical/TECH-DISPLAY-ENDURANCE-ACCEPTANCE.md) can establish long-run results.

Use the [display design specification](../../docs/display-ui-design-spec.md) for any Android-facing changes.
Do not publish private unit identifiers or mark an unperformed hardware test complete.
