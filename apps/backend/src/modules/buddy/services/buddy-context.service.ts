import { Injectable } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger';
import { ConfigService } from '../../config/services/config.service';
import { DataTypeType, DeviceCategory, DeviceHiddenFilter } from '../../devices/devices.constants';
import { DeviceEntity } from '../../devices/entities/devices.entity';
import { DevicesService } from '../../devices/services/devices.service';
import { PlatformRegistryService } from '../../devices/services/platform.registry.service';
import { PropertyValueService } from '../../devices/services/property-value.service';
import {
	DISPLAY_HOME_SAMPLE_MAX_AGE_MS,
	isDisplayControl,
	isDisplayReading,
} from '../../devices/utils/home-property.utils';
import { EnergyDataService } from '../../energy/services/energy-data.service';
import { SceneEntity } from '../../scenes/entities/scenes.entity';
import { ScenesService } from '../../scenes/services/scenes.service';
import { SpacesService } from '../../spaces/services/spaces.service';
import { SystemConfigModel } from '../../system/models/config.model';
import { SYSTEM_MODULE_NAME } from '../../system/system.constants';
import { WeatherService } from '../../weather/services/weather.service';
import { BUDDY_MODULE_NAME, CONTEXT_CACHE_GLOBAL_KEY } from '../buddy.constants';

import { ActionObserverService } from './action-observer.service';

export interface BuddyWeatherCurrent {
	temperature: number;
	feelsLike: number;
	conditions: string;
	humidity: number;
	pressure: number;
	wind: { speed: number; deg: number; gust?: number | null };
	clouds: number;
	rain?: number | null;
	snow?: number | null;
	sunrise: string;
	sunset: string;
}

export interface BuddyWeatherForecast {
	date: string;
	tempDay: number;
	tempMin: number;
	tempMax: number;
	conditions: string;
	humidity: number;
	wind: number;
	rain?: number | null;
	snow?: number | null;
}

export interface BuddyWeatherAlert {
	event: string;
	start: string;
	end: string;
	description: string;
}

export interface BuddyWeather {
	current: BuddyWeatherCurrent;
	forecast: BuddyWeatherForecast[];
	alerts: BuddyWeatherAlert[];
}

export interface BuddyContext {
	timestamp: string;
	timezone: string;
	spaces: { id: string; name: string; category: string | null; deviceCount: number }[];
	devices: {
		id: string;
		name: string;
		space: string | null;
		category: string;
		state: Record<string, unknown>;
		channels: {
			id: string;
			name: string;
			properties: { id: string; category: string; value: unknown; choices?: string[] }[];
		}[];
	}[];
	scenes: { id: string; name: string; space: string | null; enabled: boolean }[];
	weather: BuddyWeather | null;
	energy: {
		solarProduction: number;
		gridConsumption: number;
		gridExport: number;
		batteryLevel?: number;
	} | null;
	recentIntents: { type: string; space: string | null; timestamp: string }[];
}

const CONTEXT_CACHE_TTL_MS = 60_000;
const CONTEXT_CACHE_MAX_SIZE = 50;

@Injectable()
export class BuddyContextService {
	private readonly logger = createExtensionLogger(BUDDY_MODULE_NAME, 'BuddyContextService');

	private contextCache = new Map<string, { context: BuddyContext; expiresAt: number }>();

	constructor(
		private readonly configService: ConfigService,
		private readonly spacesService: SpacesService,
		private readonly devicesService: DevicesService,
		private readonly scenesService: ScenesService,
		private readonly weatherService: WeatherService,
		private readonly energyDataService: EnergyDataService,
		private readonly actionObserver: ActionObserverService,
		private readonly platforms?: PlatformRegistryService,
		private readonly values?: PropertyValueService,
	) {}

