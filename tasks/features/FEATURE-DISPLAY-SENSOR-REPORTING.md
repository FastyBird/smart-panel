# Task: Publish fresh display sensor values and input events through Devices

ID: FEATURE-DISPLAY-SENSOR-REPORTING
Type: feature
Scope: backend, panel
Size: medium
Parent: EPIC-DISPLAY-HARDWARE-INTEGRATION
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2064](https://github.com/FastyBird/smart-panel/issues/2064)

**DHI-4** · [Display Hardware Integration](../epics/EPIC-DISPLAY-HARDWARE-INTEGRATION.md) · Depends on [DHI-3](../features/FEATURE-DISPLAY-CAPABILITY-REPORT.md)

## 1. Business goal

An automation can respond to a real change in light or proximity without replaying yesterday's readings.

## 2. Context

Reports can outlive a session or arrive in bursts. Hardware input occurrences and stateful properties have
different semantics in Devices.

[`hardware-inputs.md`](../../docs/hardware-inputs.md) ·
[`websocket-exchange.listener.ts`](../../apps/backend/src/modules/displays/listeners/websocket-exchange.listener.ts) ·
[`websocket.gateway.ts`](../../apps/backend/src/modules/websocket/gateway/websocket.gateway.ts) ·
[`application.dart`](../../apps/panel/lib/core/utils/application.dart)

## 3. Scope

**In scope**

Connect the Flutter provider to authenticated reporting and the existing device state and event services. Add
bounded rate limits and freshness handling.

**Out of scope**

Interpreting proximity as household presence, automatic brightness policy and raw microphone streaming.

## 4. Acceptance criteria

- [x] Accept only declared channels on the reporting display. Validate units, ranges, quality, ordering and
      observation time. Drop duplicate or late reports and invalidate readings when they expire.
- [x] Coalesce noisy lux and diagnostic samples and send periodic freshness confirmations. Keep local sampling
      independent from network cadence. Preserve distinct button presses and near/far transitions.
- [x] Resuming after a disconnect seeds current state. Do not replay old edges or use cached readings as evidence
      of new measurements. Suppress stale automation triggers while a device is offline.
- [x] Publish through normal property updates and hardware input occurrences. Bound queues when disconnected and
      prevent feedback from reflected server events.

## 5. Verification

With fake clocks, test a noisy lux trace, comparable repeated samples, an actual threshold crossing, repeated
button presses, an old-session packet and a disconnected source. Assert event counts and freshness.

The [reporting guide](../../docs/display-telemetry.md) documents the wire example, clock reference and limits.
The Flutter and Jest suites share the same measured lux fixture. The SQLite integration exercises two
displays, live grant changes and revocation during asynchronous delivery with the Devices services and
automation tracker. Flutter tests cover positive and negative clock offsets, delayed acknowledgements,
server processing time, a 65-gesture burst and resumption after rejected or expired measurements.
Immediate delivery after a slow outbound handshake and a forward wall-clock change both verify
that a fresh observation does not arrive with a future timestamp.
An asymmetric grant exchange followed by a tighter estimate tests queued button presses, proximity
edges, independent sensor timestamps and a return to the previous state after a missing reply.
Tests also correct the clock through a different sensor after a lost reply or transport error and
check that the next observation stays in order without replaying gestures.
Clock rollback tests exercise a queued gesture, a correction during silence and a gateway clock change
before receipt or while a report is in flight. They distinguish processing delays from clock changes.
A simulated hour of silence with 72 ms of relative drift preserves queued gestures. A later
backward step after synchronization still renews the grant.
SQLite verifies that a new grant recovers live state without a false edge, replayed input or a reset
of the socket's rate limit. A cold read rejects replays and revoked reports against future history.
An equal reading repairs a future cache timestamp only after final authorization. Duration tests
step the gateway clock in both directions, restore the clock without a new reading and keep a
valid timer running across equal-value heartbeats.
SQLite tests reject an old gesture after 513 other presses and a capability refresh. At the 65,536-pair limit,
tests verify session renewal, a lost acknowledgement and fresh input without replay on the new socket.
Cold-reader tests cover both buffered and shared history writes after credential revocation.
SQLite verifies that expiry or revocation during a history write invalidates the reading after
the automation tracker sees the accepted threshold crossing exactly once.
The tracker tests distinguish recovered level waits from edges and exercise both hysteresis directions.
Recovery can confirm a level inside the hysteresis band even when it beats the old expiry timer.
Physical Android input is covered by [AWP-3](FEATURE-ANDROID-DISPLAY-PERIPHERALS.md).

## 6. Technical constraints

Follow the existing hardware-input contract. Report only sensor measurements and status. Exclude audio buffers,
credentials, SSIDs and raw device logs.
