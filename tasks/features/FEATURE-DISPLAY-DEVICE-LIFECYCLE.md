# Task: Link a managed device to each registered display

ID: FEATURE-DISPLAY-DEVICE-LIFECYCLE
Type: feature
Scope: backend
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: planned
Priority: P0
Created: 2026-12-30
GitHub: [#2062](https://github.com/FastyBird/smart-panel/issues/2062)

**DHI-2** · [Display Hardware Integration](../epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) · Depends on [DHI-1](../technical/TECH-DISPLAY-DEVICE-CONTRACT.md)

## 1. Business goal

An administrator can move or reconnect a panel without duplicate devices or broken automation references.

## 2. Context

Registration looks up a display by `mac_address` before updating it and replacing its credentials. Android
derives that field from a persistent app identifier. Linux can return an all-zero placeholder when interface
lookup fails. Once registered, the display ID identifies the managed record. IP, model and token values can change.

[`application.dart`](../../apps/panel/lib/core/utils/application.dart) ·
[`registration.service.ts`](../../apps/backend/src/modules/displays/services/registration.service.ts) ·
[`displays.service.ts`](../../apps/backend/src/modules/displays/services/displays.service.ts) ·
[`websocket-exchange.listener.ts`](../../apps/backend/src/modules/displays/listeners/websocket-exchange.listener.ts) ·
[`devices-reterminal.plugin.ts`](../../apps/backend/src/plugins/devices-reterminal/devices-reterminal.plugin.ts)

## 3. Scope

**In scope**

Implement device provisioning and reconciliation in the Devices plugin architecture. Cover existing installations,
connection state, assignment and removal.

**Out of scope**

Changing enrollment permissions or creating additional physical peripherals on the backend host.

## 4. Acceptance criteria

- [ ] Add an incremental migration for the unique display link where needed. Reconcile existing and new
      registrations idempotently, including concurrent startup and interrupted provisioning.
- [ ] Use the existing display as the authority for assignment and naming. Re-registration with the same ID and
      token rotation retain device, channel and property IDs.
- [ ] Handle a missing or placeholder registration address before matching an existing display. A second client
      with the same placeholder cannot replace the first client's credentials or inherit its device, room or
      automation references. Document recovery for an existing registration with a placeholder address.
- [ ] Disconnect marks the device unavailable without deleting configuration. A stale disconnect cannot take a
      newer active session offline. Disabling the plugin is reversible.
- [ ] Define deletion, reset, restore and re-pairing behavior. Prevent direct unlinking that would leave orphaned
      records and apply normal reference cleanup on permanent removal.

## 5. Verification

Backend integration tests cover two identical models with distinct registration identities, two clients reporting
the all-zero address, concurrent registration replay, reassignment, disconnect/reconnect, token rotation, backup
restore and permanent deletion with a referenced property.

## 6. Technical constraints

Use the existing connection and removal lifecycle. Never merge two displays solely because they share an IP
address, hardware model or user-visible name.
