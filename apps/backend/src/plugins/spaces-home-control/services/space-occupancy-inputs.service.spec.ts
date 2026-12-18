import { ChannelCategory, PropertyCategory } from '../../../modules/devices/devices.constants';
import { SpaceOccupancyEntity } from '../entities/space-occupancy.entity';
import { OccupancyStatus } from '../occupancy/space-occupancy.types';

import { SpaceOccupancyInputsService } from './space-occupancy-inputs.service';

describe('explicit multi-sensor occupancy evidence', () => {
	let generation: number;
	let online: boolean;
	let samples: Map<string, { value: boolean; quality: string }>;
	let service: SpaceOccupancyInputsService;
	const row = Object.assign(new SpaceOccupancyEntity(), {
		spaceId: 'room',
		sensorPropertyIds: ['a', 'b'],
		maximumAgeSeconds: 3600,
	});
	beforeEach(() => {
		generation = 1;
		online = true;
		samples = new Map();
		const devices = [
			{
				id: 'device',
				name: 'Sensor',
				enabled: true,
				hidden: false,
				channels: [
					{
						category: ChannelCategory.MOTION,
						properties: ['a', 'b'].map((id) => ({ id, category: PropertyCategory.DETECTED, value: { value: false } })),
					},
				],
			},
		];
		service = new SpaceOccupancyInputsService(
			{ findDevicesBySpace: () => Promise.resolve(devices) } as never,
			{ getGeneration: () => generation } as never,
			{ readQualifiedSampleSnapshot: (property: { id: string }) => samples.get(property.id) ?? null } as never,
			{ isCurrentlyOnline: () => online } as never,
		);
	});
	it('never uses historical display values as absence evidence', async () => {
		expect((await service.capture(row)).status).toBe(OccupancyStatus.UNKNOWN);
	});
	it('any qualified positive is occupied even if another sensor is unavailable', async () => {
		samples.set('a', { value: true, quality: 'good' });
		expect((await service.capture(row)).status).toBe(OccupancyStatus.OCCUPIED);
	});
	it('all selected sensors must be qualified and negative for vacancy', async () => {
		samples.set('a', { value: false, quality: 'good' });
		expect((await service.capture(row)).status).toBe(OccupancyStatus.UNKNOWN);
		samples.set('b', { value: false, quality: 'good' });
		const observation = await service.capture(row);
		expect(observation.status).toBe(OccupancyStatus.VACANT);
		samples.set('b', { value: true, quality: 'good' });
		expect(observation.isCurrent()).toBe(false);
	});
	it('offline, degraded and changed structural membership revoke vacancy', async () => {
		samples.set('a', { value: false, quality: 'good' });
		samples.set('b', { value: false, quality: 'good' });
		const observation = await service.capture(row);
		online = false;
		expect(observation.isCurrent()).toBe(false);
		online = true;
		samples.set('b', { value: false, quality: 'degraded' });
		expect(observation.isCurrent()).toBe(false);
		samples.set('b', { value: false, quality: 'good' });
		generation++;
		expect(observation.isCurrent()).toBe(false);
	});
});

