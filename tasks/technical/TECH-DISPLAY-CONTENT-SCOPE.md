# Task: Resolve pages, scene summaries and automations with their display dependencies

ID: TECH-DISPLAY-CONTENT-SCOPE
Type: technical
Scope: backend
Size: medium
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2054](https://github.com/FastyBird/smart-panel/issues/2054)

**DDS-3** · [Display Data Scoping](../epics/EPIC-DISPLAY-DATA-SCOPING.md) · Depends on [DDS-2](../technical/TECH-DISPLAY-SPACE-SCOPE.md)

## 1. Business goal

Someone in the kitchen can read an outdoor tile and run Good night without downloading the other rooms.

## 2. Context

Pages with no display list are shared. The panel filters assigned pages, scenes by primary space and automations by
owning space. A scene tile can point elsewhere and an automation can control unrelated rooms.

[`home-resolution.service.ts`](../../apps/backend/src/modules/displays/services/home-resolution.service.ts) ·
[`pages.dart`](../../apps/panel/lib/modules/dashboard/repositories/pages.dart) ·
[`scenes/service.dart`](../../apps/panel/lib/modules/scenes/service.dart) ·
[`scenes.dart`](../../apps/panel/lib/modules/scenes/repositories/scenes.dart) ·
[`automations/service.dart`](../../apps/panel/lib/modules/automations/service.dart) ·
[`automations-architecture.md`](../../docs/automations-architecture.md)

## 3. Scope

**In scope**

Combine system views with visible pages, nested cards, tiles, data sources and references contributed by each
plugin. Resolve scene and automation summaries independently of execution.

**Out of scope**

Running graphs on the display, changing the automation engine or revealing hidden source devices.

## 4. Acceptance criteria

- [x] Honor shared and explicitly targeted pages, order, home selection and signage rules. Include dependencies
      from device-detail pages, preview tiles, channel data sources and scene tiles.
- [x] Include room scenes, explicitly referenced scenes and Entry house-mode choices under the current enabled and
      triggerable rules. Keep the information needed for confirmed, partial and unconfirmed composite results.
- [x] Return only the relevant automation summaries, including disabled ones that can be enabled. Keep graphs,
      action targets and unrelated device state on the server.
- [x] Deduplicate repeated references, terminate cycles and bound unknown or broken references. Changes to
      assignment, content or visibility change the resolved set.

## 5. Verification

Test nested references to an outdoor channel and a scene that controls the entire house. Remove a tile, disable a
scene, move an automation and check both panels' resulting sets.

## 6. Technical constraints

Use existing page and plugin registrations. A reference can select only resources already allowed for that caller.
Avoid traversing an automation graph to populate a panel.

## 7. Backend handoff

`DashboardModule` exports [DisplayContentScopeService](../../apps/backend/src/modules/dashboard/services/display-content-scope.service.ts).
Call `resolve(displayId)` with the authenticated display ID. For Master detail pass `{ masterRoomId }` as the
second argument. DDS-2 reloads the assignment and validates the room. Keep authorization at the command boundary.

- DDS-4 takes the sorted, unique `deviceIds` from [DisplayContentScope](../../apps/backend/src/modules/dashboard/services/display-content-scope.ts).
  They combine system devices with validated dashboard dependencies. Recheck visibility at hydration.
  `content.channels` records the readable device, channel and property paths of channel data sources.
  Keep the original `doorbellDeviceIds` rule for ring delivery.
- DDS-5 should use `content.pageIds` in order, `home`, `cardIds`, `tileIds` and `dataSourceIds` when assembling the
  snapshot. Loading every child of an admitted parent would restore excluded references. The dashboard type
  mappings declare one dependency per row. Only the fixed page, card, tile and source ownership paths are
  followed. Unknown, disabled or broken contributions drop their branch. Counts in `unavailable` omit target IDs.
- `content.scenes` combines runnable system choices and visible scene tiles. For DDS-7, `requiresActionResults`
  selects composite dispatch even when the target device is outside the display. An acknowledgement alone leaves
  that result unconfirmed. Keep the existing action results and composite statuses for confirmed and partial
  outcomes. Scene execution and command feedback remain separate from selection.
- `content.automations` uses the existing graph-free summary query by owning space, including disabled entries.
  The resolver adds no transport, snapshot revision or persistence.

## 8. Local verification

From `apps/backend` with generated channel and device specs, run
`pnpm exec jest --runInBand --testTimeout=60000 --runTestsByPath src/modules/dashboard/services/display-content-scope.integration.spec.ts src/modules/displays/services/display-space-scope.integration.spec.ts`.
The [SQLite suite](../../apps/backend/src/modules/dashboard/services/display-content-scope.integration.spec.ts)
uses the DDS-1 home and real space and dashboard registrations. Replacing the outdoor detail page with a card
and a tile referencing the outdoor channel took 18 SQL queries for the kitchen. Fifty tiles with the same
dependency also took 18 queries. At 301 tiles the second batch of parent IDs brought the count to 19.
These counts include DDS-2 selection and exclude fixture setup, device hydration and transport.