	async buildContext(spaceId?: string): Promise<BuddyContext> {
		const cacheKey = spaceId ?? CONTEXT_CACHE_GLOBAL_KEY;
		const now = Date.now();
		const cached = this.contextCache.get(cacheKey);

		if (cached && cached.expiresAt > now) {
			return cached.context;
		}

		const context = await this.buildContextInternal(spaceId);

		// Display grants can disappear at any moment and a reading can expire before this cache does.
		if (context.devices.some((device) => device.category === String(DeviceCategory.DISPLAY))) return context;

		this.contextCache.set(cacheKey, { context, expiresAt: now + CONTEXT_CACHE_TTL_MS });

		// Evict expired entries when cache grows beyond limit
		if (this.contextCache.size > CONTEXT_CACHE_MAX_SIZE) {
			for (const [key, entry] of this.contextCache) {
				if (entry.expiresAt <= now) {
					this.contextCache.delete(key);
				}
			}

			// If still over limit, evict oldest entries using Map insertion order (FIFO)
			if (this.contextCache.size > CONTEXT_CACHE_MAX_SIZE) {
				const excess = this.contextCache.size - CONTEXT_CACHE_MAX_SIZE;
				let removed = 0;

				for (const key of this.contextCache.keys()) {
					if (removed >= excess) {
						break;
					}

					this.contextCache.delete(key);
					removed++;
				}
			}
		}

		return context;
	}

	invalidateCache(): void {
		this.contextCache.clear();
	}

	private async buildContextInternal(spaceId?: string): Promise<BuddyContext> {
		const [spaces, devices, scenes, weather, energy] = await Promise.all([
			this.getSpaces(spaceId),
			this.getDevices(spaceId),
			this.getScenes(spaceId),
			this.getWeather(),
			this.getEnergy(),
		]);

		const recentActions = spaceId
			? this.actionObserver.getRecentActionsBySpace(spaceId, 20)
			: this.actionObserver.getRecentActions(20);

		const recentIntents = recentActions.map((a) => ({
			type: a.type,
			space: a.spaceId,
			timestamp: a.timestamp.toISOString(),
		}));

		const timezone = this.getTimezone();
		const now = new Date();
		const timestamp = now.toLocaleString('en-US', {
			timeZone: timezone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			hour12: false,
		});

		return {
			timestamp: `${timestamp} (${timezone})`,
			timezone,
			spaces,
			devices,
			scenes,
			weather,
			energy,
			recentIntents,
		};
	}

	private getTimezone(): string {
		try {
			const config = this.configService.getModuleConfig<SystemConfigModel>(SYSTEM_MODULE_NAME);

			return config.timezone ?? 'UTC';
		} catch {
			return 'UTC';
		}
	}

	private async getSpaces(
		spaceId?: string,
	): Promise<{ id: string; name: string; category: string | null; deviceCount: number }[]> {
		try {
			if (spaceId) {
				const space = await this.spacesService.findOne(spaceId);

				if (!space) {
					return [];
				}

				const spaceDevices = await this.spacesService.findDevicesBySpace(spaceId);

				return [
					{
						id: space.id,
						name: space.name,
						// `category` lives on home-control's RoomSpaceEntity / ZoneSpaceEntity,
						// not the abstract SpaceEntity. Read it via an indexed-property cast
						// so non-home-control spaces (master / entry / signage) collapse to null
						// and the snapshot keeps its existing "string | null" shape.
						category: (space as { category?: string | null }).category ?? null,
						deviceCount: spaceDevices.length,
					},
				];
			}

			const allSpaces = await this.spacesService.findAll();

			// Use findDevicesBySpace for each space so rooms (roomId) and zones
			// (junction table) are counted consistently with the single-space path.
			const results = await Promise.all(
				allSpaces.map(async (space) => {
					let deviceCount = 0;

					try {
						const devices = await this.spacesService.findDevicesBySpace(space.id);
						deviceCount = devices.length;
					} catch {
						// Space may have been deleted between findAll and findDevicesBySpace
					}

					return {
						id: space.id,
						name: space.name,
						// See note above — home-control-only field; normalize to null.
						category: (space as { category?: string | null }).category ?? null,
						deviceCount,
					};
				}),
			);

			return results;
		} catch (error) {
			this.logger.warn(`Failed to get spaces: ${error}`);

			return [];
		}
	}

