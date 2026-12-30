import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseTelemetryReport } from './display-telemetry-report';

const observation = JSON.parse(
	readFileSync(join(__dirname, '../../../../../spec/devices/fixtures/display-telemetry-v1.json'), 'utf8'),
) as Record<string, unknown>;
const parse = (overrides: object) =>
	parseTelemetryReport(
		{ ...observation, ...overrides },
		'ff7ee487-85f1-46c5-9682-610a93dcaa52',
		'fixture-socket',
		1800000000000,
	);
const event = { channel: 'button:left', property: 'event', value: 'press', unit: null, occurrence_id: '13' };
const battery = { channel: 'battery', property: 'percentage', unit: '%', value: 100 };
const heat = { channel: 'diagnostic_temperature:cpu', property: 'value', unit: '°C', value: -40 };

describe('display telemetry wire contract', () => {
	it('accepts the same measured lux fixture as the Flutter publisher', () => {
		expect(parse({})).toMatchObject({ channel: 'illuminance', property: 'illuminance', value: 15.5, sequence: 1 });
	});

	it.each([
		event,
		battery,
		heat,
		{ ...heat, value: 125 },
		{ channel: 'device_information', property: 'link_quality', unit: '%', value: 0 },
		{ channel: 'device_information', property: 'connection_type', unit: null, value: 'wifi' },
		{ channel: 'proximity', property: 'detected', unit: null, value: false },
		{ channel: 'button:left', property: 'detected', unit: null, value: true },
		{ channel: 'battery', property: 'status', unit: null, value: 'charging' },
	])('admits only typed sensor and status values %#', (fields) => {
		expect(parse(fields).value).toBe(fields.value);
	});

	it.each([
		{ version: '1' },
		{ display_id: 'other' },
		{ session_id: 'old' },
		{ sequence: 0 },
		{ sequence: 1.1 },
		{ capability_sequence: 2147483648 },
		{ quality: 'stale' },
		{ quality: 'cached' },
		{ quality: null },
		{ observed_at: 1800000000001 },
		{ observed_at: 1799999995000 },
		{ observed_at: 1799999999999.1 },
		{ observed_at: NaN },
		{ value: NaN },
		{ value: Infinity },
		{ value: 100001 },
		{ value: -1 },
		{ value: '12' },
		{ unit: 'lux' },
		{ channel: 'illuminance:extra' },
		{ occurrence_id: '1' },
		{ samples: [1, 2, 3] },
		{ log: 'no' },
		{ ...battery, value: 20.25 },
		{ ...battery, value: 101 },
		{ ...battery, unit: null },
		{ ...heat, channel: 'diagnostic_temperature' },
		{ ...heat, value: -40.1 },
		{ ...heat, unit: 'F' },
		{ ...event, occurrence_id: null },
		{ ...event, occurrence_id: 'private' },
		{ ...event, value: 'click' },
		{ ...event, channel: 'button:left:extra' },
		{ ...event, channel: 'button:' },
		{ ...event, unit: 'ms' },
		{ channel: 'device_information', property: 'connection_type', unit: null, value: 'private ssid' },
		{ channel: 'device_information', property: 'status', unit: null, value: 'connected' },
		{ channel: 'microphone', property: 'active', unit: null, value: true },
		{ channel: 'speaker', property: 'active', unit: null, value: true },
		{ channel: 'screen', property: 'command', unit: null, value: 'wake' },
		{ channel: 'proximity', property: 'detected', unit: null, value: 1 },
	])('rejects invalid fields, stale evidence and private data %#', (fields) => {
		expect(() => parse(fields)).toThrow();
	});
});
