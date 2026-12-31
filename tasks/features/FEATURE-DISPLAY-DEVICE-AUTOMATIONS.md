# Task: Use display properties in automations, scenes and Buddy

ID: FEATURE-DISPLAY-DEVICE-AUTOMATIONS
Type: feature
Scope: backend, admin, panel
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2069](https://github.com/FastyBird/smart-panel/issues/2069)

**DHI-9** · [Display Hardware Integration](../epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) · Depends on [DHI-5](../technical/TECH-DISPLAY-HARDWARE-SIMULATOR.md), [DHI-7](../features/FEATURE-PANEL-HARDWARE-EXECUTION.md)

## 1. Business goal

A resident can wave near the hall display to light the hall, lower screen brightness at night and wake selected
displays on a ring.

## 2. Context

Automations already supports device property triggers, comparisons, writes and buttons. Scenes and Buddy should
discover supported properties through the same device capabilities.

[`automations-architecture.md`](../../docs/automations-architecture.md) ·
[`property-command.service.ts`](../../apps/backend/src/modules/devices/services/property-command.service.ts) ·
[`hardware-inputs.md`](../../docs/hardware-inputs.md) ·
[`automations-reference-scenario.e2e-spec.ts`](../../apps/backend/test/automations-reference-scenario.e2e-spec.ts) ·
[`admin-ui-design-spec.md`](../../docs/admin-ui-design-spec.md)

## 3. Scope

**In scope**

Expose eligible properties in the existing pickers, scenes and Buddy tooling. Exercise the full event-to-command
path using the display simulator.

**Out of scope**

Custom per-brand automation nodes, changing safety rules, sending microphone content or automatic enrollment of
proximity in occupancy.

## 4. Acceptance criteria

- [x] A genuine near transition can trigger the hall light when lux is below a threshold. Registration, repeated
      reports, stale data and reconnect do not fire it.
- [x] A Night scene dims both displays to distinct targets. A ring wakes only selected displays. Leaving home can
      request sleep without changing the configured timeout.
- [x] Read-only measurements cannot be written. Unsupported controls stay out of pickers, and saved references
      behave correctly on temporary loss and permanent removal.
- [x] Buddy reports the right device and allowed state and honors permissions and confirmation rules. An
      unavailable or unconfirmed device is never reported as a successful action.

## 5. Verification

Run an automation e2e with the simulated pair, one offline target, a composite result and a denied operation. Add
picker tests and verify one action produces one physical request.

## 6. Technical constraints

Respect existing automation safety checks and the command origin. Use normal channels and actions wherever
possible. Keep local privacy restrictions in force across all entry points.

## 7. Implementation and coverage

The [paired scenario](../../docs/display-hardware-simulator.md#automations-scenes-and-buddy) covers the real
automation engine, local scenes, device command dispatch and Buddy tools. The admin uses the live hardware
view introduced by DHI-8. Picker tests cover removing obsolete events and disabling an unchanged saved
scene action offline or after the panel narrows its choices. New writes and re-enabling a saved action
require a current grant. Home state tests verify that private and stale rows do not consume page limits
and that losing a grant during a history read withholds the result. Writable target tests cover revocation
and disconnection between pages, including an empty final page, ordering and truncation.
The existing panel execution protocol handles the commands unchanged.
