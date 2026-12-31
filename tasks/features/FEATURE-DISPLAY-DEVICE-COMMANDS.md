# Task: Route device commands through the existing display settings owner

ID: FEATURE-DISPLAY-DEVICE-COMMANDS
Type: feature
Scope: backend
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: done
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

- [x] Map supported brightness, volume, mute, power and indicator actions to one validated write each. Both
      Displays and Devices entry points converge on one desired state and one application path.
- [x] Correlate results to the intended display, command and current session. Report rejected, timed-out,
      superseded and unconfirmed writes honestly. Persisting a preference alone is insufficient proof of physical
      application.
- [x] Reject unavailable or read-only targets and unsupported gain. Preserve local microphone privacy controls and
      OS permission boundaries. A transient wake leaves stored brightness and sleep preferences intact.
- [x] After reconnect reconcile the latest desired state only. Do not replay expired wake actions, echo
      acknowledgements as writes or let an old failure undo a newer change.

## 5. Verification

The [integration suite](../../apps/backend/src/plugins/devices-display/services/display-command.integration.spec.ts)
uses in-memory SQLite, the Devices dispatcher, Displays, DHI-3 reports, the gateway and simulated sockets.
It covers a competing admin and automation edit, reverse preparation order, per-property results, live permission
loss, a socket replacement during commit, token revocation, expired and foreign replies, offline saves, reconnect
and delayed delivery across a wall-clock change. A preference must still be within the dispatcher's answer
limit at commit and delivery, even without an intent deadline. A failed device rename cannot suppress
delivery of a committed edit. A disabled device refuses Ready so the panel can retry on the same connection
after it is enabled. DHI-7 owns the panel implementation and physical execution checks.

## 6. Technical constraints

Use PropertyCommandService and existing display-targeted delivery. Preserve source, correlation and ordering
information across both modules.

## 7. DHI-7 socket interface, version 1

Use the existing Socket.IO `command` envelope and check the `devices-display` handler result in the
acknowledgement. The outer `ok` only means the gateway dispatched the message. The backend
[transport](../../apps/backend/src/plugins/devices-display/services/display-command-transport.service.ts)
uses the socket's private room. The
[platform](../../apps/backend/src/plugins/devices-display/services/display-command.platform.ts)
routes both settings and property writes through Devices and saves preferences through Displays.

Register the execution handler **before** sending Ready. After each accepted DHI-3 report send
`DisplaysModule.DisplayCommand.Ready` with exactly these four payload fields.

```json
{
  "version": 1,
  "display_id": "06147693-6840-4101-9ae3-b560530735a4",
  "session_id": "current-socket",
  "capability_sequence": 3
}
```

Use the registration ID, current Socket.IO socket ID and accepted report sequence. Record a monotonic
start time immediately before the **first** send of Ready for that socket and sequence. A retry of the
same Ready must keep this time origin on both sides, including while its first acknowledgement is pending.
Record a new origin for a new sequence or connection. The server verifies
the token, connection and report. Repeating Ready for that sequence retries failed preference
submissions while skipping applied and in-flight commands. Ready may trigger initial execution
**before its acknowledgement**. Discard old listeners, outstanding actions and results
on disconnect. Never queue a Ready or Result message across sessions.

The server sends an `event` envelope with `event` set to `DisplaysModule.DisplayCommand.Execute`. Its
payload carries the same four fields and a single action.

```json
{
  "version": 1,
  "display_id": "06147693-6840-4101-9ae3-b560530735a4",
  "session_id": "current-socket",
  "capability_sequence": 3,
  "command_id": "28466ea1-64be-4039-9972-37187da106d2",
  "order": 7,
  "channel": "speaker",
  "property": "active",
  "value": false,
  "source": "automation",
  "timeout_ms": 5000,
  "deadline_ms": 13000
}
```

- `command_id` is a fresh UUID. `order` increases on the socket, including across capability refreshes.
  Compare competing requests per target. Direct power and logical wake/sleep compete with each other.
  Preserve the order of mute and volume changes. A level change must never enable output or input.
