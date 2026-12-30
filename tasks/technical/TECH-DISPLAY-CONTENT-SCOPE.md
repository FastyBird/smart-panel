# Task: Resolve pages, scene summaries and automations with their display dependencies

ID: TECH-DISPLAY-CONTENT-SCOPE
Type: technical
Scope: backend
Size: medium
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: planned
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

- [ ] Honor shared and explicitly targeted pages, order, home selection and signage rules. Include dependencies
      from device-detail pages, preview tiles, channel data sources and scene tiles.
- [ ] Include room scenes, explicitly referenced scenes and Entry house-mode choices under the current enabled and
      triggerable rules. Keep the information needed for confirmed, partial and unconfirmed composite results.
- [ ] Return only the relevant automation summaries, including disabled ones that can be enabled. Keep graphs,
      action targets and unrelated device state on the server.
- [ ] Deduplicate repeated references, terminate cycles and bound unknown or broken references. Changes to
      assignment, content or visibility change the resolved set.

## 5. Verification

Test nested references to an outdoor channel and a scene that controls the entire house. Remove a tile, disable a
scene, move an automation and check both panels' resulting sets.

## 6. Technical constraints

Use existing page and plugin registrations. A reference can select only resources already allowed for that caller.
Avoid traversing an automation graph to populate a panel.
