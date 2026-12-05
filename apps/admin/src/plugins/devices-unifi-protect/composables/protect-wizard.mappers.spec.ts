import { describe, expect, it } from 'vitest';

import { ProtectApiException, ProtectTimeoutException } from '../devices-unifi-protect.exceptions';
import type { IProtectAdoptionResult, IProtectInventoryDevice, IProtectMappingPreview } from '../store/protect.types';

import {
	buildProtectAdoptItem,
	buildProtectResult,
	buildProtectRow,
	protectRequestErrorMessage,
	protectRowStatus,
	protectSpaceOption,
	protectStreamOptions,
} from './protect-wizard.mappers';

const P = 'devicesUnifiProtectPlugin.';

const t = ((key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)) as never;

const device = (overrides: Partial<IProtectInventoryDevice> = {}): IProtectInventoryDevice =>
	({
		id: 'cam',
		modelKey: 'camera',
		name: 'Door',
		model: 'G4 Doorbell',
		mac: 'AA:BB',
		state: 'CONNECTED',
		connected: true,
		supported: true,
		mappingName: null,
		suggestedCategory: 'camera',
		identifier: 'cam',
		adopted: false,
		adoptedDeviceId: null,
		...overrides,
	}) as IProtectInventoryDevice;

const preview = (overrides: Partial<IProtectMappingPreview> = {}): IProtectMappingPreview =>
	({
		identifier: 'cam',
		category: 'camera',
		mappingName: 'camera',
		channels: [],
		warnings: [],
		stream: { enabledQualities: ['high'], defaultQuality: 'medium', packageCamera: false },
		readyToAdopt: true,
		adopted: false,
		adoptedDeviceId: null,
		...overrides,
	}) as IProtectMappingPreview;

const result = (overrides: Partial<IProtectAdoptionResult> = {}): IProtectAdoptionResult =>
	({
		deviceId: 'cam',
		modelKey: 'camera',
		status: 'created',
		panelDeviceId: 'p1',
		failureCode: null,
		message: null,
		warnings: [],
		stream: null,
		...overrides,
	}) as IProtectAdoptionResult;

const sel = (options?: Record<string, string | boolean>) => ({ key: 'cam', name: 'Door', category: 'camera' as never, options });

describe('protectRowStatus', () => {
	it.each([
		['preview request failed', device(), { failed: 'error' }, 'needs_attention', false],
		['unsupported', device({ supported: false }), null, 'unsupported', false],
		['422 from the preview', device(), { failed: 'unsupported' }, 'unsupported', false],
		['mapping not ready', device(), { preview: preview({ readyToAdopt: false }) }, 'needs_attention', false],
		['already adopted', device({ adopted: true }), { preview: preview() }, 'already_registered', true],
		['offline', device({ connected: false }), { preview: preview() }, 'needs_attention', true],
		['ready', device(), { preview: preview() }, 'ready', true],
		['not previewed yet', device(), null, 'checking', false],
	] as const)('maps %s to its status', (_, d, s, status, adoptable) => {
		expect(protectRowStatus(d, s as never)).toMatchObject({ status, adoptable });
	});

	it('names the reason of a needs-attention status', () => {
		expect(protectRowStatus(device(), { failed: 'error' }).statusLabelKey).toBe('wizard.statuses.previewFailed');
		expect(protectRowStatus(device(), { preview: preview({ readyToAdopt: false }) }).statusLabelKey).toBe('wizard.statuses.notReady');
		expect(protectRowStatus(device({ connected: false }), { preview: preview() }).statusLabelKey).toBe('wizard.statuses.offline');
		expect(protectRowStatus(device(), { preview: preview() }).statusLabelKey).toBeUndefined();
	});
});

describe('protectStreamOptions', () => {
	it('gives a camera the stream switch on and the quality from the preview default', () => {
		expect(
			protectStreamOptions(t, preview({ stream: { enabledQualities: [], defaultQuality: 'low', packageCamera: false } as never }))
		).toMatchObject([
			{ kind: 'switch', key: 'streamEnabled', default: true, offHint: `${P}wizard.options.streamUnchanged` },
			{ kind: 'select', key: 'streamQuality', default: 'low', visibleWhen: { key: 'streamEnabled', equals: true } },
		]);
	});

	it('labels the quality choices with the config labels', () => {
		const select = protectStreamOptions(t, preview())[1];

		expect(select).toMatchObject({
			choices: [
				{ value: 'high', label: `${P}config.defaultStreamQuality.high` },
				{ value: 'medium', label: `${P}config.defaultStreamQuality.medium` },
				{ value: 'low', label: `${P}config.defaultStreamQuality.low` },
			],
		});
	});

	it('gives a mapping without stream no options', () => {
		expect(protectStreamOptions(t, preview({ stream: null }))).toEqual([]);
	});
});

