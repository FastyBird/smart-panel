# Task: Publish a tested Android wall panel compatibility guide

ID: TECH-ANDROID-WALL-PANEL-COMPATIBILITY
Type: technical
Scope: panel, website, docs
Size: medium
Parent: EPIC-ANDROID-WALL-PANEL-SUPPORT
Status: planned
Priority: P1
Created: 2026-12-30
GitHub: [#2078](https://github.com/FastyBird/smart-panel/issues/2078)

**AWP-7** · [Android Wall Panel Support](../epics/EPIC-ANDROID-WALL-PANEL-SUPPORT.md) · Depends on [AWP-6](../technical/TECH-ANDROID-SONOFF-GEN1-ACCEPTANCE.md)

## 1. Business goal

A user can identify a suitable wall panel and follow tested steps to install, upgrade and recover it.

## 2. Context

Portworld Android testing, two Gen1 units and an unidentified MOES/Tuya panel provide distinct evidence. Sharing a
vendor, case or screen size is insufficient to imply compatibility.

[`display-platforms/page.mdx`](../../apps/website/app/docs/get-started/installation/display-platforms/page.mdx) ·
[`install-display.sh`](../../scripts/install-display.sh) ·
[`EPIC-DISPLAY-UI-REDESIGN.md`](../../tasks/epics/EPIC-DISPLAY-UI-REDESIGN.md) ·
[`display-ui-design-spec.md`](../../docs/display-ui-design-spec.md)

## 3. Scope

**In scope**

Apply the pilot checklist to available Portworld Android panels and the identified MOES/Tuya candidate if
compatible. Publish the exact support matrix and test procedure in the project documentation.

**Out of scope**

Porting Linux to Portworld, unlocking restricted firmware, assuming all Tuya models use Android or requiring new
hardware purchases.

## 4. Acceptance criteria

- [ ] For each candidate record model, firmware, OS, installation path, startup behavior, supported controls,
      sensor access, tested app revision and unresolved limitations.
- [ ] Mark missing model information or inaccessible hardware unverified. If a candidate runs another OS, record
      the evidence and stop Android qualification for that model. Do not block verified Sonoff documentation on
      unavailable secondary hardware.
- [ ] Document external backend setup, first pairing, upgrade, exit, recovery and known differences between
      launcher selection and vendor auto-start. Include explicit guidance for mismatched older APK signers.
- [ ] Distinguish a functional pilot from long-run verification. Link to available endurance evidence and keep
      unknown, partial, failed and verified results distinct.

## 5. Verification

Validate website links, build the affected documentation and have a tester follow the written steps on a verified
unit. Cross-check every supported row against an evidence record.

## 6. Technical constraints

Use precise SKUs and test dates. Keep customer networks, credentials and identifiers out of documentation and
screenshots.
