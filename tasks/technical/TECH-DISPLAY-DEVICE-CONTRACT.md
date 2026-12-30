# Task: Define how registered displays expose device channels

ID: TECH-DISPLAY-DEVICE-CONTRACT
Type: technical
Scope: spec, backend, admin, panel, docs
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: planned
Priority: P0
Created: 2026-12-30
GitHub: [#2061](https://github.com/FastyBird/smart-panel/issues/2061)

**DHI-1** · [Display Hardware Integration](../epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) · Can start independently

## 1. Business goal

Two identical displays in different rooms can appear as distinct devices alongside the machine running the backend.

## 2. Context

The terminal category describes a single local host. The reTerminal plugin reads local peripherals. Remote displays
already have a stable registration, room assignment and audio settings.

[`devices.yaml`](../../spec/devices/devices.yaml) ·
[`channels.yaml`](../../spec/devices/channels.yaml) ·
[`devices-reterminal.plugin.ts`](../../apps/backend/src/plugins/devices-reterminal/devices-reterminal.plugin.ts) ·
[`displays.entity.ts`](../../apps/backend/src/modules/displays/entities/displays.entity.ts) ·
[`hardware-inputs.md`](../../docs/hardware-inputs.md)

## 3. Scope

**In scope**

Record device identity, capability and property ownership rules. Extend the declarative specs and generated
mappings for remote display hardware where required.

**Out of scope**

Replacing the local reTerminal plugin, exposing a companion knob twice or collecting sound samples.

## 4. Acceptance criteria

- [ ] Document a one-to-one link to the registered display. Prefer a separate display category if extending
      terminal would break the one-host rule. Include a co-located host/display example with one owner per
      peripheral.
- [ ] Map device information, screen state, brightness, speaker, microphone, lux, proximity, diagnostic
      temperature, battery, buttons and indicators. Reuse channel types where semantics match and state units,
      bounds, permissions and event versus state behavior.
- [ ] Distinguish supported, unavailable, permission-denied and unknown capabilities. Screen dimming, logical sleep
      and physical backlight power must be distinguishable. Proximity does not imply room occupancy.
- [ ] Define the single owner of persistent preferences, transient wake requests and reported state. Document which
      values can appear in automation, scene and Buddy pickers, including microphone restrictions.
- [ ] Validate specs and regenerate affected outputs from source. Add fixtures for an audio-only display, a
      sensor-equipped display and a co-located reTerminal.

## 5. Verification

Run spec validation and generation, then check backend, admin and panel mappings for all three fixtures. Confirm
existing terminal data still loads.

## 6. Technical constraints

Keep diagnostic chip temperature separate from room climate readings. Avoid made-up hardware values, especially
when an API can set mute but cannot read or set gain.
