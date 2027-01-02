# Task: Route live changes and scope invalidations to the affected displays

ID: TECH-DISPLAY-SCOPED-EVENTS
Type: technical
Scope: backend
Size: large
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2057](https://github.com/FastyBird/smart-panel/issues/2057)

**DDS-6** · [Display Data Scoping](../epics/EPIC-DISPLAY-DATA-SCOPING.md) · Depends on [DDS-5](../features/FEATURE-DISPLAY-SCOPED-SNAPSHOT.md)

## 1. Business goal

Updating an unrelated sensor does not wake every display. Assigning a new room takes effect while the panel stays
connected.

## 2. Context

WebsocketGateway already has per-display rooms and a shared display room. Some producers, including automation
summary delivery, send to a room directly.

[`websocket.gateway.ts`](../../apps/backend/src/modules/websocket/gateway/websocket.gateway.ts) ·
[`display-exchange.listener.ts`](../../apps/backend/src/modules/automations/listeners/display-exchange.listener.ts) ·
[`websocket-exchange.listener.ts`](../../apps/backend/src/modules/displays/listeners/websocket-exchange.listener.ts)

## 3. Scope

**In scope**

Apply the same selection to live events, direct room publishers, changes that alter membership and reconnects.
Specify how the client detects gaps across a snapshot.

**Out of scope**

Changing owner and admin exchange semantics or dropping control results to save traffic.

## 4. Acceptance criteria

- [x] Inventory the publishers for each scoped resource. Deliver related changes once, including events sent
      outside the default gateway path. Do not broadcast private payloads before filtering.
- [x] Handle additions, removals and reassignment with targeted invalidation or deltas. Stop old delivery before
      sending the new set. Old sockets lose membership on revocation and disconnect.
- [x] Preserve display-specific command completion, required alarms, enabled rings and token lifecycle. Document
      the minimal global event set with a reason for each entry.
- [x] Provide an ordered handover from snapshot to live events, with detectable gaps and a bounded resync. Keep
      invalidation costs bounded during bursts.

## 5. Verification

Open two display sockets plus an admin socket in e2e. Exercise an automation moving between rooms, a hidden virtual
source, a ring, a command in flight, token rotation and a dropped event.

## 6. Technical constraints

Keep one resolver for snapshots and events. Use server-maintained membership, never arbitrary client-selected topic
IDs.

## 7. Delivery and verification

The [publisher inventory and live protocol](../../docs/display-scope-events.md) describe admission, the
single-use snapshot header, per-stream sequence numbers and recovery. The existing snapshot body is unchanged.
DDS-7 can continue to read it without a stream. DDS-8 owns client opt-in and reconciliation.

The [loopback Socket.IO suite](../../apps/backend/test/display-scope-events.e2e-spec.ts) uses two display
principals and an administrator in the DDS-1 home. It verifies the optional OpenAPI header, scoped values
and button inputs, write-only projections, updates during hydration, dropped frames, overflow, direct sends, ring eligibility,
assignment and page moves, HTTP and pending socket commands, stale reads, rotation, revocation and deletion.
[Unit tests](../../apps/backend/src/modules/display-snapshot/services/display-live.service.spec.ts)
cover stalled and expired reads, board announcements, credential expiry, concurrent ring changes, partial composite outcomes, alert redaction
and Master reads that overlap a selection check. The [gateway tests](../../apps/backend/src/modules/websocket/gateway/websocket.gateway.spec.ts)
exercise immediate start requests during successful and denied credential rechecks.
Hardware transport uses synthetic messages here. Physical devices and end-to-end Flutter recovery remain
outside this backend task.
