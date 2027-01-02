# Two displays without a panel

From the repository root, with Node 24 and the workspace dependencies installed (`pnpm install --frozen-lockfile`), run

```sh
pnpm run test:display-hardware
```

This generates the backend device specifications and runs the [Jest scenario](../apps/backend/test/display-hardware.e2e-spec.ts)
serially. One passing test covers **two passes** through the home. No running backend, Android device, Flutter,
ALSA, audio sample or microphone is needed.

## What runs

The [fixture](../apps/backend/test/support/display-hardware.fixture.ts) starts the Nest application on an ephemeral
loopback port, migrates an in-memory SQLite database and starts the display connector and automation engine.
The simulator scenario service creates the rooms. Each [test client](../apps/backend/test/support/simulated-display.ts)
pairs through the normal display registration endpoint, checks its token against the current-display endpoint,
and opens a separate authenticated Socket.IO connection. The signing key and tokens exist only for this test.
Each command must receive a successful `devices-display` handler result to count as accepted.

| Room | Advertised hardware | Expected behavior |
| --- | --- | --- |
| Hall | Window brightness, wake/sleep, lux, proximity, battery, CPU temperature, left and right buttons, left indicator | A new far-to-near transition below 50 lx turns the indicator on. Left presses turn it off. A right press with the same source ID is a separate occurrence and cannot fire the left trigger. |
| Bedroom | Speaker enable and volume, denied microphone permission | Only the speaker is controllable. Rejecting a volume change leaves the desired setting saved. The next Ready retries it once with a new command ID. Further Ready messages skip the applied value until the speaker reconnects. |

Edit the profiles in the fixture and the [generated readings and automation graph](../apps/backend/test/support/display-traces.ts)
to exercise another trace. Use `report` for current measurements and `capture` to hold an observation at its original
time before attempting delivery. Use `execute` for a delivered action. The script can apply, reject or leave it
unanswered. Only the simulated hardware map changes on application. An acknowledgement never supplies readback.

[Telemetry](display-telemetry.md) uses the capability acknowledgement and local measurement time. The test
includes a 125 ms return trip and different panel clock offsets. It checks the five-second admission boundary,
the 30-second freshness limit, repeated measurements, duplicate gesture IDs and a silent baseline after reconnect.
[Execution](../tasks/features/FEATURE-DISPLAY-DEVICE-COMMANDS.md#7-dhi-7-socket-interface-version-1) uses a separate
monotonic clock starting at the first Ready for that revision. The scenario delays Ready, retries it across
a wall-clock change and advances time through a silent LED write. A late success cannot change the outcome.

The test checks targeted refresh, settings and Execute delivery, isolation of internal measurement events,
and source identity at the automation triggers. The gateway still shares ordinary Devices property and button
notifications with the display room. [DHI-10](../tasks/technical/TECH-DISPLAY-HARDWARE-ACCEPTANCE.md) will verify
scoped delivery after the display data scoping work lands.
The clients exercise the wire contracts. They cannot establish native hardware compatibility.

## Automations, scenes and Buddy

After generating the backend specifications as above, run the [automation scenario](../apps/backend/test/display-automations.e2e-spec.ts)
from the repository root.

```sh
pnpm --filter ./apps/backend run test:e2e --runInBand --runTestsByPath test/display-automations.e2e-spec.ts
```

This scenario adds a simulated hall light and doorbell and gives the bedroom display a screen. It uses
the ordinary device cards and local scene actions. To reproduce the behavior in the editor, select each
device, channel and property explicitly.

| Goal | Trigger or scene | Condition and action |
| --- | --- | --- |
| Light the hall | Hall display proximity changes to detected | Compare hall display illuminance with 50 lx. On the yes branch, set the hall light on. A left button press switches it off. |
| Dim for the night | Run the Night scene | Set hall screen brightness to 18% and bedroom screen brightness to 7%. |
| Show a visitor | Front door reports a ring | Set the hall screen command to `wake`. Leave the bedroom out of the action. |
| Leave home | House mode changes to Away | Set the hall screen command to `sleep`. The configured 137-second timeout stays unchanged. |

A low reading of zero lux is valid. An expired reading blocks the light action. Initial reports, repeated
values and the first report after reconnect establish or refresh state without replaying an approach.
Temporary loss keeps the saved target IDs. Removing the proximity channel invalidates the automation,
even if a new channel later appears under the same name.

To check the editor, remove support for one of two selected button events. Its tag stays removable
and the menu offers only supported events. Disconnect the hall display with the Night action saved.
The existing action can keep its original target and value or be switched off. Re-enabling it, changing
the value or adding a new write requires a current grant. A removed catalogue entry cannot be retained.

For display state, Buddy fills each page with fresh, readable observations. Private channels and
stale readings do not take a slot. Looking up history by a saved property ID requires a live reading
grant both before and after the storage query, with no change of source in between.

The test checks the actual command count, source and response on each socket. One additional scene uses a
test planner to return an unavailable composite member alongside a real display write. The scene and intent
retain each outcome. Buddy uses conversation-scoped targets and the normal tool registry. The test revokes
a grant after discovery, leaves a command unconfirmed and disconnects one display. A microphone setting
is advertised to test privacy. The scenario never opens a microphone or handles audio.

## Rerun and reset

Each pass releases its automation and disconnects both clients. The next pass pairs the same installation
addresses again, receives new credentials and compares the entire inventory, including channel and property IDs.
It starts with no current readings or pending automation durations. Temporary permission loss keeps references.
The extra case-temperature probe is explicitly removed before the next pass.

The isolated test assigns reproducible inventory UUIDs during creation. Authentication, sessions and command
correlation retain their normal generators. The test calls `reset` with its two inventories, removes registrations
through Displays and deletes only the two fixture rooms. It checks that an unrelated room survives. The application
then closes and the temporary configuration directory is discarded, including on failure. Run the same command
again for a clean installation. There is no cleanup command to run against a live home.
