# Task: Reconcile live events, refresh and room changes without stale controls

ID: TECH-PANEL-SCOPE-RECONCILIATION
Type: technical
Scope: panel
Size: medium
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: planned
Priority: P0
Created: 2026-12-30
GitHub: [#2059](https://github.com/FastyBird/smart-panel/issues/2059)

**DDS-8** · [Display Data Scoping](../epics/EPIC-DISPLAY-DATA-SCOPING.md) · Depends on [DDS-6](../technical/TECH-DISPLAY-SCOPED-EVENTS.md), [DDS-7](../features/FEATURE-PANEL-SCOPED-STARTUP.md)

## 1. Business goal

After a room reassignment or Wi-Fi outage, the panel controls only what it currently shows.

## 2. Context

The current refresh cycle re-fetches entire modules. Device snapshots already protect events that arrive mid-fetch,
including hidden source replacements.

[`periodic_refresh.dart`](../../apps/panel/lib/core/services/periodic_refresh.dart) ·
[`socket.dart`](../../apps/panel/lib/core/services/socket.dart) ·
[`devices.dart`](../../apps/panel/lib/modules/devices/repositories/devices.dart) ·
[`deck_service.dart`](../../apps/panel/lib/modules/deck/services/deck_service.dart) ·
[`connection_state_manager.dart`](../../apps/panel/lib/core/services/connection_state_manager.dart)

## 3. Scope

**In scope**

Route refresh and reconnect through scoped data. Implement revision checks, bounded event buffering, scope eviction
and revalidation of active views.

**Out of scope**

Removing missed-event recovery or altering refresh behavior for unrelated modules.

## 4. Acceptance criteria

- [ ] Keep token renewal and safety refresh. Avoid whole-house device, space, scene, dashboard and automation reads
      during periodic refresh and reconnect.
- [ ] Do not let older snapshots, duplicate events or late HTTP results resurrect removed controls. Collapse
      repeated invalidations and recover gaps or overflow with one fresh scoped read.
- [ ] When a page or device leaves scope, cancel obsolete listeners, timers and requests, close or re-resolve its
      detail view and prevent new commands to stale targets.
- [ ] Preserve pending outcomes without replaying commands. On offline or partial data keep the appropriate stale
      or offline state until a coherent read succeeds.

## 5. Verification

Use fake time and delayed responses for the five-minute refresh, an interrupted token renewal, a rapid A → B → A
move and a socket change during a snapshot. Check disposal and memory bounds.

## 6. Technical constraints

Keep recovery idempotent and respect command order. Reuse the current connection manager and repository
reconciliation rules.
