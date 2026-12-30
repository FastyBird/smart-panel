# Task: Route device commands through the existing display settings owner

ID: FEATURE-DISPLAY-DEVICE-COMMANDS
Type: feature
Scope: backend
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: planned
Priority: P0
Created: 2026-12-30
GitHub: [#2066](https://github.com/FastyBird/smart-panel/issues/2066)

**DHI-6** · [Display Hardware Integration](../epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) · Depends on [DHI-3](../features/FEATURE-DISPLAY-CAPABILITY-REPORT.md)

## 1. Business goal

Changing a speaker or screen from a scene has the same result as using the display settings.

## 2. Context

The admin already edits display preferences. An independent writable copy on a managed device could diverge or
issue each physical change twice.

[`property-command.service.ts`](../../apps/backend/src/modules/devices/services/property-command.service.ts) ·
[`displays.service.ts`](../../apps/backend/src/modules/displays/services/displays.service.ts) ·
[`useDisplayLiveSettings.ts`](../../apps/admin/src/modules/displays/composables/useDisplayLiveSettings.ts) ·
[`websocket.gateway.ts`](../../apps/backend/src/modules/websocket/gateway/websocket.gateway.ts)

## 3. Scope

**In scope**

Connect writable properties to the normal property command path, a single settings owner and targeted execution
acknowledgements. Define transient wake and sleep separately from persistent settings.

**Out of scope**

Changing the generic command ordering model, storing preferences twice or sending commands to every panel.

## 4. Acceptance criteria

- [ ] Map supported brightness, volume, mute, power and indicator actions to one validated write each. Both
      Displays and Devices entry points converge on one desired state and one application path.
- [ ] Correlate results to the intended display, command and current session. Report rejected, timed-out,
      superseded and unconfirmed writes honestly. Persisting a preference alone is insufficient proof of physical
      application.
- [ ] Reject unavailable or read-only targets and unsupported gain. Preserve local microphone privacy controls and
      OS permission boundaries. A transient wake leaves stored brightness and sleep preferences intact.
- [ ] After reconnect reconcile the latest desired state only. Do not replay expired wake actions, echo
      acknowledgements as writes or let an old failure undo a newer change.

## 5. Verification

Use two fake sockets and backend command tests for competing admin and automation writes, a delayed failure,
duplicate acknowledgements, offline delivery and cross-display replies.

## 6. Technical constraints

Use PropertyCommandService and existing display-targeted delivery. Preserve source, correlation and ordering
information across both modules.
