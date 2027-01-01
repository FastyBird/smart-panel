# Task: Batch the device, channel and control reads for a display

ID: TECH-DISPLAY-BULK-DEVICES
Type: technical
Scope: backend
Size: medium
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: done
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

- [x] Load controls and validation for the resolved IDs in sets. Filter hidden, removed and unrelated records
      before serialization, including validation references.
- [x] Distinguish an empty control list from a failed read. Preserve identifiers, types, capabilities and command
      metadata needed by existing device views.
- [x] For the fixed DDS-1 case expose the complete selected Devices data in one logical batch. Define a
      deterministic chunk size and ordering for larger sets.
- [x] Count database queries for small and large inputs. A second device or channel inside the same batch does not
      add a per-item query.

## 5. Verification

Compare normalized results with the existing repositories for identical authorized IDs. Exercise empty, duplicate,
virtual, removed and multi-chunk fixtures and inspect SQL counts.

## 6. Technical constraints

Keep platform-specific loading in Devices. Preserve the existing property value, freshness and hidden-source rules.

## 7. DDS-5 handoff

`DevicesModule` exports [DisplayDevicesService](../../apps/backend/src/modules/devices/services/display-devices.service.ts).
Resolve the authenticated display on the server and pass only its resolved device IDs.

```ts
const scope = await displayContentScope.resolve(authenticatedDisplayId);
const { devices, validation, unavailableCount } = await displayDevices.read(scope.deviceIds);
```

- [DisplayDevices](../../apps/backend/src/modules/devices/services/display-devices.ts) is an internal camelCase
  projection. Each device embeds channels and each channel embeds properties. Both levels have complete
  `controls` arrays. The fields `device`, `channel` and `parent` hold IDs. Validation covers the returned graph
  only, using the existing `ValidationResponse` shape and summary. Validate original parent links before
  projecting the device. A self-reference or a parent outside the device yields an `invalid_parent` error
  and a null `parent` in the display data. Children still count under their original parent. Foreign IDs
  stay out of issue messages and actual values, including duplicate-channel warnings.
- A successful empty read has empty arrays and zero totals. Removed, hidden and disabled devices and disabled
  integrations contribute only to `unavailableCount` (unique requested IDs omitted). Check that count and the
  surviving channel/property paths against DDS-3 dependencies before serving a complete snapshot.
- DDS-5 owns authentication and revision checks across selection, hydration and delivery. A changed assignment
  or revision invalidates the snapshot. A failed query, incomplete lookup, invalid validation reference or
  oversized batch rejects the whole read. Never publish earlier batches or retry with a wider selection.
  Command authorization and ring delivery remain separate.
- Keep the allowlisted fields when mapping to transport models. Integration credentials, network settings,
  virtual source IDs and transform policies stay internal. Virtual devices expose `mode`, and virtual properties
  include `valueOrigin`, `isLinked` and applicable `measurementQuantity`. A linked source can be hidden.
  An orphaned, disabled or unreadable source supplies no value. Write-only and event-only properties keep
  their metadata with a null value. Preserve timestamps, trend and producer quality, reasons, revision and expiry.
- Use dedicated snapshot models. The existing Flutter Home Assistant and Third Party device decoders require
  `ha_device_id` and `service_address` respectively. Those integration settings are absent here. Map the common
  display fields in DDS-7 and use `isLinked` instead of inferring orphan status from a private source ID.

## 8. Bounds and local verification

The service sorts unique device IDs and reads at most eight per sequential batch. Channels, properties, controls
and zone IDs are ordered by ID within their owner. Each SQL query accepts up to 500 joined rows, including
outer-join placeholders. A 501st row raises `RangeError` before returning data. The four independent reads cover
the device/channel/property graph, zones, device controls and channel controls. An entirely ineligible batch stops
after the graph query. Each populated batch also uses one strict status read and one strict value read, both
cache-aware and grouped by the existing storage services. Validation runs in memory.

Run the [SQLite integration suite](../../apps/backend/src/modules/devices/services/display-devices.integration.spec.ts)
from `apps/backend` with the generated backend specs available.

```sh
pnpm exec jest --runInBand --testTimeout=60000 --runTestsByPath src/modules/devices/services/display-devices.integration.spec.ts
```

The test counts TypeORM SQL statements during DDS-4 only. Fixture setup, virtual graph registration, DDS-3
selection and the simulated time-series backend are outside that count. It also compares authorized data with
`DevicesService.findOne`, both control services and the existing validator.

| Selected devices | SQL statements |
| --- | ---: |
| Empty selection | 0 |
| DDS-1 kitchen (4), including after growing the study to 45 devices | 4 |
| DDS-1 hall (3) | 4 |
| 1 device with 3 channels | 4 |
| 2 devices with 66 channels and a duplicate device ID | 4 |
| 8 devices | 4 |
| 9 devices | 8 |
| 17 devices, also with reversed and duplicated input | 12 |
| 50 devices with 150 channels | 28 |
