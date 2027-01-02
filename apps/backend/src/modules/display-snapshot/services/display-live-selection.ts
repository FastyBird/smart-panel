import { createHash } from 'node:crypto';

import { EventType as Automations } from '../../automations/automations.constants';
import type { DisplayContentScope } from '../../dashboard/services/display-content-scope';
import { ChannelCategory, EventType as Devices } from '../../devices/devices.constants';
import type { DisplayDeviceWatch } from '../../devices/services/display-devices.service';
import { IntentType } from '../../intents/intents.constants';
import { EventType as Scenes } from '../../scenes/scenes.constants';
import { EventType as System } from '../../system/system.constants';
import { EventType as Weather } from '../../weather/weather.constants';
import type { DisplayMessage } from '../../websocket/display-delivery';
import type { SnapshotModel } from '../models/snapshot-response.model';

type Fields = Record<string, unknown>;

function fields(value: unknown): Fields {
	return value && typeof value === 'object' ? (value as Fields) : {};
}

function pick(value: unknown, ...keys: string[]): Fields {
	const source = fields(value);
	return Object.fromEntries(keys.filter((key) => Object.hasOwn(source, key)).map((key) => [key, source[key]]));
}

export function securitySummary(payload: Fields, overview: boolean) {
	const alerts = payload.active_alerts ?? payload.activeAlerts;
	return {
		highest_severity: payload.highest_severity ?? payload.highestSeverity,
		active_alerts_count: payload.active_alerts_count ?? payload.activeAlertsCount,
		has_critical_alert: payload.has_critical_alert ?? payload.hasCriticalAlert,
		active_alerts: Array.isArray(alerts)
			? alerts.map((alert: unknown) => pick(alert, 'type', 'severity', 'acknowledged', 'timestamp'))
			: [],
		...(overview && {
			alarm_state: payload.alarm_state ?? payload.alarmState ?? null,
			armed_state: payload.armed_state ?? payload.armedState ?? null,
		}),
	};
}

// The originating display keeps its correlation and terminal outcomes even after losing its room.
// A scene/space action is not a grant to read the devices it controls or the members of a group.
export function intentSummary(payload: Fields) {
	const result = pick(
		payload,
		'intent_id',
		'request_id',
		'type',
		'status',
		'created_at',
		'completed_at',
		'ttl_ms',
		'expires_at',
	);
	const property = payload.type === IntentType.DEVICE_SET_PROPERTY;
	const keys = property ? ['device_id', 'channel_id', 'property_id'] : ['scene_id'];
	for (const key of ['targets', 'results']) {
		const rows = payload[key];
		if (Array.isArray(rows)) result[key] = rows.map((row: unknown) => pick(row, ...keys, 'status'));
	}
	if (Array.isArray(payload.composites)) {
		result.composites = payload.composites.map((item: unknown) => {
			const children = fields(item).children;
			return {
				...pick(item, 'id', 'status'),
				children: Array.isArray(children) ? children.map((child: unknown) => pick(child, 'status')) : [],
			};
		});
	}
	return result;
}

export function occurrence(payload: Fields) {
	return pick(
		payload,
		'id',
		'deviceId',
		'channelId',
		'propertyId',
		'channelCategory',
		'propertyCategory',
		'event',
		'timestamp',
	);
}

/** Configuration events can add a previously unknown ID. Compare the resolver's result, never infer
 * membership from the publisher's new room, a page's assignment list or any client-supplied filter. */
export function selectionKey(scope: DisplayContentScope) {
	const { automations, scenes, ...content } = scope.content;
	return createHash('sha256')
		.update(
			JSON.stringify({
				...scope,
				content: {
					...content,
					automations: automations.map(({ id, spaceId }) => [id, spaceId]),
					scenes: scenes.map(({ id, requiresActionResults }) => [id, requiresActionResults]),
				},
			}),
		)
		.digest('hex');
}

const structure =
	/^(DevicesModule\.(Device|Channel)(Control|Property)?|DashboardModule\.(Page|Tile|DataSource)|PagesCardsPlugin\.Card|SpacesModule\.(Space|\w+Target|MediaBinding)|SpacesSignageInfoPanelPlugin\.Announcement|ScenesModule\.Scene(Action)?|AutomationsModule\.Automation|WeatherModule\.Location)\.(Created|Updated|Deleted|Reset)$/;
