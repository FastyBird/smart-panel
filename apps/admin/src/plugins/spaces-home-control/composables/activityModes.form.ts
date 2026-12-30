import { isEqual, isNil, omitBy } from 'lodash';

import {
	SpacesModuleClimateIntentMode as ClimateMode,
	SpacesModuleDataLightingStateDetected_mode as LightingMode,
	PathsModulesSpacesSpacesIdMediaActivitiesActivityKeyPreviewPostParametersPathActivityKey as MediaActivity,
	SpacesHomeControlPluginDataActivityClimateThermostat_preset as Preset,
} from '../../../openapi';

import { type ActivityConfiguration, ActivityMode, type ActivityReadiness } from './useSpaceActivityModes';

export { ClimateMode, LightingMode, MediaActivity, Preset };

export const ACTIVITY_DOMAINS = ['lighting', 'climate', 'covers', 'media', 'security'] as const;

export type ActivityDomain = (typeof ACTIVITY_DOMAINS)[number];

/** What a mode does with a domain. `off` turns the lights off, `stop` ends the playback */
export type ActivityAction = 'unchanged' | 'set' | 'off' | 'stop';

export type ClimateKind = 'preset' | 'setpoint' | 'delta';

/** What the editor shows. A field that has no value yet is left out, which the saved configuration has no way to say */
export interface ActivityForm {
	lighting: { action: ActivityAction; mode?: LightingMode; brightness?: number };
	climate: { action: ActivityAction; kind?: ClimateKind; preset?: Preset; mode?: ClimateMode; setpoint?: number; delta?: number };
	covers: { action: ActivityAction; position?: number };
	media: { action: ActivityAction; activity?: MediaActivity };
	security: { action: ActivityAction };
}

/** The field a message belongs to, with the key of the message */
export type ActivityFormErrors = Partial<
	Record<'lightingMode' | 'climateKind' | 'climatePreset' | 'climateMode' | 'climateTemperature' | 'coversPosition' | 'mediaActivity', string>
>;

const climateKind = ({ thermostat_preset, setpoint, setpoint_delta }: ActivityConfiguration['climate']): ClimateKind | undefined => {
	if (!isNil(thermostat_preset)) {
		return 'preset';
	}

	if (!isNil(setpoint)) {
		return 'setpoint';
	}

	return !isNil(setpoint_delta) ? 'delta' : undefined;
};

export const activityForm = ({ lighting, climate, covers, media, security }: ActivityConfiguration): ActivityForm => {
	const isOff = (lighting.mode as string) === LightingMode.off;
	const isStop = (media.activity as string) === MediaActivity.off;

	return {
		lighting: {
			action: !lighting.enabled ? 'unchanged' : isOff ? 'off' : 'set',
			mode: isOff ? undefined : (lighting.mode as string as LightingMode),
			brightness: lighting.brightness ?? undefined,
		},
		climate: {
			action: climate.enabled ? 'set' : 'unchanged',
			kind: climateKind(climate),
			preset: (climate.thermostat_preset as string as Preset) ?? undefined,
			mode: (climate.mode as string as ClimateMode) ?? undefined,
			setpoint: climate.setpoint ?? undefined,
			delta: climate.setpoint_delta ?? undefined,
		},
		covers: { action: covers.enabled ? 'set' : 'unchanged', position: covers.position },
		media: {
			action: !media.enabled ? 'unchanged' : isStop ? 'stop' : 'set',
			activity: isStop ? undefined : (media.activity as string as MediaActivity),
		},
		security: { action: security.enabled ? 'set' : 'unchanged' },
	};
};

