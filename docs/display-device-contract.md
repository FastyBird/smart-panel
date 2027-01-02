# Registered displays in Devices

[DHI-1](../tasks/technical/TECH-DISPLAY-DEVICE-CONTRACT.md) defines the inventory and the rules for using it.
[devices.yaml](../spec/devices/devices.yaml) selects channels and permission modes.
[channels.yaml](../spec/devices/channels.yaml) supplies required properties, data types, units, ranges and enums.
DHI-2 provisions registrations and DHI-3 negotiates capabilities. The
[next tasks](../tasks/epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) implement reporting, execution and picker enforcement.

## Identity and ownership

Displays owns registration, name, space assignment and removal. Each `DisplayEntity.id` has exactly one managed
`display` device and each such device links to exactly one registration. Two identical panels in different
rooms therefore have different devices. Keep the link and device, channel and property IDs across reconnect,
token rotation, rename, room change and restore. Use the registration ID after enrollment. Never match or
transfer ownership by name, model, IP, token or placeholder MAC. Use the Devices room only for a room assignment.
Keep an unassigned or non-room display out of arbitrary rooms.

Reconcile each channel by device, category and stable peripheral identifier (one fixed key for a singleton).
Identify a property by channel and property category. Preserve references through disconnect, a failed probe,
permission loss or disabled integration. Permanent removal goes through the owning display and normal reference
cleanup. A new registration gets its own device. Limit reports and acknowledgements to that registration's
authenticated current session.

The existing single `terminal` belongs to the backend host. On a co-located reTerminal CM4, `devices-reterminal`
keeps F1–F3 and O, USR and STA LEDs, buzzer, light sensor, accelerometer and CPU temperature. Its existing
`temperature.temperature` binding and IDs stay intact. The linked display owns the screen and any independent
audio routes. Suppress overlapping probes and commands on the display. Co-location requires positive ownership
evidence. If ownership conflicts, withhold the disputed route until resolved. The companion retains its own
knob, buttons and lifecycle. Never mirror its input as an extra display button.

## Evidence and permission modes

Evaluate support **per operation**, including readback, write, event delivery and individual command values.
These states describe evidence for reconciliation. DHI-3 owns the wire format.

| Evidence | Treatment |
| --- | --- |
| `supported` | Publish only demonstrated operations, further limited by local policy and the device allowlist. |
| `unsupported` | Explicitly absent or impossible. Omit the operation. Only confirmed permanent removal starts cleanup. |
| `unavailable` | Known operation temporarily unusable. Retain identity, invalidate current availability and reject actions. |
| `permission_denied` | Access blocked by a platform or local permission. Retain identity and block that operation until a new grant and probe. |
| `unknown` | Missing, incomplete or failed probe. Create nothing on speculation and retain the last trustworthy descriptor without assuming current access. |

An older client can still register with only `audio_output_supported` and `audio_input_supported`.
They describe presence at most. Keep its existing Displays settings flow and the information channel.
Neither flags, default slider positions, screen dimensions nor a successful settings save establish readback,
command support, gain or microphone permission. A missing rich report cannot erase known hardware.
Never request microphone access for discovery.

For each display channel, `propertyPermissions` is an allowlist keyed by **property category**. Select exactly
one mode per published property. `ro` means readback, `wo` means write without readback, `rw` requires both,
and `ev` carries only occurrences. Lists express alternatives, never simultaneous grants. Shared channels keep
their ordinary requirements on devices without an allowlist. All shared required slots still apply. If the
provider cannot supply a required function, withhold that channel until it can. Information slots may be null.
Use the numeric percentage variants for display volume and charge. Narrow enum choices to supported values.
Reject invalid types, non-finite numbers, out-of-range values and unknown fields.

