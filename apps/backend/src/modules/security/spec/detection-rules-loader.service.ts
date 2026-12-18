import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { parse as parseYaml } from 'yaml';

import { Injectable, OnModuleInit } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger';
import { ChannelCategory, PropertyCategory } from '../../devices/devices.constants';
import { SECURITY_MODULE_NAME, SecurityAlertType, Severity } from '../security.constants';

import {
	DetectionOperator,
	ResolvedPropertyCheck,
	ResolvedSensorRule,
	YamlDetectionRulesConfig,
	YamlPropertyCheck,
	YamlSensorRule,
} from './detection-rules.types';

const VALID_OPERATORS: DetectionOperator[] = ['eq', 'gt', 'gte', 'in'];

/** A subtype is part of a colon-separated alert ID, so it is kept to one safe segment. */
const SUBTYPE_PATTERN = /^[a-z0-9_]+$/;

@Injectable()
export class DetectionRulesLoaderService implements OnModuleInit {
	private readonly logger = createExtensionLogger(SECURITY_MODULE_NAME, 'DetectionRulesLoaderService');

	/** Channel category → rule identity (the subtype, or '' for a rule without one) → rule, in load order. */
	private rulesByIdentity: Map<string, Map<string, ResolvedSensorRule>> = new Map();

	private sensorRules: Map<string, ResolvedSensorRule[]> = new Map();

	/** `<channel category>:<subtype or ''>` of every rule the built-in file defines */
	private builtinIdentities = new Set<string>();

	/** The channel and property categories the loaded rules read, so the state listener can follow every rule. */
	private watchedCategories: { channels: Set<string>; properties: Set<string> } = {
		channels: new Set(),
		properties: new Set(),
	};

	private readonly builtinSpecPath = join(__dirname, 'definitions');
	private readonly userSpecPath = process.env.SECURITY_SPEC_PATH ?? join(__dirname, '../../../../../../var/security');

	onModuleInit(): void {
		this.loadAllRules();
	}

	loadAllRules(): void {
		this.rulesByIdentity.clear();
		this.sensorRules = new Map();
		this.builtinIdentities = new Set();
		this.watchedCategories = { channels: new Set(), properties: new Set() };

		const builtinPath = join(this.builtinSpecPath, 'detection-rules.yaml');
		const userPath = join(this.userSpecPath, 'detection-rules.yaml');

		// Load builtin rules (required)
		const builtinConfig = this.loadYamlFile(builtinPath);

		if (!builtinConfig) {
			this.logger.error('Failed to load builtin detection rules - sensor detection will be unavailable');

			return;
		}

		this.resolveAndMergeRules(builtinConfig);

		for (const [category, rules] of this.rulesByIdentity) {
			for (const identity of rules.keys()) {
				this.builtinIdentities.add(`${category}:${identity}`);
			}
		}

		// Load user overrides (optional)
		if (existsSync(userPath)) {
			const userConfig = this.loadYamlFile(userPath);

			if (userConfig) {
				this.resolveAndMergeRules(userConfig);
			}
		}

		// An alert ID names the alert type and the subtype, not the channel category, so one subtype under one alert
		// type in two categories would give two detections on one device the same ID. The built-in rules claim their
		// subtypes first, whatever order the categories come in, so a user rule never displaces one; between two user
		// rules, the one whose channel category loaded first keeps it.
		const subtypeOwners = new Map<string, string>();
		const claim = (rule: ResolvedSensorRule): void => {
			if (rule.subtype !== null && !subtypeOwners.has(`${rule.alertType}:${rule.subtype}`)) {
				subtypeOwners.set(`${rule.alertType}:${rule.subtype}`, rule.channelCategory);
			}
		};

		for (const [category, rules] of this.rulesByIdentity) {
			for (const [identity, rule] of rules) {
				if (this.builtinIdentities.has(`${category}:${identity}`)) {
					claim(rule);
				}
			}
		}

		for (const [category, rules] of this.rulesByIdentity) {
			const kept: ResolvedSensorRule[] = [];

			for (const rule of rules.values()) {
				if (rule.subtype !== null) {
					const alertIdentity = `${rule.alertType}:${rule.subtype}`;
					const owner = subtypeOwners.get(alertIdentity);

					if (owner !== undefined && owner !== category) {
						this.logger.warn(
							`Subtype "${rule.subtype}" of alert type "${rule.alertType}" is already used by channel "${owner}", skipping the rule for channel "${category}"`,
						);

						continue;
					}

					claim(rule);
				}

				kept.push(rule);

				this.watchedCategories.channels.add(rule.channelCategory);

				for (const check of [...rule.when, ...rule.properties]) {
					this.watchedCategories.properties.add(check.property);
				}
			}

			this.sensorRules.set(category, kept);
		}

		const count = Array.from(this.sensorRules.values()).reduce((total, rules) => total + rules.length, 0);

		this.logger.log(`Loaded ${count} sensor detection rules`);
	}