const reset = /^(DevicesModule|DashboardModule|PagesCardsPlugin|ScenesModule|AutomationsModule)\.All\.Reset$/;
const domain =
	/^SpacesModule\.(Space\.(Lighting|Climate|Covers|Sensor)StateChanged|MediaActivity\.\w+|ActivityMode\.\w+|ActivitySchedule\.Changed|Occupancy\.Changed)$/;

export function structural(event: string) {
	return structure.test(event) || reset.test(event) || event.startsWith('ConfigModule.Configuration.');
}

export class LiveSelection {
	readonly key: string;
	readonly ids = new Set<string>();
	readonly devices = new Set<string>();
	readonly channels = new Map<string, string>();
	readonly doorbellChannels = new Set<string>();
	readonly inputs = new Map<string, string>();
	readonly properties = new Map<string, string>();
	readonly automations = new Map<string, string>();
	readonly scenes = new Set<string>();
	readonly locations = new Set<string>();
	readonly rooms: string[] | undefined;
	readonly overview: boolean;
	readonly bells: Set<string>;
	private readonly ringsEnabled: boolean;
	private readonly announcementBoard?: string;
	readonly domainId?: string;
	readonly entry: boolean;

	constructor(
		scope: DisplayContentScope,
		snapshot: SnapshotModel,
		watch: DisplayDeviceWatch,
		private readonly assignment: {
			spaceId: string | null;
			homeMode: string;
			homePageId: string | null;
			weatherLocationId: string | null;
		},
	) {
		this.key = selectionKey(scope);
		if (snapshot.board?.showAnnouncements) this.announcementBoard = snapshot.board.id;
		for (const item of snapshot.board?.announcements ?? []) this.ids.add(item.id);
		this.rooms = scope.summaries.master?.roomIds;
		this.overview = scope.summaries.security === 'overview-and-alerts';
		this.ringsEnabled = scope.doorbellDeviceIds !== null;
		this.bells = new Set(scope.doorbellDeviceIds);
		this.domainId = scope.domains?.spaceId;
		this.entry = scope.views.includes('entry') || !!this.rooms;
		const { pageIds, cardIds, tileIds, dataSourceIds } = scope.content;
		for (const id of [...pageIds, ...cardIds, ...tileIds, ...dataSourceIds, ...watch.dependencies]) this.ids.add(id);
		for (const { id } of snapshot.spaces) this.ids.add(id);
		for (const { id } of snapshot.scenes) this.scenes.add(id);
		for (const { id, spaceId } of snapshot.automations) this.automations.set(id, spaceId);
		for (const { locationId } of snapshot.weather) this.locations.add(locationId);
		for (const device of snapshot.devices) {
			this.devices.add(device.id);
			for (const control of device.controls) this.ids.add(control.id);
			for (const channel of device.channels) {
				this.channels.set(channel.id, device.id);
				if (channel.category === ChannelCategory.DOORBELL) this.doorbellChannels.add(channel.id);
				for (const control of channel.controls) this.ids.add(control.id);
				for (const property of channel.properties) {
					this.ids.add(property.id);
					if (watch.inputs.has(property.id)) this.inputs.set(property.id, channel.id);
					if (watch.readable.has(property.id)) this.properties.set(property.id, channel.id);
				}
			}
		}
	}

	assignmentChanged(payload: Fields) {
		return (
			payload.space_id !== this.assignment.spaceId ||
			payload.home_mode !== this.assignment.homeMode ||
			payload.home_page_id !== this.assignment.homePageId ||
			payload.weather_location_id !== this.assignment.weatherLocationId ||
			payload.doorbell_overlay !== this.ringsEnabled
		);
	}

