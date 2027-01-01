# Task: Link a managed device to each registered display

ID: FEATURE-DISPLAY-DEVICE-LIFECYCLE
Type: feature
Scope: backend
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: done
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

- [x] Add an incremental migration for the unique display link where needed. Reconcile existing and new
      registrations idempotently, including concurrent startup and interrupted provisioning.
- [x] Use the existing display as the authority for assignment and naming. Re-registration with the same ID and
      token rotation retain device, channel and property IDs.
- [x] Handle a missing or placeholder registration address before matching an existing display. A second client
      with the same placeholder cannot replace the first client's credentials or inherit its device, room or
      automation references. Document recovery for an existing registration with a placeholder address.
- [x] Disconnect marks the device unavailable without deleting configuration. A stale disconnect cannot take a
      newer active session offline. Disabling the plugin is reversible.
- [x] Define deletion, reset, restore and re-pairing behavior. Prevent direct unlinking that would leave orphaned
      records and apply normal reference cleanup on permanent removal.

## 5. Verification

Backend integration tests cover two identical models with distinct registration identities, two clients reporting
the all-zero address, concurrent registration replay, reassignment, disconnect/reconnect, token rotation, backup
restore and permanent deletion with a referenced property.

The [SQLite integration suite](../../apps/backend/src/plugins/devices-display/services/display-device-lifecycle.integration.spec.ts)
uses two independent connections and a database migrated from scratch. It injects failures during property
creation, credential replacement and deletion, then checks the surviving IDs, tokens, dashboard binding and
automation state. It simulates identical model reports, overlapping IP writes and changes of room while
the plugin is stopped. [Socket listener tests](../../apps/backend/src/modules/displays/listeners/websocket-exchange.listener.spec.ts)
cover connection retries, superseded sessions, removal and shutdown.
The [migration suite](../../apps/backend/src/migrations/__tests__/1000000000071-AddDisplayDeviceCategories.spec.ts)
covers upgrade, downgrade and rollback with the deployed schema.

## 6. Technical constraints

Use the existing connection and removal lifecycle. Never merge two displays solely because they share an IP
address, hardware model or user-visible name.

## 7. Lifecycle and recovery

The built-in `devices-display-plugin` starts enabled. On startup and after pairing, it looks up the
`devices-display` device by `identifier = DisplayEntity.id`. The existing unique index on type and identifier
enforces one link. Migration `1000000000071` extends the SQLite category checks and preserves catalog IDs.
Downgrade is refused while the new categories are in use. Take a database backup before upgrading.

- A display receives one `device_information` channel. Manufacturer, model and serial number stay unset
  until known. The status slot follows the current authenticated socket. A restored online sample alone
  cannot bring a device online. Capability reporting and commands belong to later tasks.
- Set the name and space through Displays. An empty name appears as “Display”. Only a room assignment
  sets the device room. Moving to a zone or unassigning a display clears the room. Bulk assignments
  through Spaces use the display IDs. A device that already exists follows name and room changes even
  while the plugin is stopped. It stays offline until the plugin starts again.
- Disconnect, token refresh, pairing again with the same valid address and restarting the integration
  keep the device, channel and property IDs. Disabling the plugin marks the device offline. Re-enabling
  it provisions new registrations and repairs missing information slots.
- The newest session controls the IP address. Retry a failed display lookup, status or IP update and
  device reconciliation independently after one second, doubling the delay up to 30 seconds. Keep the
  original session claim. Skip successful IP writes and notifications. A new transition cancels old work.
- Commit a space type change and the room assignment of its linked devices together. After a bulk move,
  retry failed connectivity updates using the current registration and socket. Stop and restart cancel
  pending retries. A failed registration during startup uses the same retry schedule while the remaining
  registrations continue. A late startup error cannot overwrite a newer lifecycle state.
- If the initial registration query fails, the connector still handles live registrations and retries
  the full query after one second, doubling the delay up to 30 seconds. A failed offline sweep uses
  the same schedule even when the plugin is disabled at boot. Stop reports the failure and the state
  returns to stopped once the sweep succeeds. A new start, stop or module shutdown cancels older retries.
- Restore the SQLite backup containing both registrations and Devices, then restart the backend. A backup
  from before this integration gets new devices on first start. A pairing retry also repairs interrupted
  provisioning. Losing a client's app identity does not authorize relinking by model, IP or name.
- Delete the registration through Displays to revoke its credentials and remove its graph, even while
  the plugin is stopped. Normal deletion events invalidate automation references. A Displays reset
  follows the same removal path. A factory reset removes all registrations and devices. Pairing after
  removal creates new IDs and does not restore prior assignments or bindings.

### Recovering a placeholder address

Missing, all-zero, broadcast and `02:00:00:00:00:00` addresses cannot be used to pair. Existing clients
with such a registration can still connect and refresh their valid token by display ID. Keep the existing
registration while checking the panel's network interface and persistent identity. If it needs pairing
again, restore a stable, distinct address and pair it as a new display during the normal enrollment window.
Verify the physical panel, assign its room and recreate any references deliberately before deleting the old
registration. If an old token may be shared, revoke it first. Never transfer a token or a room based on the
placeholder.
