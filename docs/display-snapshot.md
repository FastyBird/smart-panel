# Display snapshot protocol 1

A registered display can rebuild its dashboard and controls in a single authenticated read. The snapshot is a
delivery boundary. The server still authorizes each operation independently.

## Negotiation and recovery

1. Use the existing display bearer token. A successful `GET /api/v1/modules/displays/displays/me` advertises
   `X-Display-Snapshot-Protocols: 1`. Its body is unchanged. Earlier clients ignore the header and keep their
   existing reads. A successful response without an advertised common version identifies an unsupported peer.
   Show an upgrade or setup state. An HTTP error does not establish that the server is old.
2. Request `GET /api/v1/modules/displays/displays/me/snapshot?protocol=1`. This explicit opt-in identifies a
   snapshot client for this request only. There is no change to WebSocket routing or Flutter startup yet.
   The only optional parameters are `master_room_id` (one UUID in the current Master overview) and `revision`
   (the opaque 64-character lowercase hex revision returned for exactly this selection).
3. Stage one whole response. Check the protocol, display ID and current local request generation before replacing
   repositories together. Discard a late response after sign-out, token rotation, assignment invalidation,
   reconnect or a more recent request. A Master detail read replaces the overview in full. Start it without
   the overview revision. Closing the room starts a fresh overview read.
4. Protocol 1 has no HTTP chunks or cursors. The backend owns all SQL batches. Never combine pages, controls or
   summaries from separate responses, even with equal configuration revisions. On an incomplete body, decode
   failure, mixed revision or invalidation discard the staged data and request the entire snapshot again.
   A failed scoped request must never fall back to a catalogue, a per-item expansion or a wider assignment.

| HTTP result | Meaning and client action |
| --- | --- |
| 200, `data.result = complete` | Apply all sections. An empty array clears previous items. A nullable view or summary is inapplicable or disabled. |
| 400 | Missing or unsupported protocol, malformed or repeated parameter, extra ID or pagination. Correct the request. |
| 401 / 403 | Missing, expired or revoked token, or an authenticated non-display caller. Stop and use the normal authentication flow. |
| 409, `error.details.code = invalidated` | Revision mismatch or a concurrent change. Discard the selection and retry once immediately without `revision`. |
| 422 | Master room unavailable to this display. Discard the detail request and reload the current assignment. |
| 503, `error.details.code = unavailable` | A required lookup, provider, batch or size check failed. No partial data. Retry the same scoped read with backoff. |

Keep only one read in flight per display. After the single immediate 409 retry, coalesce further invalidations
into one pending refresh of the latest selection. Retry with increasing delays and a finite attempt budget.
New invalidations during backoff must not reset that budget or the timer. On exhaustion show the unavailable
state until a later refresh or reconnect. Never spin on 409 or 503.

The success field `unavailable` contains counts by kind for references excluded by selection, such as a
hidden preview target or an unsupported page. These branches have no children or target IDs in the response.
A selected dependency disappearing during hydration fails the read. A control list with no rows is a valid
empty list. A null property value preserves the existing rules for write-only, event-only, orphaned or
currently unmeasured properties. If a valid Master room loses its detail provider during resolution, the read
fails. The client must not apply an overview as a successful detail response.

## Selection and consistency

The guard verifies the bearer token. The snapshot reads the live token row with its hash, owner, expiry and
revocation status and checks it again immediately before returning. There is no token-refresh grace period.
The server resolves the authenticated display through the [content resolver](../apps/backend/src/modules/dashboard/services/display-content-scope.service.ts)
and passes only its union of device IDs to the [bulk reader](../apps/backend/src/modules/devices/services/display-devices.service.ts).
Each page, card, tile and data source is loaded by its admitted ID and attached to its typed owner.
The device/channel/property path must still be readable. A successful snapshot never contains a partial batch.

The revision covers the display identity, assignment, resolved selection, nested configuration, device structure,
roles, controls and summary selections. It is an equality precondition, never a permission or an event sequence.
SQLite `total_changes()` catches writes on the application connection, including a change followed by a reversal.
`data_version` catches commits from other connections. Configuration cache replacement also invalidates a read.
This deliberately permits a conservative 409 for an unrelated concurrent write. The counters stay internal.
Live observations are sampled during the read and keep their own timestamps, quality and expiry. Identical
revisions can carry newer observations. DDS-6 must order live events independently of the snapshot revision.

## Payload and permissions

- `spaces` supplies the assignment, selected rooms and setup choices. `domains` carries member IDs, validated
  targets, roles, media bindings and energy widget range. `master` carries visible online counts and per-room
  summaries. Room temperature is the first available ambient reading from an online temperature channel, in
  device, channel and property ID order. The server converts Fahrenheit to Celsius and skips other quantities
  such as dew point, unknown units and unavailable readings. With no suitable reading it returns `null`.
  Opening a room adds only that room's detail. Signage gets its board, active
  announcements, weather and enabled sections, without a feed URL or extra navigation.
