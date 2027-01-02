# Display snapshot startup

## Startup order

Check that the configured gateway matches the stored pairing before attaching its bearer token. Only an
unpaired display enters registration. Save its gateway URL before the token, then check the authenticated
profile against the registered display ID. A failed read retains the pairing without falling back to the full
catalogue. Apply the hardware profile once at startup. If the gateway rejects the stored profile and denies renewal, offer local retry or
confirmed setup. Cancelling setup preserves the pairing and does not start registration.

Require version `1` in both `X-Display-Snapshot-Protocols` and `X-Display-Stream-Protocols` on a successful
profile response before connecting. A missing version asks the user to update the gateway. The
[standalone snapshot](display-snapshot.md) remains available to other clients.

Install the scoped reader, command guards, private event handlers and local repository listeners before
opening the display socket with `{token, display_scope: '1'}`. Use that same socket for private events,
commands and [live delivery](display-scope-events.md). Each attempt starts with a new
`display-scope-start` acknowledgement. Its ticket goes in `X-Display-Stream` on exactly one generated
snapshot GET. No shared header or generic HTTP retry can reuse the ticket.

The first coherent publication opens the deck or the unassigned room picker. Start periodic refresh
after that publication. Configuration, system health, display settings and Buddy keep their own lifecycle.
The scoped modules skip catalogue, child and control reads. Room observations, camera capabilities and
media details load on demand. A display with the Security view requests the ten most recent events
when the Events list first opens. A ring queued during startup expires after 60 seconds. Time spent
in the queue and a credible source-to-gateway delay both count against its on-screen lifetime.
Snapshot alerts have no individual gateway IDs. Only group acknowledgement is offered until
live security status provides real IDs.

## Publication and recovery

The panel checks the socket, token, display, assignment, protocol and revision. The ready frame must
start at sequence zero and agree with the HTTP revision. Either can arrive first. While waiting, the
panel holds up to 128 events and 256 KiB of serialized frames, for at most 30 seconds. It ignores
duplicates and retired tickets. A gap, invalid frame, overflow or invalidation retires that generation.
An invalidation can precede an HTTP error. Controls pause immediately while the reader checks that status.

The reader validates all models and parent references before swapping repository maps. It applies the
ordered observations in the same synchronous batch, rebuilds derived views and then notifies listeners.
Empty arrays evict old children. Live observations can update only admitted keys. Room hints coalesce
by domain. Private alarm activation, clearance, eligible doorbells, display settings, hardware commands
and targeted intent results have independent delivery and consume no stream sequence numbers.

Concurrent refreshes join one read. A gap or conflict can retry once immediately without the previous
revision. Further retries share delays of one, two and four seconds. Repeated invalidations preserve
the budget. A rejected Master room closes the detail and requests the current assignment. Authentication
errors trigger credential recovery. A replacement socket repeats discovery and starts a fresh handover.
If the initial connection times out or the snapshot exhausts its retries, the app retains the pairing
and resumes its normal backend retry cycle. An unsupported protocol still requires a gateway update.

A disconnect, reassignment or invalidation cancels obsolete detail reads and unsent property writes.
Already submitted commands retain their correlated outcomes. A late outcome cannot repopulate an evicted
control. The connection manager keeps controls unavailable until a coherent read succeeds. A changed
selection closes obsolete detail routes. The five-minute cycle renews the token when needed, checks the
active stream ID and sequence in the status ACK callback and requests a new scoped snapshot even if
the revision is unchanged. Reconnection starts that read immediately and skips the duplicate delayed
catalogue refresh. Retiring a stream pauses controls and the Settings swipe until its replacement
commits. A submitted write keeps its result even when a queued slider value is cancelled. A newer
device report takes precedence over an earlier acknowledgement when a later write fails.

During the slider debounce a report updates the rollback value and keeps the queued preview. After
dispatch a report can replace that preview. A private terminal command result wins over a late socket
or HTTP response for the same request.

An overlapping configuration read can replace an older one only after it succeeds. House mode received
before the first configuration is applied when that model arrives. A settings change during discovery
allows a single retry for the same display and room. Only an accepted profile replaces negotiated versions.
A confirmed rejection or removal clears them.

On recovery the panel refreshes requested observations and media endpoints for the admitted room,
including a first read interrupted before it populated the cache. Timers for a previous room cannot resume its activity,
schedule or occupancy requests. Responses superseded by later requests are discarded.

## Checks

From the repository root run `bash apps/backend/test/fixtures/display-scope/snapshot.sh` with the generated
panel client and Flutter dependencies available. This creates fresh DDS-1 envelopes, including both displays,
and replays them through the repositories, deck and setup and signage widgets. The request assertions
cover the display profile, weather configuration, scoped GETs and explicit actions in that harness.

From `apps/panel` run the panel checks serially. They cover negotiation and Socket.IO delivery,
ordered staging, bounded retries, changes of room and credentials, delayed replies, the safety timer,
command order and private outcomes.

```sh
flutter test --no-pub -j 1 \
  test/core/services/startup_manager_test.dart test/modules/config/module_config_repository_test.dart \
  test/plugins/spaces-home-control/scoped_observations_test.dart \
  test/core/services/display_snapshot_test.dart test/core/services/socket_test.dart \
  test/modules/devices/repositories/channel_properties_repository_test.dart \
  test/modules/devices/services/composite_command_service_test.dart
```
