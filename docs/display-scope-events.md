# Display live protocol 1

Live delivery extends the [display snapshot](display-snapshot.md). Both use the authenticated display,
its assigned content and the same readable properties. A selection controls delivery only. Every command
still goes through its own authorization and validation.

## Negotiation and handover

1. Read `GET /api/v1/modules/displays/displays/me` using the display bearer token. A successful response
   advertises `X-Display-Snapshot-Protocols: 1` and `X-Display-Stream-Protocols: 1`. Require both for this
   handshake. A peer with just the first header supports standalone snapshots. Older servers can ignore
   unknown Socket.IO auth fields and send the whole exchange. Never probe for support by opening a socket
   first. On HTTP failure or timeout, retry discovery. Only a successful response establishes support.
2. Install listeners for `display-scope`, `event` and disconnect before connecting. Connect to the default
   Socket.IO namespace with exactly `auth: {token, display_scope: '1'}`. An unsupported version, a non-display
   principal or extra auth fields fail admission. The gateway never joins this socket to the old display
   broadcast room. `subscribe-exchange` returns false. Commands cannot join or leave rooms on its behalf.
   Clients omitting the opt-in retain their existing rooms and envelopes. Admin and owner behavior is unchanged.
3. On connection and before **every** refresh send `display-scope-start` with an empty object and request
   an acknowledgement. Expect `{"protocol":"1","stream_id":"<uuid-v4>"}`. Extra selectors return false.
   If the gateway is still checking access, it holds one valid start until admission succeeds. A second
   start or status query during that wait returns false. Denied sockets disconnect without a ticket.
   A start immediately retires the previous generation, including a GET still in progress. One stream belongs
   to one live socket, display and token. It has 30 seconds from start to finish the initial handover.
4. Send one GET to `/api/v1/modules/displays/displays/me/snapshot?protocol=1` with the **request-local**
   header `X-Display-Stream: <stream_id>` and the same bearer token. The optional Master room and revision
   parameters retain their snapshot semantics. The header appears as an optional OpenAPI parameter.
   Omitting it leaves the socket untouched and returns the ordinary standalone snapshot.
   One scoped GET owns the socket's snapshot slot. Only the newest ticket can wait for it.
   Each keeps its own 30-second deadline. A further start or disconnect releases the waiter.
   A stalled read releases the slot at its original deadline even after a replacement start.
   A database call already in progress may finish later. The server stops at the next cancellation
   check and a retired read cannot send ready or clear another ticket's timer.
5. The socket may deliver the following frames before the HTTP response arrives. Match both the socket
   generation and stream ID. Stage the complete HTTP body and the ordered frames until ready and HTTP agree
   on revision, protocol and the locally authenticated display. Apply the snapshot and buffered changes
   together. A configuration revision can stay equal while values change.

```json
{"stream_id":"4f532c7a-7783-4f85-8620-3fc662dd14fd","kind":"ready","sequence":0,"revision":"bfee46321d340d114a61f0fed7c342e088c69611d1a6bf21c87708fa2708419e"}
{"stream_id":"4f532c7a-7783-4f85-8620-3fc662dd14fd","kind":"event","sequence":1,"event":"DevicesModule.ChannelProperty.ValueSet","payload":{"id":"00002052-0005-4000-8000-000000000040","channel":"00002052-0004-4000-8000-000000000040","value":{"value":19.2}}}
{"stream_id":"4f532c7a-7783-4f85-8620-3fc662dd14fd","kind":"invalidated","sequence":2}
```

`sequence` is a nonnegative JSON safe integer. Each stream starts at zero. Each following frame advances
by one **after** filtering. Other displays' events consume no numbers. Ignore older generations and already
applied duplicates. A jump, incorrect first frame, missing ready, bad payload or a terminal `invalidated`
discards the generation. During preparation an invalidation can be the only frame. Probe on the established
socket with `display-scope-status` and `{}` at the safety refresh or when delivery is suspect. The ACK gives
`{stream_id, sequence}` at that point in socket order or false without a ready stream. Compare against the
last sequence received before this ACK to catch a dropped final event or invalidation. There is no replay log.

While snapshot hydration runs, the server buffers observations in publication order and checks them against
the final selection before sending any. A structural change during that window invalidates the read.
After activation the server pauses affected paths synchronously on configuration changes. A selected row
or assignment change retires the stream immediately. Possible additions are checked against the resolver
after 50 ms, with a single pending check for intervening writes. An unchanged selection releases its queue.
Master discards counts and temperatures read across a check, even when the selection is unchanged.
It schedules one fresh summary after the check and the previous read have both finished.
Each queue holds at most 128 events and 256 KiB of serialized data. The check has a 30-second deadline.
A full queue, failed check or changed membership sends one terminal invalidation and drops the queue. The
client should use the same bounds while staging HTTP, preserve measurement timestamps and apply its existing
optimistic command ordering. An acknowledgement alone cannot confirm a physical change.

## Recovery

| Result | Action |
| --- | --- |
| HTTP 400 | Malformed, empty or repeated stream header, or invalid snapshot query. Correct the request. |
| HTTP 401 / 403, disconnect after revocation | Stop delivery, discard pending reads and reauthenticate. Only a token refresh may reuse its grace period. |
| HTTP 409 `invalidated` | Stale, consumed, expired, wrong-owner or superseded stream, duplicate GET for the same ticket or snapshot revision conflict. Start again with a fresh ticket. |
| HTTP 422 | Close the unavailable Master detail and request the current assignment. |
| HTTP 503 `unavailable` | A provider failed. Back off and start another scoped read. |

