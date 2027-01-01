# Task: Serve a consistent snapshot to the authenticated display

ID: FEATURE-DISPLAY-SCOPED-SNAPSHOT
Type: feature
Scope: backend, panel
Size: large
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: done
Priority: P0
Created: 2026-12-30
GitHub: [#2056](https://github.com/FastyBird/smart-panel/issues/2056)

**DDS-5** · [Display Data Scoping](../epics/EPIC-DISPLAY-DATA-SCOPING.md) · Depends on [DDS-4](../technical/TECH-DISPLAY-BULK-DEVICES.md)

## 1. Business goal

The display can restore its pages and controls from one consistent view of the current assignment.

## 2. Context

The current module reads can see different revisions of the same home. A display token identifies the caller
independently of any space or display ID supplied by the app.

[`display-token.service.ts`](../../apps/backend/src/modules/displays/services/display-token.service.ts) ·
[`home-resolution.service.ts`](../../apps/backend/src/modules/displays/services/home-resolution.service.ts) ·
[`dashboard/module.dart`](../../apps/panel/lib/modules/dashboard/module.dart) ·
[`dashboard-nested-children.e2e-spec.ts`](../../apps/backend/test/dashboard-nested-children.e2e-spec.ts) ·
[`automations-architecture.md`](../../docs/automations-architecture.md)

## 3. Scope

**In scope**

Expose the resolved data through the display API, including bulk devices, spaces, nested dashboard content, scenes,
automation summaries and required shared state. Define a revision and a recovery path for incomplete reads.

**Out of scope**

Changing admin or integration clients, UI presentation and switching Flutter startup to the new API.

## 4. Acceptance criteria

- [x] Authenticate the display and bind all chunks to its identity and configuration revision. Reject attempts to
      select a different display, stale revision, or arbitrary extra IDs.
- [x] Define complete, empty, unavailable and invalidated results. Mixing pages or chunks across revisions triggers
      a fresh read. Document how older apps and servers are identified during rollout.
- [x] Ensure direct detail, control, list and mutation paths enforce their own existing permissions. Explicitly
      document where display scoping limits delivery versus access. Keep administrative data and automation graphs
      private.
- [x] Generate OpenAPI and client changes from backend sources. Publish example responses and limits, including a
      complete response with no devices.

## 5. Verification

Backend e2e with two display tokens, an administrator, a revoked token and a reassignment mid-read. Compare
returned IDs to DDS-1 and validate generated Dart decoding.

## 6. Technical constraints

Use existing response envelopes and token validation. Keep protocol negotiation explicit. A failed authorized read
must never trigger an unrestricted retry.

## 7. DDS-6 and DDS-7 handoff

See the [protocol, examples and limits](../../docs/display-snapshot.md). A successful display `/me` advertises
`X-Display-Snapshot-Protocols: 1`. The client opts in with
`GET /api/v1/modules/displays/displays/me/snapshot?protocol=1`. The bearer token supplies the identity.
Protocol 1 has one response, with optional `master_room_id` and `revision` preconditions checked on the server.

- DDS-6 should invalidate affected selections and keep each command's permission checks. The revision is an
  equality check on the selected configuration. Order live events separately and retain measurement timestamps
  and freshness metadata even when the revision stays equal.
- DDS-7 should stage a complete response for the current identity and local request generation. Empty collections
  clear previous data. Use the generated snapshot device models even for Home Assistant and Third Party. Their
  administrative entity decoders require settings that are deliberately absent here.
- Discard a stale or incomplete response. Even an unrelated concurrent SQLite write can produce a 409.
  Retry once immediately without `revision`, then coalesce invalidations and use bounded backoff with one
  read in flight. Back off from the first 503. Never poll in a tight loop or recover by fetching a larger set.
  Existing app startup and WebSocket routing remain unchanged.

## 8. Local verification

Regenerate the ignored OpenAPI and client outputs with `pnpm run generate:openapi` and `melos rebuild-all`.
Run `bash apps/backend/test/fixtures/display-scope/snapshot.sh` to check the HTTP boundary and decode the
resulting DDS-1 and integration fixtures with the generated Dart client. The 13 backend scenarios and five
Flutter tests passed. Nine related backend suites passed all 265 tests.

The display device integration suite also checks the Master limit with a full page of inactive devices,
exactly 500 active devices and a 501st active device. Room summaries select ambient measurements in
Celsius, convert Fahrenheit and skip other quantities and unsupported units.