/** Only values the chosen action uses are written; a domain left unchanged keeps the values it was saved with. */
export const activityConfiguration = (form: ActivityForm, saved: ActivityConfiguration): ActivityConfiguration => {
	const { lighting, climate, covers, media, security } = form;

	const climateValues = {
		preset: { thermostat_preset: climate.preset },
		setpoint: { mode: climate.mode, setpoint: climate.setpoint },
		delta: { mode: climate.mode, setpoint_delta: climate.delta },
	};

	const configuration = {
		lighting:
			lighting.action === 'unchanged'
				? { ...saved.lighting, enabled: false }
				: lighting.action === 'off'
					? { enabled: true, mode: LightingMode.off }
					: { enabled: true, mode: lighting.mode, brightness: lighting.brightness },
		climate:
			climate.action === 'unchanged'
				? { ...saved.climate, enabled: false }
				: { enabled: true, ...(climate.kind !== undefined ? climateValues[climate.kind] : {}) },
		covers: covers.action === 'unchanged' ? { ...saved.covers, enabled: false } : { enabled: true, position: covers.position },
		media:
			media.action === 'unchanged'
				? { ...saved.media, enabled: false }
				: { enabled: true, activity: media.action === 'stop' ? MediaActivity.off : media.activity },
		security: { enabled: security.action === 'set' },
	};

	return Object.fromEntries(
		Object.entries(configuration).map(([domain, values]) => [domain, omitBy(values, isNil)])
	) as unknown as ActivityConfiguration;
};

/** `kept` is where domains left unchanged take their values from, when that is not what is saved */
export const changedDomains = (form: ActivityForm, saved: ActivityConfiguration, kept: ActivityConfiguration = saved): ActivityDomain[] => {
	const configuration = activityConfiguration(form, kept);

	return ACTIVITY_DOMAINS.filter((domain) => !isEqual(configuration[domain], omitBy(saved[domain], isNil)));
};

export const activityErrors = ({ lighting, climate, covers, media }: ActivityForm): ActivityFormErrors => {
	const errors: ActivityFormErrors = {};

	if (lighting.action === 'set' && lighting.mode === undefined) {
		errors.lightingMode = 'lighting';
	}

	if (climate.action === 'set') {
		if (climate.kind === undefined) {
			errors.climateKind = 'climate';
		} else if (climate.kind === 'preset') {
			if (climate.preset === undefined) {
				errors.climatePreset = 'preset';
			}
		} else {
			if (climate.mode !== ClimateMode.heat && climate.mode !== ClimateMode.cool) {
				errors.climateMode = 'climateMode';
			}

			if (isNil(climate[climate.kind])) {
				errors.climateTemperature = 'temperature';
			}
		}
	}

	if (covers.action === 'set' && isNil(covers.position)) {
		errors.coversPosition = 'position';
	}

	if (media.action === 'set' && media.activity === undefined) {
		errors.mediaActivity = 'media';
	}

	return errors;
};

/**
 * What a new space starts with, kept in step with `space-activity.defaults.ts` of the backend. The backend's own reset
 * saves at once, and it takes the switch and the place in the list back too
 */
export const defaultActivityConfiguration = (mode: ActivityMode): ActivityConfiguration => {
	const lighting: Partial<Record<ActivityMode, LightingMode>> = {
		[ActivityMode.work]: LightingMode.work,
		[ActivityMode.sleep]: LightingMode.off,
		[ActivityMode.away]: LightingMode.off,
	};

	return {
		lighting: { enabled: true, mode: lighting[mode] ?? LightingMode.relax },
		climate: { enabled: false },
		covers: { enabled: mode !== ActivityMode.away, position: mode === ActivityMode.work ? 75 : mode === ActivityMode.relax ? 100 : 0 },
		media: { enabled: true, activity: mode === ActivityMode.relax ? MediaActivity.background : MediaActivity.off },
		security: { enabled: false },
	} as unknown as ActivityConfiguration;
};

/** Whether a checked domain cannot run. Stopping the playback has nothing to do while nothing plays, which is fine */
const isBlocked = (result: ActivityReadiness[number], { media }: ActivityConfiguration): boolean => {
	const status = result.status as string;

	if (status === 'ready' || status === 'disabled') {
		return false;
	}

	return !((result.domain as string) === 'media' && (media.activity as string) === MediaActivity.off && status === 'no_targets');
};

export const blockedDomains = (readiness: ActivityReadiness, configuration: ActivityConfiguration): ActivityDomain[] =>
	readiness.filter((result) => isBlocked(result, configuration)).map((result) => result.domain as string as ActivityDomain);
