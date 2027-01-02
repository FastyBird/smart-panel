# Display sensor reporting

[DHI-4](../tasks/features/FEATURE-DISPLAY-SENSOR-REPORTING.md) carries observations for the
[registered display](display-device-contract.md). A display token, a current socket and an accepted
capability revision are required. The server resolves the linked device and property from that registration.
Each incoming reading needs a live read grant. A gesture needs a live event grant for its exact value.

For a reproducible example of registration, reporting, automation triggers and targeted commands, run the
[two-display simulator](display-hardware-simulator.md) with `pnpm run test:display-hardware`.

## Reporting from the panel

Implement [DisplayTelemetryProvider](../apps/panel/lib/modules/displays/services/telemetry_provider.dart)
and pass it as the hardware provider to `DisplaysModuleService`. Its `probe()` supplies capabilities.
Each `observe()` subscription starts with **new local measurements** of current state and listens for
subsequent measurements and physical gestures. Keep the hardware sampling rate independent of network
delivery. A repeated measurement keeps its actual new observation time. Never feed an old snapshot, a
server event, a settings update or a command result into this stream. On a permission or peripheral
change call `refreshCapabilities()`. On measurement failure withhold the reading.

The platform fallback grants no sensor stream. [AWP-3](../tasks/features/FEATURE-ANDROID-DISPLAY-PERIPHERALS.md)
provides the Android implementation in [#2120](https://github.com/FastyBird/smart-panel/pull/2120).
Include it when testing physical light, proximity and battery readings. Keep models without usable
evidence unavailable.

The existing capability request stays unchanged. Its successful `devices-display` handler acknowledgement
includes `data.accepted_at`, the server's Unix time in milliseconds when the grant became current.
The panel accepts measurements taken from local acknowledgement receipt onward. Without a positive
integer grant timestamp, it leaves sensor reporting off.

Capability and telemetry acknowledgements can also carry `data.received_at` and `data.sent_at` in
server milliseconds. The panel measures both ends locally. Taking the midpoint of the possible offsets
estimates transport delay while excluding time spent processing the request on the server.

```text
low  = sent_at − local ACK receipt time
high = received_at − local request time
estimated server time = local measurement time + low + floor((high − low) / 2)
```

An outbound delay can shift the midpoint ahead of the gateway. At dispatch, the panel caps
the estimate using the last confirmed server send time and monotonic time since local receipt.
Allow one millisecond of relative drift for every two full seconds without a tighter timing
sample (500 ppm), up to one second. This leaves room in the five-second freshness window
after a long silence. A tighter reply resets the allowance. A slow return path cannot move
the bound backwards. The grant time anchors older servers. This keeps the
first gesture valid even if it arrives immediately. A slow return path can make a new observation
appear older until the next acknowledgement tightens the estimate.

The original measurement time survives queuing and coalescing. A tighter interval, detected drift or
30 seconds since the last estimate allows a new reference. Even a rejected report can supply timing
for the next measurement. A gateway providing only `accepted_at` uses the conservative offset from
local ACK receipt. Asymmetric delays can still bias the estimate. Both sides reject future, expired
and pre-grant observations. The panel checks its own wall clock against monotonic elapsed time
when processing observations. If the clock moves backwards or falls more than one second behind
the expected time since the grant, the panel requests a fresh grant on the same socket. It drops
the triggering observation and all pending work, including delayed sends. A delayed sensor
timestamp alone never triggers a refresh. Reporting resumes with new measurements after the ACK.

The panel also checks gateway timing on accepted and refused reports. It requests a fresh grant
if the gateway received the report before the grant, sent its reply before receiving the report,
or received it more than one millisecond before the drift-adjusted bound at dispatch. Comparing at dispatch
allows for processing and return delays. The new grant keeps the socket's gesture history and rate
limit. Its first live measurement establishes a baseline without firing a transition. A revalidated
live measurement can replace a timestamp that is now in the gateway's future, including after a
cold storage read. If the cached value is unchanged, the accepted measurement corrects its update
time and starts a fresh period at that value without emitting a scalar change. Older measurements
within the grant still fail ordering checks.

An acknowledgement can lower the clock estimate while later measurements are queued. For each
channel and property in the current capability revision, the panel remembers the local measurement
time and the last `observed_at` the gateway could have accepted. A refusal leaves this boundary
unchanged. A missing reply or transport error advances it because the gateway may already have
received the measurement. Only a confirmed delivery can suppress a repeat. Gestures are never retried.

The panel discards older local samples and checks the grant boundary before applying this minimum.
Distinct gestures and changes can share a millisecond. A later repeat needs a newer timestamp.
After a missing reply, either state could be current, so a later reading also needs a newer timestamp.
If the next millisecond has not yet been reached, the panel waits and checks freshness again.

## Telemetry envelope

Use the Socket.IO `command` envelope with `event` set to `DisplaysModule.DisplayTelemetry.Report`.
Its `payload` contains one [observation](../spec/devices/fixtures/display-telemetry-v1.json).
Only the `devices-display` handler's `success` confirms acceptance.

| Field | Meaning |
| --- | --- |
| `version` | Integer 1 |
| `display_id`, `session_id` | Assertions matching the authenticated display and its Socket.IO socket |
| `capability_sequence` | Current accepted capability revision on this socket |
| `sequence` | Strictly increasing per revision, 1 through 2147483647, gaps allowed |
| `observed_at` | Integer server-clock epoch milliseconds, less than five seconds old through admission |
| `quality` | Only `good` |
| `channel`, `property` | Channel identifier and property category as below |
| `value`, `unit` | Native typed value and exact unit, including explicit null for unitless values |
| `occurrence_id` | Mandatory only for gestures. A distinct decimal string of 1–20 digits or a lowercase UUID per source occurrence. Keep IDs unique across reconnects. |

| Channel | Property | Value | Unit |
| --- | --- | --- | --- |
| `illuminance` | `illuminance` | 0–100000 | `lx` |
| `diagnostic_temperature:cpu` | `value` | −40 to 125 | `°C` |
| `battery` | `percentage` | integer 0–100 | `%` |
| `battery` | `status` | `ok`, `low`, `charging` | null |
| `proximity` or `button:left` | `detected` | boolean near or held | null |
| `button:left` | `event` | negotiated [gesture](hardware-inputs.md) | null |
| `device_information` | `link_quality` | calibrated integer 0–100 | `%` |
| `device_information` | `connection_type` | `wired`, `wifi`, `zigbee`, `bluetooth` | null |

Replace `cpu` and `left` with the declared peripheral identifiers. All enums are narrowed by the active
grant. Extra fields are rejected. Keep audio data, network names and addresses, credentials and logs
out of every observation.

## Cadence, availability and inputs

The panel sends the first value promptly and keeps the latest changed lux reading per 500 ms window.
Component temperature and link quality use two seconds. An unchanged value can confirm freshness
after ten seconds only if another measurement arrives. Only a successful acknowledgement suppresses
identical state reports. Adjacent identical pending states keep the newest measurement. Near/far changes
and button presses retain order. The publisher permits one send in flight and 64 waiting observations.
A full queue drops the new item. There is no offline queue or gesture retry. The panel paces attempts
to 64 per second across capability refreshes and module reloads on the same socket, rechecking age before
each send. Sequence numbers order changed readings within a single millisecond. Another report of the
same state at that timestamp is a duplicate.
The backend independently limits each socket to 64 attempts per second and 32 pending reports.
Both sides use monotonic elapsed time for pacing so a clock correction cannot reset or stall the limit.

Devices prepares the reading locally and rechecks the credential before publishing the sample.
At acceptance, Devices determines whether the previous reading was still live and publishes the
value change to automations before waiting for history storage. An expiry or revocation during
the write withdraws live access. The accepted transition fires once and the point stays in history.
Only accepted samples can reach the history queue or shared storage.

Devices records live evidence separately from scalar changes. A reading expires 30 seconds from
observation, earlier on loss of authority. Disconnect, an invalidated grant or expiry withdraws current
state and cancels pending automation durations. Conditions and duration timers check the latest
measurement's lease before using it. A repeated measurement can renew the lease without restarting
the timer. Once a clock correction invalidates a reading, changing the clock back cannot revive it.
Stored history cannot restore live evidence. The first
new value can satisfy a pending wait for a target state. It cannot establish an edge across the gap.
Threshold watches retain their hysteresis state. Unfinished durations restart from the fresh reading
and completed durations stay latched until the value leaves the target band. A button occurrence uses
the normal input service and has no stored value. The backend remembers accepted channel and
occurrence ID pairs for the entire socket session, including capability refreshes.

The backend accepts up to 65,536 distinct pairs per socket. The acknowledgement for the final
accepted gesture includes `data.renew_session: true`. If that reply is lost, the backend repeats
the flag on subsequent telemetry acknowledgements, including accepted sensor readings and rejected
gestures. The flag is independent of the delivery result. Further gestures on that socket are refused.

The panel renews only the live connection that received the flag. It discards queued observations,
reconnects with the same credential and negotiates a fresh grant. No gesture is retried. Late replies
from an old publisher cannot disconnect the new socket.