describe('buildProtectRow', () => {
	it('builds the row identity, name and the single mapping category', () => {
		const row = buildProtectRow(t, device(), { preview: preview({ category: 'doorbell' }) }, 'Front', [], null);

		expect(row).toMatchObject({
			key: 'cam',
			identifier: 'cam',
			label: 'Door',
			subLabel: 'G4 Doorbell · AA:BB',
			suggestedName: 'Front',
			suggestedCategory: 'doorbell',
			willUpdate: false,
		});
		expect(row.selectedByDefault).toBeUndefined();
	});

	it('never offers a category other than the mapping category', () => {
		const row = buildProtectRow(t, device(), { preview: preview({ category: 'doorbell' }) }, null, [], null);

		expect(row.categoryOptions.map((o) => o.value)).toEqual(['doorbell']);
		expect(row.categoryOptions[0].label).toBe('devicesModule.categories.devices.doorbell');
		expect(row.suggestedName).toBe('Door');
	});

	it('falls back to the suggested category and has no options without a preview', () => {
		const row = buildProtectRow(t, device({ model: null, mac: null, adopted: true }), null, null, [], null);

		expect(row.suggestedCategory).toBe('camera');
		expect(row.subLabel).toBeNull();
		expect(row.willUpdate).toBe(true);
		expect(row.options ?? []).toEqual([]);
	});

	it('gives sensors and lights only the space option and no streams cell', () => {
		const row = buildProtectRow(t, device({ modelKey: 'sensor' } as never), { preview: preview({ stream: null }) }, null, [], null);

		expect(row.options?.map((option) => option.key)).toEqual(['spaceId']);
		expect(row.cells?.streams).toBeUndefined();
		expect(row.cells?.kind).toEqual({ render: 'text', value: `${P}wizard.kinds.sensor` });
	});

	it('summarises warnings by their highest severity with translated tooltips', () => {
		const warn = (code: string, severity: string) => ({ code, severity, identifier: null });
		const cells = (warnings: unknown[]) =>
			buildProtectRow(t, device(), { preview: preview({ warnings: warnings as never }) }, null, [], null).cells!.mapping;

		expect(cells([])).toMatchObject({ render: 'tag', variant: 'success', value: `${P}wizard.values.warnings:{"count":0}` });
		expect(cells([warn('hevc_codec', 'info')])).toMatchObject({ variant: 'info' });
		expect(cells([warn('hevc_codec', 'info'), warn('stream_not_enabled', 'warning')])).toMatchObject({ variant: 'warning' });

		const danger = cells([warn('hevc_codec', 'warning'), warn('spec_validation_failed', 'error')]);

		expect(danger).toMatchObject({
			variant: 'danger',
			value: `${P}wizard.values.warnings:{"count":2}`,
			tooltip: `${P}wizard.warnings.hevc_codec\n${P}wizard.warnings.spec_validation_failed`,
		});
	});

	it('shows the console streams of a camera', () => {
		const streams = (stream: unknown) =>
			buildProtectRow(t, device(), { preview: preview({ stream: stream as never }) }, null, [], null).cells!.streams;

		expect(streams({ enabledQualities: ['high', 'low'], defaultQuality: 'high', packageCamera: false })).toEqual({
			render: 'text',
			value: `${P}config.defaultStreamQuality.high, ${P}config.defaultStreamQuality.low`,
		});
		expect(streams({ enabledQualities: ['medium', 'package', 'weird'], defaultQuality: 'high', packageCamera: true })).toEqual({
			render: 'text',
			value: `${P}config.defaultStreamQuality.medium, ${P}wizard.values.packageStream, weird`,
		});
		expect(streams({ enabledQualities: [], defaultQuality: 'high', packageCamera: false })).toEqual({
			render: 'text',
			value: `${P}wizard.values.streamsNone`,
		});
		expect(streams({ enabledQualities: null, defaultQuality: 'high', packageCamera: false })).toEqual({
			render: 'text',
			value: `${P}wizard.values.streamsUnknown`,
			muted: true,
		});
	});
});

