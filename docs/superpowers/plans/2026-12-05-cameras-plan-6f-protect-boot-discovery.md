# Cameras Plan 6f — UniFi Protect Discovery Scan at Startup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** while onboarding is not completed, the backend runs one UniFi Protect discovery scan in the background shortly
after it starts, so the cached result the onboarding pre-tick reads (`GET /plugins/devices-unifi-protect/discovery`) is
already filled when the administrator reaches the integrations step (#1830, follow-up of #1698 / PR #1810).

**Architecture:** a new provider in the Protect plugin, `ProtectStartupDiscoveryService`, reads the onboarding flag once
in `onApplicationBootstrap`, schedules one timer and, when it fires, calls the existing `ProtectDiscoveryService.scan()`
without awaiting it. The scan, its cache, its shared in-flight promise and its shutdown are unchanged; the discovery
service only gains a read-only `hasUsableInterface()`. No endpoint, model, OpenAPI or admin change.

**Tech Stack:** NestJS 11 lifecycle hooks, `@nestjs/config`, Jest with fake timers, the existing
`test/support/fake-udp-socket.ts` discovery environment (no real sockets).

**Spec:** issue #1830; Plan 6d (`2026-12-04-cameras-plan-6d-protect-onboarding.md`, decision Q3: onboarding reads the
cache only and never starts a scan; a non-`completed` result suggests nothing); Plan 4c
(`2026-11-14-cameras-plan-4c-protect-discovery.md`) for the scan itself; `tasks/epics/EPIC-UNIFI-PROTECT.md` (UP-12 row).
Backend code read for this plan: `services/protect-discovery.service.ts` (`scan()` shares one run and never rejects;
`onModuleDestroy()` aborts and settles a running scan as `failed`), `devices-unifi-protect.plugin.ts`,
`modules/system/services/onboarding.service.ts` (`onboardingCompleted` comes from
`ConfigService.getModuleConfig<SystemConfigModel>(SYSTEM_MODULE_NAME)`), `app.module.ts`.

## Findings that shape the plan

- **A disabled plugin still runs.** `DevicesUnifiProtectPlugin` is imported statically by `AppModule` (both in the
  router table and the imports list) and no guard checks the extension's enabled state; "disabled" only stops the
  managed connector service. Its providers, lifecycle hooks and the discovery controller are live on a fresh install,
  which is exactly the not-yet-enabled case the pre-tick targets (Plan 6d already relies on the `GET` working then). So
  the startup scan lives in the plugin and needs no enabled check.
- **Every e2e suite boots the Protect plugin**, with a fresh config directory (onboarding pending).
  `test/devices-unifi-protect-discovery.e2e-spec.ts` asserts "returns an idle scan before any scan ran". A startup scan
  in tests would open real UDP sockets in every suite and make that assertion timing-dependent.
- **CLI commands boot the same modules** with `FB_CLI=on` (`src/cli.ts`); `ManagedServiceManagerService` and the
  devices-virtual runtimes already skip their bootstrap work on it.

## Decisions taken in this plan

