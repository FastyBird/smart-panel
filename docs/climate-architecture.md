# Climate domain architecture

Climate intents for a space and local virtual thermostat control share the device property command path, but serve different scopes. The spaces home-control plugin gathers climate-capable devices in a space and applies a user intent. The virtual devices plugin owns a configured thermostat's input bindings, actuator claims, guard evaluation and physical output dispatch. A thermostat can consume a physical temperature, a read-only aggregate, or a qualified numeric conversion output. A floor input is a separate protective role; it is never averaged into ambient temperature.

## Current implementation map

| Concern                                                 | Source                                                                                                                                                                    |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Space intent HTTP entry                                 | `apps/backend/src/plugins/spaces-home-control/controllers/spaces-domain.controller.ts` (`POST /modules/spaces/spaces/{id}/intents/climate`)                               |
| Space intent and room state                             | `apps/backend/src/plugins/spaces-home-control/services/climate-intent.service.ts`, `space-climate-state.service.ts`                                                       |
| Virtual thermostat configuration and binding validation | `apps/backend/src/plugins/devices-virtual/services/virtual-thermostat-config.service.ts`                                                                                  |
| Input selection, runtime and output ownership           | `apps/backend/src/plugins/devices-virtual/services/virtual-thermostat-inputs.service.ts`, `virtual-thermostat-runtime.service.ts`, `virtual-thermostat-claims.service.ts` |
| Device commands and acknowledgements                    | `apps/backend/src/modules/devices/services/property-command.service.ts` and the device command dispatcher                                                                 |
| Generated wire contracts                                | `spec/api/v1/openapi.json`, `apps/admin/src/openapi.ts`, `apps/panel/lib/api/` (regenerate from backend source; do not edit)                                              |

## Space climate state and physical devices

`SpaceClimateStateService` reads the space's devices and role map, then selects primary thermostat, heating-unit and air-conditioner devices. The roles control participation: `AUTO` permits both capabilities, `HEATING_ONLY` or `COOLING_ONLY` restricts the branch, `AUXILIARY` denotes a supplementary control, `SENSOR` supplies readings, and `HIDDEN` excludes a device from the climate UI and space control. The current `PRIMARY_ONLY` averaging strategy uses temperatures from primary climate devices; `ALL_SOURCES` can additionally include `SENSOR`-role temperature devices. The service plans temperature contributors before reading them, and averages the selected available temperature readings and humidity values. It returns null readings when none are available. It derives supported branches and setpoint bounds from the participating devices, preferring the intersection of their ranges and falling back to the union when ranges do not overlap.

`ClimateContributionPlannerService` obtains measurement coverage from the device contribution registry. The virtual
measurement provider resolves durable projection, transform and aggregate bindings to physical property identities;
a virtual thermostat temperature represents only its configured ambient source, never its protective floor input.
The existing role and averaging strategy still select candidates: a sensor-role aggregate participates under
`ALL_SOURCES`, while `PRIMARY_ONLY` continues using primary climate devices. A selected composite suppresses its
represented raw or transformed candidates even while unavailable. Two selected composites covering the same physical
leaf produce `temperature_contribution.status = coverage_conflict` and a null room temperature. The operator resolves
this by choosing one representative through existing climate participation roles. Missing providers or stale/invalid
coverage likewise withhold the room temperature instead of falling back to cached derived values. Other climate
controls remain available. The panel explains withheld readings and preserves individual device controls.

The returned `mode` is detected from heater/cooler **ON** properties, while `isHeating` and `isCooling` require their respective **STATUS** property to report activity. Both branches ON produce an observed `AUTO` mode; this observation is distinct from two branches actively heating and cooling. `lastAppliedMode` and `lastAppliedAt` come from intent history. Historical heating/cooling setpoints take priority over device consensus; without a historical value, a branch's physical setpoints must agree within the 0.5 °C consensus tolerance, or within what rounding to different device steps explains, or the displayed setpoint is null. `isMixed` indicates disagreement with the selected setpoint or between devices. A requested or historical value is not an actuator acknowledgement.

`ClimateIntentService` accepts `set_mode`, `setpoint_set`, `setpoint_delta` and combined `climate_set` intents. The room only limits a requested setpoint to its range; each device then gets the closest value on its own property's `step`, counted from the start of its range. Without a step it is a multiple of 0.5 °C or an end of the range, and an integer property always gets whole degrees. A delta starts from the room's target and moves each device by at least one step from there. It creates an intent with per-device targets before dispatch, captures an undo snapshot, skips offline devices, and completes the intent with success, failure or skipped target results. Partial success is possible: at least one affected device can make the overall request successful while failed targets remain visible. For ordinary physical devices, the service prepares property batches through the registered platform so platform-specific setpoint projection is reflected in its result. Successful climate changes are stored asynchronously in the intent time series, including counts of targeted, affected and failed devices. The combined virtual-controller path sends mode and setpoints together to the controller's command contract.