	/** Immediately evict a changed row or owner, even if a rapid reversal would give the same final key. */
	touches({ event, payload }: DisplayMessage) {
		if (event.endsWith('.Reset') || event.startsWith('ConfigModule.')) return true;
		// A new (or newly active) row is absent from both the old snapshot and the scope key.
		if (event.startsWith('SpacesSignageInfoPanelPlugin.Announcement.'))
			return (
				!!this.announcementBoard &&
				((payload?.space_id ?? payload?.spaceId) === this.announcementBoard ||
					(typeof payload?.id === 'string' && this.ids.has(payload.id)))
			);
		// A Master or setup snapshot can list a room without consuming its automations.
		// For an unknown row let the resolver decide whether it entered the selection.
		if (event.startsWith('AutomationsModule.Automation.'))
			return typeof payload?.id === 'string' && this.automations.has(payload.id);
		for (const id of [
			payload?.id,
			payload?.device,
			payload?.channel,
			payload?.scene,
			payload?.space_id,
			payload?.spaceId,
		]) {
			if (typeof id !== 'string') continue;
			if (
				this.ids.has(id) ||
				this.devices.has(id) ||
				this.channels.has(id) ||
				this.scenes.has(id) ||
				this.automations.has(id) ||
				this.locations.has(id)
			)
				return true;
		}
		return false;
	}

	/** Live data is projected onto the admitted snapshot keys. Never serialize an integration entity. */
	project({ event, payload }: DisplayMessage): Fields | undefined {
		if (!payload) return;
		const id = payload.id;
		switch (event as Devices | Automations | Scenes | System | Weather) {
			case Devices.CHANNEL_PROPERTY_VALUE_SET:
			case Devices.CHANNEL_PROPERTY_VALUE_STATE_CHANGED: {
				if (typeof id !== 'string' || !this.properties.has(id) || this.properties.get(id) !== payload.channel) return;
				const state = fields(payload.value);
				const value = pick(state, 'value', 'trend', 'last_updated');
				if (state.lastUpdated !== undefined) value.last_updated = state.lastUpdated;
				if (state.producer)
					value.producer = pick(
						state.producer,
						'quality',
						'reasons',
						'sampled_at',
						'evaluated_at',
						'expires_at',
						'revision',
					);
				return { id, channel: payload.channel, value: payload.value === null ? null : value };
			}
			case Devices.DEVICE_CONNECTION_CHANGED: {
				const device = fields(payload.device);
				if (typeof device.id !== 'string' || !this.devices.has(device.id) || device.hidden || device.enabled === false)
					return;
				return {
					device: { id: device.id, status: pick(device.status, 'online', 'status', 'last_changed') },
					state: payload.state,
				};
			}
			case Devices.CHANNEL_INPUT_OCCURRENCE:
				if (
					typeof payload.channelId === 'string' &&
					typeof payload.deviceId === 'string' &&
					this.channels.get(payload.channelId) === payload.deviceId &&
					!this.doorbellChannels.has(payload.channelId) &&
					typeof payload.propertyId === 'string' &&
					this.inputs.get(payload.propertyId) === payload.channelId &&
					payload.channelCategory !== ChannelCategory.DOORBELL
				)
					return occurrence(payload);
				break;
			case Automations.AUTOMATION_UPDATED:
				if (typeof id === 'string' && this.automations.has(id) && this.automations.get(id) === payload.space_id)
					return pick(
						payload,
						'id',
						'space_id',
						'name',
						'description',
						'icon',
						'mode',
						'enabled',
						'status',
						'revision',
						'last_triggered_at',
						'last_run_status',
						'created_at',
						'updated_at',
					);
				break;
			case Scenes.SCENE_TRIGGERED:
			case Scenes.SCENE_EXECUTION_STARTED:
			case Scenes.SCENE_EXECUTION_COMPLETED:
			case Scenes.SCENE_EXECUTION_FAILED: {
				const scene = payload.sceneId ?? id;
				if (typeof scene !== 'string' || !this.scenes.has(scene)) return;
				return {
					sceneId: scene,
					...pick(
						payload.result ?? payload,
						'status',
						'totalActions',
						'successfulActions',
						'failedActions',
						'triggeredAt',
						'completedAt',
					),
				};
			}
			case Weather.WEATHER_INFO: {
				const location = payload.location_id ?? payload.locationId;
				if (typeof location === 'string' && this.locations.has(location))
					return { location_id: location, ...pick(payload, 'location', 'current', 'forecast', 'hourly_forecast') };
				break;
			}
			case System.HOUSE_MODE_CHANGED:
				if (this.entry) return pick(payload, 'previousMode', 'newMode');
				break;
			default:
				if (domain.test(event) && this.domainId && this.domainId === (payload.space_id ?? payload.spaceId))
					return { space_id: this.domainId };
		}
	}
}