Keep a single read in flight. Evict obsolete controls and subscriptions before loading replacements. On a
gap or 409 retry once immediately without the revision, then use delays of 1, 2 and 4 seconds. Collapse
further invalidations into one pending refresh without resetting this budget. On exhaustion show unavailable
until the next safety refresh or reconnect. Never broaden the selection or replay a command. After logout,
refresh, replacement of the socket or backend restart, discard all staged responses and start anew. A
new scoped socket displaces the prior scoped socket for that display. Rotation closes the old scoped
connection even while another refresh with the previous token could recover a lost HTTP response.

## Publishers and payloads

The [gateway](../apps/backend/src/modules/websocket/gateway/websocket.gateway.ts) feeds the same
[delivery service](../apps/backend/src/modules/display-snapshot/services/display-live.service.ts) from
the default bus, `sendMessage` and shared display room sends. [Selection](../apps/backend/src/modules/display-snapshot/services/display-live-selection.ts)
uses server-side IDs captured during the snapshot, including the bulk reader's actual readable property set.
Unknown event families are excluded by default. No caller supplies a display identity, topic list or room.

| Publisher | Scoped behavior |
| --- | --- |
| Devices, Channels, Properties, device and channel Controls, virtual index and producer configuration | Create, update, delete and reset re-evaluate membership or invalidate. A selected device losing visibility cannot continue sending while a read runs. |
| ChannelsPropertiesService, PropertyProducerRegistry, virtual projections | `ValueSet` and `ValueStateChanged` send only property ID, admitted channel and value state including producer quality. Hidden physical sources and sample evidence stay internal. |
| DeviceConnectivityService, ChannelInputOccurrencesService and virtual projection listener | Button events require an admitted device, channel and input property. Both the projection and its active source must allow input (`ro` or `ev`). An event grant alone never grants value access. Master receives debounced `DisplayScope.Master` counts and temperatures. |
| Pages, Tiles, DataSources, PagesCards, Spaces, role and media binding services, signage announcements | Structural events recheck ownership including both ends of a move. A change to an announcement on the selected board invalidates its snapshot even when the announcement is new. No raw page, board configuration, target or assignment lists. Domain state events are hints with just the open domain's `space_id`. |
| Scenes, SceneActions and SceneExecutor | Structure invalidates. Selected execution events carry scene ID, status, counts and times. The private command answer retains action outcomes. |
| Automations DisplayExchangeListener | Direct `display-room` summaries update the admitted automation in the same space. Moves, additions, deletion and reset trigger selection checks. The admin bus retains its graph. Run and step traces stay out. |
| WeatherService and locations | Current weather and forecasts only for selected location IDs. Location configuration changes recheck selection. |
| EnergyDataService | No live aggregate publisher. The snapshot and safety refresh sample the selected ranges. |
| ConfigService and house mode actions | Configuration changes revalidate without sending settings. House mode changes carry only the transition for Entry and Master. |
| SpaceSuggestionHeartbeatService and SpacesDomainController | `SpacesModule.Suggestion.Created` is excluded even for a selected space. Spaces Home Control owns defining which displays may offer the suggested action and which fields they need. |
| SuggestionEngineService | `BuddyModule.Suggestion.Created` is excluded. Buddy owns binding suggestions to authorized recipients before forwarding them. |
| BuddyConversationService | `BuddyModule.Conversation.MessageReceived` is excluded for both user and assistant messages. Buddy owns verifying conversation participation before sending message content to a display. |

These exclusions also apply during handover. The existing Spaces Home Control and Buddy listeners can
still receive these events on legacy connections. DDS-8 must keep the scoped socket isolated, with no
fallback subscription to the shared exchange. The admin exchange keeps its existing behavior.

### Independent deliveries

The ordinary `event` envelope and command ACKs remain usable during invalidation and hydration. Process them
immediately. They do not consume stream sequence numbers.

- The only global display payload is `security:status`. All assignments need alert activation and clearance,
  including signage and setup. Alert type, severity, acknowledgement and timestamp omit source IDs, messages
  and alert IDs. Only the security overview adds armed and alarm state.
- Doorbell occurrences require the resolver's enabled overlay and an eligible doorbell. During handover a
  fresh lookup checks the current assignment and input permissions. Selecting a doorbell as an ordinary device cannot enable rings.
  Up to 128 rings can wait for one lookup. A concurrent change triggers one retry. A failed or inconclusive
  lookup and queue overflow discard unverified occurrences.
- Displays lifecycle and settings and targeted System maintenance go to the corresponding display. Exact
  socket sends are reserved for private transports such as capability refresh and hardware execution.
  Capability reporting, telemetry and command Ready/Result use their existing command handlers and ACKs.
  During a gateway or single-display factory reset, the scoped socket closes as soon as its tokens
  are revoked, even if a later cleanup step fails.
- IntentsService binds the authenticated HTTP or socket caller at creation. Creation, completion and expiry
  follow that display across room changes. Correlation and partial composite statuses survive without exposing
  scene action targets or physical group members. A caller-supplied context or source never chooses a recipient.

## Verification

Run the following from the repository root with backend dependencies installed.

```sh
pnpm --dir apps/backend run generate:spec
pnpm --dir apps/backend run test:e2e --runInBand test/display-scope-events.e2e-spec.ts
```

The test uses the DDS-1 home, real display and admin credentials, Fastify, SQLite and loopback Socket.IO
connections. It disables request throttling, substitutes time-series reads and hardware dispatch, and
injects fixture events and a delayed command. It exercises stream negotiation, stale and overlapping
reads, ordered updates, loss, bursts, direct sends, moves, HTTP and socket results, rotation, revocation
and removal during hydration. It also checks the excluded events and simulates failures after token
revocation in both reset paths.
The [standalone snapshot](display-snapshot.md) and DDS-1 baseline remain independently runnable.
