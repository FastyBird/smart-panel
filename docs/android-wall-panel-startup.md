# Android startup and launcher recovery

[AWP-4](../tasks/features/FEATURE-ANDROID-WALL-PANEL-STARTUP.md) covers the display application.
**No stock firmware has been qualified.** Complete the [inventory](android-wall-panel-inventory.md) and
record an approved recovery route for each unit before changing a default. Keep the vendor launcher installed
and available. If settings, installation or recovery are blocked by policy, stop and record the restriction.

## Choose a startup path

| Path | Installer action | How to undo it |
| --- | --- | --- |
| Ordinary application | Open **FastyBird Smart Panel** from the app list. Pair and verify the assigned room. | Use Android Home to return to the existing launcher. |
| Standard Android Home | From the paired panel, open **Settings › Maintenance › Android Home › Choose**. Confirm that Android may offer the panel, then select **FastyBird Smart Panel** in the system Home picker. | Open the same picker and select the original launcher. Press Home and verify it opens. |
| Vendor startup | If explicitly allowed on this firmware, record the existing value of the vendor's app-on-start selector and select the ordinary panel application there. Keep the standard Home default unchanged for this test. | Restore the previous value in the vendor selector and verify it on the next boot. |

On a small panel scroll Maintenance or the recovery screen to reach the action. The Android Home shortcut
on startup errors, gateway recovery, discovery, room selection and full-screen connection errors only
opens system settings. It cannot enable Home or forget pairing. The loading screen has no controls.
During loading or if the panel cannot start, use the device's own **Settings › Apps › Default apps › Home app**
or its documented equivalent. Verify that route before opting in. Do not clear application data to exit.

If a full-screen connection error covers the inactivity lock, **Android Home after unlock** stays disabled.
Use **Try again**. When the error shrinks to a banner or the connection returns, dismiss the lock normally.
If the error immediately returns, restore connectivity first. Follow the normal unlock procedure for security
overlays. The shortcut cannot dismiss a lock.

