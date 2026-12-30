# Task: Keep the Android application identity across releases

ID: BUG-ANDROID-RELEASE-SIGNING
Type: bug
Scope: panel, ci, docs
Size: medium
Parent: EPIC-ANDROID-WALL-PANEL-SUPPORT
Status: planned
Priority: P1
Created: 2026-12-30
GitHub: [#2072](https://github.com/FastyBird/smart-panel/issues/2072)

**AWP-1** · [Android Wall Panel Support](../epics/EPIC-ANDROID-WALL-PANEL-SUPPORT.md) · Can start independently

## 1. Business goal

An installer can upgrade the panel without losing its registration, room or settings.

## 2. Context

The release build uses signingConfigs.debug. Inspection of the published alpha.73 and alpha.74 APKs found different
signer certificate SHA-256 prefixes (dba882e7d6c3f647 and 79a48dd5bf7613a0) under the same package name. Android
8.1 cannot treat that pair as a normal in-place upgrade.

[`build.gradle`](../../apps/panel/android/app/build.gradle) ·
[`alpha-release.yml`](../../.github/workflows/alpha-release.yml) ·
[`beta-release.yml`](../../.github/workflows/beta-release.yml) ·
[`release.yml`](../../.github/workflows/release.yml) ·
[`update-panel.command.ts`](../../apps/backend/src/modules/system/commands/update-panel.command.ts)

## 3. Scope

**In scope**

Configure a stable signing identity for published APKs. Add a check of the actual release artifacts and a migration
note for existing differently signed installations.

**Out of scope**

Publishing a release, changing app ID, installing on a user's device or silently uninstalling an incompatible
version.

## 4. Acceptance criteria

- [ ] Alpha, beta and stable workflows use a consistent authorized release certificate for
      com.fastybird.smartpanel. Keep local debug builds usable without production keys.
- [ ] Reject a publishable build that lacks release signing material or has a debug or unexpected signer. Scope key
      access to trusted build steps. Never include private signing material in logs, caches or artifacts.
- [ ] Validate final APK package, versionCode progression across channels, minimum SDK, supported ARM libraries and
      signing certificate against the expected values. Check the APK after any packaging steps.
- [ ] Document how to identify older incompatible installs and preserve pairing information where possible. Explain
      data loss and re-enrollment risks of any manual reinstall and offer a way to stop safely.

## 5. Verification

Build twice in clean environments with disposable test credentials. Verify the match, then exercise mismatched
signer, missing key and reused versionCode failures. AWP-6 verifies installation on actual hardware.

## 6. Technical constraints

Compare certificate fingerprints independently of APK file checksums. Follow the repository's existing release
triggers and keep public pull request checks free of release credentials.