	/** The channel and property categories that any loaded rule reads, in its guard or its trigger. */
	getWatchedCategories(): { channels: ReadonlySet<string>; properties: ReadonlySet<string> } {
		return this.watchedCategories;
	}

	/** The rules of each channel category, built-in order first, then the rules the user file adds. */
	getSensorRules(): Map<string, ResolvedSensorRule[]> {
		return this.sensorRules;
	}

	/**
	 * Merges one file's rules by identity: the channel category plus the subtype. A rule replaces the one already
	 * loaded under the same identity in place, and a new identity is appended. A rule without a subtype therefore
	 * replaces the category's rule without a subtype, which is what a single-rule override always did.
	 */
	private resolveAndMergeRules(config: YamlDetectionRulesConfig): void {
		if (!config.sensors || typeof config.sensors !== 'object') {
			this.logger.warn('Detection rules config has no "sensors" key');

			return;
		}

		const seenInFile = new Set<string>();

		for (const [key, entry] of Object.entries(config.sensors)) {
			const rules = Array.isArray(entry) ? entry : [entry];

			for (const rule of rules) {
				const resolved = this.resolveRule(key, rule);

				if (!resolved) {
					continue;
				}

				const identity = resolved.subtype ?? '';
				const fileIdentity = `${key}:${identity}`;

				if (seenInFile.has(fileIdentity)) {
					this.logger.warn(
						`Duplicate detection rule for channel "${key}"${resolved.subtype ? ` subtype "${resolved.subtype}"` : ''}, the later one wins`,
					);
				}

				seenInFile.add(fileIdentity);

				let byIdentity = this.rulesByIdentity.get(key);

				if (!byIdentity) {
					byIdentity = new Map();
					this.rulesByIdentity.set(key, byIdentity);
				}

				byIdentity.set(identity, resolved);
			}
		}
	}