- `pages` follow server home order. Each parent embeds its selected `data_source`, `tiles` and/or `cards`.
  Derive parent references from nesting. `home.page_id` is the resolved selection. Private assignment lists
  stay on the server.
- `devices` embed channels, properties and both levels of controls. `validation` refers only to these devices.
  Use the generated common snapshot models for all discriminators, including Home Assistant and Third Party.
  The plugin entity decoders require private settings that this response omits. Use `is_linked` for virtual
  projections. Source identities and transform settings stay private.
- `scenes` have no actions. For `requires_action_results`, request composite dispatch and preserve partial,
  confirmed and unconfirmed feedback. An acknowledgement alone cannot confirm a composite result.
  `automations` are summaries, including disabled entries. Graphs, run traces and action targets stay private.
- Shared inputs include authorized security summaries and alerts without source IDs, selected energy summaries,
  and weather for requested locations. A null `doorbell_device_ids` disables rings even for an otherwise
  visible doorbell. The snapshot neither subscribes to rings nor acknowledges alerts.
- Existing device lists, detail and control routes continue using their own guards and hidden-device rules.
  A display can still request permitted information outside its automatic delivery set. The automation list
  remains graph-free. Reading a graph, deleting a routine or triggering it manually still requires owner or
  admin permissions. The existing display enable/disable operation retains its own authorization.
  Admin and integration tokens do not become display tokens. Neither a revision nor an ID grants command access.

## Limits

One response admits at most 500 selected devices, 500 spaces and setup choices, and 2,000 total dashboard rows.
Content hydration uses groups of 300 IDs. Each Devices batch has at most eight devices and 500 joined rows per
query. Master summaries cover at most 500 visible, enabled devices from active integrations. The server scans
device identities in batches and applies the limit before loading channels or state. Automation summaries use the existing
200-row limit and must match the selected total. Security uses its bounded reader with limits
of 500 devices, 100 channels and 100 properties. A board can have up to 100 active announcements. Weather can
request up to eight distinct locations including a default. Exceeding a read limit never produces a truncated
success.

## Wire examples

A complete successful setup response for a home without rooms, shared pages or devices can look like this.

```json
{
  "status": "success",
  "timestamp": "2026-12-30T12:00:00.000Z",
  "request_id": "3136bc4b-e437-42ae-879f-35e0edc2ed43",
  "path": "/api/v1/modules/displays/displays/me/snapshot?protocol=1",
  "method": "GET",
  "data": {
    "protocol": "1",
    "result": "complete",
    "display_id": "00002052-0002-4000-8000-000000000001",
    "revision": "bfee46321d340d114a61f0fed7c342e088c69611d1a6bf21c87708fa2708419e",
    "space_id": null,
    "setup_room_ids": [],
    "views": [],
    "spaces": [],
    "domains": null,
    "master": null,
    "board": null,
    "home": {"page_id": null, "resolution_mode": "fallback"},
    "pages": [],
    "devices": [],
    "validation": {
      "summary": {
        "total_devices": 0, "valid_devices": 0, "invalid_devices": 0,
        "total_issues": 0, "error_count": 0, "warning_count": 0
      },
      "devices": []
    },
    "scenes": [],
    "automations": [],
    "doorbell_device_ids": null,
    "security": {
      "highest_severity": "info",
      "active_alerts_count": 0,
      "has_critical_alert": false,
      "active_alerts": []
    },
    "energy": [],
    "default_weather_location_id": null,
    "weather": [],
    "unavailable": []
  },
  "metadata": {
    "request_duration_ms": 6,
    "server_time": "2026-12-30T12:00:00.000Z",
    "cpu_usage": 15.62
  }
}
```

A reassignment during the read returns HTTP 409 with no snapshot.

```json
{
  "status": "error",
  "timestamp": "2026-12-30T12:00:00.000Z",
  "request_id": "1fab0f3d-df90-4dc7-8d54-80314538c32b",
  "path": "/api/v1/modules/displays/displays/me/snapshot?protocol=1",
  "method": "GET",
  "error": {
    "code": "ConflictError",
    "message": "Snapshot invalidated. Start a fresh read.",
    "details": {"code": "invalidated", "reason": "Snapshot invalidated. Start a fresh read."}
  },
  "metadata": {"server_time": "2026-12-30T12:00:00.000Z"}
}
```

## Verification

From a bootstrapped checkout, regenerate the ignored outputs with `pnpm run generate:openapi` and
`melos rebuild-all`. Then run `bash apps/backend/test/fixtures/display-scope/snapshot.sh`. The Fastify suite
uses SQLite, real display tokens and synthetic time-series observations. It captures the two DDS-1 displays,
empty setup, nested content, integrations, Master and signage in a temporary directory. The generated Flutter
client requests and decodes these success envelopes through a Dio interceptor. The runner removes the directory
on exit. No paired display is needed.
