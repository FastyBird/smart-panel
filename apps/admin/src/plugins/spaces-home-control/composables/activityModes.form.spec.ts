import { describe, expect, it } from 'vitest';

import {
	ClimateMode,
	LightingMode,
	MediaActivity,
	Preset,
	activityConfiguration,
	activityErrors,
	activityForm,
	blockedDomains,
	changedDomains,
	defaultActivityConfiguration,
} from './activityModes.form';
import { type ActivityConfiguration, ActivityMode, type ActivityReadiness } from './useSpaceActivityModes';

const configuration = (values: Record<string, object> = {}): ActivityConfiguration =>
	({
		lighting: { enabled: true, mode: 'work' },
		climate: { enabled: false },
		covers: { enabled: true, position: 50 },
		media: { enabled: false, activity: 'off' },
		security: { enabled: false },
		...values,
	}) as ActivityConfiguration;

describe('activity mode form', () => {
	it.each([
		configuration(),
		configuration({ lighting: { enabled: true, mode: 'off' }, media: { enabled: true, activity: 'off' }, security: { enabled: true } }),
		configuration({ lighting: { enabled: false, mode: 'relax', brightness: 40 }, media: { enabled: true, activity: 'listen' } }),
		configuration({ climate: { enabled: true, thermostat_preset: 'eco' } }),
		configuration({ climate: { enabled: true, mode: 'heat', setpoint: 21.5 } }),
		configuration({ climate: { enabled: false, mode: 'cool', setpoint_delta: -2 }, covers: { enabled: false, position: 0 } }),
	])('shows a saved configuration and gives it back as it was', (saved) => {
		const form = activityForm(saved);

		expect(activityConfiguration(form, saved)).toEqual(saved);
		expect(changedDomains(form, saved)).toEqual([]);
		expect(activityErrors(form)).toEqual({});
	});

	it('writes only what the chosen action uses, and keeps what was saved of a domain left unchanged', () => {
		const saved = configuration({ climate: { enabled: true, mode: 'heat', setpoint: 21 }, media: { enabled: true, activity: 'listen' } });
		const form = activityForm(saved);

		form.lighting = { action: 'off', mode: LightingMode.work, brightness: 80 };
		form.climate = { ...form.climate, kind: 'preset', preset: Preset.comfort };
		form.covers = { action: 'unchanged', position: 10 };
		form.media.action = 'stop';

		expect(activityConfiguration(form, saved)).toEqual({
			lighting: { enabled: true, mode: 'off' },
			climate: { enabled: true, thermostat_preset: 'comfort' },
			covers: { enabled: false, position: 50 },
			media: { enabled: true, activity: 'off' },
			security: { enabled: false },
		});
		expect(changedDomains(form, saved)).toEqual(['lighting', 'climate', 'covers', 'media']);
	});

	it('asks for every value a domain set to something needs', () => {
		const form = activityForm(configuration({ lighting: { enabled: true, mode: 'off' } }));

		form.lighting.action = 'set';
		form.climate.action = 'set';
		form.covers.position = undefined;
		form.media.action = 'set';

		expect(activityErrors(form)).toEqual({ lightingMode: 'lighting', climateKind: 'climate', coversPosition: 'position', mediaActivity: 'media' });

		form.climate.kind = 'delta';
		form.climate.mode = ClimateMode.auto;

		expect(activityErrors(form)).toMatchObject({ climateMode: 'climateMode', climateTemperature: 'temperature' });

		form.climate.kind = 'preset';

		expect(activityErrors(form)).toMatchObject({ climatePreset: 'preset' });
	});

	it('starts a mode over with what a new space has', () => {
		expect(defaultActivityConfiguration(ActivityMode.relax)).toMatchObject({
			lighting: { enabled: true, mode: LightingMode.relax },
			covers: { enabled: true, position: 100 },
			media: { enabled: true, activity: MediaActivity.background },
		});

		const kept = defaultActivityConfiguration(ActivityMode.away);
		const saved = configuration({ climate: { enabled: false, mode: 'heat', setpoint: 21 }, covers: { enabled: false, position: 50 } });

		expect(activityConfiguration(activityForm(kept), kept)).toEqual({
			lighting: { enabled: true, mode: LightingMode.off },
			climate: { enabled: false },
			covers: { enabled: false, position: 0 },
			media: { enabled: true, activity: MediaActivity.off },
			security: { enabled: false },
		});
		expect(changedDomains(activityForm(kept), saved, kept)).toEqual(['lighting', 'climate', 'covers', 'media']);
	});

	it('counts domains that cannot run, but not a stop with nothing playing', () => {
		const results = [
			{ domain: 'lighting', status: 'ready', reason: '' },
			{ domain: 'climate', status: 'disabled', reason: '' },
			{ domain: 'covers', status: 'no_targets', reason: 'no_compatible_covers' },
			{ domain: 'media', status: 'no_targets', reason: 'no_active_media_activity' },
		] as ActivityReadiness;

		expect(blockedDomains(results, configuration({ media: { enabled: true, activity: 'off' } }))).toEqual(['covers']);
		expect(blockedDomains(results, configuration({ media: { enabled: true, activity: 'watch' } }))).toEqual(['covers', 'media']);
	});
});