For ordinary physical devices, `AUTO` is a space intent routed through their native platform. The space-level mode label and prepared property commands do not establish the installed platform's output behavior. The virtual thermostat applies an independent guarded changeover and reports actual activity separately.

`SpaceClimateStateListener` watches relevant property value, update and qualified-value-state events for temperature, ON, STATUS, humidity and lock state. It resolves current channel/device membership, schedules one recalculation per room after a 100 ms debounce, and emits `CLIMATE_STATE_CHANGED` for an existing climate space. It clears pending timers on module shutdown. These events refresh the space view; they do not turn a historical reading into a fresh controller input.

## Virtual thermostat and derived inputs

The space intent records a requested mode or setpoint and targets eligible climate devices. A virtual thermostat persists its latest requested settings and reevaluates them against its _current_ inputs and guards. `requested_mode` is therefore different from reported actuator activity. UI clients should display actual activity and inhibit/fault diagnostics separately from the user's requested setting. A queued, timed-out or unconfirmed physical command is not proof of heating or cooling. The runtime and claim/interlock path keep opposed heating and cooling outputs from being energized together, including across a restart.

The runtime response lists each configured ambient, floor and contact binding with its current freshness status,
quality, sample time, age, allowed age and expiry. These diagnostics use process-local accepted evidence and do not
renew a sample, mutate expiry or promote history to live authority. Missing/incompatible bindings remain visible.
The panel listens to `DevicesVirtualPlugin.Thermostat.RuntimeChanged` as an invalidation hint and refetches HTTP state.
HTTP and event snapshots share process epoch and sequence stamps, so a fetch covers its own notification without a
refresh loop; newer hints, commands, reconnects or device replacement fence older pending responses. Socket payloads
are not treated as actuator acknowledgement or independent control evidence.

## Building a thermostat from physical switches

A heating or cooling member selects a physical writable boolean ON property. The device, channel and property UUIDs
identify the endpoint. A provider can supply a stable switch identity for hardware that can be rediscovered under a
new catalog entry. Ambient and floor measurements come from readable Celsius properties and keep their own reporting
intervals. A Zigbee2MQTT temperature sensor can supervise a Modbus relay, or the same controller can combine outputs
from several integrations.

New members use the `supervised-switch` profile by default. The operator acknowledges independent protection for
each supervised output before the controller can turn it on. Smart Panel can enforce a configured floor limit while
it is running. If a relay stays energized after the panel or the network stops, independent protection must limit
its operation. The profile has no device-side timer.

After OFF, the controller waits for a live device report for that property. A read-capable platform can request the
report immediately. Other platforms can provide it on their next poll or notification. Replays, cached state and
command echoes cannot confirm OFF. While a member's OFF is unconfirmed, its reservation and the interlock on the
opposite branch stay in place.

Zigbee2MQTT can request a fresh value through `/get` when the device supports it. The default gateway settings
merge cached fields into reports, so a power report can carry an old switch value and leave OFF unconfirmed.
Once the gateway confirms `advanced.cache_state: false`, a new switch-field report can prove OFF.
Modbus uses the relay's read mapping and Shelly uses its status endpoint. Home Assistant can supply an independent
live entity state change.
If Home Assistant has only its cached state after an idempotent OFF, the operator sees the same unconfirmed status
as for an integration still waiting on its next device report. After an unavailable or unknown Home Assistant
state, the first usable value establishes a display baseline. A subsequent independent state change can confirm OFF.

Shelly Gen1 verifies a relay's full MAC on status readback. For an existing six-character ID, adoption through
the Shelly discovery wizard records the full MAC against the existing device row. Rediscovery preserves this pin.
For a short-ID temperature sensor, the plugin also remembers the address where it verified that MAC and model.
A change of address requires a fresh identity check before a CoIoT temperature or sensor fault can affect the
controller. Subsequent samples at the verified address retain their original receipt times and require no HTTP read.
The same verified address determines where the plugin can send a short-ID relay command.

### Extending another plugin's device bindings

