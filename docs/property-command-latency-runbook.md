# Property Command Latency Observer Runbook

## Overview

This runbook documents the retained measurement observer and procedures for validating
property command convergence and latency correlation under **Epic #1006**, **#1032**,
and diagnostic escalation **#1052**.

## Pipeline Stages & Clock Boundaries

The measurement observer captures distinct stages of property command execution without
cross-process clock alignment:

```
[Client / observer monotonic clock]
  listener-ready ──► subscription-acknowledged ──► dispatch ──► command-ack
                                                     │
                                                     ▼
[Backend `performance.now()` monotonic clock]
  provider-receipt ──► update-entry ──► write-complete ──► source-publication
       │                    │
       └── poll admission / drain diagnostics         └── existing event fan-out
                                                          │
                                                          ▼
[Client / observer monotonic clock]
                                              source-event ──► projection-event
```

The client and backend clocks are intentionally not aligned. The observer finalizes from its own
listener/dispatch/convergence records. A completed client trial is subsequently joined to one
immutable backend capture by request id, source, commanded value, invocation id, and command-window
generation. No backend timestamp is appended to the client record stream, and no duration is derived
across the two clocks.

### Monotonic Spans

- **`commandToAckMs`**: Elapsed time from dispatch to backend command acknowledgement (`dispatch` ──► `command-ack`).
- **`updateEntryToSourceMs`**: The core write-pipeline latency (`update-entry` ──► `source-publication`), measured wholly on the backend monotonic clock from `ChannelsPropertiesService.update()` entry before waiting on locks or the coordinator through canonical source event publication.
- **`sourceToProjectionMs`**: Latency for virtual projection fan-out (`source-event` ──► `projection-event`).
- **`totalConvergenceMs`**: End-to-end convergence duration from client dispatch to final client-observable event (`dispatch` ──► `projection-event` or `source-event`).

## Invariants & Guardrails

1. **Ordering Invariants:**
   - Listeners MUST be attached before requesting exchange subscription (`listener-ready` precedes `subscription-acknowledged`).
   - Exchange subscription MUST be acknowledged by the server before command dispatch (`subscription-acknowledged` precedes `dispatch`).
   - Command acknowledgement and source events MUST follow dispatch; a projection event MUST follow its source event.

2. **Monotonic Timing:**
   - All stage records within a process MUST have monotonically non-decreasing timestamps ($t_{n} \ge t_{n-1}$).

3. **Timeout & Failure Integrity:**
   - If convergence events are not received within `timeoutMs` (default 5000 ms), the trial is recorded as an explicit `timeout` failure.
   - Timeouts MUST NOT be coerced into arbitrary latency values or treated as success.
   - Any transport reconnect invalidates an in-flight trial (`invalidated`).

4. **Poll Activity Correlation:**
   - Each trial records the observed Shelly staggered poll state: in-flight polls, active drains, slot index, and whether RPC was active.
   - Trials are partitioned into `idle` vs `poll-overlap` based on actual background activity.

5. **Server-capture integrity:**
   - The collector is disabled unless a private `FB_COMMAND_LATENCY_CAPTURE` process setting names
     the exact canonical source and optional requested projection.
   - It retains no more than 4096 records and expires an armed trial after 30 seconds. Overflow,
     expiry, shutdown, sink failure, a missing capture, duplicate completed capture, missing generation,
     or non-monotonic server records makes the affected evidence invalid.
   - A stale report held by the command window is preserved as a `suppressed` diagnostic. It is not a
     completed source-publication capture and cannot satisfy a trial by itself.

