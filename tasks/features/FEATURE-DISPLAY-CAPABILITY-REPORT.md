# Task: Negotiate hardware capabilities on registration and reconnect

ID: FEATURE-DISPLAY-CAPABILITY-REPORT
Type: feature
Scope: backend, panel
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: planned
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

- [ ] Bind the report to the authenticated display. Support initial publication, reconnect and explicit refresh
      after a permission or peripheral change without re-pairing.
- [ ] Describe readable and writable functions separately. Limit descriptors, versions, sizes and identifiers.
      Reject unsupported fields and stale reports without overwriting a newer complete report.
- [ ] Reconcile only supported channels. Preserve stable identities when a sensor is temporarily unavailable or
      permission is lost, and distinguish missing evidence from actual hardware removal.
- [ ] An older display with audio flags and no rich report still registers without invented capabilities. A failed
      probe does not erase the last trustworthy descriptor or block the dashboard.

## 5. Verification

Use fake provider and API tests for grant, denial, partial enumeration, reordered reports, capability loss and
recovery. Verify display A cannot report hardware for B.

## 6. Technical constraints

Derive generated clients from the backend API contract. Do not request microphone access merely to identify a panel
or upload raw OS diagnostics.