	private async getDevices(spaceId?: string): Promise<BuddyContext['devices']> {
		try {
			let devices: DeviceEntity[];

			if (spaceId) {
				devices = await this.spacesService.findDevicesBySpace(spaceId);
			} else {
				devices = await this.devicesService.findAll(undefined, DeviceHiddenFilter.FALSE);
			}

			const details = devices.map(async (device) => {
				if (device.category === DeviceCategory.DISPLAY) return this.displayContext(device, spaceId);
				const state: Record<string, unknown> = {};
				const channels: BuddyContext['devices'][number]['channels'] = [];

				if (device.channels) {
					for (const channel of device.channels) {
						if (channel.properties) {
							const channelKey = channel.identifier ?? channel.name ?? channel.id;
							const properties: BuddyContext['devices'][number]['channels'][number]['properties'] = [];

							for (const property of channel.properties) {
								const key = `${channelKey}.${property.category}`;
								const val = property.value?.value ?? null;

								state[key] = val;
								properties.push({
									id: property.id,
									category: property.category,
									value: val,
								});
							}

							channels.push({
								id: channel.id,
								name: channelKey,
								properties,
							});
						}
					}
				}

				return {
					id: device.id,
					name: device.name,
					space: spaceId ?? device.roomId ?? null,
					category: device.category,
					state,
					channels,
				};
			});
			return await Promise.all(details);
		} catch (error) {
			this.logger.warn(`Failed to get devices: ${error}`);

			return [];
		}
	}

	/** Only current observations go into state. Only controllable slots get action tokens in the prompt. */
	private async displayContext(device: DeviceEntity, spaceId?: string): Promise<BuddyContext['devices'][number]> {
		const state: Record<string, unknown> = {};
		const channels: BuddyContext['devices'][number]['channels'] = [];
		if (device.enabled && !device.hidden && device.status?.online) {
			const allowed = new Set(
				await Promise.all(
					(device.channels ?? []).flatMap((channel) =>
						(channel.properties ?? []).map(async (property) =>
							(await isDisplayControl(this.platforms, device, channel, property)) ? property.id : null,
						),
					),
				),
			);
			for (const channel of device.channels ?? []) {
				const name = channel.identifier ?? channel.name;
				const properties: BuddyContext['devices'][number]['channels'][number]['properties'] = [];
				for (const property of channel.properties ?? []) {
					const writable = allowed.has(property.id);
					const sample = isDisplayReading(channel, property)
						? this.values?.readQualifiedSample(property, DISPLAY_HOME_SAMPLE_MAX_AGE_MS)
						: null;
					if (sample) state[`${name}.${property.category}`] = sample.value;
					if (writable) {
						properties.push({
							id: property.id,
							category: property.category,
							value: sample?.value ?? null,
							...(property.dataType === DataTypeType.ENUM ? { choices: property.format?.map(String) } : {}),
						});
					}
				}
				if (properties.length) channels.push({ id: channel.id, name, properties });
			}
		}

		return {
			id: device.id,
			name: device.name,
			space: spaceId ?? device.roomId ?? null,
			category: device.category,
			state,
			channels,
		};
	}

	private async getScenes(
		spaceId?: string,
	): Promise<{ id: string; name: string; space: string | null; enabled: boolean }[]> {
		try {
			let scenes: SceneEntity[];

			if (spaceId) {
				scenes = await this.scenesService.findBySpace(spaceId);
			} else {
				scenes = await this.scenesService.findAll();
			}

			return scenes.map((scene) => ({
				id: scene.id,
				name: scene.name,
				space: scene.primarySpaceId ?? null,
				enabled: scene.enabled,
			}));
		} catch (error) {
			this.logger.warn(`Failed to get scenes: ${error}`);

			return [];
		}
	}

