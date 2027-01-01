# Display snapshot startup

The panel negotiates [protocol 1](display-snapshot.md) on the authenticated display profile. A new
registration saves the gateway URL before the token, reads the profile with that token and checks its ID against the
registration. The hardware profile is applied once. A successful profile without a common version asks the
user to update the gateway. The panel retains the pairing for retry and never downloads the full catalogue
as a fallback. A stored token without a matching saved gateway URL cannot be used for this request.

The startup manager connects the local repository listeners before it reads the snapshot. Configuration,
system health, display settings and Buddy retain their own lifecycle. A successful catalogue load needs
one generated snapshot GET. The modules skip their list, child and control reads and the deck skips its
catalogue prefetch. A room screen can still request current lighting, climate, covers and sensor observations
for that room. Camera capabilities and media details are requested on demand.

## Publication and recovery

The reader validates the envelope, pairing, selection, protocol and revision. Each module prepares its
models and checks parent references. A synchronous batch replaces repository maps, rebuilds derived views
and then notifies listeners. Empty arrays replace old children. A failed preparation publishes nothing.
The ready screen requires a current selection. The unassigned picker and Master navigation use the same
reader. Opening and closing a Master detail each start without the previous selection's revision.

A concurrent refresh joins the in-flight future. One 409 can retry immediately without a revision.
Repeated conflicts, invalid responses and temporary failures share two delayed attempts after one and two
seconds. Invalidating while waiting preserves that budget. A rejected Master room can reload the overview
once. A 401 or 403 ends the read. Startup failure leaves the deck closed and the user can retry.

## Live handover

DDS-7 keeps the existing socket authentication. The legacy catalogue handlers stay detached so their
unversioned events cannot overwrite a committed snapshot. The periodic refresh and reconnect safety net
use the scoped reader. Command replies retain their own correlation and optimistic state. Until DDS-8
connects scoped events, a change on another panel can be visible only on a subsequent read.

For DDS-8, construct `DisplaySnapshotService` with a `streamId` callback for the pending read and an
asynchronous `beforeCommit(data, generation)` gate. The optional header applies only to that GET.
The gate runs after staging and before any writes. It can wait for the corresponding ready revision.
Invalidate the reader when the stream is lost or superseded. The reader checks the generation and token
again immediately before publication. A rejected gate cannot publish. The socket handshake, sequence
checks, event buffering and replay belong to DDS-8.

## Checks

From the repository root run `bash apps/backend/test/fixtures/display-scope/snapshot.sh` with the generated
panel client and Flutter dependencies available. This creates fresh DDS-1 envelopes, including both displays,
and replays them through the repositories, deck and setup and signage widgets. The request assertions
cover the display profile, weather configuration, scoped GETs and explicit actions in that harness.

From `apps/panel` run `flutter test --no-pub -j 1 test/core/services/display_snapshot_test.dart` for
registration, negotiation, stale replies, failure recovery, backoff and the optional publication gate.