const ROOM = '0b1b7c52-3a1f-4a3c-9c58-0d2f2f1c7a11';
const rooms = [
	{ id: ROOM, name: 'Kitchen' },
	{ id: '5f0f6d1e-8a2b-4d0e-b5a4-6a3f9e3b2c10', name: 'Hall' },
];

describe('protect space option', () => {
	it('puts the space select first on a camera and alone on a sensor', () => {
		const cam = buildProtectRow(t, device(), { preview: preview() }, null, rooms, null);
		const sen = buildProtectRow(t, device({ modelKey: 'sensor' } as never), { preview: preview({ stream: null }) }, null, rooms, null);

		expect(cam.options?.map((o) => o.key)).toEqual(['spaceId', 'streamEnabled', 'streamQuality']);
		expect(sen.options?.map((o) => o.key)).toEqual(['spaceId']);
	});

	it('labels the keep choice "No space" for a new device and keeps the current room name for an adopted one', () => {
		expect(protectSpaceOption(t, rooms, false, null).choices[0]).toEqual({ value: 'keep', label: `${P}wizard.options.spaceNone` });
		expect(protectSpaceOption(t, rooms, true, rooms[0]!).choices[0]).toEqual({
			value: 'keep',
			label: `${P}wizard.options.spaceKeep:${JSON.stringify({ space: 'Kitchen' })}`,
		});
		expect(protectSpaceOption(t, rooms, true, null).choices[0]).toEqual({ value: 'keep', label: `${P}wizard.options.spaceKeepNone` });
		expect(protectSpaceOption(t, rooms, true, 'unresolved').choices[0]).toEqual({ value: 'keep', label: `${P}wizard.options.spaceKeepUnknown` });
	});

	it('lists the given rooms after the keep choice and defaults to the keep choice', () => {
		const option = protectSpaceOption(t, rooms, false, null);

		expect(option).toMatchObject({ kind: 'select', key: 'spaceId', label: `${P}wizard.options.space`, filterable: true, default: 'keep' });
		expect(option.choices.map((choice) => choice.value)).toEqual(['keep', ...rooms.map((room) => room.id)]);
		expect(option.choices.slice(1).map((choice) => choice.label)).toEqual(['Kitchen', 'Hall']);
	});

	it('has no options for a row without a preview', () => {
		expect(buildProtectRow(t, device(), null, null, rooms, null).options ?? []).toEqual([]);
	});

	it('sends no space_id for the keep choice and the chosen room id otherwise', () => {
		const sensor = device({ id: 'a', modelKey: 'sensor' } as never);
		const base = { key: 'a', name: 'n', category: 'sensor' as never };

		expect(buildProtectAdoptItem({ ...base, options: { spaceId: 'keep' } }, sensor)).toEqual({ deviceId: 'a', modelKey: 'sensor' });
		expect(buildProtectAdoptItem({ ...base, options: { spaceId: ROOM } }, sensor)).toEqual({ deviceId: 'a', modelKey: 'sensor', spaceId: ROOM });
	});

	it('keeps the stream block for a camera together with the space', () => {
		expect(buildProtectAdoptItem(sel({ spaceId: ROOM, streamEnabled: false }), device({ id: 'cam' }))).toEqual({
			deviceId: 'cam',
			modelKey: 'camera',
			spaceId: ROOM,
			stream: { enabled: false },
		});
	});

	it('shows the translated invalid_space sentence and never the backend message', () => {
		const r = buildProtectResult(t, result({ status: 'failed', failureCode: 'invalid_space', message: 'space 0b1b not found' } as never), 'Door');

		expect(r.error).toBe(`${P}wizard.failures.invalid_space`);
		expect(JSON.stringify(r)).not.toContain('not found');
	});
});