| # | Decision | Why |
|---|---|---|
| Q1 | **When:** `onApplicationBootstrap()` (synchronous, returns `void`) schedules one timer of `PROTECT_STARTUP_DISCOVERY_DELAY_MS = 10_000`; the timer calls `discovery.scan()` and attaches `.then` / `.catch` handlers. Startup never awaits it. | Bootstrap hooks run before the HTTP server listens; broadcasting then competes with startup work and, on a Raspberry Pi booting with DHCP, can find no usable interface yet. 10 s is far below the time an administrator needs to create the owner and reach the integrations step, and a scan finishes in ~5–15 s (5 s window + probes). |
| Q2 | **Onboarding gate:** read `getModuleConfig<SystemConfigModel>(SYSTEM_MODULE_NAME).onboardingCompleted` once, in `onApplicationBootstrap`. `true` → no timer. A throwing read → no timer, one `warn` naming only the error class. | The flag can only go from false to true while the process runs; a scan that starts after the administrator finishes onboarding inside the 10 s window is harmless (it only fills the cache). Not reading `OnboardingService` avoids its DB queries and a dependency on the system module's services. "Can't tell" must not scan. |
| Q3 | **No usable interface:** the timer first calls the new `ProtectDiscoveryService.hasUsableInterface()` (`selectScanInterfaces(env.networkInterfaces()).length > 0`, `false` when listing throws). `false` → no scan, `debug` log, the cache stays `idle`. | Issue: "none when the scan can't run". Calling `scan()` would store `failed/no_usable_interface` in the cache, which the plugin settings page would then show as if the administrator had scanned. No retry: one attempt at startup, the manual scan still exists. |
| Q4 | **Containers:** scanned like any host. | `isContainer()` cannot tell bridge from host networking. On a bridge network the scan completes with `no_replies` + `container_network_isolated` and suggests nothing; with host networking it works. One 5 s broadcast is the whole cost. |
| Q5 | **Test and CLI runtimes:** the service takes `ProtectStartupDiscoveryOptions { enabled: boolean; delayMs: number }` through the token `PROTECT_STARTUP_DISCOVERY_OPTIONS`, built by `createProtectStartupDiscoveryOptions(nestConfig)`: `enabled` is false when `FB_CLI` is `on` or `NODE_ENV` is `test` (Jest sets it). Disabled → nothing is read and nothing is scheduled. | Keeps every e2e suite (and the discovery e2e's idle assertion) socket-free and deterministic without touching them; mirrors the existing `FB_CLI` skips. Unit tests construct the service with `enabled: true` and a delay they control. |
| Q6 | **Onboarding while the scan runs:** unchanged — `scanning` still suggests nothing; onboarding still never starts or waits for a scan (no admin change). | With Q1's timing the scan has finished long before a person reaches the integrations step (owner registration and earlier steps come first). Waiting inside the 5 s `ONBOARDING_SUGGESTION_DEADLINE_MS` would add polling to `peek()` and a second deadline to test for a race that practically does not occur. Cost if wrong: `suggestProtectInOnboarding` re-peeks once while `scanning`, within the same deadline. |
| Q7 | **Logging:** `debug` for each skip (disabled, onboarding completed, no usable interface); `log` "UniFi Protect startup discovery completed: N console(s)" for a completed scan; `warn` with the `failureReason` code for a failed one; `warn` with `error.name` (or `unknown`) for a throwing config read, interface check or unexpected rejection. After shutdown nothing is logged. Never an address, host name, MAC, model, interface name or error message. | AC: a failed scan is only logged, without addresses, names or MACs. Error messages can carry paths and addresses, so only the class name is logged, as `ProtectDiscoveryService.run()` already does. |
| Q8 | **Shutdown:** `onModuleDestroy()` sets `destroyed` and clears the pending timer. A scan already running is aborted by `ProtectDiscoveryService.onModuleDestroy()` (unchanged), settles as `failed`, and the startup service logs nothing for it. | Reuses the existing abort path; the startup service owns only its timer. |
| Q9 | **No new endpoint, model or OpenAPI change; no readme change.** The scan endpoint and `GET` are untouched; a `POST …/discovery/scan` during the startup scan shares its promise through the existing `scan()`. | Minimal change; the readme does not document discovery at all today. |

## Open questions

1. **10 s delay (Q1).** Default as chosen. Cost if wrong: change the constant; tests reference the constant, not the number.
2. **No retry when the network is not up yet (Q3).** Default: one attempt. Cost if wrong: re-check after a second delay in the timer callback (one more test).

## Global Constraints

- PR title `feat(backend): run a unifi protect discovery scan at startup while onboarding is pending`, body `Closes #1830`;
  commits `<type>(backend): <lowercase subject>`, the epic edit `docs(tasks): …`; every commit ends with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Backend only. No admin, OpenAPI or generated-file change (`spec/api/v1/openapi.json`, `apps/admin/src/openapi.ts`,
  `apps/backend/src/spec`, `apps/panel/lib/api`, `apps/panel/lib/spec` are never edited).
- No new environment variable: `FB_CLI` and `NODE_ENV` are existing names, read through `getEnvValue` from
  `common/utils/config.utils.ts`.
- Startup never waits for, and never fails because of, the scan: `onApplicationBootstrap` is synchronous, catches
  everything, and the timer callback catches everything.
- Logs carry no address, host name, MAC, model, interface name or error message (Q7).
- Tests use Jest fake timers and the fake discovery environment; no real socket, no real wall-clock wait.
- Backend style: tabs, single quotes, semicolons, print width 120, imports external → `../` → `./`.
- Checks before each commit: `pnpm --filter ./apps/backend exec jest <specs>`,
  `pnpm --filter ./apps/backend exec eslint <files>`, `pnpm --filter ./apps/backend exec prettier --check <files>`,
  `pnpm --filter ./apps/backend run type-check`.

## Review Focus

1. **Startup waits for or fails on the scan.** `onApplicationBootstrap()` must return `undefined` (not a promise) while
   the scan never resolves, and must not throw when the config read throws. Tests in Task 1.
2. **A scan after onboarding, in tests or in the CLI.** Completed onboarding, `enabled: false`, and an unreadable config
   each leave `scan` uncalled and no timer pending (`jest.getTimerCount() === 0`). Tests in Task 1; the discovery e2e's
   idle assertion in Task 2 proves the factory disables it under Jest.
3. **A failed or skipped scan writes to the cache.** No usable interface → `scan` never called; `getLastScan()` stays
   `idle`. Test in Task 1 (real discovery service).
4. **Shutdown leaks a timer or socket, or logs after it.** Destroy before the delay → no scan, no timer; destroy during
   the scan → the scan settles `failed`, every fake socket is closed, no timer remains, nothing is logged by the startup
   service. Tests in Task 1.
5. **Identifying data in the log.** A completed scan whose console has an address, host name and MAC, a failed scan, and
   a config read throwing an error whose message holds a path and an address log none of them. Tests in Task 1.
6. **The manual scan during the startup scan starts a second one.** A `scan()` call while the startup scan runs returns
   the same promise and opens no new socket. Test in Task 1.

---

### Task 1: `hasUsableInterface()` and the startup discovery service

**Files:**
- Modify: `apps/backend/src/plugins/devices-unifi-protect/services/protect-discovery.constants.ts`
  (`PROTECT_STARTUP_DISCOVERY_OPTIONS = Symbol('PROTECT_STARTUP_DISCOVERY_OPTIONS')`,
  `PROTECT_STARTUP_DISCOVERY_DELAY_MS = 10_000`),
  `services/protect-discovery.service.ts` (+ `protect-discovery.service.spec.ts`).
- Create: `apps/backend/src/plugins/devices-unifi-protect/services/protect-startup-discovery.service.ts`
  (+ `protect-startup-discovery.service.spec.ts`).

**Interfaces:**
- Consumes: `ProtectDiscoveryService.scan(): Promise<ProtectDiscoveryScan>`, `onModuleDestroy()`;
  `selectScanInterfaces` (`protect-discovery-interfaces.ts`); `ConfigService.getModuleConfig<SystemConfigModel>(SYSTEM_MODULE_NAME)`
  (`modules/config/services/config.service.ts`, `modules/system/models/config.model.ts`, `modules/system/system.constants.ts`);
  `getEnvValue` (`common/utils/config.utils.ts`); `createExtensionLogger(DEVICES_UNIFI_PROTECT_PLUGIN_NAME, 'ProtectStartupDiscoveryService')`.
- Produces:

```ts
// protect-discovery.service.ts
hasUsableInterface(): boolean;   // selectScanInterfaces(this.env.networkInterfaces()).length > 0; false when listing throws; opens nothing

// protect-startup-discovery.service.ts
export interface ProtectStartupDiscoveryOptions { enabled: boolean; delayMs: number }
export const createProtectStartupDiscoveryOptions = (nestConfig: NestConfigService): ProtectStartupDiscoveryOptions;
// enabled = getEnvValue(nestConfig, 'FB_CLI', null) !== 'on' && getEnvValue(nestConfig, 'NODE_ENV', null) !== 'test'
// delayMs = PROTECT_STARTUP_DISCOVERY_DELAY_MS

@Injectable()
export class ProtectStartupDiscoveryService implements OnApplicationBootstrap, OnModuleDestroy {
	constructor(
		@Inject(PROTECT_STARTUP_DISCOVERY_OPTIONS) options: ProtectStartupDiscoveryOptions,
		discovery: ProtectDiscoveryService,
		configService: ConfigService,   // the app's config service, not @nestjs/config
	);
	onApplicationBootstrap(): void;   // Q1, Q2, Q5; never throws
	onModuleDestroy(): void;          // Q8
}
```

Behaviour: `onApplicationBootstrap` returns at once when `!enabled` or `destroyed`; otherwise reads the flag (Q2) and, when
pending, stores one `setTimeout(…, delayMs)`. A second call while a timer is pending schedules nothing. The callback clears
the stored timer, returns when `destroyed`, checks `hasUsableInterface()` (Q3), then calls `scan()` and handles the
result per Q7, logging nothing when `destroyed` by then. The whole callback is in `try/catch` (Q7).

- [ ] **Step 1: Write the failing tests**

```ts
// protect-discovery.service.spec.ts (inside the existing describe, using its setup())
it('hasUsableInterface is true with a usable interface and opens no socket', ...);   // setup({ interfaces: EN0 }) → true; sockets.length 0
it('hasUsableInterface is false without a usable interface', ...);                   // setup({ interfaces: {} }) and loopback-only → false
it('hasUsableInterface is false when listing interfaces throws', ...);              // env.networkInterfaces throws → false, no throw

// protect-startup-discovery.service.spec.ts — jest.useFakeTimers(); logger spies on ExtensionLoggerService.prototype
// (log, warn, debug, error, verbose); unit cases use a discovery mock { scan, hasUsableInterface, onModuleDestroy }
// and a config mock { getModuleConfig: jest.fn(() => ({ onboardingCompleted: false })) }; options { enabled: true, delayMs: PROTECT_STARTUP_DISCOVERY_DELAY_MS }
describe('createProtectStartupDiscoveryOptions', () => {
	it.each([
		[{}, true],
		[{ NODE_ENV: 'production' }, true],
		[{ NODE_ENV: 'test' }, false],
		[{ FB_CLI: 'on' }, false],
	])('enables the startup scan for %j: %s', ...);                                   // nestConfig stub get(key) → map[key]; delayMs === PROTECT_STARTUP_DISCOVERY_DELAY_MS
});
it('runs one scan after the delay while onboarding is pending', ...);               // advance delayMs - 1 → scan not called; +1 → once; advance 60_000 more → still once
it('does not make startup wait for the scan', ...);                                 // scan → new Promise(() => undefined); expect(service.onApplicationBootstrap()).toBeUndefined()
it('does not scan once onboarding is completed', ...);                              // onboardingCompleted true → scan not called, jest.getTimerCount() 0
it('does not scan when the onboarding state cannot be read', ...);                  // getModuleConfig throws new Error('/var/lib/fb 192.168.1.5') → no throw, no scan, no timer; warn text contains 'Error', not '192.168' nor '/var/lib'
it('does not read the config or scan when disabled', ...);                          // enabled false → getModuleConfig not called, no timer
it('does not scan without a usable interface', ...);                                // hasUsableInterface false → scan not called
it('logs a completed scan by its console count only', ...);                         // scan resolves completed with one console { host '192.168.1.10', hostname 'Dream-Machine-Pro', mac 'aa:bb:cc:00:00:01', model 'UNVR' } → log called; logged text has '1', none of the four values
it('logs a failed scan by its reason only', ...);                                   // failed / all_interfaces_failed → warn contains 'all_interfaces_failed'
it('logs an unexpected rejection by its error class only', ...);                    // scan rejects new TypeError('10.0.0.1') → warn contains 'TypeError', not '10.0.0.1'; no unhandled rejection
it('cancels the pending scan on shutdown', ...);                                    // onModuleDestroy before delayMs → scan never called, getTimerCount 0

describe('with the real discovery service and the fake network', () => {
	// ProtectDiscoveryService(createFakeDiscoveryEnvironment({ interfaces: EN0 }).env, probe mock), as in protect-discovery.service.spec.ts
	it('leaves the cached discovery idle when no interface is usable', ...);         // interfaces {} → after delayMs, discovery.getLastScan().status 'idle', no socket
	it('settles the startup scan as failed on shutdown and logs nothing for it', ...); // advance delayMs → status 'scanning'; startup.onModuleDestroy(); discovery.onModuleDestroy(); flush → 'failed', every socket closed, getTimerCount 0, no logged line containing 'startup discovery' after destroy (the discovery service's own debug lines may appear)
	it('shares the running startup scan with a manual scan', ...);                   // jest.spyOn(discovery, 'scan'); advance delayMs; discovery.scan() === spy.mock.results[0].value; sockets.length 1
});
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/backend exec jest src/plugins/devices-unifi-protect/services/protect-discovery.service.spec.ts src/plugins/devices-unifi-protect/services/protect-startup-discovery.service.spec.ts`
  → the new tests FAIL (missing module / method).
- [ ] **Step 3: Implement** the constants, `hasUsableInterface()`, `createProtectStartupDiscoveryOptions` and
  `ProtectStartupDiscoveryService` as specified above. Log text per Q7, e.g. `UniFi Protect startup discovery failed: ${scan.failureReason}`
  and `… could not read the onboarding state: ${error instanceof Error ? error.name : 'unknown'}`.
- [ ] **Step 4: Run** the same command → PASS (existing discovery tests unchanged); then eslint, prettier `--check` and
  `type-check` → clean.
- [ ] **Step 5: Commit** — `feat(backend): schedule a unifi protect discovery scan at startup while onboarding is pending`

### Task 2: Wire the service into the plugin and close the epic item

**Files:**
- Modify: `apps/backend/src/plugins/devices-unifi-protect/devices-unifi-protect.plugin.ts` (providers),
  `devices-unifi-protect.plugin.spec.ts`, `tasks/epics/EPIC-UNIFI-PROTECT.md` (UP-12 row).

**Interfaces:**
- Consumes: Task 1 `ProtectStartupDiscoveryService`, `createProtectStartupDiscoveryOptions`,
  `PROTECT_STARTUP_DISCOVERY_OPTIONS`; `ConfigService as NestConfigService` from `@nestjs/config` (global).
- Produces: providers `ProtectStartupDiscoveryService` and
  `{ provide: PROTECT_STARTUP_DISCOVERY_OPTIONS, useFactory: createProtectStartupDiscoveryOptions, inject: [NestConfigService] }`;
  nothing exported.

- [ ] **Step 1: Write the failing test**

```ts
// devices-unifi-protect.plugin.spec.ts
it('provides the startup discovery scan with options read from the environment', ...);
// providers contain ProtectStartupDiscoveryService and
// { provide: PROTECT_STARTUP_DISCOVERY_OPTIONS, useFactory: createProtectStartupDiscoveryOptions, inject: [NestConfigService] };
// exports do not contain ProtectStartupDiscoveryService
```

- [ ] **Step 2: Run** `pnpm --filter ./apps/backend exec jest src/plugins/devices-unifi-protect/devices-unifi-protect.plugin.spec.ts` → FAIL.
- [ ] **Step 3: Implement** the two providers next to `ProtectDiscoveryService`.
- [ ] **Step 4: Run** the plugin spec → PASS; then
  `pnpm --filter ./apps/backend exec jest src/plugins/devices-unifi-protect` and
  `pnpm --filter ./apps/backend exec jest --config ./test/jest-e2e.json test/devices-unifi-protect-discovery.e2e-spec.ts`
  (its "returns an idle scan before any scan ran" proves Jest runs without a startup scan) → PASS; eslint, prettier,
  `type-check` → clean. Manual check: with a fresh `FB_CONFIG_PATH`, `pnpm run start:dev`, wait ~20 s, then
  `GET /api/v1/plugins/devices-unifi-protect/discovery` as the owner shows `completed` (or `failed` on a host without a
  LAN); after finishing onboarding and restarting, it stays `idle`. The log shows one startup line with a count or code
  and no address.
- [ ] **Step 5: Commit** — `feat(backend): run the unifi protect startup discovery scan from the plugin`
- [ ] **Step 6: Edit the epic row** — in the UP-12 row replace "startup discovery scan for the pre-tick (#1830) planned
  (plan 6f)" with "startup discovery scan for the pre-tick (#1830) done"; commit
  `docs(tasks): close the unifi protect startup discovery item`.

---

## Acceptance → tests

| #1830 acceptance | Covered by |
|---|---|
| One background scan at startup, only while onboarding is not completed | Task 1 `runs one scan after the delay while onboarding is pending`, `does not scan once onboarding is completed` |
| Never delays or fails startup | Task 1 `does not make startup wait for the scan`, `does not scan when the onboarding state cannot be read` |
| A failed scan is only logged, without addresses, names or MACs | Task 1 `logs a failed scan by its reason only`, `logs a completed scan by its console count only`, `logs an unexpected rejection by its error class only` |
| No startup scan once onboarding is completed, and none when the scan can't run | Task 1 `does not scan once onboarding is completed`, `does not scan without a usable interface`, `leaves the cached discovery idle when no interface is usable`, `does not read the config or scan when disabled` |
| The scan endpoint, its shared in-flight scan and module shutdown keep working | Task 1 `shares the running startup scan with a manual scan`, `settles the startup scan as failed on shutdown…`; existing discovery service specs and the discovery e2e unchanged (Task 2 Step 4) |
| Onboarding behaviour while a scan is still running is decided | Q6 (unchanged: `scanning` suggests nothing); no code |
| Unit tests: onboarding pending, completed, failed scan, shutdown during the startup scan | Task 1 (all four named above) |

## Self-review notes

- Works with the plugin disabled: the module and its lifecycle hooks load regardless of the extension's enabled state
  (Findings), and the service checks only onboarding, never the plugin state.
- Names are consistent across tasks: `ProtectStartupDiscoveryService`, `ProtectStartupDiscoveryOptions`,
  `createProtectStartupDiscoveryOptions`, `PROTECT_STARTUP_DISCOVERY_OPTIONS`, `PROTECT_STARTUP_DISCOVERY_DELAY_MS`,
  `hasUsableInterface`.
