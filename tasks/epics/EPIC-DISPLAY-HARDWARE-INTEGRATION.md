# Task: Display Hardware Integration

ID: EPIC-DISPLAY-HARDWARE-INTEGRATION
Type: epic
Scope: spec, backend, panel, admin, docs
Size: large
Parent: (none)
Status: planned
Priority: P0
Created: 2026-12-30
GitHub: [#2049](https://github.com/FastyBird/smart-panel/issues/2049) · [Display Hardware Integration](https://github.com/FastyBird/smart-panel/milestone/24) milestone

Expose each registered display through Devices, including its supported sensors and controls.

## 1. Business goal

A resident can use the panel itself in the same scene and automation editor as a lamp or a sensor. A hand
approaching the hall display at night can turn on a nearby light. A scene can lower that display's volume
without changing a second display in the bedroom.

## 2. Context

[Displays](../../apps/backend/src/modules/displays/entities/displays.entity.ts) already owns registration,
assignment, brightness and audio settings. The [panel](../../apps/panel/lib/modules/displays/module.dart) applies
those settings. [Devices](../../spec/devices/devices.yaml) has a terminal category, currently designed around
one physical backend host. The [reTerminal plugin](../../apps/backend/src/plugins/devices-reterminal/devices-reterminal.plugin.ts)
reads local hardware. A display-only Pi or an Android panel may be in another room, on another machine.

## 3. Scope

Give each registered display a stable managed device in Devices. Preserve one owner per setting and one route
for physical writes. A display declares supported functions, supplies readings and acknowledges commands.
The backend reconciles those with the linked device. DHI-1 records the category and channel decisions before
schema work. The preferred approach is a dedicated display category with reused channels if the local terminal
contract would otherwise change.

| Concern | Owner and behavior |
| --- | --- |
| Registration and room | Displays owns identity and assignment. Reconnects preserve references. |
| Capabilities | Each client reports evidence for its own hardware and updates it after permission changes. |
| Desired settings | Existing display settings remain authoritative for persistent preferences. |
| Physical state | Devices exposes readings, pending writes, acknowledged outcomes and availability. |
| Local safety | Touch wake, local mute and platform permission checks continue offline. |
| Automation | Use existing events, property commands, scene execution and safety policies. |
| Diagnostics | Separate last known measurements and freshness from availability. Keep chip heat out of climate control. |

Cover the screen, speaker, microphone, lux, proximity, diagnostic temperature, battery, buttons and indicators
where supported. Hardware inputs are optional. A dimmed window does not prove that the backlight is off.
A nearby hand does not establish room occupancy. The microphone channel exposes allowed controls and state only.

Keep the [companion display](EPIC-COMPANION-DISPLAY.md) and local host lifecycles independent. Exclude live
screen mirroring, vendor firmware changes, raw audio transport over telemetry and unverified sensor claims.

## 4. Acceptance criteria

- [ ] Existing installations and newly paired clients converge on one managed device per registration without
      duplicating co-located host peripherals.
- [ ] Two simulated displays expose different capabilities. Reconnect, restored configuration and temporary sensor
      loss preserve references. Removal follows the normal cleanup rules.
- [ ] The device detail and display settings agree on supported controls. Reported values and command failures
      remain distinguishable from desired settings.
- [ ] Demonstrate proximity plus light as an automation trigger and condition, speaker or brightness in a scene,
      targeted wake, and an unavailable target in Buddy.
- [ ] Neither reconnect nor cached values create false triggers. One display cannot impersonate another or defeat
      local microphone restrictions.

## 5. Tasks

| ID | Issue | Task | Scope | Size | Depends on | Status |
| --- | --- | --- | --- | --- | --- | --- |
| DHI-1 | [#2061](https://github.com/FastyBird/smart-panel/issues/2061) | [Define how registered displays expose device channels](../technical/TECH-DISPLAY-DEVICE-CONTRACT.md) | spec, backend, admin, panel, docs | medium | — | planned |
| DHI-2 | [#2062](https://github.com/FastyBird/smart-panel/issues/2062) | [Link a managed device to each registered display](../features/FEATURE-DISPLAY-DEVICE-LIFECYCLE.md) | backend | medium | [DHI-1](../technical/TECH-DISPLAY-DEVICE-CONTRACT.md) | planned |
| DHI-3 | [#2063](https://github.com/FastyBird/smart-panel/issues/2063) | [Negotiate hardware capabilities on registration and reconnect](../features/FEATURE-DISPLAY-CAPABILITY-REPORT.md) | backend, panel | medium | [DHI-2](../features/FEATURE-DISPLAY-DEVICE-LIFECYCLE.md) | planned |
| DHI-4 | [#2064](https://github.com/FastyBird/smart-panel/issues/2064) | [Publish fresh display sensor values and input events through Devices](../features/FEATURE-DISPLAY-SENSOR-REPORTING.md) | backend, panel | medium | [DHI-3](../features/FEATURE-DISPLAY-CAPABILITY-REPORT.md) | planned |
| DHI-5 | [#2065](https://github.com/FastyBird/smart-panel/issues/2065) | [Simulate two displays and their hardware without a physical panel](../technical/TECH-DISPLAY-HARDWARE-SIMULATOR.md) | backend, panel | medium | [DHI-4](../features/FEATURE-DISPLAY-SENSOR-REPORTING.md) | planned |
| DHI-6 | [#2066](https://github.com/FastyBird/smart-panel/issues/2066) | [Route device commands through the existing display settings owner](../features/FEATURE-DISPLAY-DEVICE-COMMANDS.md) | backend | medium | [DHI-3](../features/FEATURE-DISPLAY-CAPABILITY-REPORT.md) | planned |
| DHI-7 | [#2067](https://github.com/FastyBird/smart-panel/issues/2067) | [Apply display device commands and report actual outcomes](../features/FEATURE-PANEL-HARDWARE-EXECUTION.md) | panel | medium | [DHI-6](../features/FEATURE-DISPLAY-DEVICE-COMMANDS.md) | planned |
| DHI-8 | [#2068](https://github.com/FastyBird/smart-panel/issues/2068) | [Show linked hardware, availability and controls in the admin](../features/FEATURE-DISPLAY-DEVICE-ADMIN.md) | admin, backend | medium | [DHI-4](../features/FEATURE-DISPLAY-SENSOR-REPORTING.md), [DHI-6](../features/FEATURE-DISPLAY-DEVICE-COMMANDS.md) | planned |
| DHI-9 | [#2069](https://github.com/FastyBird/smart-panel/issues/2069) | [Use display properties in automations, scenes and Buddy](../features/FEATURE-DISPLAY-DEVICE-AUTOMATIONS.md) | backend, admin, panel | medium | [DHI-5](../technical/TECH-DISPLAY-HARDWARE-SIMULATOR.md), [DHI-7](../features/FEATURE-PANEL-HARDWARE-EXECUTION.md) | planned |
| DHI-10 | [#2070](https://github.com/FastyBird/smart-panel/issues/2070) | [Verify multi-display hardware lifecycle and document device support](../technical/TECH-DISPLAY-HARDWARE-ACCEPTANCE.md) | backend, admin, panel, docs | medium | [DHI-8](../features/FEATURE-DISPLAY-DEVICE-ADMIN.md), [DHI-9](../features/FEATURE-DISPLAY-DEVICE-AUTOMATIONS.md), [DDS-8](../technical/TECH-PANEL-SCOPE-RECONCILIATION.md) | planned |

## 6. Delivery and verification

DHI-1 through DHI-3 establish the contract and lifecycle. Reporting and command handling can then proceed
independently. Use DHI-5 to drive integration tests without hardware. DHI-10 adds the shared
[scoping fixture](EPIC-DISPLAY-DATA-SCOPING.md) once scoped refresh is available. The
[Android pilot](EPIC-ANDROID-WALL-PANEL-SUPPORT.md) provides separate evidence for real peripherals.

Follow the [hardware input rules](../../docs/hardware-inputs.md) and
[automation architecture](../../docs/automations-architecture.md). Use incremental migrations and regenerate
the device specs and API clients from their sources. Apply the
[admin](../../docs/admin-ui-design-spec.md) and [display](../../docs/display-ui-design-spec.md) design systems.
