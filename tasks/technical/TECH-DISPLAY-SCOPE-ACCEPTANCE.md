# Task: Verify selective delivery, request counts and behavior across displays

ID: TECH-DISPLAY-SCOPE-ACCEPTANCE
Type: technical
Scope: backend, panel, docs
Size: medium
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2060](https://github.com/FastyBird/smart-panel/issues/2060)

**DDS-9** · [Display Data Scoping](../epics/EPIC-DISPLAY-DATA-SCOPING.md) · Depends on [DDS-8](../technical/TECH-PANEL-SCOPE-RECONCILIATION.md)

## 1. Business goal

The team can demonstrate both the savings and the controls that continue to work after filtering.

## 2. Context

DDS-1 supplies an explicit baseline and two independent display identities. A faster startup is insufficient if a
shared tile or urgent event disappears.

[`startup_manager.dart`](../../apps/panel/lib/core/services/startup_manager.dart) ·
[`websocket.gateway.ts`](../../apps/backend/src/modules/websocket/gateway/websocket.gateway.ts) ·
[`deck_builder.dart`](../../apps/panel/lib/modules/deck/services/deck_builder.dart) ·
[`automations-reference-scenario.e2e-spec.ts`](../../apps/backend/test/automations-reference-scenario.e2e-spec.ts)

## 3. Scope

**In scope**

Run and document the end-to-end fixture matrix and add regression assertions for cold start, steady state and
reconnect.

**Out of scope**

Android hardware certification, arbitrary timing targets or implementing new space types.

## 4. Acceptance criteria

- [x] For the fixed 50-device, 150-channel case there are zero per-device and per-channel control requests, and
      Devices data fits the documented fixed batch bound. Show total calls, bytes and time to first usable view
      before and after.
- [x] An unrelated device update reaches neither test panel unless explicitly referenced. Shared entities reach
      each eligible display exactly once. Administration retains its expected view.
- [x] Verify room, zone, Master, Entry, signage and unassigned behavior, including alarms, doorbell, security,
      energy, scene outcomes, automation toggles and failed references.
- [x] Exercise assignment changes, a restarted backend and partial reads. Publish reproducible fixture commands,
      sanitized results, protocol rollout and recovery instructions.

## 5. Verification

Run backend e2e and Flutter tests together against the same expectations. Add a negative control by injecting a
foreign ID into a fixture response and confirm the assertion detects it.

## 6. Technical constraints

Separate deterministic count and isolation checks from environment-sensitive timing. Keep the existing whole-house
admin use case covered.

## 7. Results

Run `bash apps/backend/test/fixtures/display-scope/acceptance.sh` from the repository root.
The [acceptance report](../../docs/display-scope-acceptance.md) records the paired measurements,
isolation checks, failure cases and rollout procedure. On the fixed home, each panel reached the
shared page in three GETs with zero control requests. Timings cover Flutter replay through deck
construction and exclude network latency and rendering. The SQL count excludes a concurrent query
on the same connection. Doorbell deliveries include the event property ID verified by the gateway.
