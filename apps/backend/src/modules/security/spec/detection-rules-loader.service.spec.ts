import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

import { Test, TestingModule } from '@nestjs/testing';

import { ChannelCategory, PropertyCategory } from '../../devices/devices.constants';
import { SecurityAlertType, Severity } from '../security.constants';

import { DetectionRulesLoaderService } from './detection-rules-loader.service';

jest.mock('fs', () => {
	const actual: Record<string, unknown> = jest.requireActual('fs');

	return {
		...actual,
		existsSync: jest.fn(actual.existsSync as (...args: unknown[]) => unknown),
		readFileSync: jest.fn(actual.readFileSync as (...args: unknown[]) => unknown),
	};
});

const existsSyncMock = existsSync as jest.MockedFunction<typeof existsSync>;
const readFileSyncMock = readFileSync as jest.MockedFunction<typeof readFileSync>;

describe('DetectionRulesLoaderService', () => {
	let module: TestingModule | undefined;
	let service: DetectionRulesLoaderService;

	const realExistsSync = jest.requireActual<typeof import('fs')>('fs').existsSync;
	const realReadFileSync = jest.requireActual<typeof import('fs')>('fs').readFileSync;

	beforeEach(async () => {
		existsSyncMock.mockImplementation(realExistsSync);
		readFileSyncMock.mockImplementation(realReadFileSync);

		module = await Test.createTestingModule({
			providers: [DetectionRulesLoaderService],
		}).compile();

		service = module.get<DetectionRulesLoaderService>(DetectionRulesLoaderService);
	});

	/** Loads the real builtin file plus the given user override file. */
	function loadWithUserYaml(userYaml: string): void {
		const builtinDefPath = join(__dirname, 'definitions', 'detection-rules.yaml');
		const builtinContent = realReadFileSync(builtinDefPath, 'utf-8');

		existsSyncMock.mockImplementation((p: string) => p === builtinDefPath || p.includes('var/security'));

		readFileSyncMock.mockImplementation((p: string | number | URL, options?: object | BufferEncoding | null) => {
			const filePath = String(p);

			if (filePath === builtinDefPath) return builtinContent;
			if (filePath.includes('var/security')) return userYaml;

			return realReadFileSync(p as string, options as BufferEncoding);
		});

		service.loadAllRules();
	}

	describe('builtin rules loading', () => {
		it('should load builtin detection rules on init', () => {
			service.onModuleInit();

			const rules = service.getSensorRules();

			expect(rules.size).toBeGreaterThan(0);
		});

		it('should load smoke rule correctly', () => {
			service.onModuleInit();

			const rules = service.getSensorRules();
			const smoke = rules.get(ChannelCategory.SMOKE)?.[0];

			expect(smoke).toBeDefined();
			expect(smoke?.alertType).toBe(SecurityAlertType.SMOKE);
			expect(smoke?.severity).toBe(Severity.CRITICAL);
			expect(smoke?.channelCategory).toBe(ChannelCategory.SMOKE);
			expect(smoke?.properties).toHaveLength(1);
			expect(smoke?.properties[0].property).toBe(PropertyCategory.DETECTED);
			expect(smoke?.properties[0].operator).toBe('eq');
			expect(smoke?.properties[0].value).toBe(true);
		});

		it('should load carbon_monoxide rule with multiple properties', () => {
			service.onModuleInit();

			const rules = service.getSensorRules();
			const co = rules.get(ChannelCategory.CARBON_MONOXIDE)?.[0];

			expect(co).toBeDefined();
			expect(co?.alertType).toBe(SecurityAlertType.CO);
			expect(co?.severity).toBe(Severity.CRITICAL);
			expect(co?.properties).toHaveLength(2);
			expect(co?.properties[0].property).toBe(PropertyCategory.DETECTED);
			expect(co?.properties[1].property).toBe(PropertyCategory.CONCENTRATION);
			expect(co?.properties[1].operator).toBe('gt');
			expect(co?.properties[1].value).toBe(35);
		});

		it('should load gas rule with in operator', () => {
			service.onModuleInit();

			const rules = service.getSensorRules();
			const gas = rules.get(ChannelCategory.GAS)?.[0];

			expect(gas).toBeDefined();
			expect(gas?.properties).toHaveLength(2);
			expect(gas?.properties[1].operator).toBe('in');
			expect(gas?.properties[1].value).toEqual(['warning', 'alarm']);
		});

		it('should load all expected channel categories', () => {
			service.onModuleInit();

			const rules = service.getSensorRules();

			expect(rules.has(ChannelCategory.SMOKE)).toBe(true);
			expect(rules.has(ChannelCategory.CARBON_MONOXIDE)).toBe(true);
			expect(rules.has(ChannelCategory.LEAK)).toBe(true);
			expect(rules.has(ChannelCategory.GAS)).toBe(true);
			expect(rules.has(ChannelCategory.MOTION)).toBe(true);
			expect(rules.has(ChannelCategory.OCCUPANCY)).toBe(true);
			expect(rules.has(ChannelCategory.CONTACT)).toBe(true);
			expect(rules.has(ChannelCategory.OBJECT_DETECTION)).toBe(true);
			expect(rules.has(ChannelCategory.SOUND_DETECTION)).toBe(true);
			expect(rules.size).toBe(9);
		});

		it('should keep every existing category as one rule without subtype or guard', () => {
			service.onModuleInit();

			const rules = service.getSensorRules();

			for (const category of [
				ChannelCategory.SMOKE,
				ChannelCategory.CARBON_MONOXIDE,
				ChannelCategory.LEAK,
				ChannelCategory.GAS,
				ChannelCategory.MOTION,
				ChannelCategory.OCCUPANCY,
				ChannelCategory.CONTACT,
			]) {
				const list = rules.get(category);

				expect(list).toHaveLength(1);
				expect(list?.[0].subtype).toBeNull();
				expect(list?.[0].when).toEqual([]);
			}
		});

		it('should load the default object detection rules per type', () => {
			service.onModuleInit();

			const rules = service.getSensorRules().get(ChannelCategory.OBJECT_DETECTION) ?? [];

			expect(rules.map((r) => [r.subtype, r.alertType, r.severity])).toEqual([
				['person', SecurityAlertType.INTRUSION, Severity.WARNING],
				['vehicle', SecurityAlertType.INTRUSION, Severity.INFO],
			]);

			for (const rule of rules) {
				expect(rule.channelCategory).toBe(ChannelCategory.OBJECT_DETECTION);
				expect(rule.when).toEqual([{ property: PropertyCategory.OBJECT_TYPE, operator: 'eq', value: rule.subtype }]);
				expect(rule.properties).toEqual([{ property: PropertyCategory.DETECTED, operator: 'eq', value: true }]);
			}
		});

		it('should load the default sound detection rules per type', () => {
			service.onModuleInit();

			const rules = service.getSensorRules().get(ChannelCategory.SOUND_DETECTION) ?? [];

			expect(rules.map((r) => [r.subtype, r.alertType, r.severity])).toEqual([
				['glass_break', SecurityAlertType.INTRUSION, Severity.CRITICAL],
				['burglar_alarm', SecurityAlertType.INTRUSION, Severity.CRITICAL],
			]);

			for (const rule of rules) {
				expect(rule.when).toEqual([{ property: PropertyCategory.SOUND_TYPE, operator: 'eq', value: rule.subtype }]);
				expect(rule.properties).toEqual([{ property: PropertyCategory.DETECTED, operator: 'eq', value: true }]);
			}
		});
	});

	describe('user overrides', () => {
		it('should merge user rules by overriding builtin for same key', () => {
			const userYaml = `
sensors:
  smoke:
    alert_type: smoke
    severity: warning
    properties:
      - property: concentration
        operator: gt
        value: 100
`;

			const builtinDefPath = join(__dirname, 'definitions', 'detection-rules.yaml');
			const builtinContent = realReadFileSync(builtinDefPath, 'utf-8');

			existsSyncMock.mockImplementation((p: string) => {
				if (p === builtinDefPath) return true;
				if (p.includes('var/security')) return true;

				return false;
			});

			readFileSyncMock.mockImplementation((p: string | number | URL, options?: object | BufferEncoding | null) => {
				const filePath = String(p);

				if (filePath === builtinDefPath) return builtinContent;
				if (filePath.includes('var/security')) return userYaml;

				return realReadFileSync(p as string, options as BufferEncoding);
			});

			service.loadAllRules();

			const rules = service.getSensorRules();
			const smoke = rules.get(ChannelCategory.SMOKE)?.[0];

			// User overrode smoke: severity changed to warning, property changed to concentration > 100
			expect(smoke).toBeDefined();
			expect(smoke?.severity).toBe(Severity.WARNING);
			expect(smoke?.properties).toHaveLength(1);
			expect(smoke?.properties[0].property).toBe(PropertyCategory.CONCENTRATION);
			expect(smoke?.properties[0].operator).toBe('gt');
			expect(smoke?.properties[0].value).toBe(100);

			// Other rules should still be present from builtin
			expect(rules.has(ChannelCategory.MOTION)).toBe(true);
		});

		it('should replace the motion rule with a single-rule override as before', () => {
			loadWithUserYaml(`
sensors:
  motion:
    alert_type: intrusion
    severity: critical
    properties:
      - property: detected
        operator: eq
        value: true
`);

			const motion = service.getSensorRules().get(ChannelCategory.MOTION);

			expect(motion).toHaveLength(1);
			expect(motion?.[0].severity).toBe(Severity.CRITICAL);
			expect(motion?.[0].subtype).toBeNull();
		});

		it('should append a per-type user rule and keep the default ones', () => {
			loadWithUserYaml(`
sensors:
  object_detection:
    - subtype: animal
      alert_type: intrusion
      severity: info
      when:
        - property: object_type
          operator: eq
          value: animal
      properties:
        - property: detected
          operator: eq
          value: true
`);

			const rules = service.getSensorRules().get(ChannelCategory.OBJECT_DETECTION) ?? [];

			expect(rules.map((r) => r.subtype)).toEqual(['person', 'vehicle', 'animal']);
			expect(rules[2].severity).toBe(Severity.INFO);
			expect(rules[2].when).toEqual([{ property: PropertyCategory.OBJECT_TYPE, operator: 'eq', value: 'animal' }]);
		});

		it('should replace a default per-type rule in place by its subtype', () => {
			loadWithUserYaml(`
sensors:
  object_detection:
    subtype: person
    alert_type: intrusion
    severity: critical
    when:
      - property: object_type
        operator: eq
        value: person
    properties:
      - property: detected
        operator: eq
        value: true
`);

			const rules = service.getSensorRules().get(ChannelCategory.OBJECT_DETECTION) ?? [];

			expect(rules.map((r) => [r.subtype, r.severity])).toEqual([
				['person', Severity.CRITICAL],
				['vehicle', Severity.INFO],
			]);
		});

		it('should keep the later of two rules with the same identity in one file', () => {
			const loggerWarnSpy = jest
				.spyOn((service as never as Record<string, unknown>).logger as never, 'warn')
				.mockImplementation();

			loadWithUserYaml(`
sensors:
  sound_detection:
    - subtype: siren
      alert_type: intrusion
      severity: info
      when:
        - property: sound_type
          operator: eq
          value: siren
      properties:
        - property: detected
          operator: eq
          value: true
    - subtype: siren
      alert_type: intrusion
      severity: warning
      when:
        - property: sound_type
          operator: eq
          value: siren
      properties:
        - property: detected
          operator: eq
          value: true
`);

			const rules = service.getSensorRules().get(ChannelCategory.SOUND_DETECTION) ?? [];

			expect(rules.map((r) => [r.subtype, r.severity])).toEqual([
				['glass_break', Severity.CRITICAL],
				['burglar_alarm', Severity.CRITICAL],
				['siren', Severity.WARNING],
			]);
			expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Duplicate detection rule'));

			loggerWarnSpy.mockRestore();
		});
	});

	describe('validation', () => {
		let loggerWarnSpy: jest.SpiedFunction<any>;

		beforeEach(() => {
			loggerWarnSpy = jest
				.spyOn((service as never as Record<string, unknown>).logger as never, 'warn')
				.mockImplementation();
		});

		afterEach(() => {
			loggerWarnSpy?.mockRestore();
		});

		it('should skip rules with invalid channel category', () => {
			const yaml = `
sensors:
  not_a_real_channel:
    alert_type: smoke
    severity: critical
    properties:
      - property: detected
        operator: eq
        value: true
`;
			existsSyncMock.mockReturnValue(true);
			readFileSyncMock.mockReturnValue(yaml as never);

			service.loadAllRules();

			const rules = service.getSensorRules();

			expect(rules.size).toBe(0);
			expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Unknown channel category'));
		});

		it('should skip rules with invalid alert type', () => {
			const yaml = `
sensors:
  smoke:
    alert_type: not_a_real_alert
    severity: critical
    properties:
      - property: detected
        operator: eq
        value: true
`;
			existsSyncMock.mockReturnValue(true);
			readFileSyncMock.mockReturnValue(yaml as never);

			service.loadAllRules();

			const rules = service.getSensorRules();

			expect(rules.size).toBe(0);
			expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Unknown alert type'));
		});

		it('should skip property checks with invalid property category', () => {
			const yaml = `
sensors:
  smoke:
    alert_type: smoke
    severity: critical
    properties:
      - property: not_a_real_property
        operator: eq
        value: true
`;
			existsSyncMock.mockReturnValue(true);
			readFileSyncMock.mockReturnValue(yaml as never);

			service.loadAllRules();

			const rules = service.getSensorRules();

			expect(rules.size).toBe(0);
			expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Unknown property'));
		});

		it('should skip property checks with invalid operator', () => {
			const yaml = `
sensors:
  smoke:
    alert_type: smoke
    severity: critical
    properties:
      - property: detected
        operator: invalid_op
        value: true
`;
			existsSyncMock.mockReturnValue(true);
			readFileSyncMock.mockReturnValue(yaml as never);

			service.loadAllRules();

			const rules = service.getSensorRules();

			expect(rules.size).toBe(0);
			expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Unknown operator'));
		});

		it('should drop the whole rule when a guard check is invalid', () => {
			loadWithUserYaml(`
sensors:
  object_detection:
    - subtype: animal
      alert_type: intrusion
      severity: warning
      when:
        - property: not_a_real_property
          operator: eq
          value: animal
      properties:
        - property: detected
          operator: eq
          value: true
    - subtype: package
      alert_type: intrusion
      severity: warning
      when:
        - property: object_type
          operator: like
          value: package
      properties:
        - property: detected
          operator: eq
          value: true
`);

			const rules = service.getSensorRules().get(ChannelCategory.OBJECT_DETECTION) ?? [];

			expect(rules.map((r) => r.subtype)).toEqual(['person', 'vehicle']);
			expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Invalid guard'));
		});

		it('should drop a rule whose guard is not a list', () => {
			loadWithUserYaml(`
sensors:
  object_detection:
    - subtype: animal
      alert_type: intrusion
      severity: warning
      when:
        property: object_type
        operator: eq
        value: animal
      properties:
        - property: detected
          operator: eq
          value: true
`);

			const rules = service.getSensorRules().get(ChannelCategory.OBJECT_DETECTION) ?? [];

			expect(rules.map((r) => r.subtype)).toEqual(['person', 'vehicle']);
			expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Invalid guard'));
		});

		it('should drop a rule with an invalid subtype', () => {
			loadWithUserYaml(`
sensors:
  object_detection:
    - subtype: "animal:cat"
      alert_type: intrusion
      severity: warning
      properties:
        - property: detected
          operator: eq
          value: true
`);

			const rules = service.getSensorRules().get(ChannelCategory.OBJECT_DETECTION) ?? [];

			expect(rules.map((r) => r.subtype)).toEqual(['person', 'vehicle']);
			expect(loggerWarnSpy).toHaveBeenCalledWith(expect.stringContaining('Invalid subtype'));
		});

		it('should return empty map when builtin file is missing', () => {
			const loggerErrorSpy = jest
				.spyOn((service as never as Record<string, unknown>).logger as never, 'error')
				.mockImplementation();

			existsSyncMock.mockReturnValue(false);

			service.loadAllRules();

			const rules = service.getSensorRules();

			expect(rules.size).toBe(0);
			expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Failed to load builtin detection rules'));

			loggerErrorSpy.mockRestore();
		});
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
	});
});