The Home component is disabled on install. Confirmation makes it eligible for selection. Canceling a verified
picker leaves it eligible. Only Android controls the default. The panel checks for another accessible
launcher and a Home picker before offering itself. On API 29 and later it also checks role availability.
Screen pinning and lock task mode block the shortcut. The panel opens the system handler for
[Home settings](https://developer.android.com/reference/android/provider/Settings#ACTION_HOME_SETTINGS)
in its own task. Before launch it records the package, class and declared
[alias target](https://developer.android.com/reference/android/content/pm/ActivityInfo#targetActivity)
of each exported [system handler](https://developer.android.com/reference/android/content/pm/PackageManager#MATCH_SYSTEM_ONLY)
for that action. If the selected handler forwards to another Home handler before the first observation,
the panel can verify the destination at the top of its task.

On Android 10 and later the [system Home entry](https://android.googlesource.com/platform/packages/modules/Permission/+/26231a7eac744c7d2a8fea4740926620f56b20c6/PermissionController/src/com/android/permissioncontroller/role/ui/HomeSettingsActivity.java)
can forward directly to the default app picker and finish before the panel pauses, even without
[`noHistory`](https://developer.android.com/reference/android/content/pm/ActivityInfo#FLAG_NO_HISTORY).
The panel [queries](https://developer.android.com/training/package-visibility/declaring#intent-filter-signature)
exported system handlers for `android.intent.action.MANAGE_DEFAULT_APP` protected by
`android.permission.MANAGE_ROLE_HOLDERS`. It accepts a single match in the Home entry's package.
If that package has no match, it requires a single match across system packages. The same task,
package and class checks apply to this picker and its alias target. The panel only reads this metadata.
It does not request that permission or launch the protected activity directly.

Android must also pause the panel or, in [multi-window mode](https://developer.android.com/develop/ui/views/layout/support-multi-window-mode#multi-resume)
on Android 10 and later, give another activity the top resumed position. An incoming call or a focus change
alone cannot confirm the launch. If the launch throws or either check is missing after three seconds,
the panel reports the problem and restores the previous eligibility. This can happen when vendor firmware
hides the destination, uses an unrecognized forwarding route or forces Settings into a separate task.
Use the device's own settings for recovery.

A vendor setting named “Home App” may only launch an app on boot. Record that result as **vendor startup only**
unless the standard picker, Home key and restoration have been verified independently.

The ordinary launcher remains enabled. Home forwards a fresh launcher intent to the same task without copying
caller data. Warm launches may bring forward one scheduled retry. They do not open a route, unlock the panel
or start a second connection. App resume reapplies immersive display mode. There is no boot receiver, device
owner requirement or automatic role request. The **FastyBird Panel Probe** has a separate package, no Home
intent category and no Home channel.

## Recover a gateway

For a configured or previously paired display, the first health check has an eight-second deadline. A failed
connection leaves **Try again**, **Gateway setup** and Android Home available. A new attempt starts five seconds
after a failed attempt finishes. Canceling gateway setup resumes retries. Confirming a pairing reset forgets
the gateway and token and requires pairing again. It also resets the local language, theme, accent color
and screen-off preferences. A build with a fixed gateway continues to use that setting.
A new display can discover a gateway or enter an address manually. Android debug builds also respect the
saved gateway. For an emulator, the host bridge address can still be selected in discovery or entered manually.

If a build changes `FB_APP_HOST` or `FB_BACKEND_PORT` while a panel is paired to another URL, the panel
shows **Gateway setup** and stops automatic retries. The same applies if a previous build saved a token
without its gateway address. The panel never sends the token to an unverified destination.
Canceling keeps the saved data. When the original address is on file, restoring the matching build
configuration lets the panel reuse its pairing. Otherwise, choose **Set up gateway** and confirm the reset. The panel
then contacts the configured gateway without the old credentials. The installation ID stays the same.

If the first read of the saved address fails at startup, fix storage and choose **Restart** on the
initialization error screen. If reading or clearing the pairing fails during setup, fix storage and retry
**Set up gateway**. The same recovery screen appears if a runtime reset fails after a display deletion,
token refusal, factory reset or gateway change. Automatic retries stop until setup succeeds.
The panel clears the token before the address so an interrupted reset cannot transfer the credential
to a new gateway.

When registration is closed or the gateway refuses it with HTTP 403, enable **Permit join** in the admin
app. For HTTP 409, check the existing display registration. Both cases wait for **Try again** or a new
gateway selection. Temporary connection and server failures still retry automatically.

A display deletion and a factory reset can arrive during startup. The panel lets the active attempt finish
before clearing the pairing. Multiple reset requests during that attempt lead to one restart.

A temporary failure to read the display, renew its token or load modules preserves the stored endpoint and
pairing. An explicit rejection or deletion still requires registration. After a successful retry, check the
current room and live values against the gateway. A later socket outage uses the existing connection overlays
and refreshes module data on reconnection.

## Verification

From `apps/panel` with the generated API client and display specs present, run the handoff test with
`kotlinc` and Java. Build each debug APK separately. The output path is shared, so save each merged manifest
before building the other target.

```sh
out=$(mktemp -d)
kotlinc android/app/src/main/kotlin/com/fastybird/panel/untitled/HomeSettingsHandoff.kt \
  test/android/HomeSettingsHandoffTest.kt -include-runtime -d "$out/handoff.jar"
java -jar "$out/handoff.jar"
manifest=build/app/intermediates/merged_manifests/debug/processDebugManifest/AndroidManifest.xml
flutter build apk --debug --no-pub --target lib/main.dart
cp "$manifest" "$out/panel.xml"
flutter build apk --debug --no-pub --target lib/main_wall_panel_probe.dart
cp "$manifest" "$out/probe.xml"
python3 test/android/check_home_manifests.py "$out/panel.xml" "$out/probe.xml"
flutter test --no-pub --concurrency=1 test/core/services/startup_manager_test.dart \
  test/core/services/connection_overlay_provider_test.dart test/features/discovery/presentation \
  test/features/settings/settings_pages_test.dart test/features/wall_panel_probe \
  test/core/services/socket_test.dart test/core/utils/token_store_test.dart \
  test/modules/displays/repositories/display_token_refresh_test.dart test/modules/displays/services \
  test/tools/design_system_checker_test.dart test/features/overlay \
  test/modules/security/security_overlay_controller_test.dart test/modules/security/services \
  test/core/interceptors/retry_interceptor_test.dart test/core/services/size_system_test.dart \
  test/modules/displays/module_test.dart test/core/widgets/accent_scope_test.dart \
  test/modules/system/system_module_action_events_test.dart
dart run tools/check_design_system.dart
flutter analyze --no-pub
```

The Flutter tests use simulated HTTP responses, storage, lifecycle and channel messages. Validate real Android
intent delivery, task reuse and boot separately. Record each step against the exact model and stock firmware.

1. Verify the ordinary launcher, the untouched default, cancellation of both choices, the vendor recovery route
   and the absence of the diagnostic in the Home picker. Where a policy blocks Settings, verify the error
   and unchanged Home eligibility. Verify the disabled shortcut while an offline error covers the lock.
   On Android 10 and later, repeat in split screen or freeform if supported. Leave the picker open
   beside the panel for over three seconds. Confirm Smart Panel stays listed, then cancel and verify
   the original launcher remains the default. Repeat in full screen. On firmware that forwards to the
   default app picker, check both the Maintenance offer and the recovery shortcut. If a launch is silently blocked,
   interrupt the panel with the notification shade, an incoming call or another app in split screen.
   Confirm the previous eligibility is restored in each case. Record a separate-task or hidden picker
   as unverified, even if it appears on screen.
2. Select Home if available. Alternate ordinary and Home launches, rotate and recreate the activity, and
   restart the process. Verify one display, room, navigation stack and socket. Check lock, alarm, permission
   and system dialogs on the actual usable screen.
3. Cold boot with the network absent and then with only the gateway unavailable. Restore each separately.
   Change a room value while offline. Verify automatic and manual recovery, current data, unchanged pairing
   and exit from the offline screen. Test gateway setup cancellation without erasing data.
4. Restore the original launcher and verify Home and a cold boot. Test the vendor selector independently
   where available and restore its previous setting.

| Unit | Ordinary launch and recreation | Android Home and exit | Vendor startup | Cold boot and late network |
| --- | --- | --- | --- | --- |
| Sonoff NSPanel Pro Gen1 A | Pending | Unknown | Unknown | Pending |
| Sonoff NSPanel Pro Gen1 B | Pending | Unknown | Unknown | Pending |
| Portworld | Identify model first | Unknown | Unknown | Pending |
| MOES / Tuya | Confirm SKU and OS first | Unknown | Unknown | Pending |
