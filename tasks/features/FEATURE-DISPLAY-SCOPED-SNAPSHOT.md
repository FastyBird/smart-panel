# Task: Serve a consistent snapshot to the authenticated display

ID: FEATURE-DISPLAY-SCOPED-SNAPSHOT
Type: feature
Scope: backend, panel
Size: large
Parent: EPIC-DISPLAY-DATA-SCOPING
Status: planned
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

- [ ] Authenticate the display and bind all chunks to its identity and configuration revision. Reject attempts to
      select a different display, stale revision, or arbitrary extra IDs.
- [ ] Define complete, empty, unavailable and invalidated results. Mixing pages or chunks across revisions triggers
      a fresh read. Document how older apps and servers are identified during rollout.
- [ ] Ensure direct detail, control, list and mutation paths enforce their own existing permissions. Explicitly
      document where display scoping limits delivery versus access. Keep administrative data and automation graphs
      private.
- [ ] Generate OpenAPI and client changes from backend sources. Publish example responses and limits, including a
      complete response with no devices.

## 5. Verification

Backend e2e with two display tokens, an administrator, a revoked token and a reassignment mid-read. Compare
returned IDs to DDS-1 and validate generated Dart decoding.

## 6. Technical constraints

Use existing response envelopes and token validation. Keep protocol negotiation explicit. A failed authorized read
must never trigger an unrestricted retry.
