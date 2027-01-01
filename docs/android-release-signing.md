# Android release signing and upgrades

The display package is `com.fastybird.smartpanel`. Alpha, beta and stable APKs must use the same release
certificate. Check the actual installed app before attempting an upgrade, even when both APKs came from
[GitHub releases](https://github.com/FastyBird/smart-panel/releases).

## Before upgrading an existing panel

1. Keep the working panel and its backend display record intact. Privately record the backend address, display
   name, room, dashboard assignment, local preferences and the route back to the vendor launcher. Confirm
   administrator access and how to pair a replacement. Back up the backend using the site's normal procedure.
   Do not copy tokens, credentials or pairing codes into notes, logs or support requests.
2. On an authorized workstation, use Android SDK Build Tools 36.0.0. Obtain the full **certificate SHA-256**
   through an independently trusted maintainer channel. The APK checksum in `.apk.sha256` checks the downloaded
   bytes. It cannot establish the signer's identity.
3. Inspect the candidate and the installed base APK. If you have an authorized, already connected ADB target,
   `adb -s "$SERIAL" shell pm path com.fastybird.smartpanel` lists its files. Copy only the path ending in
   `/base.apk` (omit the `package:` prefix) with `adb -s "$SERIAL" pull "$BASE_APK_PATH" installed.apk` into
   a private temporary directory. If this is unavailable, use a retained copy of the exact installed APK
   whose identity you can establish. Stop if uncertain.

   ```sh
   tools="$ANDROID_HOME/build-tools/36.0.0"
   "$tools/apksigner" verify --verbose --print-certs installed.apk
   "$tools/apksigner" verify --verbose --print-certs "$CANDIDATE_APK"
   "$tools/aapt2" dump badging installed.apk
   "$tools/aapt2" dump badging "$CANDIDATE_APK"
   ```

4. Proceed with an in-place update only if both signatures verify, both have exactly one signer with the
   authorized full fingerprint and package name, and the candidate `versionCode` is higher. Check that the panel
   supports API 24 or later and the APK contains its ABI. Delete the temporary APK copy after inspection.
   Confirm registration, room and settings after any update.

**Stop on any mismatch, unknown value or `INSTALL_FAILED_UPDATE_INCOMPATIBLE`.** Leave the old app and data
in place. Do not retry with a downgrade, clear storage or uninstall as an automatic fallback. For example,
alpha.73 and alpha.74 used distinct Android Debug certificates (prefixes `dba882e7d6c3f647` and
`79a48dd5bf7613a0`). Neither prefix authorizes an upgrade. An existing debug installation cannot be upgraded
in place to the new release certificate on Android 8.1.

If the original signer is unavailable, the owner can defer migration indefinitely. A separately approved manual
reinstall can erase local authentication, preferences and registration. A backend backup does not restore
device credentials. Arrange local recovery access first, plan to pair again and reassign the saved room and
dashboard. Retire a stale backend registration only after confirming the replacement works. Device installation
and recovery tests belong to AWP-5 and AWP-6.

## Release owner setup

Before allowing an Android release, the repository owner must complete these steps.

- Secure a long-lived, backed-up production PKCS#12 keystore with private key alias `smart-panel` and the same
  strong password for the key and store. Recover the authorized key if one already exists. Never substitute a
  debug or temporary key. Keep recovery copies and passwords separately under controlled access.
- Review the public certificate independently. Set the repository Actions variable
  `FB_PANEL_ANDROID_CERT_SHA256` to its full SHA-256 fingerprint, 64 hexadecimal digits without separators.
  Distribute this public fingerprint to installers through a trusted channel. Do not derive the expected
  fingerprint from the candidate APK or automatically update it when signing fails.
- Create a [protected GitHub environment](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
  named `android-release`. Add the release owner under **Required reviewers** and disable **Allow administrators
  to bypass configured protection rules**. With a single maintainer, leave **Prevent self-review** unchecked
  so the owner can approve a run they started. Every signing job still needs manual approval.
- Restrict deployments to branches `main`, `alpha-*.*.*`, `beta`, `beta-*.*.*` and tags `v*`. Protect the
  allowed refs. A name pattern alone cannot establish trust.
- Provision only **environment secrets** `FB_PANEL_ANDROID_KEYSTORE_BASE64` (single-line base64 of the keystore)
  and `FB_PANEL_ANDROID_KEYSTORE_PASSWORD`. Use the owner's approved secret transfer method. Never place
  signing inputs in Git, shell history, workflow inputs, build caches or issue reports. No signing material
  is required for local debug builds, local `flutter run --release` or pull requests.

## Approve a signing job

Open the release run in **Actions**. Check the channel, ref, version and source commit used for the unsigned
APK. Inspect the calling workflow, `sign-android.yml` and `android_release.py` at the run's commit before
granting access to the signing key. Reject the deployment if the request or any of these inputs is unexpected.

Choose [Review deployments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments),
select only `android-release` and click **Approve and deploy**. This releases the signing job for that run.
Check the signed APK and its published fingerprint before distributing it.

## Release checks

The [Android build script](../.github/scripts/android_release.py) sets Android's
[`versionCode`](https://developer.android.com/studio/publish/versioning) to whole seconds since 2020-01-01 UTC
and passes it to Flutter and the app. It uses the full release version as `versionName`. Gradle emits an
unsigned release APK for publishing. Local builds keep the development signature.

All three workflows share the `release-publish` concurrency group. The
[signing workflow](../.github/workflows/sign-android.yml) uses a fresh runner with read-only repository access.
Only the signing step receives the keystore and password. It decodes the key outside the checkout in a private
temporary directory, checks the certificate before signing and removes the key before exporting any artifact.
The signer and the final upload job both check the APK and release history. The final job verifies the exact
downloaded, named APK and checksum immediately before uploading assets.

- [`apksigner`](https://developer.android.com/tools/apksigner) must verify a single, expected non-debug signer
  with a v2 signature. The package, version name, code, minimum SDK 24 and non-debuggable manifest must match.
  Both `armeabi-v7a` and `arm64-v8a` must contain the matching Flutter engine and app libraries.
- The highest code in the seven legacy APKs through alpha.74 was 74. From the next APK onward, each release's
  `version.json` records `android.versionCode`, `android.certificateSha256` and the APK's `android.sha256`.
  Checks read all pages of published release assets, including prereleases and previous attempts. The file hash
  must match GitHub's APK digest. Keep these records with the APKs.
- On missing or inconsistent history, a changed certificate or a repeated/lower code, stop and investigate.
  Recover the original identity or missing evidence before retrying. Rebuild stale APKs with a fresh code.
  Do not lower the recorded floor. A failed Android gate prevents attachment of release assets. Other package
  jobs can already have run, and the stable workflow starts from an existing GitHub release.

For local validation use Java 17, Python 3.11+, Android platform 36 and Build Tools 36.0.0 under `ANDROID_HOME`.
Run `python3 -B .github/scripts/test/test_android_release.py` and
`node --test .github/scripts/test/android-release.test.cjs` after installing the workspace dependencies.
The tests use disposable keys and local APK fixtures. A production certificate and on-device upgrade still
require separate authorized verification.
