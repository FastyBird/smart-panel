# Task: Display Data Scoping

ID: EPIC-DISPLAY-DATA-SCOPING
Type: epic
Scope: backend, panel, docs
Size: large
Parent: (none)
Status: planned
Priority: P0
Created: 2026-12-30
GitHub: [#2048](https://github.com/FastyBird/smart-panel/issues/2048) · [Display Data Scoping](https://github.com/FastyBird/smart-panel/milestone/23) milestone

Load only the data each display uses and keep it current across reconnects and room changes.

## 1. Business goal

Opening a kitchen panel should cost roughly as much in a large house as it does in a small one with the same
kitchen. A shared weather tile, a scene that turns everything off and a visitor at the door must still work.

## 2. Context

[Device startup](../../apps/panel/lib/modules/devices/service.dart) and
[refresh](../../apps/panel/lib/modules/devices/module.dart) currently make two fixed reads plus a control read
per device and per channel. With 50 devices and 150 channels this adds up to 202 Devices calls for a successful
pass, before the other modules. Treat this as a calculation until measured. The
[refresh scheduler](../../apps/panel/lib/core/services/periodic_refresh.dart) also runs after reconnect.

[Page assignment](../../apps/panel/lib/modules/dashboard/repositories/pages.dart),
[room scenes](../../apps/panel/lib/modules/scenes/service.dart) and
[automation summaries](../../apps/panel/lib/modules/automations/service.dart) already have client-side rules.
The backend can use these rules when preparing data and routing changes so the client never has to discard a
house worth of irrelevant updates.

## 3. Scope

Derive the result on the backend from the authenticated display and its current configuration. Combine the
requirements for the assigned space, visible content, shared services and in-flight commands. Apply the same
membership rules at startup, on refresh and in WebSocket delivery.

| Context | Include | Example to exclude |
| --- | --- | --- |
| Room | Room devices, domain targets, explicit roles, scenes and automation summaries | An unrelated room's sensor trace |
| Zone | Members and referenced targets, each once | Other zones by default |
| Master | Whole-house summaries and the data its controls need, details as opened | All channel histories at boot |
| Entry | House modes, locks and the existing entry overview inputs | Unrelated room controls |
| Signage | The assigned board and its dependencies, plus permitted urgent overlays | Extra navigable dashboard pages |
| Unassigned | Setup, applicable shared pages and required common services | An implicit whole-home device catalog |
| Visible custom pages | Shared or assigned content including nested references outside the room | A different display's private page |
| Scene or automation | Summary and execution feedback appropriate to that display | Every device touched by backend execution |

A scope is a delivery rule. Preserve authentication, command authorization, hidden-device rules and admin-only
data boundaries. Do not let a user-supplied space ID become an authorization decision. Keep general admin and
integration workflows intact. No new layout, device pairing model or automation execution engine is required.

## 4. Acceptance criteria

- [ ] Two displays with different assignments receive exactly the expected data, including explicitly shared items.
      The same test distinguishes a room, a zone, Master, Entry, signage and no assignment.
- [ ] Device and dashboard loading no longer issue one request per item. A fixed-size result has bounded query and
      request counts, even when unrelated rooms grow.
- [ ] Moving a panel, changing a tile or hiding a source updates membership on both transports. A stale response
      cannot restore removed items after reconnect.
- [ ] Verify targeted commands and the delivery of eligible rings and critical alerts. Keep partial scene results
      and automation enablement accurate.
- [ ] Publish repeatable before/after request, byte, event and startup measurements with negative tests for
      isolation.

## 5. Tasks

| ID | Issue | Task | Scope | Size | Depends on | Status |
| --- | --- | --- | --- | --- | --- | --- |
| DDS-1 | [#2052](https://github.com/FastyBird/smart-panel/issues/2052) | [Capture what two displays need from the same home](../technical/TECH-DISPLAY-SCOPE-FIXTURES.md) | backend, panel | small | — | planned |
| DDS-2 | [#2053](https://github.com/FastyBird/smart-panel/issues/2053) | [Resolve system views and targets for each display assignment](../technical/TECH-DISPLAY-SPACE-SCOPE.md) | backend | medium | [DDS-1](../technical/TECH-DISPLAY-SCOPE-FIXTURES.md) | planned |
| DDS-3 | [#2054](https://github.com/FastyBird/smart-panel/issues/2054) | [Resolve pages, scene summaries and automations with their display dependencies](../technical/TECH-DISPLAY-CONTENT-SCOPE.md) | backend | medium | [DDS-2](../technical/TECH-DISPLAY-SPACE-SCOPE.md) | planned |
| DDS-4 | [#2055](https://github.com/FastyBird/smart-panel/issues/2055) | [Batch the device, channel and control reads for a display](../technical/TECH-DISPLAY-BULK-DEVICES.md) | backend | medium | [DDS-3](../technical/TECH-DISPLAY-CONTENT-SCOPE.md) | planned |
| DDS-5 | [#2056](https://github.com/FastyBird/smart-panel/issues/2056) | [Serve a consistent snapshot to the authenticated display](../features/FEATURE-DISPLAY-SCOPED-SNAPSHOT.md) | backend, panel | large | [DDS-4](../technical/TECH-DISPLAY-BULK-DEVICES.md) | planned |
| DDS-6 | [#2057](https://github.com/FastyBird/smart-panel/issues/2057) | [Route live changes and scope invalidations to the affected displays](../technical/TECH-DISPLAY-SCOPED-EVENTS.md) | backend | large | [DDS-5](../features/FEATURE-DISPLAY-SCOPED-SNAPSHOT.md) | planned |
| DDS-7 | [#2058](https://github.com/FastyBird/smart-panel/issues/2058) | [Initialize the Flutter repositories from scoped data](../features/FEATURE-PANEL-SCOPED-STARTUP.md) | panel | large | [DDS-5](../features/FEATURE-DISPLAY-SCOPED-SNAPSHOT.md) | planned |
| DDS-8 | [#2059](https://github.com/FastyBird/smart-panel/issues/2059) | [Reconcile live events, refresh and room changes without stale controls](../technical/TECH-PANEL-SCOPE-RECONCILIATION.md) | panel | medium | [DDS-6](../technical/TECH-DISPLAY-SCOPED-EVENTS.md), [DDS-7](../features/FEATURE-PANEL-SCOPED-STARTUP.md) | planned |
| DDS-9 | [#2060](https://github.com/FastyBird/smart-panel/issues/2060) | [Verify selective delivery, request counts and behavior across displays](../technical/TECH-DISPLAY-SCOPE-ACCEPTANCE.md) | backend, panel, docs | medium | [DDS-8](../technical/TECH-PANEL-SCOPE-RECONCILIATION.md) | planned |

## 6. Delivery and verification

Start with DDS-1. Resolve the system views before adding content references. Once DDS-5 defines the snapshot,
backend event delivery and Flutter loading can proceed independently. Move refresh and reconnect to the new path
only when both are ready. Keep a test for older-client behavior at the protocol boundary.

Use the same home in [Display Hardware Integration](EPIC-DISPLAY-HARDWARE-INTEGRATION.md) for private hardware
events. The [runtime baseline](../technical/TECH-DISPLAY-RUNTIME-BASELINE.md) measures frame and resource costs
separately. Regenerate API clients from backend models and follow the
[optimistic UI contract](../../docs/optimistic-ui-architecture.md) for pending actions.
