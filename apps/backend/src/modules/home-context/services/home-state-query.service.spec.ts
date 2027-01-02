import { Test, TestingModule } from '@nestjs/testing';

import { ChannelPropertyEntity, DeviceEntity } from '../../devices/entities/devices.entity';
import {
	ChannelsPropertiesService,
	VisibleReadableStateCandidatesInput,
} from '../../devices/services/channels.properties.service';
import { ChannelsService } from '../../devices/services/channels.service';
import { DeviceConnectionStateService } from '../../devices/services/device-connection-state.service';
import { DevicesService } from '../../devices/services/devices.service';
import { PropertyTimeseriesService } from '../../devices/services/property-timeseries.service';
import { PropertyValueService } from '../../devices/services/property-value.service';
import { DISPLAY_HOME_SAMPLE_MAX_AGE_MS } from '../../devices/utils/home-property.utils';
import { EnergyDataService } from '../../energy/services/energy-data.service';
import { SecurityService } from '../../security/services/security.service';
import { SpaceEntity } from '../../spaces/entities/space.entity';
import { SpacesService } from '../../spaces/services/spaces.service';
import { SpaceType, SpaceZoneCategory } from '../../spaces/spaces.constants';
import { WeatherService } from '../../weather/services/weather.service';
import { HOME_CONTEXT_PROFILE_MCP_COMPATIBILITY } from '../home-context.constants';
import { HomeContextSpaceNotFoundError } from '../home-context.errors';
import {
	HomeStateDeviceNotFoundError,
	HomeStateInvalidRangeError,
	HomeStatePropertyNotFoundError,
	HomeStateTimeseriesPointLimitError,
} from '../home-state.errors';
import { homeDeviceStateResultSchema } from '../schemas/home-state-output.schemas';

import { HomeStateQueryService } from './home-state-query.service';

const profile = HOME_CONTEXT_PROFILE_MCP_COMPATIBILITY;

