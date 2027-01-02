# Two displays in one home

For the full DDS-9 matrix and paired Fastify and Flutter measurements run
`bash apps/backend/test/fixtures/display-scope/acceptance.sh`. See the
[acceptance report](../../../../../docs/display-scope-acceptance.md) for results, limits and recovery.

## Historical DDS-1 baseline

Run from the repository root with the usual backend dependencies and generated specs, Flutter 3.41.5,
panel packages and generated API client available.

```sh
bash apps/backend/test/fixtures/display-scope/run.sh
```

Jest captures the messages for each display. Flutter consumes that capture, writes counters and checks
the loaded data. The runner compares the counters with [baseline.txt](baseline.txt) and removes the
temporary directory on exit. Repeat the command to start with fresh sessions and empty repositories.
No listener, paired display, release key or database is needed.

## Fixture contract

Import `buildDisplayHome(scaled = false, owner = 'kitchen')` from [home.ts](home.ts). Seed 2052 fixes IDs
and the clock. Use `home.displays.kitchen` and `home.displays.hall` for the synthetic display IDs, local MAC
addresses, space IDs and doorbell settings in DDS-2 and DHI-5. The graph includes devices with nested
channels, properties and controls, device-detail pages and a scene with two writable targets. Scaling
adds 44 study sensors and preserves existing IDs. Only the six or fifty unhidden devices count toward
the Devices list. Each has three channels.

`home.expected[panel].present` and `.absent` partition the top-level IDs for scoped delivery.
Channels, properties and controls follow their owning device. The physical source stays internal. A
scene's actions do not confer visibility of the other lamp.

| Panel | Required | Excluded |
| --- | --- | --- |
| Kitchen | Virtual kitchen lamp, outdoor sensor and shared page, doorbell, Lights off scene, private page and porch sensor | Physical source, hall lamp, study sensors |
| Hall | Hall lamp, outdoor sensor and shared page, doorbell | Both kitchen lamps, study sensors, Lights off scene, private page and porch sensor |

Passing `'hall'` as owner transfers the private page and its porch sensor together. A separate live
page update after the measured phases verifies that the page disappears in the kitchen and appears
in the hall. Both legacy panels already have the porch sensor in their whole-home inventory.

## What the counters cover

- [The backend test](../../display-scope.e2e-spec.ts) starts with synthetic post-handshake principals.
  The real gateway handles connection, disconnection, room joins and EventEmitter2 routing. An in-memory
  Socket.IO transport records the delivered envelopes. Kitchen connects first, then hall. Both disconnect
  in that order and rejoin with new sockets on reconnect. Hall sees the kitchen disconnect.
- [The Flutter test](../../../../panel/tool/display_scope_test.dart) runs the Devices, Scenes and Dashboard
  modules concurrently at initialization. A Dio adapter records actual generated GET paths and queries,
  responds with synthetic success envelopes and counts uncompressed UTF-8 bytes. The device list omits the
  hidden source. Validation includes it. Every control read returns one row. Both page definitions arrive,
  then the client fetches cards, tiles and data sources only for pages it accepts. These pages have no children.
- `initialize` measures the first reads before socket delivery. `cold` measures the additional first-connect
  cycle when the connected notification arrives after the scheduler starts. Add those two rows for this
  cold-start sequence. `refresh` advances the five-minute timer once. `reconnect` delivers false then true.
  The real periodic scheduler uses its default three-second delay and two-second stagger under fake time.
- Each connected phase adds one scripted update per device including the hidden source, both pages, the
  scene, a ring and a hall-only system event. The gateway also sees internal and exchange-only probes.
  Flutter decodes the captured envelopes and replays them into registered module handlers. The tests check
  room membership, controls, scene targets, sensor readings, live names, page filtering and one ring per phase.
  Negative controls omit the shared sensor and introduce an unrelated study device in the expected set.
- `devices` and `deviceBytes` cover Devices alone. `http` and `bytes` include all three modules.
  `unrelatedRows` counts top-level response rows whose owner is in the absence set, including validation
  results and separate controls. Embedded children count with their parent. `events` includes connection
  notices and targeted deliveries. `eventBytes` measures the compact UTF-8 JSON envelopes.
  `unrelatedEvents` counts deliveries with an excluded top-level ID, even when Flutter discards the item.

These are fixture measurements of successful reads and a fixed event workload. They exclude other startup
modules, authentication, network framing, compression, database work, native hardware and elapsed startup
time. The adapter supplies the HTTP responses. The harness does not test server-side HTTP selection,
Socket.IO handshakes or the full StartupManager.
