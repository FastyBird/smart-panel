# Task: Make Android install and upgrade checks reproducible

ID: TECH-ANDROID-PANEL-INSTALLATION
Type: technical
Scope: installer, backend, docs
Size: medium
Parent: EPIC-ANDROID-WALL-PANEL-SUPPORT
Status: review
Priority: P1
Created: 2026-12-30
GitHub: [#2076](https://github.com/FastyBird/smart-panel/issues/2076)

**AWP-5** · [Android Wall Panel Support](../epics/EPIC-ANDROID-WALL-PANEL-SUPPORT.md) · Depends on [AWP-1](../bugs/BUG-ANDROID-RELEASE-SIGNING.md)

## 1. Business goal

A technician can select the right APK, detect an incompatible upgrade and keep the existing panel usable.

## 2. Context

The shell installer, backend update command and display platform guide all address APK installation. The older
panel app update plan covers additional remote update orchestration.

[`install-display.sh`](../../scripts/install-display.sh) ·
[`update-panel.command.ts`](../../apps/backend/src/modules/system/commands/update-panel.command.ts) ·
[`display-platforms/page.mdx`](../../apps/website/app/docs/get-started/installation/display-platforms/page.mdx) ·
[`FEATURE-PANEL-APP-UPDATES.md`](../../tasks/features/FEATURE-PANEL-APP-UPDATES.md)

## 3. Scope

**In scope**

Align the existing Android install and update entry points with release asset naming, integrity, explicit target
selection, signer and version checks. Document the verification procedure.

**Out of scope**

Remote OTA orchestration, silent installs, publishing an app store repository or changing Linux packages.

## 4. Acceptance criteria

- [x] Resolve exact release tags and asset names including prereleases. Verify integrity against published metadata
      and check the intended package, signer and versionCode before replacing an app.
- [x] Fail clearly on no target, ambiguous target, incompatible API or ABI, wrong package, invalid artifact,
      mismatched signer or downgrade. Never clear data or uninstall as automatic recovery.
- [x] On success verify the installed version on the selected unit and distinguish installation from application
      health and Home role selection. Preserve existing CLI behavior for other platforms.
- [x] Explain which checks require platform tools and provide a safe manual path where appropriate. Separate
      official vendor installation choices from the ADB route.

## 5. Verification

Use fake download and device-tool responses plus signed test artifacts. Cover alpha.73 to alpha.74 as an
incompatible fixture, two matching upgrades, corrupt downloads and two attached units. Verify no install runs on
preflight failure.

### Local evidence and limits

The [shared verifier](../../apps/backend/src/modules/system/scripts/android_install.py) serves the shell
installer, `system:update:panel` and `smart-panel-service update-panel`. Use `--platform android --serial <id>`
and an independently trusted `FB_PANEL_ANDROID_CERT_SHA256`. Select an exact `--version`, one prerelease
channel (`--alpha` or `--beta`) or the latest stable release by default. The script uses a local verifier when
its SHA-256 matches. If the file is absent, unreadable or from a different revision, the script downloads the
pinned Git blob independently of the APK version and checks the same SHA-256. It runs only the verified bytes
from a private temporary directory and leaves the checkout untouched. When the verifier changes, update both
`helper_blob` (`git hash-object`) and `expected` (SHA-256) in `scripts/install-display.sh`.

- `python3 -IB scripts/test_android_install.py` exercises local, standalone and piped scripts, fake release assets,
  device selection, failed preflight with zero writes, transfer errors, post-install reads and cleanup.
- `python3 -IB scripts/test_android_install_signed.py` uses the AWP-1 test fixture builder, Python 3.11+,
  Java 17, Android platform 36 and Build Tools 36.0.0. Two distinct disposable signers reproduce the
  alpha.73 → alpha.74 rejection. One disposable identity supports two successive upgrades on fixture A
  and an independent upgrade on fixture B. A broken signature fails even with matching file hashes.
- `pnpm --filter @fastybird/smart-panel-backend exec jest --runInBand update-panel.command.spec android-install.spec`
  covers CLI routing, Linux and flutter-pi confirmation and failures. Run
  `node --test build/tests/android-update.test.mjs` for the packaged command.

The automated tests use simulated GitHub and ADB responses. A separate check fetched the pinned blob from
GitHub with both a standalone copy and a piped script. Both verified the helper and stopped at the missing
certificate fingerprint with no ADB on the path. The published signing identity remains pending in AWP-1.
No release binary or physical unit was used. AWP-6 owns device evidence, including registration, application
health, startup and recovery.

## 6. Technical constraints

Use existing tooling where practical and unique temporary files with cleanup. This work does not depend on the
older panel updater epic being implemented.
