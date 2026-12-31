# Task: Negotiate hardware capabilities on registration and reconnect

ID: FEATURE-DISPLAY-CAPABILITY-REPORT
Type: feature
Scope: backend, panel
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2063](https://github.com/FastyBird/smart-panel/issues/2063)

**DHI-3** · [Display Hardware Integration](../epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) · Depends on [DHI-2](../features/FEATURE-DISPLAY-DEVICE-LIFECYCLE.md)

## 1. Business goal

A display exposes the hardware it can actually use and updates that list when permissions change.

## 2. Context

AppInfo supplies audio flags at registration. Re-registering an existing display refreshes screen metadata, but
capability changes need an authenticated update path that also works after initial pairing.

[`application.dart`](../../apps/panel/lib/core/utils/application.dart) ·
[`startup_manager.dart`](../../apps/panel/lib/core/services/startup_manager.dart) ·
[`registration.service.ts`](../../apps/backend/src/modules/displays/services/registration.service.ts) ·
[`display-token.service.ts`](../../apps/backend/src/modules/displays/services/display-token.service.ts) ·
[`displays/module.dart`](../../apps/panel/lib/modules/displays/module.dart)

## 3. Scope

**In scope**

Define a bounded capability report and transport. Provide a replaceable Flutter hardware provider with current
audio and screen support, plus fake providers for additional sensors.

**Out of scope**

Native Android sensor discovery, continuous telemetry and execution of hardware commands.

## 4. Acceptance criteria

- [x] Bind the report to the authenticated display. Support initial publication, reconnect and explicit refresh
      after a permission or peripheral change without re-pairing.
- [x] Describe readable and writable functions separately. Limit descriptors, versions, sizes and identifiers.
      Reject unsupported fields and stale reports without overwriting a newer complete report.
- [x] Reconcile only supported channels. Preserve stable identities when a sensor is temporarily unavailable or
      permission is lost, and distinguish missing evidence from actual hardware removal.
- [x] An older display with audio flags and no rich report still registers without invented capabilities. A failed
      probe does not erase the last trustworthy descriptor or block the dashboard.

## 5. Verification

The [wire contract](../../docs/display-device-contract.md#capability-negotiation-v1) and
[shared fixture](../../spec/devices/fixtures/display-capability-report-v1.json) cover operation evidence, enum
choices, brightness routes, scoped identifiers and explicit removal.

- [Parser tests](../../apps/backend/src/plugins/devices-display/display-capability-report.spec.ts) reject invalid
  versions, modes, extra fields, identifiers, oversized reports and unsupported enum choices.
- [SQLite integration tests](../../apps/backend/src/plugins/devices-display/services/display-device-lifecycle.integration.spec.ts)
  exercise a display JWT, the command gateway, cross-display attempts, token rotation, null expiry, revocation,
  expired and missing tokens, superseded transactions, reconnect and plugin restart. They check stable IDs,
  bounded inventory, grant loss, recovery and deletion events. Holding the structure lock through all
  retries verifies a single refresh on drain and suppression after a socket change or plugin stop.
- [Panel tests](../../apps/panel/test/modules/displays/services/capability_publisher_test.dart) exercise a fake
  provider, mocked Linux and Android routes, reordered and timed-out probes, a busy backend, late acknowledgements,
  bounded recovery after an acknowledged fallback, sequence continuity across publisher replacement and cancellation when the display or
  connection changes. A
  [loopback test](../../apps/panel/test/core/services/socket_test.dart) checks the Socket.IO session ID.
  [Pairing tests](../../apps/panel/test/core/utils/installation_address_test.dart) cover missing Ethernet,
  placeholder addresses, retries and failed persistence.
- Local verification passed 234 Jest tests across Devices Display, Displays and the gateway, plus 117 Flutter
  tests across Displays, registration identity, token storage, device control and sockets. The Android activity
  compiled against SDK 36. Physical peripherals and permission dialogs were not exercised.

## 6. Technical constraints

Derive generated clients from the backend API contract. Do not request microphone access merely to identify a panel
or upload raw OS diagnostics.

## 7. Pairing and integration

Linux pairing stores the first usable Ethernet address or a generated locally administered address in the
same serialized store as the token. A failed write aborts registration. A valid stored token continues to
identify its existing display, including legacy registrations. For a legacy placeholder follow the
[DHI-2 recovery procedure](FEATURE-DISPLAY-DEVICE-LIFECYCLE.md#recovering-a-placeholder-address).
A newly generated installation address cannot claim that registration.

DHI-4 and DHI-6 must check live grants through the
[operation lookup](../../docs/display-device-contract.md#integration-points-for-reporting-and-execution).
The managed graph persists the last demonstrated descriptors. Live evidence expires with its authenticated
session. No schema migration or REST client change is required.