- `channel` is the DHI-3 identifier, including the peripheral key for an indicator such as `indicator:left`.
  `property` is the category, including `color_red` for the indicator color. Use the
  [contract types and ranges](../../docs/display-device-contract.md#evidence-and-permission-modes).
  Invert `active` only at a physical mute API.
- `source` describes the Displays entry point (`admin`, `panel` or `reconcile`), a Devices intent origin,
  or `devices` when no origin was supplied. It grants no authority. The parent intent and request ID
  stay on the backend, correlated to the target results.
- `timeout_ms` is the remaining execution budget at send time, at most 5000 ms. `deadline_ms` is the
  expiry measured in whole milliseconds from the server receiving the first Ready for this sequence.
  At receipt and **immediately before each hardware call**, including after queueing, require both
  `elapsedSinceFirstReadyMs < deadline_ms` and `elapsedSinceReceiptMs < timeout_ms`. Use the panel's own
  monotonic clock for both. The panel started its clock before the server, so the first check conservatively
  accounts for transport delay in both directions. No wall-clock synchronization is needed. A command in
  the example arriving 13 seconds after the first Ready has already expired even if its queue is empty.
  If the origin is missing or unreliable, discard the request. Report `timed_out` for expired work on a
  still-current connection. Discard stale sequences and replaced sessions.
- Keep local touch, lock policy, microphone mute, physical switches,
  local consent and OS denial authoritative. Never prompt for permissions, start capture, or simulate gain
  with output volume. Only an internal Displays request may address a microphone.

Send `DisplaysModule.DisplayCommand.Result` as a command with exactly the four header fields,
the echoed `command_id` and one `status`.

```json
{
  "version": 1,
  "display_id": "06147693-6840-4101-9ae3-b560530735a4",
  "session_id": "current-socket",
  "capability_sequence": 3,
  "command_id": "28466ea1-64be-4039-9972-37187da106d2",
  "status": "applied"
}
```

| Status | Meaning |
| --- | --- |
| `applied` | Execution succeeded. Physical readback remains unknown until independently reported via DHI-4. |
| `rejected` | The panel refused the action or its platform call failed. |
| `timed_out` | Execution exceeded the deadline. The server also expires silent requests. |
| `superseded` | A newer action replaced this request. |
| `unconfirmed` | Execution could not be established, including session loss after dispatch. |

A successful Result acknowledgement means the server accepted the correlated result, including a failure.
Only `applied` counts as execution success. Never send samples, diagnostic text or credentials in a result.
Duplicate, expired and foreign replies cannot update settings or Devices values.

### Settings and reconnect

The Displays PATCH response describes saved preferences. A stale report or a missing output capability
does not prevent saving valid settings. For a panel that has negotiated commands, enabling the microphone
or changing its gain requires a current grant. Unchanged input fields in an admin form need no grant.
Only changed preferences with a live write grant enter the Devices command path. Resubmitting unchanged
fields keeps their pending commands intact. Direct Devices writes still require admission before changing
a preference. In a partially successful batch, applied properties retain any generic readback windows
opened at admission. Displays provide authoritative readback and do not open those windows.

The corresponding Devices intent records the execution outcome separately. A failure never rolls back
a later preference. On repeated Ready, retry the latest failed preference even if it was edited after
initial sync. Skip pending or applied fields and discard a snapshot superseded by a concurrent edit.
In command mode the panel
uses `DisplaysModule.Display.Updated` to refresh its settings model only. Apply these hardware changes
only through Execute, including initial sync and the echo of a local edit. A client without Ready retains
the existing Displays path and cannot receive Devices commands.

A fresh ready session reconciles the latest permitted brightness, speaker active and volume, microphone
active and genuine input gain. A refresh on the same connection skips already applied settings that
remain supported. Wake, sleep, direct backlight power and indicator actions are transient. None of them
writes a preference or survives a reconnect.

The Displays API accepts legacy fractional percentages between 0 and 100 and rounds them to the
nearest integer, with ties rounded up. Migration 1000000000072 applies the same rule to saved brightness,
speaker volume and microphone volume. Downgrading keeps the rounded values. Direct Devices commands
still require whole percentages.
