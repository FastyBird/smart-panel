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

The existing capability request stays unchanged. Its successful `devices-display` handler acknowledgement
includes `data.accepted_at`, the server's Unix time in milliseconds when the grant became current.
The panel records its local clock when that acknowledgement arrives. Without a positive integer timestamp
the panel can still negotiate capabilities but leaves sensor reporting off.

For each subscription the panel computes the following timestamp, retaining the original capture time
through queuing and coalescing.

```text
observed_at = accepted_at + floor((local measurement time − local ACK receipt time) in milliseconds)
```

This cancels a steady difference between panel and server clocks. ACK transit time counts against the
five-second age budget. Both sides reject future observations and measurements that predate their
respective grant boundary. A large clock step, accumulated drift or excessive delay can cause rejection.
Refresh capabilities to establish another clock reference. Discard all pending work on disconnect or
refresh. Never translate an observation from a previous subscription using the new reference.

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
after ten seconds only if another measurement arrives. Near/far changes and button presses retain order.
The publisher permits one send in flight and 64 waiting observations. A full queue drops the new item.
There is no offline queue or gesture retry. The backend accepts up to 64 attempts per one-second window
and 32 pending reports per socket. An overloaded or expired report is rejected.

Devices records live evidence separately from scalar changes. A reading expires 30 seconds from
observation, earlier on loss of authority. Disconnect, an invalidated grant or expiry withdraws current
state and cancels pending automation durations. Stored history cannot restore live evidence. The first
new value seeds the tracker silently even if it differs from the previous session. Subsequent transitions
can fire. A button occurrence uses the normal input service and has no stored value. The backend also
retains the last 512 channel and occurrence ID pairs on this socket to reject redelivery.