describe('camera person detections as occupancy evidence', () => {
	const OBJECT_TYPES = ['person', 'vehicle', 'animal', 'package', 'face', 'license_plate', 'unknown'];
	type Sample = { value: unknown; quality: string; ageMs?: number } | null;
	let samples: Map<string, Sample>;
	let online: Set<string>;
	let devicesBySpace: Map<string, unknown[]>;
	let service: SpaceOccupancyInputsService;
	const objectChannel = (
		objectType: unknown,
		id: string,
		name: string | null = typeof objectType === 'string' ? `${objectType} detection` : 'Object detection',
	) => ({
		category: ChannelCategory.OBJECT_DETECTION,
		name,
		properties: [
			{ id, category: PropertyCategory.DETECTED, value: { value: false } },
			{
				id: `${id}-type`,
				category: PropertyCategory.OBJECT_TYPE,
				value: objectType === undefined ? null : { value: objectType },
			},
		],
	});
	const camera = (id = 'camera') => ({
		id,
		name: 'Garden camera',
		enabled: true,
		hidden: false,
		channels: OBJECT_TYPES.map((type) => objectChannel(type, `${id}-${type}`)),
	});
	const occupancySensor = {
		id: 'sensor',
		name: 'Presence sensor',
		enabled: true,
		hidden: false,
		channels: [
			{
				category: ChannelCategory.OCCUPANCY,
				name: 'Occupancy',
				properties: [{ id: 'sensor-detected', category: PropertyCategory.DETECTED, value: { value: false } }],
			},
		],
	};
	const row = (spaceId: string, sensorPropertyIds: string[]) =>
		Object.assign(new SpaceOccupancyEntity(), { spaceId, sensorPropertyIds, maximumAgeSeconds: 3600 });
	const good = (value: unknown): Sample => ({ value, quality: 'good' });
	beforeEach(() => {
		samples = new Map();
		online = new Set(['camera', 'sensor']);
		devicesBySpace = new Map([['room', [camera()]]]);
		service = new SpaceOccupancyInputsService(
			{ findDevicesBySpace: (spaceId: string) => Promise.resolve(devicesBySpace.get(spaceId) ?? []) } as never,
			{ getGeneration: () => 1 } as never,
			{
				// Like the real read: a sample older than the allowed age is no sample
				readQualifiedSampleSnapshot: (property: { id: string }, maxAgeMs: number) => {
					const sample = samples.get(property.id) ?? null;
					return sample && (sample.ageMs ?? 0) > maxAgeMs ? null : sample;
				},
			} as never,
			{ isCurrentlyOnline: (deviceId: string) => online.has(deviceId) } as never,
		);
	});
	it('offers only the person channel of a camera with several object channels', async () => {
		expect(await service.list('room')).toEqual([
			{ propertyId: 'camera-person', deviceId: 'camera', label: 'Garden camera · person detection' },
		]);
	});
	it('a person detection is occupied; other object types never are', async () => {
		for (const type of OBJECT_TYPES.filter((item) => item !== 'person')) samples.set(`camera-${type}`, good(true));
		samples.set('camera-person', good(false));
		expect((await service.capture(row('room', ['camera-person']))).status).toBe(OccupancyStatus.VACANT);
		samples.set('camera-person', good(true));
		expect((await service.capture(row('room', ['camera-person']))).status).toBe(OccupancyStatus.OCCUPIED);
	});
	it('a selected non-person object channel is not evidence at all', async () => {
		samples.set('camera-vehicle', good(true));
		samples.set('camera-animal', good(true));
		expect((await service.capture(row('room', ['camera-vehicle', 'camera-animal']))).status).toBe(
			OccupancyStatus.UNKNOWN,
		);
	});
	it('a person detected by a camera in a zone makes the zone occupied', async () => {
		devicesBySpace = new Map([['zone', [camera()]]]);
		expect((await service.list('zone')).map((sensor) => sensor.propertyId)).toEqual(['camera-person']);
		samples.set('camera-person', good(true));
		expect((await service.capture(row('zone', ['camera-person']))).status).toBe(OccupancyStatus.OCCUPIED);
	});
	it('a room with an occupancy sensor and a camera combines both inputs', async () => {
		devicesBySpace = new Map([['room', [occupancySensor, camera()]]]);
		expect((await service.list('room')).map((sensor) => sensor.propertyId)).toEqual([
			'sensor-detected',
			'camera-person',
		]);
		const both = row('room', ['sensor-detected', 'camera-person']);
		samples.set('sensor-detected', good(true));
		samples.set('camera-person', good(false));
		expect((await service.capture(both)).status).toBe(OccupancyStatus.OCCUPIED);
		samples.set('sensor-detected', good(false));
		samples.set('camera-person', good(true));
		expect((await service.capture(both)).status).toBe(OccupancyStatus.OCCUPIED);
		samples.set('camera-person', good(false));
		expect((await service.capture(both)).status).toBe(OccupancyStatus.VACANT);
		samples.delete('camera-person');
		expect((await service.capture(both)).status).toBe(OccupancyStatus.UNKNOWN);
	});
	it('null, stale, degraded or offline person values are unknown, never vacant', async () => {
		const selected = row('room', ['camera-person']);
		expect((await service.capture(selected)).status).toBe(OccupancyStatus.UNKNOWN);
		samples.set('camera-person', null);
		expect((await service.capture(selected)).status).toBe(OccupancyStatus.UNKNOWN);
		samples.set('camera-person', good(null));
		expect((await service.capture(selected)).status).toBe(OccupancyStatus.UNKNOWN);
		samples.set('camera-person', { value: false, quality: 'degraded' });
		expect((await service.capture(selected)).status).toBe(OccupancyStatus.UNKNOWN);
		samples.set('camera-person', good(false));
		online.delete('camera');
		expect((await service.capture(selected)).status).toBe(OccupancyStatus.UNKNOWN);
	});
	it('an object channel without a person object type is not a candidate', async () => {
		devicesBySpace = new Map([
			[
				'room',
				[
					{
						...camera(),
						channels: [
							objectChannel(undefined, 'missing'),
							objectChannel(null, 'null'),
							objectChannel(1, 'number'),
							objectChannel('Person', 'cased'),
							{ ...objectChannel('person', 'no-type'), properties: [objectChannel('person', 'no-type').properties[0]] },
						],
					},
				],
			],
		]);
		expect(await service.list('room')).toEqual([]);
		samples.set('missing', good(true));
		expect((await service.capture(row('room', ['missing']))).status).toBe(OccupancyStatus.UNKNOWN);
	});
	it('occupancy clears as soon as the detection ends, without an extra hold', async () => {
		const selected = row('room', ['camera-person']);
		samples.set('camera-person', good(true));
		const observation = await service.capture(selected);
		expect(observation.status).toBe(OccupancyStatus.OCCUPIED);
		samples.set('camera-person', good(false));
		expect(observation.isCurrent()).toBe(false);
		expect((await service.capture(selected)).status).toBe(OccupancyStatus.VACANT);
	});
	it('keeps an online camera detection past the maximum age, but not an occupancy sensor reading', async () => {
		devicesBySpace = new Map([['room', [occupancySensor, camera()]]]);
		const past = 2 * 3600 * 1000;

		samples.set('camera-person', { ...good(true), ageMs: past } as Sample);
		expect((await service.capture(row('room', ['camera-person']))).status).toBe(OccupancyStatus.OCCUPIED);

		samples.set('camera-person', { ...good(false), ageMs: past } as Sample);
		expect((await service.capture(row('room', ['camera-person']))).status).toBe(OccupancyStatus.VACANT);

		samples.set('sensor-detected', { ...good(false), ageMs: past } as Sample);
		expect((await service.capture(row('room', ['sensor-detected']))).status).toBe(OccupancyStatus.UNKNOWN);

		online.delete('camera');
		expect((await service.capture(row('room', ['camera-person']))).status).toBe(OccupancyStatus.UNKNOWN);
	});

	it('labels an unnamed person channel by its object type', async () => {
		devicesBySpace = new Map([['room', [{ ...camera(), channels: [objectChannel('person', 'unnamed', null)] }]]]);
		expect(await service.list('room')).toEqual([
			{ propertyId: 'unnamed', deviceId: 'camera', label: 'Garden camera · object_detection (person)' },
		]);
	});
});