describe('HomeStateQueryService', () => {
	let module: TestingModule | undefined;
	let service: HomeStateQueryService;
	let spaces: { findOne: jest.Mock };
	let devices: { findVisibleSummaryById: jest.Mock };
	let connectionStates: { readLatestManyStrict: jest.Mock; isCurrentlyOnline: jest.Mock };
	let channels: { findSummaryPage: jest.Mock };
	let properties: {
		findOne: jest.Mock;
		findBoundedForChannels: jest.Mock;
		findVisibleReadableStateCandidates: jest.Mock;
	};
	let values: { readQualifiedSample: jest.Mock; captureSampleSourceGuard: jest.Mock };
	let timeseries: { queryTimeseries: jest.Mock };
	let weather: { getPrimaryWeather: jest.Mock; getWeather: jest.Mock };
	let energy: { getSummary: jest.Mock; getSpaceSummary: jest.Mock; getDeviceZoneSummary: jest.Mock };
	let security: { getBoundedStatus: jest.Mock };

	beforeEach(async () => {
		spaces = { findOne: jest.fn().mockResolvedValue(null) };
		devices = { findVisibleSummaryById: jest.fn().mockResolvedValue(null) };
		connectionStates = {
			isCurrentlyOnline: jest.fn().mockReturnValue(true),
			readLatestManyStrict: jest
				.fn()
				.mockImplementation((loadedDevices: DeviceEntity[]) =>
					Promise.resolve(
						new Map(
							loadedDevices.map((device) => [
								device.id,
								device.status ?? { online: false, status: 'unknown', lastChanged: null },
							]),
						),
					),
				),
		};
		channels = { findSummaryPage: jest.fn().mockResolvedValue({ channels: [], total: 0 }) };
		properties = {
			findOne: jest.fn().mockResolvedValue(null),
			findBoundedForChannels: jest.fn().mockResolvedValue({ properties: [], totals: {} }),
			findVisibleReadableStateCandidates: jest.fn().mockResolvedValue({ properties: [], total: 0 }),
		};
		values = {
			readQualifiedSample: jest.fn().mockReturnValue(null),
			captureSampleSourceGuard: jest.fn(() => () => true),
		};
		timeseries = { queryTimeseries: jest.fn() };
		weather = { getPrimaryWeather: jest.fn(), getWeather: jest.fn() };
		energy = { getSummary: jest.fn(), getSpaceSummary: jest.fn(), getDeviceZoneSummary: jest.fn() };
		security = { getBoundedStatus: jest.fn() };

		module = await Test.createTestingModule({
			providers: [
				HomeStateQueryService,
				{ provide: SpacesService, useValue: spaces },
				{ provide: DevicesService, useValue: devices },
				{ provide: DeviceConnectionStateService, useValue: connectionStates },
				{ provide: ChannelsService, useValue: channels },
				{ provide: ChannelsPropertiesService, useValue: properties },
				{ provide: PropertyTimeseriesService, useValue: timeseries },
				{ provide: PropertyValueService, useValue: values },
				{ provide: WeatherService, useValue: weather },
				{ provide: EnergyDataService, useValue: energy },
				{ provide: SecurityService, useValue: security },
			],
		}).compile();

		service = module.get(HomeStateQueryService);
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.useRealTimers();
	});

	it('returns the exact bounded state for a disabled visible device', async () => {
		const device = {
			id: 'device-id',
			name: 'Lamp',
			category: 'lighting',
			enabled: false,
			hidden: false,
			roomId: 'room-id',
			zoneIds: ['zone-id'],
			status: { online: true, status: 'connected', lastChanged: new Date('2026-08-15T12:00:00.000Z') },
		} as unknown as DeviceEntity;
		devices.findVisibleSummaryById.mockResolvedValue(device);
		channels.findSummaryPage.mockResolvedValue({
			channels: [{ id: 'channel-id', name: 'Light', category: 'light' }],
			total: 21,
		});
		properties.findBoundedForChannels.mockResolvedValue({
			properties: [
				{
					id: 'property-id',
					name: null,
					category: 'brightness',
					dataType: 'uchar',
					unit: '%',
					value: { value: 50, lastUpdated: '2026-08-15T12:00:00.000Z', trend: 'stable' },
					channel: { id: 'channel-id' },
				},
			],
			totals: { 'channel-id': 41 },
		});

		const result = await service.getDeviceState({ deviceId: 'device-id', profile });

		expect(channels.findSummaryPage).toHaveBeenCalledWith('device-id', 20);
		expect(properties.findBoundedForChannels).toHaveBeenCalledWith(['channel-id'], 40, true);
		expect(result).toEqual({
			id: 'device-id',
			name: 'Lamp',
			category: 'lighting',
			enabled: false,
			room_id: 'room-id',
			zone_ids: ['zone-id'],
			status: { online: true, state: 'connected', last_changed: '2026-08-15T12:00:00.000Z' },
			channels: [
				{
					id: 'channel-id',
					name: 'Light',
					category: 'light',
					properties: [
						{
							id: 'property-id',
							name: null,
							category: 'brightness',
							data_type: 'uchar',
							unit: '%',
							value: 50,
							last_updated: '2026-08-15T12:00:00.000Z',
							trend: 'stable',
						},
					],
					properties_truncated: true,
				},
			],
			channels_truncated: true,
		});
	});

	it('uses typed device-not-found errors and propagates strict status failures', async () => {
		await expect(service.getDeviceState({ deviceId: 'missing', profile })).rejects.toEqual(
			expect.objectContaining({ constructor: HomeStateDeviceNotFoundError, deviceId: 'missing' }),
		);
		devices.findVisibleSummaryById.mockResolvedValue({ id: 'device-id', hidden: false } as DeviceEntity);
		const storageError = new Error('status storage unavailable');
		connectionStates.readLatestManyStrict.mockRejectedValue(storageError);

		await expect(service.getDeviceState({ deviceId: 'device-id', profile })).rejects.toBe(storageError);
		expect(channels.findSummaryPage).not.toHaveBeenCalled();
	});

	describe('display readings', () => {
		const history = {
			propertyId: 'reading',
			from: '2026-08-01T00:00:00.000Z',
			to: '2026-08-02T00:00:00.000Z',
			bucket: '1h',
			profile,
		} as const;
		const sample = { value: 0, sampledAt: new Date('2026-08-15T12:00:00.000Z') };
		let device: DeviceEntity;
		const reading = (id: string, channelId = 'sensor') => ({
			id,
			name: null,
			category: 'illuminance',
			dataType: 'float',
			permissions: ['ro'],
			value: { value: 99 },
			channel: { id: channelId, name: channelId, category: 'illuminance', device },
		});
		const serveCandidates = (candidates: ReturnType<typeof reading>[]) => {
			properties.findVisibleReadableStateCandidates.mockImplementation(
				({ limit, offset = 0 }: VisibleReadableStateCandidatesInput) =>
					Promise.resolve({ properties: candidates.slice(offset, offset + limit), total: candidates.length }),
			);
		};

		beforeEach(() => {
			device = {
				id: 'display',
				name: 'Hall',
				category: 'display',
				enabled: true,
				hidden: false,
				roomId: null,
				status: { online: true, status: 'connected', lastChanged: null },
			} as DeviceEntity;
			devices.findVisibleSummaryById.mockResolvedValue(device);
			properties.findOne.mockResolvedValue(reading(history.propertyId));
			values.readQualifiedSample.mockReturnValue(sample);
			timeseries.queryTimeseries.mockResolvedValue({ bucket: '1h', points: [{ time: history.from, value: 12 }] });
		});

		it('requires the current connection and a qualified sample before querying retained history', async () => {
			await expect(service.getPropertyTimeseries(history)).resolves.toMatchObject({
				points: [{ time: history.from, value: 12 }],
			});
			expect(connectionStates.isCurrentlyOnline).toHaveBeenCalledWith(device.id);
			expect(values.readQualifiedSample).toHaveBeenCalledWith(
				expect.objectContaining({ id: 'reading' }),
				DISPLAY_HOME_SAMPLE_MAX_AGE_MS,
			);

			// A persisted value and an online device entity both survive revocation and disconnect.
			values.readQualifiedSample.mockReturnValue(null);
			await expect(service.getPropertyTimeseries(history)).rejects.toBeInstanceOf(HomeStatePropertyNotFoundError);
			values.readQualifiedSample.mockReturnValue(sample);
			connectionStates.isCurrentlyOnline.mockReturnValue(false);
			await expect(service.getPropertyTimeseries(history)).rejects.toBeInstanceOf(HomeStatePropertyNotFoundError);
			expect(timeseries.queryTimeseries).toHaveBeenCalledTimes(1);
		});

		it('discards history if the display grant changes during storage I/O', async () => {
			let current = true;
			values.captureSampleSourceGuard.mockReturnValue(() => current);
			timeseries.queryTimeseries.mockImplementation(() => {
				current = false;
				return Promise.resolve({ bucket: '1h', points: [{ time: history.from, value: 12 }] });
			});

			await expect(service.getPropertyTimeseries(history)).rejects.toBeInstanceOf(HomeStatePropertyNotFoundError);
			expect(timeseries.queryTimeseries).toHaveBeenCalledTimes(1);
		});

		it.each([
			['microphone', 'active', 'ro'],
			['diagnostic_temperature', 'temperature', 'ro'],
			['button', 'event', 'ro'],
			['screen', 'command', 'wo'],
		])('keeps %s.%s private even with live evidence', async (channel, category, permission) => {
			const property = reading(history.propertyId);
			property.channel.category = channel;
			property.category = category;
			property.permissions = [permission];
			properties.findOne.mockResolvedValue(property);
			properties.findVisibleReadableStateCandidates.mockResolvedValue({ properties: [property], total: 1 });

			await expect(service.getPropertyTimeseries(history)).rejects.toBeInstanceOf(HomeStatePropertyNotFoundError);
			await expect(service.getDeviceState({ deviceId: device.id, profile })).resolves.toMatchObject({
				channels: [],
				channels_truncated: false,
			});
			expect(values.readQualifiedSample).not.toHaveBeenCalled();
			expect(timeseries.queryTimeseries).not.toHaveBeenCalled();
		});

		it('fills both limits after unavailable channels and properties and rechecks grants between pages', async () => {
			const stale = Array.from({ length: 40 }, (_, i) => reading(`a-${i}`, `channel-${i}`));
			const missing = Array.from({ length: 40 }, (_, i) => reading(`b-${i}`));
			serveCandidates([...stale, ...missing, reading('reading')]);
			// The first candidate loses its grant while fetching the next batch.
			values.readQualifiedSample
				.mockReturnValueOnce(sample)
				.mockImplementation(({ id }) => (id === 'reading' ? sample : null));

			const result = await service.getDeviceState({ deviceId: device.id, profile });

			expect(result).toMatchObject({
				channels: [
					{
						id: 'sensor',
						properties: [{ id: 'reading', value: 0, last_updated: sample.sampledAt.toISOString() }],
						properties_truncated: false,
					},
				],
				channels_truncated: false,
			});
			expect(properties.findVisibleReadableStateCandidates.mock.calls).toEqual(
				[0, 40, 80].map((offset) => [{ scope: { deviceId: device.id }, offset, limit: 40 }]),
			);
			expect(channels.findSummaryPage).not.toHaveBeenCalled();
			expect(properties.findBoundedForChannels).not.toHaveBeenCalled();
		});

		it('truncates only when another eligible channel or property exists', async () => {
			serveCandidates([
				...Array.from({ length: 41 }, (_, i) => reading(`reading-${i}`)),
				...Array.from({ length: 20 }, (_, i) => reading(`other-${i}`, `other-${i}`)),
			]);

			const result = await service.getDeviceState({ deviceId: device.id, profile });

			expect(result.channels_truncated).toBe(true);
			expect(result.channels).toHaveLength(20);
			expect(result.channels[0].properties_truncated).toBe(true);
			expect(result.channels[0].properties).toHaveLength(40);
			expect(result.channels[1].properties_truncated).toBe(false);
		});
	});

	it('validates timeseries ranges and point limits before property lookup', async () => {
		await expect(
			service.getPropertyTimeseries({
				propertyId: 'property-id',
				from: 'invalid',
				to: '2026-08-15T00:00:00.000Z',
				bucket: '1h',
				profile,
			}),
		).rejects.toEqual(
			expect.objectContaining({
				constructor: HomeStateInvalidRangeError,
				domain: 'timeseries',
				reason: 'invalid_or_non_ascending',
			}),
		);
		await expect(
			service.getPropertyTimeseries({
				propertyId: 'property-id',
				from: '2026-08-01T00:00:00.000Z',
				to: '2026-08-02T00:00:00.000Z',
				bucket: '1m',
				profile,
			}),
		).rejects.toEqual(expect.objectContaining({ constructor: HomeStateTimeseriesPointLimitError, maxPoints: 500 }));
		expect(properties.findOne).not.toHaveBeenCalled();
	});

	it('accepts exactly 500 projected timeseries points and rejects 501 before another lookup', async () => {
		const property = {
			id: 'property-id',
			channel: { device: { hidden: false } },
		} as unknown as ChannelPropertyEntity;
		properties.findOne.mockResolvedValue(property);
		timeseries.queryTimeseries.mockResolvedValue({ bucket: '1m', points: [] });

		await expect(
			service.getPropertyTimeseries({
				propertyId: 'property-id',
				from: '2026-08-01T00:00:00.000Z',
				to: '2026-08-01T08:20:00.000Z',
				bucket: '1m',
				profile,
			}),
		).resolves.toEqual(expect.objectContaining({ property_id: 'property-id', truncated: false }));

		await expect(
			service.getPropertyTimeseries({
				propertyId: 'property-id',
				from: '2026-08-01T00:00:00.000Z',
				to: '2026-08-01T08:21:00.000Z',
				bucket: '1m',
				profile,
			}),
		).rejects.toEqual(expect.objectContaining({ constructor: HomeStateTimeseriesPointLimitError, maxPoints: 500 }));
		expect(properties.findOne).toHaveBeenCalledTimes(1);
		expect(timeseries.queryTimeseries).toHaveBeenCalledTimes(1);
	});

	it('rejects hidden property owners and preserves strict storage failures', async () => {
		properties.findOne.mockResolvedValue({
			id: 'property-id',
			channel: { device: { hidden: true } },
		} as unknown as ChannelPropertyEntity);

		await expect(
			service.getPropertyTimeseries({
				propertyId: 'property-id',
				from: '2026-08-01T00:00:00.000Z',
				to: '2026-08-02T00:00:00.000Z',
				bucket: '1h',
				profile,
			}),
		).rejects.toEqual(
			expect.objectContaining({ constructor: HomeStatePropertyNotFoundError, propertyId: 'property-id' }),
		);
		expect(timeseries.queryTimeseries).not.toHaveBeenCalled();

		properties.findOne.mockResolvedValue({
			id: 'property-id',
			channel: { device: { hidden: false } },
		} as unknown as ChannelPropertyEntity);
		const storageError = new Error('storage unavailable');
		timeseries.queryTimeseries.mockRejectedValue(storageError);

		await expect(
			service.getPropertyTimeseries({
				propertyId: 'property-id',
				from: '2026-08-01T00:00:00.000Z',
				to: '2026-08-02T00:00:00.000Z',
				bucket: '1h',
				profile,
			}),
		).rejects.toBe(storageError);
	});

	it('retains the first 500 ordered timeseries points and validates the original result', async () => {
		const property = {
			id: 'property-id',
			channel: { device: { hidden: false } },
		} as unknown as ChannelPropertyEntity;
		const sourcePoints = Array.from({ length: 501 }, (_, index) => ({
			time: new Date(index * 60_000).toISOString(),
			value: index,
		}));
		properties.findOne.mockResolvedValue(property);
		// The result has the value of a bucket only
		timeseries.queryTimeseries.mockResolvedValue({
			bucket: '1h',
			points: sourcePoints.map((point) => ({ ...point, min: 0, max: 600, last: 1 })),
		});

		const result = await service.getPropertyTimeseries({
			propertyId: 'property-id',
			from: '2026-08-01T00:00:00.000Z',
			to: '2026-08-14T00:00:00.000Z',
			bucket: '1h',
			profile,
		});

		expect(result.points).toEqual(sourcePoints.slice(0, 500));
		expect(result.truncated).toBe(true);
		expect(timeseries.queryTimeseries).toHaveBeenCalledWith(
			property,
			new Date('2026-08-01T00:00:00.000Z'),
			new Date('2026-08-14T00:00:00.000Z'),
			'1h',
		);
	});

	it('maps an exact 31-day home energy range and rejects a longer range', async () => {
		const summary = {
			totalConsumptionKwh: 12.5,
			totalProductionKwh: 3.25,
			totalGridImportKwh: 10,
			totalGridExportKwh: 0.75,
			hasGridMetrics: true,
			lastUpdatedAt: '2026-01-31T23:55:00.000Z',
		};
		energy.getSummary.mockResolvedValue(summary);
		const from = '2026-01-01T00:00:00.000Z';
		const to = '2026-02-01T00:00:00.000Z';

		await expect(service.getEnergySummary({ from, to, profile })).resolves.toEqual({
			scope: { type: 'home' },
			from,
			to,
			...summary,
		});
		expect(energy.getSummary).toHaveBeenCalledWith(new Date(from), new Date(to));
		await expect(service.getEnergySummary({ from, to: '2026-02-01T00:00:00.001Z', profile })).rejects.toEqual(
			expect.objectContaining({
				constructor: HomeStateInvalidRangeError,
				domain: 'energy',
				reason: 'max_days_exceeded',
				maxDays: 31,
			}),
		);
		expect(energy.getSummary).toHaveBeenCalledTimes(1);
	});

	it('resolves an energy space before validation and preserves zone and master routing', async () => {
		await expect(
			service.getEnergySummary({ from: 'invalid', to: 'invalid', spaceId: 'missing', profile }),
		).rejects.toEqual(expect.objectContaining({ constructor: HomeContextSpaceNotFoundError, spaceId: 'missing' }));

		spaces.findOne.mockResolvedValue({
			id: 'zone-id',
			type: SpaceType.ZONE,
			category: SpaceZoneCategory.OUTDOOR_GARDEN,
		} as unknown as SpaceEntity);
		energy.getDeviceZoneSummary.mockResolvedValue({
			totalConsumptionKwh: 2,
			totalProductionKwh: 0,
			totalGridImportKwh: 2,
			totalGridExportKwh: 0,
			netKwh: 2,
			netGridKwh: 2,
			hasGridMetrics: true,
			lastUpdatedAt: null,
		});
		await service.getEnergySummary({
			from: '2026-08-01T00:00:00.000Z',
			to: '2026-08-02T00:00:00.000Z',
			spaceId: 'zone-id',
			profile,
		});
		expect(energy.getDeviceZoneSummary).toHaveBeenCalledWith(expect.any(Date), expect.any(Date), 'zone-id');

		spaces.findOne.mockResolvedValue({ id: 'master-id', type: SpaceType.MASTER } as SpaceEntity);
		energy.getSummary.mockResolvedValue({
			totalConsumptionKwh: 8,
			totalProductionKwh: 0,
			totalGridImportKwh: 8,
			totalGridExportKwh: 0,
			hasGridMetrics: true,
			lastUpdatedAt: null,
		});
		await expect(
			service.getEnergySummary({
				from: '2026-08-01T00:00:00.000Z',
				to: '2026-08-02T00:00:00.000Z',
				spaceId: 'master-id',
				profile,
			}),
		).resolves.toEqual(expect.objectContaining({ scope: { type: 'space', id: 'master-id' } }));
	});

	it('selects explicit or primary weather and retains the first five forecast entries', async () => {
		const current = { temperature: 21 };
		const forecast = Array.from({ length: 7 }, (_, index) => ({ day: index }));
		const weatherResult = { locationId: 'location-id', location: 'Prague', current, forecast };
		weather.getPrimaryWeather.mockResolvedValue(weatherResult);
		weather.getWeather.mockResolvedValue(weatherResult);

		const primary = await service.getWeather({ profile });
		const explicit = await service.getWeather({ locationId: 'location-id', profile });

		expect(primary.forecast).toEqual(forecast.slice(0, 5));
		expect(primary.current).toBe(current);
		expect(explicit).toEqual(primary);
		expect(weather.getPrimaryWeather).toHaveBeenCalledTimes(1);
		expect(weather.getWeather).toHaveBeenCalledWith('location-id');
	});

	it('returns the first 20 mapped security alerts and independent truncation flags', async () => {
		const activeAlerts = Array.from({ length: 23 }, (_, index) => ({
			id: `alert-${index}`,
			type: 'intrusion',
			severity: 'warning',
			timestamp: `2026-08-15T12:${String(index).padStart(2, '0')}:00.000Z`,
			acknowledged: false,
			sourceDeviceId: `device-${index}`,
			message: `Alert ${index}`,
		}));
		security.getBoundedStatus.mockResolvedValue({
			status: {
				armedState: 'armed_away',
				alarmState: 'idle',
				highestSeverity: 'warning',
				activeAlertsCount: 23,
				hasCriticalAlert: false,
				activeAlerts,
				lastEvent: { type: 'intrusion', timestamp: activeAlerts[0].timestamp, sourceDeviceId: 'device-0' },
			},
			devicesTruncated: false,
			channelsTruncated: true,
			propertiesTruncated: false,
		});

		const result = await service.getSecurityStatus({ profile });

		expect(security.getBoundedStatus).toHaveBeenCalledWith(100, 10, 20);
		expect(result.active_alerts.map((alert) => alert.id)).toEqual(
			Array.from({ length: 20 }, (_, index) => `alert-${index}`),
		);
		expect(result).toEqual(
			expect.objectContaining({
				active_alerts_count: 23,
				alerts_truncated: true,
				devices_truncated: false,
				channels_truncated: true,
				properties_truncated: false,
				state_truncated: true,
			}),
		);
	});

	it('rejects malformed output schemas without replacing valid result objects', () => {
		const result = {
			id: 'device-id',
			name: 'Lamp',
			category: 'lighting',
			enabled: true,
			room_id: null,
			zone_ids: [],
			status: { online: true, state: 'connected', last_changed: null },
			channels: [],
			channels_truncated: false,
		};

		expect(homeDeviceStateResultSchema.parse(result)).toEqual(result);
		expect(() => homeDeviceStateResultSchema.parse({ ...result, enabled: 'yes' })).toThrow();
	});
});