Producers can emit `DevicesModule.Device.BindingsChanged` after a committed membership change. A thermostat event
identifies the producer, controller ID, revision and action (`created`, `updated` or `deleted`). Its bindings include
each member's role, device and property, plus the selected profile, physical identity and claim ID for outputs.
A completed release publishes the surviving membership and identifies the released output in `removedBindings`.
Several releases can share one configuration revision. Integrations can rebuild their state from the catalog on
startup and use the committed snapshots to reconcile later changes. Previews and rolled-back writes produce no event.

A safety provider advertises compatible targets through `ThermostatSafetyCatalog` and registers its commands and
qualification checks through `ThermostatActuationRegistry`. The Shelly NG plugin owns its guard script, device
lease, OFF fence, installation verification and local floor sensor qualification. Choosing the extension makes its
commissioning checks mandatory. The virtual plugin can run with an empty extension registry.

## Registered manual thermostat settings

The existing command port accepts one atomic batch of registered heating/cooling setpoints, enable flags and lock.
It captures scalar intent once, then reserves SQLite's writer before reading registrations, current endpoint
contracts, owner and configuration. One conditional update preserves the starting lock rule and validates the
whole policy and optional comfort together. Its original native ACK qualifies the complete intended configuration,
owner and graph image; it does not introduce a public revision fence or a new endpoint. Empty batches still return
true without database or maintenance work.

For a nonempty batch, true means that historical native intent was accepted and the original awaited ordinary
maintenance returned normally: graph settlement, claims invalidation/refresh, then each ordered property write,
readback, assignment and VALUE_SET notification, followed by the configuration-ID event. Duplicate entries keep
last-assignment policy semantics and repeat their original mirror work. Setpoints clear preset selection even
when equal; enable flags update the OFF latch. Null comfort and override/automation/protection metadata are retained.

Ordinary value writes can return false or swallow storage failures, and readback is best-effort. Acceptance therefore
does not certify durable mirror/history completion, immutable destinations, completed event descendants, current
winner or physical output. An independent SQLite writer with its own service and lock can commit B while A retains
its local structural owner; A's original mirrors can subsequently run after B. There is no post-ACK latest-winner
veto, replay or compensation. Runtime ID notifications retain their existing current-state reads. Effect ownership,
manualHold, automatic bridge installation and hardware qualification remain separate work.

A joined native command preserves the original unexpected dispatch or outcome-write failure, including a falsy
cause. Saving a diagnostic `unknown`/`cancelled` row afterwards does not turn that original operation into success.
If the diagnostic repair also fails, that secondary cause is logged while the original cause remains authoritative
for captured predecessor joins and installation requests. A known-unsent retired decision remains an ordinary
cancellation. Failed writes never mint OFF/drain evidence; later reconciliation still requires its own complete
native proof. Background request containment and the distinction between commanded and observed state remain intact.

## Thermostat comfort intent

The controller stores optional comfort configuration alongside its version-1 requested settings. A null comfort
configuration preserves installed manual behavior and does not seed any preset or enable automation. Explicit
`comfort`, `eco` and `away` presets use operator-defined Celsius setpoints and ranges matching the configured
branches and neutral deadband. HVAC `requested_mode`, selected preset and reported branch activity stay separate.
The original requested setpoint properties and configuration response retain their meaning. Runtime
`effective_comfort` reports the resolved source, preset, setpoints, override identity and expiry.

The `/plugins/devices-virtual/producers/thermostats/{id}/comfort` endpoint reads this state; PUT configures explicit
ranges/presets. POST `selection` selects a preset or null for the manual baseline, POST `override` selects a preset
or explicit setpoints until an absolute ISO expiry, and POST `override/cancel` terminates the identified active
override. Writes require both current thermostat and graph revisions. Override source is assigned by the backend
and actor identity comes from an authenticated user session or a display-owned token (recorded as source `panel` with display/token identity); public requests cannot impersonate internal automation.
The optional `comfort` definition on the existing thermostat configuration PUT permits an atomic policy/range change.
Incompatible active override setpoints must be cancelled before such a change; neither reconfiguration nor preset
editing silently replaces a live override.

A live override keeps the setpoints resolved at its creation and precedes an explicitly enabled, currently installed
automation baseline, then the current selected preset/manual baseline. Effective automation requires a private LIVE
source and slot, the same controller incarnation, and matching native installation evidence. Actor-tagged JSON alone
is diagnostic data and cannot supply authority. Comfort GET and both runtime evaluations use the same private view.
The legacy internal `applyAutomationBaseline` method has no public HTTP route and does not install an effective source.

Completed graph validation can renew a fully settled, process-local installation group when its original registrations,
source, slot and complete controller image still match. The original reserved SQLite unit updates only the installation's
graph evidence and slot revision; it does not replay the selection, a numeric delta, publication or an ON command.
Each renewal gets a new local identity. Previously expired callbacks stay expired, and an old completion cannot retire
a newer installation of the same source generation. Pending or failed graph validation withholds authority until a
successful, independently validated admission; persisted LIVE rows or actor metadata alone never grant it.