| Channel and property | Mode | Value and meaning |
| --- | --- | --- |
| `device_information` | ro | Only mandatory channel. Required string slots `manufacturer`, `model`, `serial_number` stay unset when unknown. Optional string hardware and firmware revisions and connection `status` from Displays. Never invent serials from addresses or use app versions as firmware. |
| `device_information.connection_type`, `device_information.link_quality` | ro | Optional known transport (`wired`, `wifi`, `zigbee`, `bluetooth`) and integer 0–100% quality. Omit uncalibrated readings. |
| `screen.state` | ro | Logical `awake`, `dimmed` or `asleep`. This remains independent of backlight power. |
| `screen.command` | wo | Transient `wake` or `sleep`. No stored value, default action or replay. |
| `screen.brightness` | ro, wo or rw | Integer 0–100%, step 1. Identify window dimming versus hardware brightness. Zero alone gives no power evidence. |
| `screen.on` | ro, wo or rw | Boolean physical backlight power, only with a real power interface. The persistent `screen_power_off` preference is a lock policy. |
| `speaker.active`, `microphone.active` | ro, wo or rw | Required boolean per audio channel. True means enabled, false means muted. Invert once at a mute API. Omit the duplicate `speaker.mute` control. |
| `speaker.volume`, `microphone.volume` | ro, wo or rw | Optional integer 0–100%, step 1, for output level or genuine input gain respectively. Independent of mute. A mute setter alone gives `active: wo` and no volume. |
| `illuminance.illuminance` | ro | Float 0–100000 lx. |
| `proximity.detected` | ro | Boolean near (true) or far (false) at the panel. Never infer motion, room occupancy or a distance from this bit. |
| `diagnostic_temperature.value` | ro | Float −40 to 125 °C per identified component. Exclude from room temperature, climate control and ambient aggregates. A thermal warning supplies no numeric sample. |
| `battery.percentage`, `battery.status` | ro | Both required. Integer 0–100%, step 1, and `ok`, `low` or `charging`. |
| `button.event`, `button.detected` | ev, ro respectively | One channel per key. Required gesture from `press`, `double_press`, `triple_press`, `long_press`, `down`, `up`. Optional boolean held state. |
| `indicator.on`, `indicator.brightness`, `indicator.color_red` | ro, wo or rw | One channel per LED. Required boolean on, optional integer 0–255 and optional color (`red`, `green`, `blue`, `yellow`, `white`, `off`). The YAML key `color` declares the existing category `color_red`. |

Only buttons, indicators and diagnostic components repeat. Each optional screen function can stand alone.
At least one must exist to expose `screen`. For example, a window-only panel can report `dimmed` and accept
brightness without supporting `on`.

## Capability negotiation v1

The [backend parser](../apps/backend/src/plugins/devices-display/display-capability-report.ts) and
[panel model](../apps/panel/lib/modules/displays/models/hardware_capabilities.dart) use the generated device
and channel specifications. Both suites exercise the [same wire example](../spec/devices/fixtures/display-capability-report-v1.json).
This exchange uses the existing Socket.IO transport. It adds no REST route or database column.

After pairing or loading its stored registration, the panel publishes when the authenticated socket connects.
It also handles a socket that is already connected. On reconnect it probes again and discards late results.
A local permission or peripheral integration can call `DisplaysModuleService.refreshCapabilities()`.
On the backend `DisplayDeviceLifecycleService.requestCapabilityRefresh(displayId)` sends
`DisplaysModule.DisplayCapabilities.Refresh` with `{"version":1}` to the current socket's private room.
Restarting the plugin also requests a fresh report from each still-connected display.

Send the Socket.IO `command` envelope with `event` set to `DisplaysModule.DisplayCapabilities.Report` and
the report as `payload`. Only a successful `devices-display` handler result in the acknowledgement confirms
acceptance. The outer `ok` alone only confirms dispatch. The panel waits up to five seconds each for discovery
and acknowledgement, independently of dashboard initialization. A failed or timed-out probe of the
whole panel sends an empty partial report. If only the Linux mixer times out, the panel keeps verified
backlight evidence and reports unknown speaker controls. In both cases the panel retries discovery after
1, 2 and 4 seconds even if the server accepts the report, then once per minute while the same connection
remains active. Verified controls stay usable between retries.
A successful probe that explicitly reports unknown hardware stops retries.
Rejections, send failures and missing acknowledgements share the same retry schedule. An explicitly
unsupported event stops retries immediately. Each attempt probes again
and uses a higher sequence. Replacing the publisher on the same socket continues that sequence.
A new refresh supersedes the pending retry. A change of display or socket, disconnection or disposal
prevents the old attempt from publishing.

