# Task: Resolve system views and targets for each display assignment

ID: TECH-DISPLAY-SPACE-SCOPE
Type: technical
Scope: backend
Size: medium
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2053](https://github.com/FastyBird/smart-panel/issues/2053)

**DDS-2** · [Display Data Scoping](../epics/EPIC-DISPLAY-DATA-SCOPING.md) · Depends on [DDS-1](../technical/TECH-DISPLAY-SCOPE-FIXTURES.md)

## 1. Business goal

A room display receives its own controls while an entrance panel still shows the locks and modes it needs.

## 2. Context

DisplayEntity points to a space. Deck builders, space plugins and home page selection already decide which views
exist. A device's room alone cannot describe a zone, entry or whole-house view.

[`displays.entity.ts`](../../apps/backend/src/modules/displays/entities/displays.entity.ts) ·
[`home-resolution.service.ts`](../../apps/backend/src/modules/displays/services/home-resolution.service.ts) ·
[`deck_builder.dart`](../../apps/panel/lib/modules/deck/services/deck_builder.dart) ·
[`entry_overview.dart`](../../apps/panel/lib/plugins/spaces-synthetic-entry/presentation/system_pages/entry_overview.dart) ·
[`master_overview.dart`](../../apps/panel/lib/plugins/spaces-synthetic-master/presentation/system_pages/master_overview.dart)

## 3. Scope

**In scope**

Build a backend resolver for a registered display, its system views, required summaries, spaces, device roles,
targets and domain bindings. Let space plugins contribute their own requirements.

**Out of scope**

Resolving dashboard content, changing layouts or authorizing new actions.

## 4. Acceptance criteria

- [x] Read the current assignment from the server. An unassigned display gets setup and explicitly applicable
      shared content only, with no implicit whole-house device list.
- [x] Cover room devices, explicit roles and cross-room targets, zone membership with deduplication, Master
      summaries and drill-down needs, Entry locks and house modes, and the signage board.
- [x] Preserve required security, energy and enabled doorbell behavior independently of room membership. A signage
      board gains no extra navigable pages.
- [x] Treat hidden virtual sources as internal. Keep the exposed replacement, and surface unavailable references
      without widening scope. Unknown space types have a bounded result.

## 5. Verification

Use table-driven Jest tests for every assignment, including an empty room, a room in two zones, a disabled plugin
and a reassignment. Verify both inclusion and exclusion.

## 6. Technical constraints

Keep existing space ownership and home resolution semantics. Compute the result in batches and do not infer
permissions from the space name.

## 7. Backend handoff

The [resolver](../../apps/backend/src/modules/displays/services/display-space-scope.service.ts) is exported by
`DisplaysModule`. Call `DisplaySpaceScopeService.resolve(displayId)` with the authenticated display ID. For Master
detail, pass `{ masterRoomId }` as the second argument. The resolver reloads the assignment and checks the
space plugin on each call. The optional room must be in the current Master overview. Space names,
client-provided assignments and scene execution targets play no part in selection. Existing authentication
and command authorization still apply.

The [internal contract](../../apps/backend/src/modules/displays/services/display-space-scope.ts) separates
the system device set from setup choices, summary requirements and page candidates.

- DDS-3 can consume `content.pageIds` in home resolution order, `content.home`, `content.scenes` and
  `content.automationSpaceIds`. Apply content visibility and triggerability before expanding references.
  The outdoor and porch page dependencies and the Lights off scene in DDS-1 belong to that step.
- Room membership uses direct assignment. Floor zones use child rooms and other zones use explicit device
  links. The home-control plugin adds validated role targets and checks media slots against endpoints derived
  from visible members. A broken reference identifies the affected configuration without naming a hidden source.
- Master asks for room summaries and online totals. Only an opened room contributes detail. Entry adds locks
  and house-mode choices to the shared security inputs. Room energy replaces the standalone energy view
  when a local energy channel exists. The standalone view remains conditional on the panel's support check.
- Signage gets only its board and permitted overlays. Unassigned displays get picker room IDs and applicable
  page candidates. Missing or disabled space owners contribute no navigation. Use `doorbellDeviceIds` for
  rings, since a local or camera-equipped bell may still be visible with overlays disabled.

No production transport consumes this result yet. Snapshot consistency, content hydration and event routing
belong to subsequent tasks.

## 8. Local verification

From `apps/backend` with generated device and channel specs, run
`pnpm exec jest --runInBand --testTimeout=60000 --runTestsByPath src/modules/displays/services/display-space-scope.integration.spec.ts`.
The [SQLite suite](../../apps/backend/src/modules/displays/services/display-space-scope.integration.spec.ts)
uses the DDS-1 home and real space plugin registrations. It compares both displays, checks reassignment
and rejects a room detail request outside Master or outside its server-derived room list.

The kitchen resolution took seven SQL queries with both six and fifty unhidden devices in the DDS-1 home.
Moving the extra 44 study sensors into the kitchen kept the count at seven. Adding 300 more kitchen devices
crossed the 300-ID structure batch boundary and took eight queries. Counts cover selection only. They exclude
fixture setup and subsequent device, content and summary reads.
