# Registered displays in Devices

[DHI-1](../tasks/technical/TECH-DISPLAY-DEVICE-CONTRACT.md) defines the inventory and the rules for using it.
[devices.yaml](../spec/devices/devices.yaml) selects channels and permission modes.
[channels.yaml](../spec/devices/channels.yaml) supplies required properties, data types, units, ranges and enums.
The [next tasks](../tasks/epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) implement provisioning, negotiation,
reporting, execution and picker enforcement. This specification alone enables no hardware.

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

## Commands, reports and privacy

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