| Field | Rule |
| --- | --- |
| `version` | Integer 1. The compact UTF-8 JSON payload is at most 16 KiB. Extra fields are rejected at every level. |
| `display_id`, `session_id` | Must match the display token owner and Socket.IO socket ID. The server derives both from the current authenticated connection. The engine transport ID and a previous socket ID are invalid. |
| `sequence` | Increasing integer from 1 to 2147483647 on that socket. Gaps are allowed. A new connection starts an independent sequence. |
| `complete` | Boolean. Only complete enumeration can explicitly confirm a permanent removal. Omission always means missing evidence. |
| `channels` | Array of up to 32 unique descriptors. The retained graph also has a ceiling of 32 peripherals plus the information channel. |
| Channel | `category` and 1–8 unique `properties`. Only repeatable channels take an `identifier` matching `^[a-z][a-z0-9_-]{0,23}$`. Use a stable local key without personal data, addresses or serial numbers. |
| Removal | In a complete report, replace `properties` with `"removed":true` for the specified optional channel. This runs the managed Devices cleanup, including property deletion events. Reappearance after removal creates new IDs. |
| Property | `category` and at least one of `read`, `write`, `event` with an evidence state from the table above. Use the property category even when its YAML key differs. The registration owns the mandatory information slots and connection status. |
| Enum | Supported enum functions require `values` containing 1–8 unique choices from the channel spec. Only those choices are available. Omit `values` for all other functions. |
| Brightness | Supported screen brightness requires `brightness` equal to `window` or `backlight`. No other property takes this field. |

The server checks credential ownership, revocation and expiry inside the SQLite writer. A matching live
token with a null expiry remains valid until revoked. A missing token cannot grant access. A newer sequence,
socket change or plugin stop invalidates an older write before commit. At most two reports can be in flight
per connection. A newer report that exceeds that bound suspends earlier grants. If the latest report was
refused for this reason when the queue drains, the server requests one fresh probe on the same active
session. This also covers a panel that exhausted its short retries while waiting for the structure lock.
Unknown or disallowed fields, invalid choices and stale sequences leave the current report intact.

The graph records the last demonstrated descriptors and stable IDs. A report grants access only for the
operations it positively demonstrates, including all required slots for a peripheral. A partial report can
establish a working speaker while leaving screen access unknown. A missing, unsupported, denied or unavailable
operation keeps its previous graph references and cannot authorize use. A disconnected, replaced or disabled
session has no grant. No device values are seeded by negotiation.

### Integration points for reporting and execution

- Implement [DisplayHardwareProvider](../apps/panel/lib/modules/displays/services/hardware_provider.dart)
  and inject it into `DisplaysModuleService` for additional hardware. Supply only independent display-owned
  functions. The built-in provider reports partial evidence. On Linux it checks direct backlight writability
  and ALSA Master switch and volume capabilities. Probes and brightness commands share the selected sysfs
  backlight. Each lookup rechecks its positive maximum and direct write access to `brightness`. If either
  check fails, the same lookup searches the remaining entries for a writable replacement. Local controls
  can still try sudo if necessary. A sudo-only backlight or X11 environment variable alone leaves
  brightness unknown. Android checks its window and adjustable music stream. These are write routes
  only. A microphone permission check can explain denial but cannot establish local consent or input gain.
- DHI-4 and DHI-6 use the exported
  [DisplayCapabilitiesService](../apps/backend/src/plugins/devices-display/services/display-capabilities.service.ts).
  Await `lookup(displayId, channelIdentifier, propertyCategory, operation, enumValue?)` with `read`, `write`
  or `event`. The singleton identifier is the channel category. A repeatable channel uses
  `category:identifier`, for example `button:left`. Pass the exact enum value when checking an occurrence
  or action. Reject a null result or `allowed !== true`. Inspect `evidence`, `complete`, `removed`, `format`
  and `brightness` for context. Recheck `socketId` and `sequence` after asynchronous work and before delivery.
  Validate measurement units, ranges, freshness and local policy separately. Catalog permissions alone
  cannot establish live access.

## Commands, reports and privacy