6. **Concurrent poll-record ownership:**
   - Records observed before `update-entry` remain pending until the unique active invocation starts.
   - While exactly one invocation is active for the bound trial, unassigned provider/poll/coalescer
     records are appended to that invocation in backend-clock order, including equal timestamps.
   - If no unique active invocation exists, the record remains pending and existing ambiguity rules apply;
     the collector never guesses a trial, generation, or invocation. Records after terminal publication
     cannot be added to the immutable completed capture.
  - A missing poll marker is therefore inconclusive. Later export fetches cannot add activity to an already
    completed capture; poll-overlap qualification must use markers in the joined trial capture itself, not
    restoration or another request's records.

7. **Scoped poll-placement diagnostics:**
   - The optional private `FB_SHELLY_POLL_PLACEMENT` setting enables a bounded, read-only observer for
     the scheduler's actual sorted delegate array. It records the same cycle anchor, interval, target
     slot, computed delay, registration bounds, generation, lifecycle state, active/concurrency counts,
     target in-flight state and skip decision used by the scheduler. Registration bounds bracket the
     actual target timeout registrations; they do not claim an exact callback execution time.
   - The observer is disabled for absent or invalid configuration, defaults to 180 seconds and accepts
     an explicit diagnostic duration up to 360 seconds,
     retains at most 64 observations/256 KiB, and never changes polling, provider calls, concurrency,
     scheduler timers or command handling. The session uses the backend `performance-now-v1` monotonic clock and
     paired UTC timestamps for conservative freshness only. Writes acquire an exclusive owner record,
     use owner-checked atomic publication with file and parent-directory sync, and await pending writes
     during shutdown; any stale, failed, foreign, symlinked or mismatched snapshot is non-selectable.
     Runtime provenance is a hash of the executing observer artifact, not a schema label.
   - **Optional preparation mode (schema v2):** explicitly set `schemaVersion: 2` in the private
     configuration with the same `runId`, `sourceDeviceId`, `exportPath` and `durationMs` fields.
     `preparationMs` defaults to 600000 and accepts 1000–600000 ms. V1 rejects this additional field
     and retains its existing immediate-arm behavior. Neither mode is enabled by default.
     Preparation starts when the observer is constructed, has an absolute non-renewable deadline,
     and observes the existing scheduler without sending commands or changing its timers.
   - V2 starts its sole active window only after two adjacent cycles have matching generation,
     interval, ordered-delegate fingerprint and target attachment, completed timeout registration,
     and an observed `dispatch-attempt` decision for each target slot. Skips, missing/empty cycles,
     changed order and detach/re-attach cannot qualify. A slot decision is **not** proof of completed
     RPC; this gate concerns placement stability only. The active duration still defaults to 180 s
     and cannot exceed 360 s. Expiry, overflow, scheduler invalidation and writer failure are terminal;
     later cycles, reads, target changes and configuration changes cannot re-arm the same instance.
   - V2 exports `preparation.createdAtMonotonicMs`/`createdAtUtc`, its fixed deadline and the two
     `activationCycles`. `armedAtMonotonicMs`, `armedAtUtc` and `expiresAtMonotonicMs` are null until
     activation and set once. Original observations are retained with `phase: preparation`; subsequent
     cycles have `phase: measurement`. Both phases share the existing 64-record / 256-KiB budget.
     A `preparing` snapshot is never selectable. Do not rewrite a v1 snapshot's arm time or reuse an
     expired run. The version-aware [private adapters](../apps/backend/test/support/poll-placement/README.md)
     validate activation evidence and retain its phase in selection output.
   - Before a new live activation, run the actual service → private reader/selector → finalizer
     conformance suite. Then perform one fresh command-free staging feasibility run with a unique
     run ID/path. Archive the export, stop/join its writer, remove only owned files and temporary
     configuration, and verify the normal backend's health/environment. Only a successful gate permits
     new command batches; six minutes does not promise 20 overlap samples. Additional batches need
     independent identities and results, never a silently extended window.
   - Placement forecasts are not poll activity. A timing row qualifies as `poll-overlap` only when
     the joined trial capture contains canonical poll RPC/coalescer/drain records between its explicit
     `command-received` and `source-publication` timestamps. Restoration-only, pre-command, late or
     unrelated markers do not qualify.

