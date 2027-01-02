# Task: Initialize the Flutter repositories from scoped data

ID: FEATURE-PANEL-SCOPED-STARTUP
Type: feature
Scope: panel
Size: large
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2058](https://github.com/FastyBird/smart-panel/issues/2058)

**DDS-7** · [Display Data Scoping](../epics/EPIC-DISPLAY-DATA-SCOPING.md) · Depends on [DDS-5](../features/FEATURE-DISPLAY-SCOPED-SNAPSHOT.md)

## 1. Business goal

A wall panel becomes usable with all of its own pages and no per-channel loading delay.

## 2. Context

Startup currently initializes several independent modules. The scene repository uses local action details to
classify composite results, and dashboard startup fetches each level separately.

[`startup_manager.dart`](../../apps/panel/lib/core/services/startup_manager.dart) ·
[`devices/service.dart`](../../apps/panel/lib/modules/devices/service.dart) ·
[`devices.dart`](../../apps/panel/lib/modules/devices/repositories/devices.dart) ·
[`dashboard/module.dart`](../../apps/panel/lib/modules/dashboard/module.dart) ·
[`scenes.dart`](../../apps/panel/lib/modules/scenes/repositories/scenes.dart) ·
[`spaces-home-control/module.dart`](../../apps/panel/lib/plugins/spaces-home-control/module.dart)

## 3. Scope

**In scope**

Consume the generated snapshot contract at startup. Populate existing repositories, deck inputs, home page, cards,
tiles, data sources, scenes, automations and room summaries.

**Out of scope**

Redesigning views, changing registration or replacing the optimistic command layer.

## 4. Acceptance criteria

- [x] Once registered, use the display-bound response to populate the existing modules, with no full catalog or
      per-item control fetches on this path. Preserve the setup flow when unassigned.
- [x] Apply a coherent revision before showing the interactive deck. Clear absent children on complete reads. Keep
      errors distinct from legitimate empty sections.
- [x] Use server-provided scene metadata so composite outcomes remain accurate without loading foreign action
      devices. Keep domain counts and home fallbacks equivalent.
- [x] Cover registration, unsupported server versions, recovery after a failed first load, and empty rooms. No
      retry on an authorization failure may fetch the entire house.

## 5. Verification

Flutter repository and widget tests replay DDS-1 for both panels, including a global tile, a scene with partial
results, signage and a room with no controls. Assert outbound request lists.

Run `bash apps/backend/test/fixtures/display-scope/snapshot.sh` to generate fresh responses and replay them
through the Flutter client. The [startup notes](../../docs/display-snapshot-startup.md) describe the separate
negotiation, failure and retry tests and the handover to DDS-8.

The replay also checks automatic home selection, scoped doorbell delivery, live security updates and
ordinary scene responses. Repository and widget tests cover pending writes during refresh, renewal,
room exit, detail retention and signage scheduling.

## 6. Technical constraints

Follow the display design and optimistic UI contracts. Keep module ownership of state and initialize subscriptions
early enough to reconcile concurrent events.