See [panel execution and the native adapter interface](display-hardware-execution.md) for session
negotiation, local privacy and the separation between applied writes and sensor observations.

- Displays owns persistent `brightness`, `speaker`, `speaker_volume`, `microphone` and `microphone_volume`.
  The booleans map directly to `active`. Both entry points converge on one validated setting and one targeted
  application via the property command path. Never store another desired value in Devices.
- The panel arbitrates transient wake, sleep, direct power and indicator requests with local touch and lock policy.
  Keep timeouts, screensaver and brightness preferences intact. Expire requests on session loss. Reconcile only
  the latest persistent preferences after reconnect.
- Devices owns reported state, availability, pending commands and correlated outcomes. A save, an accepted command
  and a fresh observation are distinct. Keep rejected, timed-out, superseded and unconfirmed results distinct.
  Leave unreadable or unknown values null. Preserve last known values with their observation time separately.
  Never feed acknowledgements back as commands or substitute schema defaults for observations.
- Local microphone mute, physical switches, consent and platform permissions take precedence even offline and during
  restore. A remote request cannot enable a locally blocked input, raise gain past local policy, trigger a permission
  prompt or start capture. Never use speaker or global gain for input. No raw audio, samples, transcripts, device
  logs, credentials or network identifiers belong in capabilities, telemetry or command results.

## Admin hardware view

Owners and administrators can open the linked device from Displays and return through the registration link
in Devices. Change the name, room, persistent preferences and registration in Displays. Devices shows managed
descriptors without generic add, edit or remove actions. Its hardware section offers only transient commands
allowed by the current panel. The property table shows the retained descriptor, which can outlive a session.
Ownership follows the `devices-display` integration type. Other integrations can select the `display`
category when adding or editing a device without transferring ownership to a registration.

Both details read `GET /plugins/devices-display/hardware/{id}` using the display registration ID. The response
contains the linked device ID, internal action targets, per-operation evidence, granted modes and command
readiness. Use the single negotiated mode only when the device allowlist and the reconciled property agree.
The UI refreshes while visible, clears access on a failed refresh and checks permissions again before sending
queued changes. If a hardware permission expires, the UI saves the other allowed changes for that registration
and marks the refused settings individually. The server validates the session, token and operation at execution time.

Measurement times use Unix milliseconds. The UI compares `fresh_until` with the server clock and elapsed time.
A previous value may remain visible with its observation time after expiry. This diagnostic history is limited
to the latest accepted scalar per property in memory. An execution result describes a particular request.
A panel that accepts brightness without reporting it has no brightness measurement. The last completed outcome
and requested value remain visible through disconnect and capability refresh. An interrupted request can remain
unconfirmed while offline. The next command session clears earlier results when the panel sends `Ready`.

## Automation, scenes and Buddy

Check support, access, availability and scope both when selecting a target and before execution. Apply normal
[automation safety](automations-architecture.md#safety-policy) and Buddy confirmation rules. Omit unavailable
operations from new choices, keep saved references and report failures honestly.

| Surface | Eligible values |
| --- | --- |
| Automation triggers and conditions | Fresh readable screen state, brightness and power, speaker, lux, proximity, battery, button held state and indicator state. Use genuine transitions for triggers. Button gestures are triggers only. |
| Automation actions and scenes | Supported writable brightness, screen power, wake or sleep, speaker enable and volume, and indicator controls. Target the linked display explicitly. |
| Buddy | Read the same fresh state and request the same permitted actions. Do not treat pending or unconfirmed application as success. |
| Restricted | Keep microphone controls and state out of all three pickers and agent tools. Only authorized display settings can request permitted changes. Reserve identifying metadata and diagnostic temperatures for device details and diagnostics. |

Use [hardware input occurrences](hardware-inputs.md) for button gestures. Deduplicate by device, channel and
source occurrence ID when present. Never cache or replay gestures. Seed a state baseline on registration or
reconnect. Repeated, stale or offline samples produce no edges. A fresh far-to-near transition can turn on a
hall light when a fresh lux reading is below the threshold.

The [shared fixtures](../spec/devices/fixtures/registered-displays.json) describe property **modes** for
mapping tests. They are independent of any registration or telemetry payload format.
