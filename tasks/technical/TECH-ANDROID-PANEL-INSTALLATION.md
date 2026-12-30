# Task: Make Android install and upgrade checks reproducible

ID: TECH-ANDROID-PANEL-INSTALLATION
Type: technical
Scope: installer, backend, docs
Size: medium
Parent: EPIC-ANDROID-WALL-PANEL-SUPPORT
Status: planned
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

- [ ] Resolve exact release tags and asset names including prereleases. Verify integrity against published metadata
      and check the intended package, signer and versionCode before replacing an app.
- [ ] Fail clearly on no target, ambiguous target, incompatible API or ABI, wrong package, invalid artifact,
      mismatched signer or downgrade. Never clear data or uninstall as automatic recovery.
- [ ] On success verify the installed version on the selected unit and distinguish installation from application
      health and Home role selection. Preserve existing CLI behavior for other platforms.
- [ ] Explain which checks require platform tools and provide a safe manual path where appropriate. Separate
      official vendor installation choices from the ADB route.

## 5. Verification

Use fake download and device-tool responses plus signed test artifacts. Cover alpha.73 to alpha.74 as an
incompatible fixture, two matching upgrades, corrupt downloads and two attached units. Verify no install runs on
preflight failure.

## 6. Technical constraints

Use existing tooling where practical and unique temporary files with cleanup. This work does not depend on the
older panel updater epic being implemented.
