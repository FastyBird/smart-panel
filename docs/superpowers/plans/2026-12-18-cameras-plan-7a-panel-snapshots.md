# Panel Camera Snapshots Implementation Plan (Plan 7a)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the wall panel shows camera pictures: a self-refreshing snapshot on the camera and doorbell pages, a
full-screen view, and a Cameras tab on the Security screen that the Entry overview opens (#1189, UP-13 of epic #1175).

**Architecture:** a new panel module `lib/modules/cameras/` owns everything: a service that downloads one snapshot, a
pure-Dart poller that decides when to download the next one, and a `CameraSnapshotView` widget that runs the poller only
while it can be seen. The device pages, the Security tab and, later, the overlays of #1190 only place that widget.

**Tech Stack:** Flutter 3.41.5, Dio, provider/get_it, `flutter_test`, `fake_async`, `mocktail` (all present; no new
dependency).

**Spec:** issue #1189, design `docs/superpowers/specs/2026-10-06-unifi-protect-integration-design.md` §7.4 and D7,
`docs/superpowers/plans/2026-11-12-cameras-roadmap.md` (Plan 7, amendments A7 and A11), `docs/display-ui-design-spec.md`
§4–§8, REST contract `docs/cameras-architecture.md` "REST API" and "Snapshot cache".

## Facts the decisions rely on

1. The camera and doorbell pages are no longer placeholders. #1935 moved them onto `DeviceStateDetail` with a status
   ring hero and the text "The live image is a follow-up". This plan adds the picture to that hero; it does not write new
   pages.
2. `GET /modules/cameras/cameras/{id}/snapshot` answers the image bytes. `X-Snapshot-Age` (whole seconds) is sent only
   for a stale image. 404 covers: not a camera, no provider for this integration, unknown profile, cameras module
   disabled. 503 covers offline, busy and no answer. The backend caches for at least 2 s and shares one camera call
   between panels, so several panels cost the console the same as one **as long as they ask for the same `profile` and
   `hq`**.
3. The generated `getCamerasModuleCameraSnapshot` returns `Stream<String>`, which destroys binary data. The snapshot goes
   through the shared `Dio` directly; the camera list and detail use the generated `CamerasModuleClient`.
4. `RetryInterceptor` retries 503 and network errors three times with back-off and records metrics. `finalCodesKey` reads
   a decoded JSON body, which a bytes response does not have. A poller with its own timing must opt out.
5. The deck's `PageView` disposes pages that are off screen, so a disposed widget is enough there. Pushed routes and
   full-screen overlays (screen saver, lock screen, connection lost) cover a page without disposing it. `OverlayRenderer`
   sits above the `Navigator`, so a widget inside an overlay has no `ModalRoute`.
6. Every poll makes a new `MemoryImage`, and Flutter's image cache keeps old ones until it holds 100 MB of pixels. A
   panel with 1 GB of RAM cannot afford that.
7. `CameraProfile.channelId` tells which camera channel a profile belongs to. A doorbell with a package camera has two
   `camera` channels; the stream qualities of one channel all give the same picture.
8. The design canvas draws a camera tile, grid and full-screen view but is not in the repository, and §11 lists "camera
   connection states" and the camera details as not drawn. Compose them from §5 and §7.

## Decisions

| # | Decision |
|---|---|
| S1 | Refresh every **2 s** on a device page and in full screen, every **5 s** per grid tile, measured from request start. Never more than one request per view, and at least 500 ms between an answer and the next request. |
| S2 | After a temporary failure the wait doubles from the view's interval up to **30 s**; a success resets it. A 400, 403 or 404 is "not supported": poll every 30 s, so enabling the module or the integration recovers without a restart. |
| S3 | A view polls only while: its route is current, its ticker is enabled, the app is resumed, the device is online, and no full-screen overlay is active. Otherwise the timer and the running request are cancelled; the last picture stays. |
| S4 | A failed refresh keeps the last picture. From **10 s** of age the view says how old it is. From **5 min** (the backend's own limit) the picture is dropped and the view says "No image": an old picture must never pass for the current one. |
| S5 | The word "Live" is not used. These are snapshots; live video is #1192. |
| S6 | Grid tiles and device pages ask for the default profile without `hq`, so all panels share one cache entry. Only full screen asks for `hq=true`. |
| S7 | One selectable picture per distinct `channel_id`; the first uses no `profile` parameter. The label is the device channel's own name, so no provider-specific "package" rule is needed. |
| S8 | A camera whose integration has no pictures (`live_view: false`, e.g. Home Assistant) keeps today's status ring hero. In the grid it shows its icon and "No image" and never polls. |
| S9 | "Cameras" means: devices of category `camera`, and `doorbell` devices with a `camera` channel. The Entry overview and the Security tab use the same helper. |

## Global Constraints

- No new dependency. Package imports only. `snake_case.dart` files.
- Never edit `apps/panel/lib/api`, `apps/panel/lib/spec` or `spec/api/v1/openapi.json`; they are git-ignored and
  regenerated (`melos rebuild-all`).
- New texts in all six `.arb` files (en, cs, de, es, pl, sk); commit the regenerated `app_localizations*.dart`. Reuse
  existing keys first.
- No image bytes, token, or URL with a token in logs, errors or state. `debugPrint` only under `kDebugMode`.
- Sizes in design px through `AppSpacings.scale`; colours from `theme.neutrals`, `theme.status`, `theme.accent` and
  `ThemeColors`; touch targets per §4. Add `lib/modules/cameras/` to `strict` in `apps/panel/tools/design_system.yaml`.
- Every layout works on the square, Compact, Regular and Expanded, portrait and landscape, light and dark.
- Match each file's indentation (the security module uses tabs, most others two spaces). Never run the formatter over
  files you did not change.
- Never use the `generic` device category in code or fixtures for a camera.

## Review Focus

1. **The panel wakes from the screen saver after an hour.** The old picture must not flash as if current: it is older
   than 5 min, so the view shows its loading state until the new one arrives (Task 2).
2. **The answer to a cancelled request arrives late**, after the view was paused, disposed or switched to the package
   camera: it must not replace the picture or notify (Task 2).
3. **A 200 answer that is not a picture** (proxy login page, truncated JPEG): "No image" and a retry, no exception and no
   red error box (Tasks 1 and 3).
4. **The panel runs for days on one camera page:** the image cache must not grow (Task 3).
5. **The camera goes offline while its page is open, then returns:** polling stops and starts again by itself (Task 3).

## File Structure

| File (under `apps/panel/`) | Responsibility |
|---|---|
| `lib/core/interceptors/retry_interceptor.dart` | + `noRetryKey` opt-out |
| `lib/modules/cameras/models/camera.dart` | `CameraModel`, `CameraPicture`: what can be shown for a device |
| `lib/modules/cameras/repositories/cameras.dart` | `CamerasRepository`: loads and keeps `CameraModel`s |
| `lib/modules/cameras/services/camera_snapshot_service.dart` | one snapshot download and its outcome |
| `lib/modules/cameras/services/snapshot_poller.dart` | when to download; picture, age and status |
| `lib/modules/cameras/module.dart`, `export.dart` | `CamerasModuleService` wiring |
| `lib/modules/cameras/utils/camera_devices.dart` | which devices are cameras; what they detect now |
| `lib/modules/cameras/presentation/widgets/camera_snapshot_view.dart` | the polling picture |
| `lib/modules/cameras/presentation/widgets/camera_tile.dart` | tile and grid |
| `lib/modules/cameras/presentation/camera_full_screen_page.dart` | full-screen route |
| `lib/modules/devices/presentation/device_details/{camera,doorbell}.dart`, `widgets/device_state_detail_view.dart` | the hero's picture |
| `lib/modules/security/presentation/security_screen.dart`, `lib/plugins/spaces-synthetic-entry/presentation/system_pages/entry_overview.dart` | Cameras tab and the row that opens it |

Tests mirror these paths under `apps/panel/test/`.

---

### Task 1: Download one snapshot

**Files:**
- Modify: `lib/core/interceptors/retry_interceptor.dart`
- Create: `lib/modules/cameras/models/camera.dart`, `repositories/cameras.dart`, `services/camera_snapshot_service.dart`,
  `module.dart`, `export.dart`
- Modify: `lib/core/services/startup_manager.dart` (create, register, initialise, periodic refresh, dispose and
  unregister, like the energy module)
- Test: `test/core/interceptors/retry_interceptor_test.dart`, `test/modules/cameras/models/camera_test.dart`,
  `test/modules/cameras/services/camera_snapshot_service_test.dart`

**Interfaces — produces:**

```dart
// retry_interceptor.dart: RequestOptions.extra key; true = pass every error on at once.
static const String noRetryKey = 'noRetry';

// models/camera.dart
class CameraPicture { final String? profileId; final String? channelId; }
class CameraModel {
  final String deviceId;
  final bool hasPictures;              // live_view
  final List<CameraPicture> pictures;  // never empty when hasPictures (S7)
}

// repositories/cameras.dart
class CamerasRepository extends ChangeNotifier {
  CameraModel? camera(String deviceId);       // null = not known yet
  Future<void> fetchAll();                    // never throws; a failure keeps what is known
  Future<void> fetchOne(String deviceId);     // never throws
}

// services/camera_snapshot_service.dart
sealed class SnapshotResult {}
class SnapshotImage extends SnapshotResult { final Uint8List bytes; final DateTime takenAt; }
class SnapshotFailure extends SnapshotResult { final bool supported; }   // false for 400, 403, 404
class CameraSnapshotService {
  Future<SnapshotResult> fetch(String deviceId,
      {String? profileId, bool highQuality = false, CancelToken? cancelToken});  // never throws
}
```

- [ ] **Step 1: Write the failing tests**
  - `noRetryKey: a 503 is passed on after one request`, and the same for a connection error. Existing tests stay green.
  - `CameraModel`: three qualities of channel A and one of channel B give two pictures: `(profileId: null, channelId: A)`
    and `(profileId: 'package', channelId: B)`; no profiles with `live_view: true` gives one `(null, null)`;
    `live_view: false` gives none.
  - Service, with a fake `HttpClientAdapter`:
    - 200 `image/jpeg` → `SnapshotImage`, `takenAt` = now; with `X-Snapshot-Age: 12` → now − 12 s; an unreadable header
      counts as 0.
    - The request asks for `ResponseType.bytes`, sets `noRetryKey`, sends `profile` only when given and `hq=true` only for
      high quality.
    - 404, 403, 400 → `SnapshotFailure(supported: false)`; 503, 401, timeout, connection error, cancel →
      `SnapshotFailure(supported: true)`.
    - 200 with `text/html`, or with an empty body → `SnapshotFailure(supported: true)`.
- [ ] **Step 2: Run them, see them fail:** `flutter test test/modules/cameras test/core/interceptors`
- [ ] **Step 3: Implement.** The shared `Dio` has no timeouts, so the service limits the whole request to 20 s and
  cancels it then (the backend gives up on a camera after 10 s). Inject a `DateTime Function() clock` for the tests.
  `fetchAll` runs in the module's `initialize()` and `refresh()`.
- [ ] **Step 4: Run them, see them pass.**
- [ ] **Step 5: Commit** `feat(panel): download camera snapshots from the cameras module`

### Task 2: Decide when to refresh

**Files:** create `lib/modules/cameras/services/snapshot_poller.dart`; test
`test/modules/cameras/services/snapshot_poller_test.dart`.

**Interfaces — produces:**

```dart
enum SnapshotStatus { loading, ready, failed, unsupported }

class SnapshotPoller extends ChangeNotifier {
  SnapshotPoller({
    required Future<SnapshotResult> Function(CancelToken) fetch,
    required Duration interval,
    DateTime Function() clock = DateTime.now,
  });
  static const Duration maxDelay = Duration(seconds: 30);
  static const Duration minGap = Duration(milliseconds: 500);
  static const Duration showAgeFrom = Duration(seconds: 10);
  static const Duration maxAge = Duration(minutes: 5);

  SnapshotStatus get status;
  Uint8List? get bytes;        // null once older than maxAge
  DateTime? get takenAt;
  Duration? get shownAge;      // null below showAgeFrom
  void setActive(bool active);
  void reportUndecodable();    // the widget could not decode the bytes: drop them, count a failure
}
```

It imports no Flutter widget library and knows nothing of routes or overlays.

- [ ] **Step 1: Write the failing tests** (`fakeAsync`, fake `fetch`):
  - nothing is fetched before `setActive(true)`; then at once; then 2 s after the previous **start**.
  - an answer that took 5 s at a 2 s interval: the next request starts 500 ms after it; never two at a time.
  - four temporary failures at 2 s: the waits are 4, 8, 16, 30 s; a success returns to 2 s.
  - `supported: false`: status `unsupported`, next try after 30 s, and a later picture gives `ready`.
  - a failure after a picture keeps `bytes`; `shownAge` is null at 9 s and set at 10 s; listeners are told when it appears
    and every 30 s after.
  - at 5 min without a new picture `bytes` is null and the status is `failed`.
  - `setActive(false)` cancels the token and the timer; a late answer changes nothing and notifies nobody.
  - paused 1 h, then `setActive(true)`: `bytes` is null and the status `loading` before the new answer arrives.
  - `setActive(true)` within the interval of the last success waits for the rest of it instead of fetching again.
  - `dispose()` during a request: no notification, no exception.
- [ ] **Step 2: Run, see them fail. Step 3: Implement. Step 4: Run, see them pass.**
- [ ] **Step 5: Commit** `feat(panel): poll camera snapshots with back-off`

### Task 3: The snapshot view

**Files:** create `lib/modules/cameras/presentation/widgets/camera_snapshot_view.dart`; texts in the six `.arb` files;
test `test/modules/cameras/presentation/widgets/camera_snapshot_view_test.dart`.

**Interfaces — produces:**

```dart
class CameraSnapshotView extends StatefulWidget {
  const CameraSnapshotView({
    super.key,
    required this.deviceId,
    required this.semanticLabel,      // "Front door"
    this.picture,                     // null = the default picture
    this.online = true,
    this.interval = const Duration(seconds: 2),
    this.highQuality = false,
    this.fit = BoxFit.cover,
    this.pausedByOverlays = true,     // #1190 sets false inside an overlay
    this.showAge = true,
  });
}
```

States, from §7's templates scaled to the space: skeleton (loading), picture, picture plus age pill ("2 min ago",
`DatetimeUtils.formatTimeAgo`), and the video-off icon with "No image" (failed without a picture, unsupported, or
offline without a picture). Below roughly 96 design px of width the words go and the icon stays.

- [ ] **Step 1: Write the failing widget tests** (a fake `CameraSnapshotService` in the locator, a 1×1 PNG):
  - polls while visible; stops when another route is pushed over it and starts again when that is popped.
  - stops while `OverlayManager` has an active full-screen overlay and starts again after; with
    `pausedByOverlays: false`, and without any `ModalRoute`, it keeps polling.
  - stops on `AppLifecycleState.paused` and starts on `resumed`.
  - `online: false` stops it; `online: true` starts it again.
  - another `picture` or `deviceId`: the old request's late answer is not shown, and the old picture is gone at once.
  - 50 refreshes leave at most two entries for this view in `PaintingBinding.instance.imageCache`; disposal leaves none.
  - undecodable bytes show "No image", and the next good answer shows the picture.
  - screen readers get "Front door, 2 min ago" and "Front door, No image".
- [ ] **Step 2: Run, see them fail.**
- [ ] **Step 3: Implement.** Decode at the size it is drawn at (`ResizeImage`, width × device pixel ratio),
  `gaplessPlayback: true`, and evict the replaced provider after the new frame is shown. Read the route through
  `ModalRoute.isCurrentOf(context)` in `didChangeDependencies`; a null means "not in a route" and counts as visible.
- [ ] **Step 4: Run, see them pass. Step 5: Commit** `feat(panel): add a self-refreshing camera snapshot view`

### Task 4: The picture on the camera and doorbell pages, and full screen

**Files:** modify `device_state_detail_view.dart`, `device_details/camera.dart`, `device_details/doorbell.dart`; create
`lib/modules/cameras/utils/camera_devices.dart`, `lib/modules/cameras/presentation/camera_full_screen_page.dart`; tests
`device_state_detail_test.dart` (extend), `test/modules/cameras/utils/camera_devices_test.dart`,
`test/modules/cameras/presentation/camera_full_screen_page_test.dart`.

**Interfaces:**
- Consumes: Tasks 1 and 3.
- Produces:

```dart
// DeviceStateHero: drawn edge to edge in the card in place of the ring and the value;
// the hero's buttons stay under it.
final Widget? media;

// utils/camera_devices.dart
List<DeviceView> cameraDevicesOf(DevicesService service);          // S9, sorted by name, then id
bool isCameraDevice(DeviceView device);
List<CameraDetection> activeDetectionsOf(DeviceView device);
class CameraDetection { final IconData icon; final String Function(AppLocalizations) label; }

class CameraFullScreenPage extends StatelessWidget { /* deviceId, picture */ }
```

`activeDetectionsOf` lists what is detected **now**: motion (`motion.detected`), then one entry per `object_detection`
channel whose `detected` is true, by `object_type` (`person`, `vehicle`, `animal`, `package`, `license_plate`, `face`,
`unknown`). Motion is left out when an object is detected.

- [ ] **Step 1: Write the failing tests**
  - a camera with pictures shows `CameraSnapshotView` in the hero, its status word ("Available", "In use", "Offline"), and
    badges "Person" and "Vehicle" while those channels report `true`; the badge goes when they report `false`.
  - a camera with `hasPictures: false` shows today's ring hero and makes no snapshot request; one that is not known yet
    shows the loading picture, and the page calls `fetchOne` once when it opens.
  - a doorbell with two pictures shows two buttons named after its camera channels; the second one requests
    `profile=package`. One picture: no buttons.
  - a doorbell with pictures still says when it last rang; one without a camera channel is unchanged.
  - tapping the picture opens `CameraFullScreenPage`, which asks for `hq=true`, fits the whole picture and goes back with
    its button. It closes when the device is removed.
  - the existing light, microphone, readings and fault rows stay.
- [ ] **Step 2: Run, see them fail.**
- [ ] **Step 3: Implement.** The pages need to remember the selected picture, so they become stateful around the existing
  `DeviceStateDetail`; keep the static content builders and pass the picture in. Share the part both pages need instead of
  copying it. Remove the "live image is a follow-up" comments.
- [ ] **Step 4: Run, see them pass. Step 5: Commit** `feat(panel): show the camera picture on camera and doorbell pages`

### Task 5: The Cameras tab

**Files:** create `lib/modules/cameras/presentation/widgets/camera_tile.dart`; modify `security_screen.dart`,
`entry_overview.dart`; tests `security_view_test.dart` (extend), `entry_overview_test.dart` (extend),
`test/modules/cameras/presentation/widgets/camera_tile_test.dart`.

**Interfaces:**
- Consumes: `cameraDevicesOf`, `activeDetectionsOf`, `CameraSnapshotView`, `CamerasRepository`.
- Produces: `CameraGrid({required List<DeviceView> cameras, required ValueChanged<DeviceView> onOpen,
  ScreenSizeClass? sizeClass})`; `SecurityScreen({super.key, embedded = false, SecurityTab? initialTab})`;
  `SecurityTab { entryPoints, cameras, alerts, events }`.

- [ ] **Step 1: Write the failing tests**
  - the tab shows only when `cameraDevicesOf` is not empty, after Entry points; Alerts stays the first tab selected; if
    the last camera disappears while its tab is open, Alerts shows.
  - a tile shows the 16:9 picture, the name, its detections and "Offline"; a tap opens the device page.
  - tiles that are scrolled out of sight do not poll; the interval is 5 s; a camera with `hasPictures: false` never polls.
  - `initialTab: SecurityTab.cameras` selects the tab, on the square with the list in place of the alarm card.
  - the Entry overview's Cameras row counts `cameraDevicesOf`, and a tap pushes the Security screen on the Cameras tab
    with a back button; from the square's sheet the sheet closes first.
- [ ] **Step 2: Run, see them fail.**
- [ ] **Step 3: Implement** with a lazy grid and `cacheExtent: 0`, at least one column. The Entry row pushes
  `SecurityScreen(initialTab: SecurityTab.cameras)`; no new deck event. Opening the tab calls `fetchAll()` once.
- [ ] **Step 4: Run, see them pass. Step 5: Commit** `feat(panel): add a Cameras tab to the security screen`

### Task 6: Gallery, documents and the full check

- [ ] Gallery: `lib/features/gallery/entries/camera_entries.dart` with a tile and the view in every state (no network).
- [ ] `docs/display-ui-design-spec.md`: the §5 camera row names the widgets, §6 gets a Cameras row with S1, S4, S5 and the
  tab rules, and §10 and §11 drop what now exists. `docs/cameras-architecture.md`: a "Panel" section (S1–S9). Remove the
  camera and doorbell from any "placeholder" list in `docs/display-app-design-spec.md`. Mark UP-13 as
  `(done)` in the task table of `tasks/epics/EPIC-UNIFI-PROTECT.md`, like UP-12.
- [ ] Run and report, from `apps/panel`: `flutter analyze`, `dart run tools/check_design_system.dart`, `flutter test`.
- [ ] Commit `docs(docs): describe the panel's camera views`, then open the PR titled
  `feat(panel): show camera snapshots on camera and doorbell detail pages` with `Closes #1189`.

## Not in this plan

- Doorbell ring overlay and the source camera in the alert overlay: #1190 (Plan 7b), which uses
  `CameraSnapshotView(pausedByOverlays: false)`.
- Live video: #1192. Two-way talk and answering: the follow-up doorbell epic.
- A check on real panels with a real console: #1197.
