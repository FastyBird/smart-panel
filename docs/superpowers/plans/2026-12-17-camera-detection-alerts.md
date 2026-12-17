# Camera Detection Alerts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** camera object and sound detections raise security alerts by type. A person or breaking glass raises an
alert, a cat in the garden or a parcel does not, and the alert names the detection type and the camera (#1193, UniFi
Protect epic #1175, UP-16).

**Architecture:** the detection-rules format gains an AND guard (`when:`) and an optional `subtype`, and a channel
category may hold a list of rules instead of one. `SecuritySensorsProvider` evaluates every rule of a channel's
category. A rule with a subtype files its alert under `sensor:<deviceId>:<alertType>:<subtype>` and carries a message
with the detection type and the device name. A rule without a subtype behaves exactly as today, with the same alert ID.
The built-in rules add `object_detection` (person, vehicle) and `sound_detection` (glass break, burglar alarm). No
schema, migration or API contract change.

**Tech Stack:** NestJS 11, `yaml` parser, Jest.

**Spec:** issue #1193 (its acceptance list is the contract). Design
`docs/superpowers/specs/2026-10-06-unifi-protect-integration-design.md` §3.3, §14, §14a, §15. Roadmap
`docs/superpowers/plans/2026-11-12-cameras-roadmap.md` Plan 8. Channel and property names from `spec/devices/channels.yaml`
(`object_detection` :1255 with `detected` and `object_type`, `sound_detection` :1305 with `detected` and `sound_type`)
and `apps/backend/src/modules/devices/devices.constants.ts` (`ChannelCategory.OBJECT_DETECTION` :150,
`SOUND_DETECTION` :158, `PropertyCategory.OBJECT_TYPE` :229, `SOUND_TYPE` :252), merged with UP-1 (#1177).

## How detection works today (facts the decisions rely on)

All paths are under `apps/backend/src/modules/security/`.

1. `spec/definitions/detection-rules.yaml` maps each channel category to **one** rule: `alert_type`, `severity` and a
   `properties` list. `spec/detection-rules.types.ts` types it as `Record<string, YamlSensorRule>`.
2. `DetectionRulesLoaderService.loadAllRules()` (`spec/detection-rules-loader.service.ts:35-62`) loads the built-in
   file, then the optional user file `var/security/detection-rules.yaml` (`SECURITY_SPEC_PATH` overrides the folder).
   `resolveAndMergeRules()` (:68-82) stores one `ResolvedSensorRule` per category key, so a user rule for a category
   **replaces** the built-in rule. An invalid rule is skipped (the built-in one stays). An invalid property check is
   skipped on its own (:143-165).
3. `SecuritySensorsProvider.buildSignals()` (`providers/security-sensors.provider.ts:67-155`) looks up one rule per
   channel (:86), runs `evaluateRule()` (:392-429) and builds the alert ID `sensor:${device.id}:${rule.alertType}`
   (:102). `evaluateRule` returns on the **first** property check that matches (OR), so "detected AND type is person"
   cannot be written.
4. `identifySensor()` (:198-226) names the sensor by the channel its rule properties read, following projected
   properties back to their source channel. `dedupeBySensor()` (:298-356) collapses candidates by
   `<sensorId>:<alertType>`, then by alert ID. A person detection next to camera motion on one camera would share the
   ID `sensor:<cam>:intrusion` and collapse to one alert.
5. `adjustSeverityForArmedState()` (:474-492) lowers `intrusion` and `entry_open` alerts to `info` when the alarm is
   explicitly `disarmed`, whatever their configured severity.
6. `SecurityAlert.message` exists (`contracts/security-signal.type.ts:19`) and the aggregator copies it into the
   response model (`services/security-aggregator.service.ts:219`), but no provider sets it today. The panel shows it
   verbatim: the alert overlay uses `alert.message ?? <localised type title>`, the alerts list shows
   `<device name> · <message> · <time ago>` (`apps/panel/lib/modules/security/presentation/security_screen.dart:353-363`).
   The backend has no localisation of its own: notification titles are English (`Security alert: <type>`).
7. Acknowledgements are stored by alert ID (`entities/security-alert-ack.entity.ts`, `SecurityAlertAckService`) and
   applied by ID in `SecurityService.annotateAcknowledgements()` and `SecurityStateListener.syncAckRecords()`.
   `SecurityEventsService` tracks transitions by alert ID and keys the raised notification `alert:<id>` (:258-268).
8. `SecurityAggregatorService.aggregateBounded()` (:76-84) fetches only the channel categories that have rules and
   only the property categories the rules read. A property only read by a guard would not be loaded.
9. `SecurityStateListener` recalculates on property changes only for `SECURITY_PROPERTY_CATEGORIES` and
   `SECURITY_CHANNEL_CATEGORIES` (`listeners/security-state.listener.ts:26-51`). Neither list has the two new
   categories, so a person detection would only show up on the next unrelated recalculation.
10. A doorbell ring is a `doorbell` channel `event` (`spec/devices/channels.yaml:2805`). No rule exists for `doorbell`,
    so it raises no alert, and the panel doorbell overlay (UP-14) handles it.

### Differences from the issue text

The issue was written in October. Its description of the rule format, `evaluateRule` and the alert ID still holds. Since
then the provider gained sensor de-duplication across projections (fact 4) and the bounded aggregation (fact 8). The
plan follows the current code: the guard's properties take part in sensor identity and in the bounded fetch, and the
listener lists (fact 9) are extended, although those files are not in the issue's file list.

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| D1 | **A category maps to one rule (today's form) or to a list of rules.** A rule has `alert_type`, `severity`, `properties` (required, OR, as today), and two new optional keys: `when` (a list of property checks, all must match) and `subtype` (`^[a-z0-9_]+$`). | The existing single-rule form and existing user files load unchanged. `when` is the AND guard from the design (§14). `subtype` has to be safe inside a colon-separated ID. |
| D2 | **A rule triggers when every `when` check matches and at least one `properties` check matches.** A guard check whose property is missing or has no value does not match. The timestamp comes from the matching `properties` check, as today. | "Detected AND type is person". A channel without an `object_type` value must not pass a person guard. The trigger property (`detected`) is what changes when a detection starts, so it dates the event. |
| D3 | **An invalid `when` check (unknown property or operator) drops the whole rule with a warning.** An invalid `properties` check is still dropped on its own, as today. An invalid `subtype` drops the rule. | Dropping one guard check would widen the rule: a person rule without its guard would raise an intrusion for every animal. A rule that fires more than written is worse than a missing one, and the warning says why. |
| D4 | **`getSensorRules()` returns `Map<string, ResolvedSensorRule[]>`**, ordered: built-in order first, then rules the user file adds. `ResolvedSensorRule` gains `subtype: string \| null` and `when: ResolvedPropertyCheck[]` (empty when absent). | One lookup per channel stays a map lookup. The order makes evaluation, and the alert that names a sensor when two rules collapse (D7), deterministic. |
| D5 | **Merge by rule identity `(category, subtype)`.** A user rule replaces the built-in rule with the same identity in place, and a new identity is appended. A user rule without a subtype therefore replaces the category's built-in rule without a subtype, which is exactly today's behaviour for every existing override file. Two rules with the same identity in one file: the later one wins, with a warning. | Promoting `animal` to an alert (acceptance) is one entry in the user file, and the defaults for person and vehicle stay. Existing override files only use the single-rule form, so their result is unchanged. |
| D6 | **Alert ID `sensor:<deviceId>:<alertType>:<subtype>` for a rule with a subtype; `sensor:<deviceId>:<alertType>` otherwise.** All built-in rules for the existing categories have no subtype. | Acceptance 2 and 3. Stored acknowledgements, event history and open notifications keyed by the old IDs keep matching. |
| D7 | **The sensor de-duplication key stays `<sensorId>:<alertType>`.** | Acceptance 3. Every detection type is its own channel (`object_detection` and `sound_detection` are `multiple`), so the key already separates them, and a projection of a person channel still collapses with its source. If two rules of one category match the same channel with the same alert type, they describe one sensor and give one alert: the first rule in order names it, and the highest severity wins (today's merge). |
| D8 | **Default rules** (`subtype` = the type value, guard `<type property> eq <value>`, trigger `detected eq true`): `object_detection` `person` → intrusion/warning, `vehicle` → intrusion/info; `sound_detection` `glass_break` and `burglar_alarm` → intrusion/critical. **No rule** for `animal`, `package`, `face`, `license_plate`, `unknown`, `siren`, `baby_cry`, `speech`, `dog_bark`, `car_horn`. | The tables in the issue (design §14a, confirmed 2026-10-06). No rule means no alert; those channels still drive panel badges and other consumers. |
| D9 | **Severity when disarmed is unchanged code**: every intrusion rule, the new ones included, drops to `info` when the alarm is explicitly disarmed. A critical glass break therefore shows as `info` while disarmed. | Acceptance: "matches `motion`". Same function, no special case. |
| D10 | **Message `<Type> detected by <device name>`** for rules with a subtype, for example `Person detected by Front door` and `Glass break detected by Garage`. The type label is the subtype with underscores replaced by spaces and the first letter upper-cased. The device name falls back to the device ID. Alerts of rules without a subtype keep no message. English, built in the provider. | Acceptance 7. The backend has no localisation (fact 6), notification titles are English, and the panel already localises the type title itself. Existing alerts keep today's output exactly. |
| D11 | **The raised notification carries the alert message** (`message` in `notifications.notify`, only when set). | The notification is how the admin hears about the alert outside the app. Without the message it only says `Security alert: intrusion`. One line in `SecurityEventsService.notifyAlertRaised()`, existing alerts unchanged. |
| D12 | **The listener reacts to the new categories**: add `OBJECT_DETECTION` and `SOUND_DETECTION` to `SECURITY_CHANNEL_CATEGORIES` and `OBJECT_TYPE` and `SOUND_TYPE` to `SECURITY_PROPERTY_CATEGORIES`. | Fact 9. Without it a person detection reaches the panel only on the next unrelated recalculation. |
| D13 | **Guard properties count everywhere rule properties count**: in `identifySensor()` and in the bounded fetch's property categories (`aggregateBounded`). | Facts 4 and 8. A bounded pass that did not load `object_type` would fail every guard and drop person alerts from the space and home views. |
| D14 | **Doorbell ring stays out of security.** Documented in a header comment of `detection-rules.yaml` and in a new "Security alerts" section of `docs/cameras-architecture.md`, with a test that a doorbell `event` raises no alert. | Acceptance 9. Fact 10. |
| D15 | **No migration, no OpenAPI change.** | No entity or Swagger model changes. `message` already exists in the response model. |

## Test plan

Unit tests only. Hands-on testing with Protect hardware is deferred to the end of the epic.

`spec/detection-rules-loader.service.spec.ts` (built-in file plus mocked user files):

- every existing built-in category still loads as one rule without subtype and with an empty guard (the existing cases,
  adapted to the list shape);
- `object_detection` loads `person` (intrusion/warning) and `vehicle` (intrusion/info), `sound_detection` loads
  `glass_break` and `burglar_alarm` (intrusion/critical), each with its guard and the `detected` trigger, and nothing
  else;
- an existing single-rule user override (`smoke`, `motion`) replaces the built-in rule as before;
- a user list entry with subtype `animal` is appended to `object_detection`, and person and vehicle stay;
- a user rule with subtype `person` replaces the built-in person rule in place;
- an invalid `when` check drops the whole rule; an invalid `subtype` drops the rule; a duplicate identity in one file
  keeps the later rule.

`providers/security-sensors.provider.spec.ts` (with the real loader and built-in file for the camera cases):

- a camera with motion, person and glass break active at once gives three distinct alerts,
  `sensor:cam:intrusion`, `sensor:cam:intrusion:person`, `sensor:cam:intrusion:glass_break`;
- an animal-only detection gives no alert;
- with a user override promoting `animal`, an animal detection gives `sensor:cam:intrusion:animal`;
- a guard on a channel whose `object_type` is missing or different does not trigger;
- `detected` false with a matching type does not trigger;
- disarmed: person and glass-break alerts drop to `info`; armed: warning and critical;
- the message names the detection type and the device (`Person detected by Front door`), and alerts of existing rules
  carry no message;
- the IDs of every existing rule are unchanged (`sensor:<dev>:smoke`, `:co`, `:water_leak`, `:gas`, `:intrusion`,
  `:entry_open`);
- a person channel projected onto a virtual device collapses with its source into one alert;
- a doorbell `event` gives no alert.

`services/security.service.spec.ts`: an acknowledgement stored under a pre-upgrade ID (`sensor:cam:intrusion`) still
marks the motion alert acknowledged while the new `sensor:cam:intrusion:person` alert next to it is not.

`services/security-aggregator.service.spec.ts`: the bounded fetch asks for the guard properties (`object_type`,
`sound_type`) and the new channel categories.

`listeners/security-state.listener.spec.ts`: an `object_type`/`detected` change on an `object_detection` channel
schedules a recalculation.

`services/security-events.service.spec.ts`: the raised notification carries the alert message when present, and the
existing notification payload is unchanged when it is absent.

## Open questions

1. **Turning a default per-type rule off from the user file** (for example vehicles) is not possible; a user can only
   lower its severity. **Recommended default: not in this change.** An `enabled: false` key is a small follow-up if
   anyone asks.
2. **The panel alerts list shows the device name and then the message**, which also contains the device name. The
   overlay and the notification need the name in the message. **Recommended default: accept**; a panel follow-up can
   drop the separate name when a message is present.
3. **The message is English.** **Recommended default: accept**, like notification titles. Localising it would need
   the panel to build it from `type`, a subtype field and the device name, which is a contract change.

## Global Constraints

- PR title `feat(backend): raise security alerts per camera detection type`, body `Closes #1193`. Commits use
  `<type>(<scope>): <lowercase subject>` and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never
  push to `main`, no force-push, never bare `git stash`.
- Do not touch `apps/backend/src/plugins/spaces-home-control/` (#1221 runs in parallel).
- Never edit generated files. Never use the `generic` device category in new fixtures.
- Backend style: tabs, single quotes, semicolons, print width 120, imports external → `../` → `./`.
- Checks from `apps/backend`: `pnpm exec jest <spec paths>`, `pnpm exec tsc --noEmit -p tsconfig.json`,
  `pnpm exec eslint <touched files>`, `pnpm exec prettier --check <touched files>`.

## Review Focus

1. **Existing alert IDs and user files.** Every existing rule must produce the same ID and the same alert as before,
   and a single-rule user override must still replace the built-in rule.
2. **A guard that silently widens.** An invalid or unloaded guard property must never let a rule fire for every type
   (D3, D13).
3. **Three detections on one camera** must stay three alerts through both de-duplication passes.

---

### Task 1: Rule format and loader

**Files:** `spec/detection-rules.types.ts`, `spec/detection-rules-loader.service.ts`,
`spec/detection-rules-loader.service.spec.ts`, `spec/definitions/detection-rules.yaml`.

- [ ] Write the failing loader tests (Test plan, loader part).
- [ ] Types: `YamlSensorRule` gains `when?` and `subtype?`; `sensors: Record<string, YamlSensorRule | YamlSensorRule[]>`;
      `ResolvedSensorRule` gains `subtype: string | null` and `when: ResolvedPropertyCheck[]`.
- [ ] Loader: accept a rule or a list; validate `subtype` and `when` (D3); merge by identity (D5); return
      `Map<string, ResolvedSensorRule[]>`.
- [ ] YAML: header comment (format, merge, doorbell note), the four default rules (D8).
- [ ] Run the loader spec, tsc. Commit `feat(backend): support guarded per-type security detection rules`.

### Task 2: Provider

**Files:** `providers/security-sensors.provider.ts`, `providers/security-sensors.provider.spec.ts`.

- [ ] Write the failing provider tests (Test plan, provider part); adapt `buildDefaultRules()` to the list shape.
- [ ] Evaluate every rule of the category (D2), build the ID (D6) and the message (D10), include guard properties in
      `identifySensor()` (D13).
- [ ] Run the provider spec. Commit `feat(backend): raise camera detection alerts with per-type ids`.

### Task 3: Aggregator, listener, notification

**Files:** `services/security-aggregator.service.ts` (+ spec), `listeners/security-state.listener.ts` (+ spec),
`services/security-events.service.ts` (+ spec), `services/security.service.spec.ts`.

- [ ] Failing tests first, then D11, D12, D13 (bounded fetch), and the acknowledgement survival test.
- [ ] Commit `feat(backend): re-evaluate and notify camera detection alerts`.

### Task 4: Documentation and verification

- [ ] `docs/cameras-architecture.md`: "Security alerts" section (rules, IDs, message, override example promoting
      `animal`, doorbell ring is not a security alert).
- [ ] Run all touched specs, `tsc --noEmit`, eslint and prettier on touched files.
- [ ] Commit `docs(docs): document camera detection alerts`. Open the PR.