	private resolveRule(key: string, rule: YamlSensorRule): ResolvedSensorRule | null {
		if (rule == null || typeof rule !== 'object') {
			this.logger.warn(`Invalid rule for channel "${key}", skipping`);

			return null;
		}

		// Validate channel category
		const channelCategory = Object.values(ChannelCategory).find((v) => v === (key as ChannelCategory));

		if (!channelCategory) {
			this.logger.warn(`Unknown channel category "${key}" in detection rules, skipping`);

			return null;
		}

		// Validate alert type
		const alertType = Object.values(SecurityAlertType).find((v) => v === (rule.alert_type as SecurityAlertType));

		if (!alertType) {
			this.logger.warn(`Unknown alert type "${rule.alert_type}" for channel "${key}", skipping`);

			return null;
		}

		// Validate severity
		const severity = Object.values(Severity).find((v) => v === (rule.severity as Severity));

		if (!severity) {
			this.logger.warn(`Unknown severity "${rule.severity}" for channel "${key}", skipping`);

			return null;
		}

		// Validate subtype
		let subtype: string | null = null;

		if (rule.subtype !== undefined && rule.subtype !== null) {
			if (typeof rule.subtype !== 'string' || !SUBTYPE_PATTERN.test(rule.subtype)) {
				this.logger.warn(`Invalid subtype "${String(rule.subtype)}" for channel "${key}", skipping rule`);

				return null;
			}

			subtype = rule.subtype;
		}

		// Validate the guard. Unlike a trigger check, an invalid guard check drops the whole rule: dropping only
		// the check would widen the rule, so a person rule would fire for every detected object.
		const resolvedWhen: ResolvedPropertyCheck[] = [];

		// Only an omitted guard means no guard. `when: null`, an empty `when:` or `when: []` would otherwise turn a
		// per-type rule into one that fires for every type.
		if ('when' in rule) {
			if (!Array.isArray(rule.when) || rule.when.length === 0) {
				this.logger.warn(`Invalid guard for channel "${key}": "when" must be a non-empty list, skipping rule`);

				return null;
			}

			for (const check of rule.when) {
				const resolvedCheck = this.resolvePropertyCheck(key, check);

				if (!resolvedCheck) {
					this.logger.warn(`Invalid guard check for channel "${key}", skipping rule`);

					return null;
				}

				resolvedWhen.push(resolvedCheck);
			}
		}

		// Validate properties
		if (!Array.isArray(rule.properties) || rule.properties.length === 0) {
			this.logger.warn(`No properties defined for channel "${key}", skipping`);

			return null;
		}

		const resolvedProperties: ResolvedPropertyCheck[] = [];

		for (const check of rule.properties) {
			const resolvedCheck = this.resolvePropertyCheck(key, check);

			if (resolvedCheck) {
				resolvedProperties.push(resolvedCheck);
			}
		}

		if (resolvedProperties.length === 0) {
			this.logger.warn(`No valid property checks for channel "${key}", skipping`);

			return null;
		}

		return {
			channelCategory,
			subtype,
			alertType,
			severity,
			when: resolvedWhen,
			properties: resolvedProperties,
		};
	}

	private resolvePropertyCheck(channelKey: string, check: YamlPropertyCheck): ResolvedPropertyCheck | null {
		if (check == null || typeof check !== 'object') {
			this.logger.warn(`Invalid property check for channel "${channelKey}", skipping check`);

			return null;
		}

		// Validate property category
		const property = Object.values(PropertyCategory).find((v) => v === (check.property as PropertyCategory));

		if (!property) {
			this.logger.warn(`Unknown property "${check.property}" for channel "${channelKey}", skipping check`);

			return null;
		}

		// Validate operator
		if (!VALID_OPERATORS.includes(check.operator)) {
			this.logger.warn(`Unknown operator "${check.operator}" for channel "${channelKey}", skipping check`);

			return null;
		}

		// A value the operator cannot compare would never match, so a rule built on it would silently stop alerting
		if (!this.isValidOperand(check.operator, check.value)) {
			this.logger.warn(
				`Invalid value for operator "${check.operator}" of property "${check.property}" for channel "${channelKey}", skipping check`,
			);

			return null;
		}

		return {
			property,
			operator: check.operator,
			value: check.value,
		};
	}

	private isValidOperand(operator: DetectionOperator, value: unknown): boolean {
		switch (operator) {
			case 'eq':
				return (
					typeof value === 'boolean' ||
					typeof value === 'string' ||
					(typeof value === 'number' && Number.isFinite(value))
				);
			case 'gt':
			case 'gte':
				return typeof value === 'number' && Number.isFinite(value);
			case 'in':
				return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string');
			default:
				return false;
		}
	}
	private loadYamlFile(filePath: string): YamlDetectionRulesConfig | null {
		try {
			if (!existsSync(filePath)) {
				return null;
			}

			const content = readFileSync(filePath, 'utf-8');
			const parsed = parseYaml(content) as YamlDetectionRulesConfig;

			this.logger.debug(`Loaded detection rules file: ${filePath}`);

			return parsed;
		} catch (error) {
			this.logger.error(`Failed to load detection rules file ${filePath}: ${error}`);

			return null;
		}
	}
}