An activity mutation first withdraws its local authority and joins already-issued predecessors. If that original native
transaction is proven rolled back, or its own transaction callback demonstrably never started, unchanged
source/slot/controller evidence can qualify a fresh local installation after every overlapping mutation admission closes.
The no-body result does not attest native BEGIN or its cleanup: a fresh native reservation and full validation are still
required. A callback entered without a terminal receipt remains unknown. Overlapping operations retain one finite original
group and complete all captured predecessor owners before attempting readmission; neither release order can revive an
old guard or overwrite a successor. When graph evidence is also unchanged, this recovery preserves every durable row and
revision. It never revives the old local guard. Unknown or committed outcomes, changed registrations or evidence, and a
competing successor cannot use that rollback recovery. A recovery refusal keeps automation inhibited and preserves the
original failure, including falsy causes. These are software intent guarantees, not proof of physical output completion.
Controller deletion joins that same original group and completes its own enrolled callbacks after releasing structure
and SQLite ownership, even inside an ambient publication scope. Only then can its actual outcome qualify rollback
recovery; a committed deletion, missing receipt after callback entry, or successor never restores the withdrawn group.
Process-local source guards allocate no historical activation entries. Native source validation retains at most one
qualified activation lifetime per subject; replacing it permanently expires earlier captured guards. A provisional
invalidation guard still grants no source, slot, runtime or physical authority.
Operator configuration defaults automation disabled. An explicit opt-in can initialize an EMPTY slot only for the
validated same controller with no legacy baseline; a non-null legacy baseline must first be explicitly disabled.

Registered manual commands retire the exact installed slot and clear its owned baseline in the same native write.
Numeric and enable commands take manual hold; lock-only commands fence the installation without taking that hold.
Preset selection, explicit manual selection, configuration replacement, release, and canonical restore use their
existing revision fences and native units. A compatible comfort definition or temporary override retains the installed
intent through a native evidence refresh; incompatible definitions retire it. Cancellation and expiry resolve the
then-current baseline, without saved-settings restoration or historical command replay. Explicit OFF through the
registered enable controls latches OFF across comfort edits. An explicit non-OFF command or `clear_user_off` selection
action clears the latch; clearing it does not change the separate requested HVAC mode. Protective inputs, claims,
qualification and unresolved-output barriers remain dominant and are checked again at physical dispatch.

Override expiry uses both an absolute wall-clock deadline and a process-local monotonic budget. Equality expires.
Committed terminal expiry cannot revive on rollback or restart. A restart recovers remaining absolute lifetime capped
by the original duration, retaining identity and setpoints. Each observed wall watermark persists separately from
the configuration and installed-intent image, keyed by controller and override identity. It is a monotone recovery
lower bound, never a new intent or qualification: ordinary clock maintenance preserves existing claims while foreign
configuration writes still revoke them. Recovery uses the maximum of legacy JSON and this clock store. SQL prevents
decreasing or deleting the bound while its controller remains; historical override rows live until controller deletion.
Catalogs explicitly opened without migration 53 retain the original JSON watermark writes and their existing
configuration/installed-evidence invalidation; reads do not create the clock schema or suppress other database errors.
Downgrade copies the current override's maximum back into legacy JSON without normalizing invalid legacy evidence. A persisted watermark detects observable rollback;
invalid lifetime evidence or clock uncertainty holds the override as `clock_uncertain` and inhibits output until an
explicit cancellation/replacement, rather than falling through to a potentially higher-demand baseline. No method can
prove unobservable wall-clock shifts across downtime without an independent trusted clock. The API reports
`bounded_absolute_recovery_with_uncertainty_inhibit`. Synchronous dispatch refusal is immediately fail-closed, but durable
expiry observation occurs at committed settlement; a synchronous guard cannot promise persistence across a crash.
Temporary overrides are bounded to seven days. Cache state is bounded to one live identity per controller.

## Activity climate automation

An operator enables thermostat automation and authors an explicit activity preset or numeric temperature action.
The existing authenticated activity preview resolves targets without writes. Activation uses the existing climate
intent path to install a private source and controller slot; preset values never come from an activity name and no
numeric defaults are seeded. Unsupported presets report an explicit unsupported result. A preset with an unsupported physical target is refused
before any virtual bundle is installed, so an unsuccessful climate result cannot leave an ineligible LIVE source. Ordinary physical numeric
commands retain their existing public manual dispatch and currentness checks.