## Scoped Server Capture and Live Adapter

The collector is an internal diagnostic (`CommandLatencyTraceCollectorService`), not an API, database
setting, or logging-mode change. It records synchronously in bounded process memory. Its NDJSON export
is scheduled only after a capture finishes, so the update path does not await I/O, log a timing record,
or acquire another lock.

On the private validation candidate, set a temporary service environment value with opaque/private
values only. Do not commit it or paste it into an issue:

```json
{
  "runId": "private-run-id",
  "sourcePropertyId": "private-canonical-source-id",
  "projectionPropertyId": "private-requested-projection-id",
  "sourceDeviceId": "private-source-device-id",
  "exportPath": "/private/validation/path/command-latency.ndjson"
}
```

The accepted bounds are `captureDurationMs <= 30000` and `maxRecords <= 4096`; omitting them selects
the maximum approved bounds. The collector starts a trial only for an existing WebSocket `request_id`
whose command targets the configured source or projection, then binds that trial to the already-created
intent and command-window generation. It captures the outer `ChannelsPropertiesService.update()` call
across its structural fallback, and only records publication immediately before the pre-existing source
value event emit. Shelly provider receipt, actual poll RPC (when the optional source-device scope is
provided), poll-coalescer admission, and poll-drain remain distinct diagnostic stages.

After each client observer trial has finalized, `CommandLatencyLiveAdapter` reads the private NDJSON
output together with the active collector `runId` and joins it with `joinServerTimingCapture()`. It
requires exactly one complete capture for that run and correlation id; it preserves the raw client and
server records separately.
Keep the source revision/hash of both observer and installed collector with the private report.

After the bounded run, remove the temporary private output and unset the environment value/restart the
service to restore normal operation. A collector that cannot export, expires, overflows, or observes a
shutdown is failed evidence, never a partial pass.

## Private Runner Evidence Retention

The private Socket.IO wrapper must use
`apps/backend/test/support/command-latency-smoke-runner.ts`; it owns the failure-safe evidence protocol
without embedding credentials, endpoints, or target defaults. The private wrapper creates an owner-only
artifact directory, supplies the actual command payload/restore adapter, and retains the wrapper source
hash alongside `getCommandLatencySmokeRunnerSourceHash()`, the observer hash, and the installed collector
hash. The artifact path is private and task-specific; `raw-smoke.json` is written atomically with mode
`0600` and is the only record to use for the associated trial.

Before emitting, the runner allocates the outbound `requestId`, initializes this durable shape, and writes
it successfully. A failed initial write aborts before dispatch. It injects that same ID as the Socket.IO
payload's `request_id` and retains it as both `trial.requestId` and `trial.emittedRequestId`; cleanup
receives a new `cleanup.correlationId` so a restoration request cannot be confused with the trial.

```json
{
  "schemaVersion": 1,
  "runnerHash": "sha256",
  "wrapperHash": "private-wrapper-sha256-or-null",
  "runId": "private-run",
  "observerHash": "sha256-or-null",
  "collectorHash": "sha256-or-null",
  "target": "private target metadata",
  "baseline": "private pre-command state",
  "trial": {
    "requestId": "outbound request id",
    "dispatchAttempted": true,
    "emittedRequestId": "outbound request id",
    "acknowledgement": {
      "outcome": "pending | success | rejected | timeout | transport-failure | malformed | runner-exception | not-dispatched",
      "envelope": "exact private acknowledgement or null",
      "handlerResult": "exact private property result or null",
      "failureReason": "string or null"
    },
    "observation": "private client/collector result or null"
  },
  "cleanup": {
    "correlationId": "separate restoration request id",
    "attempted": true,
    "restored": true,
    "result": "private restoration result or null"
  },
  "failures": {
    "original": "original failure or null",
    "cleanup": "cleanup failure or null",
    "acknowledgementPersistence": "acknowledgement checkpoint failure or null",
    "finalization": "evidence-write failure or null"
  },
  "evidence": {
    "initialPersisted": true,
    "finalPersisted": true,
    "valid": true
  }
}
```