	private async getWeather(): Promise<BuddyWeather | null> {
		try {
			const weather = await this.weatherService.getPrimaryWeather();

			if (!weather?.current) {
				return null;
			}

			const current: BuddyWeatherCurrent = {
				temperature: weather.current.temperature ?? 0,
				feelsLike: weather.current.feelsLike ?? weather.current.temperature ?? 0,
				conditions: weather.current.weather?.description ?? 'unknown',
				humidity: weather.current.humidity ?? 0,
				pressure: weather.current.pressure ?? 0,
				wind: {
					speed: weather.current.wind?.speed ?? 0,
					deg: weather.current.wind?.deg ?? 0,
					gust: weather.current.wind?.gust ?? null,
				},
				clouds: weather.current.clouds ?? 0,
				rain: weather.current.rain ?? null,
				snow: weather.current.snow ?? null,
				sunrise: weather.current.sunrise ? weather.current.sunrise.toISOString() : new Date().toISOString(),
				sunset: weather.current.sunset ? weather.current.sunset.toISOString() : new Date().toISOString(),
			};

			const forecast: BuddyWeatherForecast[] = (weather.forecast ?? []).slice(0, 3).map((day) => ({
				date: day.dayTime ? day.dayTime.toISOString() : new Date().toISOString(),
				tempDay: day.temperature?.day ?? 0,
				tempMin: day.temperature?.min ?? 0,
				tempMax: day.temperature?.max ?? 0,
				conditions: day.weather?.description ?? 'unknown',
				humidity: day.humidity ?? 0,
				wind: day.wind?.speed ?? 0,
				rain: day.rain ?? null,
				snow: day.snow ?? null,
			}));

			let alerts: BuddyWeatherAlert[] = [];

			try {
				const locationId = this.weatherService.getPrimaryLocationId();

				if (locationId) {
					const supported = await this.weatherService.checkAlertsSupported(locationId);

					if (supported) {
						const rawAlerts = await this.weatherService.getAlerts(locationId);

						alerts = rawAlerts.map((a) => ({
							event: a.event,
							start: a.start.toISOString(),
							end: a.end.toISOString(),
							description: a.description.length > 200 ? a.description.substring(0, 197) + '...' : a.description,
						}));
					}
				}
			} catch (error) {
				this.logger.debug(`Weather alerts unavailable: ${error}`);
			}

			return { current, forecast, alerts };
		} catch (error) {
			this.logger.debug(`Weather data unavailable: ${error}`);

			return null;
		}
	}

	private async getEnergy(): Promise<{
		solarProduction: number;
		gridConsumption: number;
		gridExport: number;
	} | null> {
		try {
			const now = new Date();
			const lookback = new Date(now.getTime() - 15 * 60 * 1000); // last 15 minutes
			const deltas = await this.energyDataService.getDeltas(lookback, now);

			if (deltas.length === 0) {
				return null;
			}

			// Use the most recent delta interval and convert kWh to approximate kW rate
			const latest = deltas[deltas.length - 1];
			const intervalMs = new Date(latest.intervalEnd).getTime() - new Date(latest.intervalStart).getTime();
			const intervalHours = intervalMs / (3600 * 1000);
			const kwhToKw = intervalHours > 0 ? 1 / intervalHours : 12; // fallback: 5-min → ×12

			return {
				solarProduction: (latest.productionDeltaKwh ?? 0) * kwhToKw,
				gridConsumption: (latest.gridImportDeltaKwh ?? 0) * kwhToKw,
				gridExport: (latest.gridExportDeltaKwh ?? 0) * kwhToKw,
			};
		} catch (error) {
			this.logger.debug(`Energy data unavailable: ${error}`);

			return null;
		}
	}
}