ACTIVATING operation admission is distinct from installed-current source authority. The same successful climate result
may remain installed when another activity domain makes the overall activation partial. Deactivation, configuration
replacement/reset, space deletion and type changes fence and retire the exact source in their original native unit.
If the original producer disappears after intent commits, its installation remains inhibited and no separate failed
completion is written using replacement authority. The retained ACTIVATING state becomes INTERRUPTED at startup,
without replaying publication or activation work.
Space lifecycle admission takes the structural owner before the database lease; postcommit space events retain their
original payload, order and cardinality. Nest lifecycle hooks own registration and disposal. CLI execution does not
register live installation or runtime actuation.

Controller deletion records private native provenance in the same admitted unit that retires its exact installed
baseline and fences its slot. A retained EMPTY or RETIRED slot, missing configuration, or actor-tagged JSON is not
recreation authority. Trusted same-ID recreation conditionally consumes the exact deletion image, retains that evidence,
and creates a fresh incarnation and manual generation with increasing slot revision and counter. Unproven deletion,
changed retained rows, replaced providers and lost consumption CAS refuse atomically. Existing unresolved reservations
and append-only runtime journal constraints remain protective; recreation never deletes those records to bypass a refusal.

Private native postimages and receipts establish SQLite intent atomicity, not an atomic snapshot of the later public
GET or a distributed transaction with device transport and storage plugins. Original publication callbacks retain their
captured receivers, methods, destinations and full point bytes. Finite effect records distinguish submission, settlement,
failure and retired observation eligibility. An expired observation guard does not suppress an original post-ACK callback.
Runtime predecessor completion joins only original command, OFF feedback and outcome-save promises outside locks those
jobs need; unrelated future polls and ON work are independent. These boundaries provide neither exactly-once external
writes nor a global storage winner history.
Owned property history pins its original storage roles, methods, availability and independent point bytes before its
keyed queue or history drain. A changed owned write uses that admission timestamp for history and cache; unchanged
values retain their existing delayed freshness refresh. Early metadata failures apply only if the corresponding
connection or history phase is reached. Ordinary, strict and provider-report timestamp policies remain unchanged.

Admin activity authoring explains explicit opt-in and write-free preview in all six locales. Existing Panel activity
and comfort controls use the same authenticated routes. Schedule/presence engines, broader bridge integrations, installed
hardware acceptance and whole-epic release approval remain separate work.

### Owned transport continuity

Owned automation captures OFF metadata and transport readiness before preparing a command. The current reservation,
configuration revision, provider registration and nonempty qualification generation must agree. The provider verifies
its own device or session identity. Losing that registration or qualification invalidates the captured operation.

Pure OFF metadata performs no machine predicate, provider/session preparation or sample work. The existing qualifier
may already have checked its trusted machine predicate before this boundary. Owned readiness refusal reports suspended
transport readiness independently from effective comfort selection. Once an original OFF fence/send is admitted, its
original sample and outcome callbacks still run; expiry prevents new proof or ON authority, not those original callbacks.

## Release demand and completion

The existing authenticated `POST thermostats/{id}/release` consumes `expected_revision`. Its reserved native
intent conditionally changes requested HVAC mode to OFF, configuration revision and release-request time. When a native
installed source owns the baseline, that same full postimage clears the owned baseline and retires its slot.
Every current non-released claim, including missing, releasing and suspended members, receives the same reserved
system-Date instant, its next revision and explicit release reason. A claim with a bound source becomes releasing;
a missing source remains missing. Released history, identities, qualification generations, evidence, comfort
(including the separate user-OFF latch, presets, overrides and unowned legacy diagnostics), settings and protective dependencies survive.
Disabled, locked and orphan configurations remain eligible for this remedial request. A fresh repeat is a new demand;
a stale revision refuses.

The private immutable native result retains the entire accepted configuration and selected claims from that request.
A normal return requires its original native COMMIT acknowledgement and normal graph return, followed by the existing
claims invalidation, refresh, ID notification, one current configuration GET and structural/fence cleanup. The public
response is that entire latest GET, so a completed independent writer can supersede the private historical intent.
It is neither a historical HTTP snapshot nor an atomic guarantee over every diagnostic or asynchronous participant.
Existing entry failures before the protected block and later maintenance/finally errors retain their original precedence;
a rejected request can coexist with committed intent. Readback never upgrades an uncertain native outcome.

Release demand frees no reservation, remaps no endpoint and supplies no physical OFF or pending-ON-drain proof.
Only the existing qualified completion path can release ownership. Full configure, restore/audit, automatic baseline,
publication/current-winner guarantees and installed hardware qualification remain separate boundaries.