Persist the entire acknowledgement envelope immediately, before client observation or cleanup, including
nested per-device failure details.
An explicit negative acknowledgement, no acknowledgement timeout, transport failure, malformed envelope,
and later runner exception remain separate outcomes. Finalization is attempted on every exit path. A
checkpoint or final-write failure invalidates the evidence but never prevents target restoration; the
original failure and restoration outcome remain separate. Never substitute an older success, a restoration
request, a matching value, or an approximate timestamp for the trial's exact request correlation.
File-backed checkpoints use a `0600` temporary file, file sync, atomic rename and parent-directory sync. A
failure after rename replaces the destination with an explicitly invalid commit-uncertain artifact, so a
runner-reported finalization failure cannot leave final-valid evidence behind.
`evidence.valid` reports only that the runner retained a structurally complete successful acknowledgement
and cleanup record; it is never a convergence, server-capture, timing-gate, or acceptance result.

## Bounded Acknowledgement Diagnostics

When a command's acknowledgement boundary needs diagnosis, the backend can be armed with the private,
process-only `FB_COMMAND_ACK_TRACE` setting. It is disabled when absent or malformed and must never be
used in timing-acceptance measurements. The setting names one source property target, one trial request ID,
one restoration request ID with the opposite Boolean value, and a separate owner-only JSON snapshot path.
Its lifetime is bounded to 30 seconds from the first matching Socket.IO receipt, 256 records, and a 256 KiB
snapshot.

The private wrapper must allocate the two IDs before arming the service and then pass that exact pair through
its existing `requestIdFactory`. Before dispatch, it must retain both the private trace configuration and the
runner's initial durable artifact, then verify their request IDs, target, and values agree. The trace records
only these boundaries: Socket.IO receipt, gateway entry, registered-handler outcome, Nest's automatic
acknowledgement callback invocation, and socket close. It does not record payloads, credentials, endpoints,
other traffic, or timing acceptance values.

The callback mark means only that the server invoked its Socket.IO acknowledgement delegate; it is not proof
that a peer received the acknowledgement. Conversely, a missing mark is unknown rather than proof of a lost
command. Incomplete, invalid, stale, or failed exports remain diagnostic evidence only. The wrapper must keep
late callback observations and retain the snapshot before cleanup, even if the trial acknowledgement fails.

The normal finalizer has one total 25-second bounded retrieval attempt. It must fetch the existing latency
NDJSON and the separate acknowledgement snapshot during that same attempt, retaining independent result
statuses before removing either temporary export. Trace-enabled runs never enter the 20 idle + 20 actual
poll-overlap matrix or its p95 calculation. After any diagnostic run, restore the temporary setting, trace
artifact, collector setting, and target baseline; verify that restoration separately.

## Engineering Latency Gates

For hardware release acceptance on Raspberry Pi staging:

- **Write-pipeline latency ($P_{95}$)**: `< 800 ms` across both `idle` and `poll-overlap` series.
- **Maximum latency ($Max$)**: `< 3000 ms` for every sample.
- **Timeouts**: Exactly `0` timeouts across 20 idle + 20 actual poll-overlap trials.
- **Complete samples**: Every trial must converge successfully and include a validated backend `update-entry` →
  `source-publication` span. A missing stage, reconnect/invalidation, command failure, or invalid server-capture
  join makes the gate fail; it is not omitted from the series.

## Offline Validation

Execute the unit test suite covering observer ordering, filtering, monotonic checks, timeout semantics, and session statistics:

```bash
pnpm --filter @fastybird/smart-panel-backend run test:unit src/modules/devices/services/command-latency-observer.spec.ts
```

