# Task: Resolve system views and targets for each display assignment

ID: TECH-DISPLAY-SPACE-SCOPE
Type: technical
Scope: backend
Size: medium
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: planned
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

- [ ] Read the current assignment from the server. An unassigned display gets setup and explicitly applicable
      shared content only, with no implicit whole-house device list.
- [ ] Cover room devices, explicit roles and cross-room targets, zone membership with deduplication, Master
      summaries and drill-down needs, Entry locks and house modes, and the signage board.
- [ ] Preserve required security, energy and enabled doorbell behavior independently of room membership. A signage
      board gains no extra navigable pages.
- [ ] Treat hidden virtual sources as internal. Keep the exposed replacement, and surface unavailable references
      without widening scope. Unknown space types have a bounded result.

## 5. Verification

Use table-driven Jest tests for every assignment, including an empty room, a room in two zones, a disabled plugin
and a reassignment. Verify both inclusion and exclusion.

## 6. Technical constraints

Keep existing space ownership and home resolution semantics. Compute the result in batches and do not infer
permissions from the space name.