## Input graph and measurements

Virtual measurement bindings are durable graph edges. An aggregate reports a read-only temperature from compatible sources according to its configured operator, freshness and quorum. The output has its own identity and history, while source identity, timestamp and quality remain visible for diagnostics. Losing quorum or seeing only stale inputs makes the current output unavailable; history is not treated as a live reading.

A numeric converter binds one numeric physical source and declares its output quantity and unit. Typed policies include affine and piecewise conversion, NTC beta and explicitly calibrated Steinhart–Hart. Domain errors, unknown units, stale input and invalid samples make the derived output unavailable. Conversion preserves source age; it cannot create a fresh temperature by recalculating old voltage. Only a validated temperature output in canonical Celsius is eligible for an ambient or floor role. Graph validation prevents cycles and unsafe derived-source composition.

The supplied Shelly Plus 1PM Gen2 pilot exposes its analog floor input as voltage at `voltmeter:100`; its existing NTC script logs Celsius but does not currently expose a Celsius RPC property. The prepared pilot path uses a separate converter with the script's explicit Steinhart–Hart coefficients. A separately configured native Shelly helper that _does_ report Celsius can be used as temperature, with its unit and quality, but raw voltage must not be silently substituted for temperature.

## Dedicated dew point and cooling candidate

Issue #1459 adds a separate persisted two-input dew-point producer (`dry_bulb` Celsius and relative humidity percent),
versioned Magnus-over-water formula/domain, bounded timestamp skew, retained source identities and recursive current
lineage. Its quantity is `dew_point`, so it cannot supply ambient/floor temperature, ordinary temperature aggregation,
space temperature or generic HomeKit temperature. Both fresh good-quality inputs are required; sample time is the
older input and expiry is the earliest inherited deadline. History/cache reads and same-millisecond equal reports do
not manufacture fresh authority. Plural lineage is additive to the existing singular transform interface, and final
publication rechecks physical acceptance plus ancestor publication identity after the awaited history write.

Cooling protection is an independent optional policy and retained per-mandatory-leaf dependency, leaving heating
`policy.floor`, `local_floor` rows and old artifact bytes unchanged. Each member requires dedicated dew-point evidence
and a genuine local cooled-surface probe. Trip is inclusive at dew point plus positive margin and any explicit absolute
minimum; recovery is strictly above each threshold plus hysteresis. One failed member inhibits all cooling siblings.
Final dispatch reevaluates current arbitration and retains unresolved ON journals until actual qualified OFF/drain.

The new `shelly-ng.remote-dew-point-lease` v1 software candidate uses a separate authenticated transport, artifact,
epoch/block replay fence and finite remote-threshold lease. Installed cooling remains visibly ineligible pending later
real post-alpha surface/authentication/timing/isolation/restart-drain qualification. The pilot has no humidity/cooling
topology, and no hardware action is part of this source work. See the [candidate contract and current verification
record](work/virtual-thermostat/dew-point-cooling-validation.md). Local backend software review and focused client checks
are recorded separately from pending client review, composition, CI and installed qualification.

## Protective control

The operator supplies setpoints, deadband and any enabled floor limit and recovery hysteresis for the installed equipment. No universal protective floor threshold is assumed. A heating floor guard releases heat when the valid floor reading is **at or above** its configured limit. Missing, invalid or stale mandatory floor data inhibits heating. Recovery requires a fresh valid reading **strictly below** `limit - hysteresis`, plus all other gates being clear. A new, lower limit is evaluated against the current reading; it does not await another sensor event.

A configured physical window contact and automatic temperature-change detection are independent pause policies. Either can inhibit output. A contact closing or heuristic pause expiring triggers a fresh evaluation of the latest user mode and setpoint; it does not replay the settings that existed when the pause began. User OFF, input faults, floor protection, window pauses, cycle/changeover waits and actuator uncertainty take precedence over comfort demand. Protective release must be confirmed or remain visible as uncertain; a virtual status alone cannot qualify an installed protective system.

Actuator claims bind a physical output to one controller and refuse conflicting configurations at preview and persistence. Stop, restart and binding changes reconcile outstanding commands and claims before output may resume. Activating a supervised output requires the operator's independent protection acknowledgement. Activating a selected device-side extension requires its installation qualification.

Concurrent startup callers join the same original bootstrap completion, including its exact failure. Failed startup
retires its own registrations and timer before a fresh attempt may become current. Stop revokes that lifetime
synchronously: a late start or completed load cannot publish into the next lifetime, lend it an old send guard or
enqueue old settlement work. A stopped flush still joins its already-issued evaluations; a fresh start uses a new
queue and its own structural admission.

