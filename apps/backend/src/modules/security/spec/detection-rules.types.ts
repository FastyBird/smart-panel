import { ChannelCategory, PropertyCategory } from '../../devices/devices.constants';
import { SecurityAlertType, Severity } from '../security.constants';

// ========================
// YAML input types
// ========================

export type DetectionOperator = 'eq' | 'gt' | 'gte' | 'in';

export interface YamlPropertyCheck {
	property: string;
	operator: DetectionOperator;
	value: boolean | number | string | string[];
}

export interface YamlSensorRule {
	/** Names a per-type rule; part of its alert ID (`sensor:<deviceId>:<alertType>:<subtype>`). */
	subtype?: string;
	alert_type: string;
	severity: string;
	/** AND guard: every check must match before `properties` are looked at. */
	when?: YamlPropertyCheck[];
	/** Trigger: any check matching raises the alert. */
	properties: YamlPropertyCheck[];
}

export interface YamlDetectionRulesConfig {
	/** A channel category maps to one rule or to a list of rules. */
	sensors: Record<string, YamlSensorRule | YamlSensorRule[]>;
}

// ========================
// Resolved types (validated)
// ========================

export interface ResolvedPropertyCheck {
	property: PropertyCategory;
	operator: DetectionOperator;
	value: boolean | number | string | string[];
}

export interface ResolvedSensorRule {
	channelCategory: ChannelCategory;
	/** Null for a rule that is not per type; such a rule keeps the alert ID `sensor:<deviceId>:<alertType>`. */
	subtype: string | null;
	alertType: SecurityAlertType;
	severity: Severity;
	/** Every check must match (AND). Empty when the rule has no guard. */
	when: ResolvedPropertyCheck[];
	/** At least one check must match (OR). */
	properties: ResolvedPropertyCheck[];
}
