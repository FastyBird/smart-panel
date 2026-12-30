# Task: Capture what two displays need from the same home

ID: TECH-DISPLAY-SCOPE-FIXTURES
Type: technical
Scope: backend, panel
Size: small
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2052](https://github.com/FastyBird/smart-panel/issues/2052)

**DDS-1** · [Display Data Scoping](../epics/EPIC-DISPLAY-DATA-SCOPING.md) · Can start independently

## 1. Business goal

A maintainer can tell whether an optimization saves work or silently removes a control.

## 2. Context

DevicesService.initialize and DevicesModuleService.refresh read devices, then controls for each device and channel
in sequence, then validation. PeriodicRefreshService runs by default every five minutes and after reconnect.

[`devices/service.dart`](../../apps/panel/lib/modules/devices/service.dart) ·
[`devices/module.dart`](../../apps/panel/lib/modules/devices/module.dart) ·
[`periodic_refresh.dart`](../../apps/panel/lib/core/services/periodic_refresh.dart) ·
[`startup_manager.dart`](../../apps/panel/lib/core/services/startup_manager.dart)

## 3. Scope

**In scope**

Create a deterministic home fixture, a per-display expectation list and counters at the HTTP and socket boundaries.

**Out of scope**

Changing production data selection or installing physical panels.

## 4. Acceptance criteria

- [x] Include kitchen and hall panels, a shared outdoor sensor, an unrelated room, a hidden source replaced by a
      virtual device, a cross-room scene, a shared page, a private page and a doorbell.
- [x] Record expected visible items and expected absences separately for each panel. Record the current requests,
      payload bytes and events for cold start, one refresh and one reconnect.
- [x] Provide a scale case with 50 visible devices and 150 channels. Explain differences from the calculated 202
      Devices calls for an uninterrupted pass. Keep measured and calculated figures separate.
- [x] Provide a repeatable command and assertions that detect missing dependencies and count unrelated payloads.

## 5. Verification

Run the same trace twice with a fixed seed. Move the private page between panels and verify that the expected sets
change in opposite directions.

## 6. Technical constraints

Use synthetic, stable identifiers and sanitized counts. Do not retain tokens or household payloads.

## 7. Baseline on `25f7e1460`

Run `bash apps/backend/test/fixtures/display-scope/run.sh` from the repository root.
The [fixture guide](../../apps/backend/test/fixtures/display-scope/README.md) defines the display identities,
future inclusion and exclusion sets, workload and measurement boundaries.
The [recorded counters](../../apps/backend/test/fixtures/display-scope/baseline.txt) separate the initial reads,
the first connected notification, a timer refresh and a reconnect for both fixture sizes.
Two independent runs with seed 2052 passed three Jest and five Flutter tests each and produced identical
counts and byte sizes across all 16 rows. The negative controls detected a missing page dependency and a
study sensor added to the kitchen expectation.

**Calculated** cost for one successful scaled Devices pass is `1 + 50 + 150 + 1 = 202` calls for the list,
device controls, channel controls and validation.

**Measured** using generated Flutter requests, synthetic HTTP responses and captured gateway deliveries
for 50 visible devices and 150 channels. HTTP totals cover Devices, Scenes and Dashboard. Byte counts
refer to compact UTF-8 JSON.

| Panel | Devices GETs per pass | Total GETs per pass | HTTP bytes per pass | Events on first connection / refresh / reconnect | Unrelated events per connected phase |
| --- | ---: | ---: | ---: | ---: | ---: |
| Kitchen | 202 | 210 | 220887 | 57 / 55 / 57 | 47 |
| Hall | 202 | 207 | 220093 | 57 / 56 / 58 | 50 |

Each pass matched the Devices calculation. Both panels also read scenes and pages. Kitchen fetched three
child lists for each of two pages and hall for one. In this cold-start sequence the first connection
notified the scheduler after it started, triggering a second pass. Initialization and that first refresh
together made 404 Devices requests per panel. The five-minute timer and reconnect each added one pass.

The private page and its porch sensor move in opposite directions in the two expectation sets. The live
page update changes the Flutter page lists. The current inventory still delivers the porch sensor to both
panels. Production filtering and native startup measurements remain outside DDS-1.