Restart suspends branch observations and preserves every unresolved identity. On a same-instance restart, an
actually in-flight command may retain its exact acknowledged journal row until its original outcome arrives.
Only an original object known to that journal, with matching complete native row and unchanged identity, can use
this path; clones and foreign row changes are refused. Commands recovered without that live original are marked
unknown. Late outcomes remain history and cannot supply a fresh ON admission or substitute for qualified OFF/drain.

## Mandatory parallel thermostat branches

Guarded controllers group physical actuator claims by the stable `(controllerId, role)` identity. The existing
`actuators` request/response array remains compatible: repeating `heating` or `cooling` adds a mandatory parallel
member to that branch. At most eight total non-released members are admitted across both roles, including missing,
releasing and suspended reservations. Singleton upgrades change neither physical claim IDs nor their qualification
generation, lease, revision, release state or command journal. Migration `1000000000040` removes only the singleton
role uniqueness constraint and adds the installed provider profile/version and explicit `guarded_branches` strategy.
The shared journal decision identity remains the existing `(controllerId, decisionRevision)` tuple; every leaf gets
its own persisted command identity before transport entry.

The versioned internal actuation contract separates transport acceptance, causal observation, local protective
qualification and qualified OFF/drain evidence. Shelly NG provides the guarded switch and remote dew-point extensions. Ordinary switches use software supervision. A profile/version
mismatch or an unsupported provider cannot qualify a protected branch by registering an adapter or acknowledging a
service call. `native_unit` is a typed, mutually exclusive strategy seam binding one canonical HA/Zigbee physical unit;
its adapters, requested bundle and observations are outside this backend foundation and cannot be activated here.

Demand uses all mandatory members. Same-mode siblings require no opposed-output attestation merely because they are
parallel. Unknown, unavailable, unqualified or failed members inhibit the demanded branch and drive release of its
remaining members. Acceptance without fresh ON observation does not establish completed parallel capacity. Each
uncertain/late ON remains unresolved in its own journal until its own qualified drainage proof. Final send guards
recheck the complete branch, physical ownership, input evidence and configuration/mapping/request fences. Settlement
feedback can reevaluate a parallel decision without revoking its siblings; external changes still revoke admission.

An opposed branch must have every member freshly OFF and every earlier ON drained. Its changeover clock starts at
the last member's qualified OFF, not the earliest sibling. Reported aggregate activity requires unanimous fresh member
observations; mixed/unknown activity remains unavailable. Runtime diagnostics remain per physical claim, including
group/canonical identity, reservation state, pending ON, release attempts and last qualified OFF. Configuration also
returns `released_actuators` with retained per-member completion evidence; recovery audit remains claim-specific.
Disable/delete/remap/restart preserve unresolved identities and reservations rather than reducing branch capacity.

Supervised outputs can use a common software floor guard or individual `local_floor` bindings. Each parallel
heater using Shelly's on-device floor extension requires an explicit version-one `local_floor` binding. That
extension accepts a qualified Celsius sensor or a reviewed Steinhart–Hart converter over a qualified voltage input
on the actuator's own Shelly. One ambient source can regulate the entire branch.

Migration `1000000000041` adds retained claim-keyed safety dependencies, nullable diagnostic latch/display fields and
a nullable full Shelly catalog snapshot. It rewrites no claim, journal, generation, installation, activation or audit.
Without a member-binding row, the singleton resolver, fingerprint and artifact source remain exactly the legacy path.
Previously ineligible groups do not activate through migration or registration.

The version-two `member_setup` installation request derives sensor/component/peripheral/calibration metadata from
the catalog under the structural lock. Operators supply the existing equipment evidence, native switch snapshot,
endpoint/script slot, watchdog/lease bounds and an installed floor ceiling. The reviewed artifact enforces
`min(common requested floor limit, installed member ceiling)` with the common hysteresis and an identical finite
native/converter domain in backend and local script. Thresholds are immutable artifact configuration, never ON
parameters. Changing bindings, calibration, topology or common safety policy invalidates applicable sibling profiles;
explicit restaging and activation are required. Staging retains the real guarded queue/session/epoch/retry and
OFF/drain proof, existing attestation requirements and the distinction between metadata and physical qualification.

