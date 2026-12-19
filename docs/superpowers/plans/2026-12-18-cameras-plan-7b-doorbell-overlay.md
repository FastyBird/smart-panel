# Doorbell Ring and Alert Camera Overlays Implementation Plan (Plan 7b)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** when someone rings, every wall panel wakes up and shows the doorbell's camera; when a security alert comes from
a camera, the alert shows that camera (#1190, UP-14 of epic #1175).

**Architecture:** the panel's devices module turns the ring event it already receives into a stream. A
`DoorbellOverlayProvider` next to `SecurityOverlayProvider` listens to it and drives one `OverlayManager` entry. The
security alert card gets a picture slot. Both place `CameraSnapshotView` from Plan 7a. A per-display setting
`doorbell_overlay` switches the ring overlay off.

**Tech Stack:** NestJS and TypeORM (one column), Vue 3 admin form, Flutter 3.41.5. No new dependency.

**Spec:** issue #1190, design `docs/superpowers/specs/2026-10-06-unifi-protect-integration-design.md` §7.4 and §14,
`docs/superpowers/plans/2026-11-12-cameras-roadmap.md` (Plan 7, A5), `docs/display-ui-design-spec.md` §5, §7, §8, and
Plan 7a `docs/superpowers/plans/2026-12-18-cameras-plan-7a-panel-snapshots.md`.

**Delivery:** two PRs. **PR 1** (Task 1) `feat(cross): add a per-display doorbell overlay setting`, `Refs #1190`, needs
nothing else. **PR 2** (Tasks 2–4) `feat(panel): show the doorbell camera on ring and the source camera on alerts`,
`Closes #1190`, starts when the #1189 PR and PR 1 are merged.

## Facts the decisions rely on

1. The backend publishes `DevicesModule.ChannelInput.Occurrence` for every integration with a `doorbell` channel, not only
   Protect, and the WebSocket gateway sends it to displays. The panel receives it through `DevicesModule.*` and ignores it
   (`apps/panel/lib/modules/devices/module.dart`, `_socketEventHandler`). The payload is camelCase: `id`, `deviceId`,
   `channelId`, `channelCategory`, `event`, `timestamp` (server), `sourceTimestamp` (optional).
2. The backend removes repeated deliveries of one ring, but two presses are two events. Protect publishes a ring up to
   about a minute late when its first attempts fail.
3. The screen saver and lock screen are the overlay entry `inactivity` (priority 50). Hiding it powers the screen on and
   restarts the inactivity timer. While a full-screen overlay is active the inactivity timeout only restarts itself.
4. Entries draw by priority: `inactivity` 50, `security:alert` 100, connection 200. A custom entry with `closable: true`
   closes on any tap.
5. `OverlayManager.show()` notifies on every call, and the security provider calls it on every status change. A picture in
   the card must keep its state across those rebuilds.
6. Displays table: boolean columns are added with one `ALTER TABLE … ADD COLUMN` (as migration 068 does). The highest
   migration on `main` is 069.

## Decisions

| # | Decision |
|---|---|
| R1 | Every event of a `doorbell` channel (`single_press`, `double_press`, `long_press`) is a ring, from any integration. |
| R2 | A ring shows a full-screen overlay `doorbell:ring`, priority **90**: over the screen saver, under security alerts and connection loss. |
| R3 | It wakes the panel by hiding `inactivity`. With the setting off, nothing is shown and nothing wakes. |
| R4 | One overlay only. A new ring of the same doorbell updates the time and keeps the picture running; a ring of another doorbell replaces it. |
| R5 | It closes by itself **60 s** after the last ring. After Dismiss, rings of the same doorbell within **10 s** are ignored. |
| R6 | A ring that arrives late is not shown: `timestamp` − `sourceTimestamp` is more than **60 s** and at most **10 min**. `sourceTimestamp` is the device's or console's own clock, so any other difference (negative, or larger) means that clock is wrong, and the ring is shown. The panel's clock is never compared. |
| R7 | A doorbell the panel does not know (hidden or removed) shows nothing. One without pictures shows the bell icon, its name and the time. |
| R8 | Buttons: **Open** (device page) and **Dismiss**. A tap on the picture does nothing. No Answer or Unlock: those belong to the doorbell epic and #1729. |
| R9 | The alert card shows the camera of the first listed alert that is not acknowledged and whose source is a camera device; an alert from any other sensor shows no picture. |
| R10 | `doorbell_overlay` is true by default, also for displays that exist already. It can be changed in the admin and in the panel's own display settings. |

## Global Constraints

- No new dependency. Never edit generated code (`spec/api/v1/openapi.json`, `apps/admin/src/openapi.ts`,
  `apps/panel/lib/api`, `apps/panel/lib/spec`); regenerate it.
- Incremental migration only; take the next free number at the time of writing (070 today).
- Admin texts in en-US, cs-CZ, de-DE, es-ES, pl-PL, sk-SK; panel texts in all six `.arb` files with the regenerated
  `app_localizations*.dart`.
- Panel colours and sizes as in Plan 7a; new panel files join `strict` in `apps/panel/tools/design_system.yaml`.
- No image bytes or tokens in logs.

## Review Focus

1. **The screen is powered off when someone rings:** it must come on, and go off again by itself after the overlay closes
   (Task 2).
2. **A child presses the bell ten times:** one overlay, one running picture, no flicker (Task 2).
3. **A security alert arrives during a ring:** the alert is on top, and after it is acknowledged the ring is still there if
   its 60 s have not passed (Task 2).
4. **The connection drops during a ring, or the device is removed:** the overlay closes cleanly, no exception (Task 2).
5. **An old panel talks to a new backend or the other way round:** a missing `doorbell_overlay` counts as on (Tasks 1, 2).

---

### Task 1 (PR 1): The per-display setting

**Files:**
- Modify: `apps/backend/src/modules/displays/entities/displays.entity.ts`, `dto/update-display.dto.ts` and every place that
  lists the display's settings (search for `screen_saver` and `screenSaver`; it is the template)
- Create: `apps/backend/src/migrations/1000000000070-AddDisplayDoorbellOverlay.ts` and its spec in `__tests__/`
- Modify: `apps/admin/src/modules/displays/` store schemas and transformers, `useDisplayEditForm.ts`, `types.ts`,
  `display-edit-form.vue`, `display-overview.vue`, six locale files

**Interfaces — produces:** entity `doorbellOverlay: boolean`, API field `doorbell_overlay`, column `"doorbellOverlay"
boolean NOT NULL DEFAULT (1)`, admin model `doorbellOverlay`.

- [ ] **Step 1: Write the failing tests**
  - migration: `up` keeps an existing display and gives it `1`; `down` removes only that column.
  - DTO: `true` and `false` pass; `"false"` (text) is refused, like `screen_saver`; `null` counts as not sent.
  - service or e2e: a PATCH with `doorbell_overlay: false` is stored and returned.
  - admin: the transformer maps `doorbell_overlay` both ways and a missing value is `true`; the form sends it.
- [ ] **Step 2: Run them, see them fail. Step 3: Implement. Step 4: Run them, see them pass**, plus the full displays
  suites, eslint, `tsc`/`vue-tsc`, and a production migration run on a fresh and on an existing database.
- [ ] **Step 5: Commit and open PR 1.** Texts (en-US): "Show doorbell rings", "Wakes this display and shows the doorbell's
  camera when someone rings." No list filter for it.

### Task 2 (PR 2): The ring overlay

**Files (under `apps/panel/`):**
- Modify: `lib/modules/devices/constants.dart`, `lib/modules/devices/module.dart`, `lib/app/app/body.dart`,
  `lib/modules/displays/models/display.dart`, `repositories/display.dart`
- Create: `lib/modules/devices/services/channel_input_occurrences.dart`,
  `lib/modules/security/services/doorbell_overlay_provider.dart`,
  `lib/modules/security/presentation/widgets/doorbell_ring_view.dart`
- Test: the mirrored paths under `test/`

**Interfaces — produces:**

```dart
class ChannelInputOccurrence {
  final String id; final String deviceId; final String channelId;
  final DevicesModuleChannelCategory channelCategory;
  final String event; final DateTime receivedAt; final DateTime? happenedAt;
  static ChannelInputOccurrence? tryParse(Map<String, dynamic> payload);   // null when a required field is unusable
}
class ChannelInputOccurrencesService { Stream<ChannelInputOccurrence> get stream; void dispose(); }

class DoorbellOverlayProvider {
  DoorbellOverlayProvider({
    required OverlayManager overlayManager,
    required ChannelInputOccurrencesService occurrences,
    required DevicesService devicesService,
    required bool Function() isEnabled,
    required void Function(String deviceId) openDevice,
    DateTime Function() clock = DateTime.now,
  });
  static const String overlayId = 'doorbell:ring';
  static const Duration visibleFor = Duration(seconds: 60);
  static const Duration quietAfterDismiss = Duration(seconds: 10);
  static const Duration tooLate = Duration(seconds: 60);
  static const Duration wrongClock = Duration(minutes: 10);
  void init();
  void dispose();
}
```

- [ ] **Step 1: Write the failing tests** (`fakeAsync`, a real `OverlayManager`)
  - an occurrence with an unknown category or without `deviceId` is ignored, and other device events still work.
  - R1–R7, one test each, with the exact times: closes at 60 s and not at 59 s; a ring at 50 s keeps it until 110 s;
    after Dismiss a ring at 9 s is ignored and one at 11 s shows; delivered 61 s late is ignored; a missing
    `sourceTimestamp`, one 2 hours old and one in the future are shown, with the server's time.
  - a button channel's `single_press` shows nothing.
  - with the screen saver active, a ring hides it; with the real `InactivityOverlayProvider` and a fake
    `ScreenPowerService`, `screenOn` is called, and the screen goes off again after the overlay closed and the lock time
    passed.
  - ten rings in two seconds: one entry, and the `CameraSnapshotView` state object is the same one.
  - `security:alert` shown during a ring is drawn above it; hiding it leaves the ring.
  - `dispose()` and device removal while shown: hidden, timers cancelled.
  - the display model reads a missing `doorbell_overlay` as true.
- [ ] **Step 2: Run, see them fail.**
- [ ] **Step 3: Implement.** `DoorbellRingView` fills the screen: the picture (`BoxFit.contain`, `pausedByOverlays: false`,
  2 s) over the name, "Ringing · 21:47" (12 or 24 hours as the system setting says) and the two buttons; beside the
  picture instead of under it when the screen is wider than high. The entry uses `customBuilder`, `closable: false`, and a
  key per device so a repeated ring keeps the view. `openDevice` uses `NavigationService` with the `/device/<id>` route.
- [ ] **Step 4: Run, see them pass. Step 5: Commit** `feat(panel): show the doorbell camera when someone rings`

### Task 3 (PR 2): The camera in the security alert

**Files:** modify `lib/features/overlay/types/overlay.dart`, `services/overlay_manager.dart`,
`presentation/overlay_layout.dart`, `presentation/overlay_renderer.dart`,
`lib/modules/security/services/security_overlay_provider.dart`; extend their tests.

**Interfaces — produces:** `AppOverlayEntry.media` and `OverlayCardLayout.media` (`Widget?`): a 16:9 picture between the
head and the message, at most 40 % of the height the card has.

- [ ] **Step 1: Write the failing tests**
  - an alert whose `sourceDeviceId` is a camera or a doorbell with a camera shows its picture; one from a smoke sensor,
    from no device, or from a camera known to have no pictures does not.
  - smoke (unacknowledged) and a camera alert together: the camera's picture shows, the smoke row stays first.
  - acknowledging the camera alert moves the picture to the next matching alert or removes it.
  - ten status updates keep one `CameraSnapshotView` state.
  - on the square and on Compact the first row and both buttons are visible without scrolling; with a picture Compact
    lists one row and then "+N more".
- [ ] **Step 2: Run, see them fail. Step 3: Implement** with a key made of the device id. **Step 4: Run, see them pass.
  Step 5: Commit** `feat(panel): show the source camera in security alerts`

### Task 4 (PR 2): The panel's own switch, gallery and documents

- [ ] The switch in `lib/features/settings/presentation/pages/display_settings.dart`, built like the screen saver's, with
  its rollback when saving fails; widget test for both.
- [ ] Gallery entries for the ring view (with and without a picture) and the alert card with a picture.
- [ ] `docs/display-ui-design-spec.md` (§6, §10, §11), the "Panel" section of `docs/cameras-architecture.md`, and UP-14 as
  `(done)` in `tasks/epics/EPIC-UNIFI-PROTECT.md`.
- [ ] From `apps/panel`: `flutter analyze`, `dart run tools/check_design_system.dart`, `flutter test`. Commit, open PR 2.

## Not in this plan

- Answer, talk, Unlock, missed rings, and choosing which panels ring by room: the follow-up doorbell epic.
- A sound on the panel when someone rings.
- A check with a real doorbell: #1197.
