# Task: Batch the device, channel and control reads for a display

ID: TECH-DISPLAY-BULK-DEVICES
Type: technical
Scope: backend
Size: medium
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: planned
Priority: P0
Created: 2026-12-30
GitHub: [#2055](https://github.com/FastyBird/smart-panel/issues/2055)

**DDS-4** · [Display Data Scoping](../epics/EPIC-DISPLAY-DATA-SCOPING.md) · Depends on [DDS-3](../technical/TECH-DISPLAY-CONTENT-SCOPE.md)

## 1. Business goal

A panel can load the same set of controls without a separate round trip per device and channel.

## 2. Context

The device list embeds channels and properties. The panel currently follows it with two loops over control
endpoints and a validation request.

[`devices.service.ts`](../../apps/backend/src/modules/devices/services/devices.service.ts) ·
[`devices/service.dart`](../../apps/panel/lib/modules/devices/service.dart) ·
[`devices/module.dart`](../../apps/panel/lib/modules/devices/module.dart) ·
[`devices.dart`](../../apps/panel/lib/modules/devices/repositories/devices.dart)

## 3. Scope

**In scope**

Build a bounded read model for the selected devices, channels, properties, control lists and validation, ready for
the display snapshot.

**Out of scope**

Changing general admin list endpoints, action execution or the Flutter repositories.

## 4. Acceptance criteria

- [ ] Load controls and validation for the resolved IDs in sets. Filter hidden, removed and unrelated records
      before serialization, including validation references.
- [ ] Distinguish an empty control list from a failed read. Preserve identifiers, types, capabilities and command
      metadata needed by existing device views.
- [ ] For the fixed DDS-1 case expose the complete selected Devices data in one logical batch. Define a
      deterministic chunk size and ordering for larger sets.
- [ ] Count database queries for small and large inputs. A second device or channel inside the same batch does not
      add a per-item query.

## 5. Verification

Compare normalized results with the existing repositories for identical authorized IDs. Exercise empty, duplicate,
virtual, removed and multi-chunk fixtures and inspect SQL counts.

## 6. Technical constraints

Keep platform-specific loading in Devices. Preserve the existing property value, freshness and hidden-source rules.
