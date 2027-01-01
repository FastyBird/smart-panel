# Display data acceptance (DDS-9)

Run from the repository root with Node 24, pnpm 10, Flutter 3.41.5, installed backend and panel packages,
generated backend specs and a matching generated Flutter client and specs. On a bootstrapped checkout
refresh ignored outputs as described in [snapshot verification](display-snapshot.md#verification).

```sh
bash apps/backend/test/fixtures/display-scope/acceptance.sh
```

The [runner](../apps/backend/test/fixtures/display-scope/acceptance.sh) runs Jest and Flutter serially.
It needs loopback for Socket.IO. It creates temporary synthetic databases, configuration and captures,
and removes them at exit. Only keep the aggregate `DDS-9` lines. No paired display, external storage,
live command or installation credentials are required.

## Comparable measurements

The [scaled test](../apps/backend/test/display-scope-acceptance.e2e-spec.ts) seeds the
[DDS-1 home](../apps/backend/test/fixtures/display-scope/home.ts) with 50 visible devices, 150 visible
channels and one hidden physical source. Both profiles explicitly open the shared outdoor page. This
pins the same first view even though the legacy and scoped decks choose automatic home pages differently.
Fastify serves both sets of authenticated routes from the same SQLite database. The legacy and opted-in
Socket.IO clients and an admin receive the same publications. Flutter consumes fresh captures from this
run, including ready frames and the status watermark.

[Flutter](../apps/panel/tool/display_scope_acceptance.dart) starts timing the cold read before the profile
GET and stops when the captured battery reading is available and the initialized deck exposes its start
item. Both implementations must open the outdoor page with the expected 18.5 °C reading, all assigned
pages and both levels of controls. Each trial uses fresh repositories. One warm-up pair precedes five
measured pairs in alternating order. Refresh and
reconnect use the same repositories as that trial's cold read. Their times cover one cycle through the
updated deck. Times are medians, with individual microsecond samples printed for inspection. No timing
threshold gates acceptance.

- Cold includes profile and weather configuration on both paths. Legacy then loads Devices, Scenes and
  Dashboard including children and controls. Scoped loads the complete protocol 1 snapshot, including
  additional system and domain data. The profile and weather configuration are outside the Devices count.
- Refresh covers one data pass. Reconnect starts with profile rediscovery after a new Nest instance
  opens the same temporary database. The old ticket returns 409. Each new stream starts at sequence zero.
  The scoped panel uses one start ACK per read and also probes status on refresh. The GET totals
  include the profile on reconnect. Both clients reuse the weather configuration after the cold read.
- HTTP bytes count the uncompressed UTF-8 response bodies consumed by Dio, including envelope metadata.
  Replays of the same capture must agree. New captures can vary with request duration and CPU metadata.
  Events count the application envelopes after handover. Event bytes count their compact UTF-8 JSON.
  Handshakes, ready, status and start ACKs, connection notices, headers, requests and transport framing
  are excluded from the byte totals.
- One event workload contains a battery update per visible device, one ring, alarm activation and
  clearance, and a partial kitchen scene outcome. The kitchen receives four property updates and the
  scene outcome. Hall receives three updates and no scene outcome. Both receive the three urgent events.
  Each unscoped connection receives all 54 events.

## Recorded results

The table covers a single successful pass to the first usable page, one refresh and one reconnect.
`dataBytes` in the output excludes the common profile and weather requests. On the scoped path
this is the entire snapshot body. `deviceGets` counts stand-alone Devices routes.

Measured on macOS arm64 with Node 24.21.0, pnpm 10.33.0 and Flutter 3.41.5 in test mode.
Each pair shows legacy → scoped. This run used the doorbell event property ID as well as the channel
and device IDs. The host was under memory pressure, so the timing medians describe this run only.

| Panel | Phase | GETs | HTTP bytes | Data bytes | Median ms | Events | Event bytes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Kitchen | Cold | 212 → 3 | 312934 → 21912 | 311336 → 20314 | 140.59 → 15.13 | 54 → 8 | 21210 → 2453 |
| Kitchen | Refresh | 210 → 1 | 311314 → 20388 | 311314 → 20388 | 206.60 → 5.56 | 54 → 8 | 21213 → 2456 |
| Kitchen | Reconnect | 211 → 2 | 312580 → 21568 | 311326 → 20314 | 167.48 → 5.22 | 54 → 8 | 21215 → 2458 |
| Hall | Cold | 209 → 3 | 311937 → 17375 | 310339 → 15777 | 152.00 → 5.72 | 54 → 6 | 21210 → 1841 |
| Hall | Refresh | 207 → 1 | 310334 → 15851 | 310334 → 15851 | 100.58 → 3.83 | 54 → 6 | 21213 → 1844 |
| Hall | Reconnect | 208 → 2 | 311599 → 17031 | 310345 → 15777 | 125.28 → 3.66 | 54 → 6 | 21215 → 1846 |

Both legacy panels issued 202 Devices GETs per pass, including 50 device and 150 channel control GETs.
Both scoped panels issued zero separate Devices or control GETs. Each snapshot made one call to the
Devices reader and four SQL statements within that reader, including controls and validation for
the four kitchen or three hall devices. The [bulk suite](../apps/backend/src/modules/devices/services/display-devices.integration.spec.ts)
also selects all 50 devices and 150 channels directly. It counts 28 statements in seven sequential
batches of at most eight devices. The [batch limits](display-snapshot.md#limits) apply inside the
service. The test attributes SQL to the asynchronous call to the Devices reader. A control query on
the same SQLite connection verifies that unrelated work such as a token usage flush is excluded.
These counts also exclude authentication, content selection, other snapshot sections and storage I/O.

The [DDS-1 baseline](../apps/backend/test/fixtures/display-scope/baseline.txt) is checked unchanged.
Its scaled data pass also had 210 kitchen and 207 hall calls, before profile and weather. It used
synthetic HTTP bodies and a different event workload. Its cold sequence includes a second pass after the
first connected notification. DDS-9 stops at the first usable page and tests the scheduler separately.
Use the paired captures above for byte and timing comparisons.

## What the tests establish

| Case | Required observations |
| --- | --- |
| Two rooms | Exact DDS-1 device, channel, validation, page and scene partitions. Shared outdoor data arrives once each. The kitchen projection works without physical source IDs. Hall never gets the kitchen scene or porch sensor. |
| Negative control | Replace a validation owner in an otherwise valid kitchen response with a study ID. The same partition assertion must fail with unchanged row counts. DDS-1 separately removes a required sensor. |
| Explicit reference | A study burst reaches neither room. Retargeting the private page to a study device admits its reports to the kitchen only. Restoring the porch target removes that access. Moving the page transfers its dependency. |
| Administration and old clients | Admin can request all devices including the hidden source, receives all 50 reports and keeps automation graphs. Both legacy clients get the visible catalogue and the old exchange. The scoped clients cannot subscribe to that exchange. |
| Zone | Two lights and the outdoor member appear once despite the shared reference. Exclude the hidden member. No room domain views. Home energy is available. |
| Master | Check aggregate online counts and room temperatures. Open a validated room, close it and recover to overview on 422. Other rooms' controls stay out. |
| Entry | Show the lock, Away scene, shared pages and home energy without a room's light controls or automations. |
| Signage and setup | Show the active announcement alone and preserve source-free critical alerts. Unassigned has setup choices and applicable page dependencies. With pages removed and rings disabled it has an empty inventory. |
| Urgent delivery | Each eligible panel gets one ring and an alarm activation and clearance per phase. A disabled overlay excludes rings even with a local doorbell. The overview keeps armed and alarm state. Alert-only views exclude it. |
| Commands | A real display PATCH enables and disables a routine. A scene POST runs the executor with simulated platform results, one success and one failure. Flutter checks the entire scene request body against the one accepted by Fastify before replaying the response. It preserves pending and partial outcomes. Separate composite cases exercise confirmed and unconfirmed results. Private intent results follow the caller across moves. |
| Recovery | A move retains the display's own pages and removes old controls and summaries. Reject stale generations and tickets after disconnect, reassignment, rotation or restart. Drop broken page branches, preserve valid siblings and reject incomplete batches and malformed children without partial publication. |

The [snapshot tests](../apps/backend/test/display-snapshot.e2e-spec.ts) feed the
[panel repositories and widgets](../apps/panel/tool/display_snapshot_test.dart).
The [socket tests](../apps/backend/test/display-scope-events.e2e-spec.ts) exercise real loopback
admission and isolation. The [panel recovery tests](../apps/panel/test/core/services/display_snapshot_test.dart)
also cover gaps, queue limits, older peers, delayed replies, pending writes and the five-minute timer.

## Rollout and recovery

1. Upgrade the backend first. Keep existing clients on their normal protocol. Verify a successful authenticated
   profile advertises version 1 in **both** snapshot and stream headers. Preserve those headers through
   the proxy and verify WebSocket upgrades. A standalone snapshot alone cannot serve the new panel.
2. Upgrade one panel, verify the expected home, one shared update, an eligible ring and alert clearance,
   then verify a second assignment and admin delivery. Expand only after checking reconnect and a room move.
   A panel with unsupported negotiation should request a gateway update. Never join the shared exchange
   to work around a failed scoped read.
3. On a gap, invalidation, 409 or restart, pause writes and discard staged data. Rediscover capabilities
   after disconnect and use a new ticket for each complete read. Retry a conflict once without the
   revision. Back off for 1, 2 and 4 seconds on repeated failures. After exhaustion wait for the safety
   refresh or reconnect. Use the same bounded recovery for incomplete reads or 503. Reauthenticate on
   401/403. Check unavailable references at their owner. Never widen the query or replay commands.
4. For rollback, revert panels to a compatible client before removing protocol 1 from the backend.
   Keep the pairing and configuration. Confirm the legacy catalogue and exchange still work. Expect
   the old request volume again. See [live negotiation](display-scope-events.md) and
   [startup recovery](display-snapshot-startup.md).

## Limits of this evidence

This measures client processing with a warm Flutter test VM and cold repositories. It includes generated
client decoding, model installation and deck construction. Refresh waits for the previous live battery
value to return to the captured reading, including the legacy view debounce. It excludes server latency,
disk reads for fixture files, network time, rendering, process startup, pairing, unrelated startup modules
and on-demand details. The legacy comparison runs the retained DDS-1 loaders in this checkout. It does
not reconstruct a historical application binary.

The backend uses synthetic time-series observations and disables throttling. The snapshot test
and scaled benchmark disable `devices-display-plugin` in their temporary configuration. This keeps
both authenticated panels in the role of clients. Provisioning them as devices on connect, room
reassignment or restart would change each test's fixed catalogue. The scaled benchmark also
suppresses virtual status recomputation and the device information backfill that would give the
synthetic virtual lamp a fourth channel on restart. The restart replaces the Nest app and its
sockets within Jest.
Flutter replays captured responses and events through a Dio adapter and socket callbacks.
The fixture injects publications and simulates device action
outcomes. It makes no claim about physical actuation, native startup, Android performance, rollout success
on an installed gateway or production traffic distribution.