describe('buildProtectAdoptItem', () => {
	it('sends enabled false for a camera with streaming off, never an omitted block', () => {
		expect(buildProtectAdoptItem(sel({ streamEnabled: false }), device({ id: 'cam' }))).toEqual({
			deviceId: 'cam',
			modelKey: 'camera',
			stream: { enabled: false },
		});
	});

	it('sends enabled false for a camera with no options', () => {
		expect(buildProtectAdoptItem(sel(), device({ id: 'cam' }))).toEqual({ deviceId: 'cam', modelKey: 'camera', stream: { enabled: false } });
	});

	it('sends enabled false for a camera with an empty options object', () => {
		expect(buildProtectAdoptItem(sel({}), device({ id: 'cam' }))).toEqual({ deviceId: 'cam', modelKey: 'camera', stream: { enabled: false } });
	});

	it('sends the chosen quality for a camera with streaming on', () => {
		expect(buildProtectAdoptItem(sel({ streamEnabled: true, streamQuality: 'high' }), device())).toEqual({
			deviceId: 'cam',
			modelKey: 'camera',
			stream: { enabled: true, quality: 'high' },
		});
	});

	it('sends no stream and no name for a sensor', () => {
		expect(buildProtectAdoptItem(sel(), device({ id: 'sen', modelKey: 'sensor' } as never))).toEqual({ deviceId: 'sen', modelKey: 'sensor' });
	});
});

describe('buildProtectResult', () => {
	it('shows the translated failure code and never the backend message', () => {
		const r = buildProtectResult(
			t,
			result({ status: 'failed', failureCode: 'unavailable', message: 'rtsps://10.0.0.1:7441/abc?token=x' } as never),
			'Door'
		);

		expect(r.error).toBe(`${P}wizard.failures.unavailable`);
		expect(JSON.stringify(r)).not.toContain('rtsps://');
	});

	it('falls back to the unknown failure and has no error for a success', () => {
		expect(buildProtectResult(t, result({ status: 'failed' } as never), 'Door').error).toBe(`${P}wizard.failures.unknown`);

		const ok = buildProtectResult(t, result(), 'Door');

		expect(ok).toMatchObject({ key: 'cam', name: 'Door', identifier: 'cam', status: 'created', error: null });
	});

	it('maps each stream outcome to its results cell', () => {
		const cell = (stream: unknown) => buildProtectResult(t, result({ stream: stream as never }), 'Door').cells?.stream;

		expect(cell({ status: 'enabled', quality: 'high', enabledQualities: null, failureCategory: null })).toEqual({
			render: 'tag',
			variant: 'success',
			value: `${P}wizard.streamOutcomes.enabled:{"quality":"${P}config.defaultStreamQuality.high"}`,
		});
		expect(cell({ status: 'already_enabled', quality: null, enabledQualities: null, failureCategory: null })).toEqual({
			render: 'tag',
			variant: 'info',
			value: `${P}wizard.streamOutcomes.already_enabled`,
		});
		expect(cell({ status: 'not_requested', quality: null, enabledQualities: null, failureCategory: null })).toEqual({
			render: 'text',
			value: `${P}wizard.streamOutcomes.not_requested`,
			muted: true,
		});
		expect(cell({ status: 'failed', quality: null, enabledQualities: null, failureCategory: 'timeout' })).toEqual({
			render: 'tag',
			variant: 'warning',
			value: `${P}wizard.streamOutcomes.failed`,
			tooltip: `${P}errorCategories.timeout`,
		});
		expect(cell(null)).toBeUndefined();
	});

	it('flags incomplete adoptions with translated warnings', () => {
		const r = buildProtectResult(t, result({ warnings: ['values_incomplete', 'structure_incomplete'] as never }), 'Door');

		expect(r.cells?.notes).toEqual({
			render: 'tag',
			variant: 'warning',
			value: `${P}wizard.values.incomplete`,
			tooltip: `${P}wizard.adoptionWarnings.values_incomplete\n${P}wizard.adoptionWarnings.structure_incomplete`,
		});
		expect(buildProtectResult(t, result(), 'Door').cells?.notes).toBeUndefined();
	});
});

describe('protectRequestErrorMessage', () => {
	it('maps a 503 to the console message, a timeout to the timeout message and anything else to the fallback', () => {
		expect(protectRequestErrorMessage(t, new ProtectApiException('x', 503), 'wizard.errors.inventory')).toBe(`${P}wizard.errors.consoleUnavailable`);
		expect(protectRequestErrorMessage(t, new ProtectTimeoutException('x'), 'wizard.errors.inventory')).toBe(`${P}wizard.errors.timeout`);
		expect(protectRequestErrorMessage(t, new ProtectApiException('rtsps://secret', 500), 'wizard.errors.adoption')).toBe(
			`${P}wizard.errors.adoption`
		);
		expect(protectRequestErrorMessage(t, new Error('boom'), 'wizard.errors.inventory')).toBe(`${P}wizard.errors.inventory`);
	});
});