Execute the property command convergence integration suite:

```bash
pnpm --filter @fastybird/smart-panel-backend run test:unit src/modules/devices/services/property-command-convergence.integration.spec.ts
```

Execute the private-runner retention suite before any future bounded physical command:

```bash
pnpm --filter @fastybird/smart-panel-backend run test:unit src/modules/devices/services/command-latency-smoke-runner.spec.ts
```

## What a command may block

Every value write and every command takes the shared side of `DeviceStructureLockService`. A queued structural
writer stops all later readers, so one long shared lease freezes the values of the whole home. Keep these rules when
changing the command path:

- `PropertyCommandDispatchService` admits a command under the shared lease and sends it **without** the lease. A
  guarded (on/off) command stays registered in `PropertyCommandAdmissionRegistryService` until the platform ends, also
  when the caller stopped waiting. A virtual thermostat cannot take that output during this time.
- A platform must answer within 25 seconds, or within its declared `getCommandTimeoutMs()` when that is longer. The
  deadline of the request does not change this limit. After it the command fails with
  `The device did not answer in time`. The late end of the platform call is still tracked, but its result is ignored.
- A platform returns `true` only when every requested value was accepted by the device, or by the service that controls
  it. For Zigbee2MQTT this means that the broker or the WebSocket took the message; whether the device ran it is known
  only from its next report. A platform does not send again after a timeout or a lost connection, because the device
  may have run the command already.
- The requests of one command share its time limit: each gets the time that is left, and after a request without an
  answer the remaining ones are not sent (`SequentialRequests`).
- One request commands up to 8 devices at the same time. Devices that write the same source property stay in order.
- A provider report that contradicts a pending command is held. When nothing confirms or replaces it, it is stored and
  published after the command window ends.
- A virtual runtime only marks its outputs in an event handler. Work started inside a value write would join the
  write's lease. Structural rows are kept in memory until the metadata generation or the virtual graph changes.

## Live values and history persistence

Hook-free provider value reports in the default single-process mode publish their accepted in-memory
state after history has been admitted to a bounded process-local buffer. Historical queries may lag the
live value. This path does not add SQLite value writes. With `FB_PROPERTY_VALUE_LOCKS_ENABLED=true`,
provider writes retain awaited persistence under the shared lease. Strict/adoption/CAS writes and other
legacy callers also retain awaited semantics.

The buffer admits up to 1024 points including the active batch. It preserves arrival order and provider
timestamps, batches adjacent points for the same captured backend instances, and waits for capacity
rather than dropping old points. A storage failure is logged; accepted live state is retained and failed
history is not automatically retried. The buffer is not a durable outbox: an abrupt process exit can lose
pending points. History saturation can again delay provider publication; this limit is deliberate.

Durable value snapshots, strict/legacy writes and deletion drain preceding admitted history. Structural
metadata/source changes drain under the structure barrier. Managed storage plugins must await
`unregisterPlugin()` before destroying their connection. A producer captures its destinations before
waiting for capacity. Unregistration removes the plugin from selection for new producers, then joins
existing capacity-waiting producers and drains their admitted writes before permitting destruction.
Replacement plugins never receive those older points. New buffered writes without an available
destination reject admission and are logged by the best-effort value path. During graceful shutdown,
admission stays open while the managed-service manager stops producers in `onModuleDestroy`; their
final reports drain during storage-plugin unregistration. Only `onApplicationShutdown`, after module
destruction completes, closes the buffer and joins any remaining admitted writes. Closing in
`onModuleDestroy` races with final provider reports regardless of managed-service priorities.
Shutdown does not pretend a timed-out write has stopped.

When measuring latency, distinguish provider receipt → live publication from history completion. Test
slow/rejected storage, rapid opposite reports, strict reconciliation, remapping/deletion and shutdown.
A fast server event does not establish Apple Home visual convergence or physical relay response time.