Every member latch starts set after startup, reconnect, contract/lease changes and observation gaps. Only a new
qualified sample strictly below effective cutoff minus hysteresis clears it. Persisted clear state grants no startup
authority. Missing, stale, degraded, incompatible, nonfinite or faulted input inhibits and releases the entire heating
branch, including at final queued/authentication-retry sends. Each leaf retains its independent unresolved ON and
reservation. Positive local `floorSafe`, metadata inspection and ACKs do not refresh backend measurements; unsafe
floors do not prevent protective OFF/drain reconciliation. Consumer dependencies include converter leaves and remain
separate from ambient measurement provenance.

An existing controller `sources.floor` remains an additional mandatory global guard. Explicit removal is a fenced
safety configuration change. `display_floor_claim` selects only a member's displayed floor reading and cannot remove
or replace a safety dependency. Configuration includes retained member bindings; runtime branches expose individual
reading/age, effective cutoff, latch and blockers alongside pending ON and release/recovery evidence.

This software supplies no installed qualification evidence and performs no commissioning. Each relay using the Shelly device-side floor guard
still needs a supported local sensor/calibration and the existing per-device isolation, execution-bound,
restart-drain and independent equipment-protection evidence. Network loss cannot promise instantaneous cross-device
shutdown; local protection and bounded leases remain essential. Hardware deployment/qualification follows a published
alpha. HA/Zigbee native-unit protection and non-floor protective profiles remain unsupported.

Admin multi-member creation/edit/repair now retains missing members and enforces the combined limit. Admin/Panel
render per-member readiness, uncertainty, release/recovery evidence and mixed activity, while preserving singleton
compatibility. Client integration and localization generation have local validation evidence in
`docs/work/virtual-thermostat/member-client-validation.md`. Review fixes have focused local validation recorded there;
fresh independent review and exact-head CI remain required before publication. Native-unit adapters and installed qualification remain
separate work; this client delivery does not close the complete climate issues or extension epic.

## Groups, spaces and provenance

A virtual light group exposes only compatible common controls from its physical members. Its reported state may be mixed or unknown, and a parent command may have confirmed, partial or failed member outcomes. Space and scene commands expand through the same command path; room contribution must count a physical light only once when it and its group both belong to the room. Group and derived sensor values are views of physical sources, so they do not create additional energy consumption or erase physical provenance. Hidden physical sources retain their own history and attribution.

## Verification boundary

The [virtual devices epic](../tasks/epics/EPIC-VIRTUAL-DEVICE-CAPABILITIES.md) tracks composed-head software acceptance and the separate installed-hardware gate. Focused tests cover measurement freshness/quality, converter domains, graph repair, group child outcomes, controller guard and restart behavior, and ordinary physical command regressions. Passing those tests establishes software behavior, not installed floor calibration, actuator isolation or independent protective equipment. The [Shelly commissioning record](work/virtual-thermostat/shelly-commissioning.md) holds the pilot evidence and remaining operator qualification procedure.

### Native unchanged-operation boundary

Exact repeated thermostat configuration and comfort commands use a private observation on the original coordinated SQLite transaction. Its checkpoint precedes the graph read; a one-use zero-row reservation retains writer admission. The core records query attempts before mutable TypeORM dispatch and validates original query tickets at the scoped native `run`/`all` facade. The actual COMMIT guard retains attempted writes even when a callback catches their errors or temporarily replaces and restores an observer. Ordinary operations that do not opt in retain the existing coordinator path.

A closed SELECT grammar admits ordinary ORM tables and reviewed `COUNT` expressions. Unknown statements and functions cannot establish an unchanged operation. This is not a sandbox for raw native handles, private/prototype rewrites, independent handles, or side-effecting native extensions. Native ACK ends the observation interval; required original post-ACK callbacks remain outside it. An unchanged command still performs required entry maintenance and its final diagnostic read. First manual takeover, changed configuration, override lifetimes, and installed-evidence refresh remain actual mutations.

Changed semantic comfort selection and definition commands complete their configuration, manual-slot and installed-intent writes before beginning final validation on the same native transaction window. This one-shot barrier precedes the final controller image, binding and ledger checks and remains effective through COMMIT. A later mutation attempt refuses the original operation even if its callback catches the refusal; read-only validation may continue. Unchanged commands retain their existing checkpoint path, and override/cancel commands do not use this barrier. Native transaction acceptance does not by itself establish downstream effects, hardware qualification or whole-feature acceptance.

## Native delegated thermostats

The [native HA and Zigbee2MQTT guide](native-thermostats.md) describes the separate `native_unit` strategy,
canonical reservation, requested/observed state and durable unconfirmed operation outcomes. The native unit regulates;
this strategy does not inherit guarded floor/condensation/parallel/opposed protection or continuous drift replay.
