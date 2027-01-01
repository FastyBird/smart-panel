import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseCapabilityReport } from './display-capability-report';

const base = { version: 1, display_id: 'a', session_id: 's', sequence: 1, complete: true, channels: [] };
const parse = (input: unknown) => parseCapabilityReport(input, 'a', 's');
const supported = { category: 'active', write: 'supported' };
const speaker = { category: 'speaker', properties: [supported] };
const screen = (property: object) => ({ category: 'screen', properties: [property] });

describe('display capability wire contract', () => {
	it('accepts the shared panel fixture, including narrowed enums and namespaced peripherals', () => {
		const fixture: unknown = JSON.parse(
			readFileSync(join(__dirname, '../../../../../spec/devices/fixtures/display-capability-report-v1.json'), 'utf8'),
		);
		const report = parseCapabilityReport(fixture, 'ff7ee487-85f1-46c5-9682-610a93dcaa52', 'fixture-socket');
		expect(report.channels.map((p) => p.identifier)).toEqual([
			'screen',
			'speaker',
			'microphone',
			'proximity',
			'illuminance',
			'button:left',
			'indicator:left',
		]);
		expect(report.channels[0].properties).toMatchObject([
			{ mode: 'wo', format: [0, 100], brightness: 'window' },
			{ mode: 'wo', format: ['wake'] },
		]);
		expect(report.channels[1].properties).toMatchObject([{ mode: 'rw' }, { mode: 'wo', dataType: 'uchar' }]);
		expect(report.channels[2].usable).toBe(false);
		expect(report.channels[5].properties).toMatchObject([{ mode: 'ev', format: ['press', 'up'] }]);
	});

	it.each([
		{ version: '1' },
		{ version: 2 },
		{ sequence: -1 },
		{ sequence: 0 },
		{ sequence: 2147483648 },
		{ sequence: 1.5 },
		{ sequence: Infinity },
		{ complete: 1 },
		{ display_id: 'b' },
		{ session_id: 'old' },
		{ audio_input_supported: true },
		{ channels: Array.from({ length: 33 }, () => speaker) },
		{ channels: [{ ...speaker, properties: [{ ...supported, category: 'x'.repeat(16384) }] }] },
		{ channels: [speaker, speaker] },
		{ channels: [{ ...speaker, identifier: 'another' }] },
		{ channels: [{ ...speaker, properties: [supported, supported] }] },
		{ channels: [{ ...speaker, removed: true }] },
		{ channels: [{ category: 'speaker', removed: true }], complete: false },
		{ channels: [{ category: 'device_information', removed: true }] },
		{
			channels: [
				{
					category: 'device_information',
					properties: [{ category: 'status', read: 'supported', values: ['connected'] }],
				},
			],
		},
		{ channels: [{ ...speaker, category: 'constructor' }] },
		{ channels: [{ ...speaker, category: 'button' }] },
		{ channels: [{ ...speaker, category: 'button', identifier: 'a'.repeat(25) }] },
		{ channels: [{ ...speaker, category: 'button', identifier: '../key' }] },
		{ channels: [{ ...speaker, properties: [{ ...supported, write: true }] }] },
		{ channels: [{ ...speaker, properties: [{ ...supported, logs: 'private' }] }] },
		{ channels: [{ ...speaker, properties: [{ ...supported, category: 'mute' }] }] },
		{ channels: [{ ...speaker, properties: [{ ...supported, category: '__proto__' }] }] },
		{ channels: [screen({ category: 'state', write: 'supported', values: ['awake'] })] },
		{ channels: [screen({ category: 'brightness', write: 'supported' })] },
		{ channels: [screen({ category: 'command', write: 'supported' })] },
		{ channels: [screen({ category: 'command', write: 'supported', values: ['wake', 'wake'] })] },
		{ channels: [screen({ category: 'command', write: 'supported', values: ['reboot'] })] },
	])('rejects invalid input %#', (patch) => {
		expect(() => parse({ ...base, ...patch })).toThrow('Invalid display capability report');
	});

	it('requires the complete set of necessary functions before activating a peripheral', () => {
		const { channels } = parse({
			...base,
			channels: [
				{ category: 'battery', properties: [{ category: 'percentage', read: 'supported' }] },
				{ category: 'speaker', properties: [{ category: 'volume', write: 'supported' }] },
			],
		});
		expect(channels.every((channel) => !channel.usable)).toBe(true);
	});
});
