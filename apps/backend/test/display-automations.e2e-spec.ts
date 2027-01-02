import { INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { AutomationsGraphValidationException } from '../src/modules/automations/automations.exceptions';
import { AutomationEngineService } from '../src/modules/automations/services/automation-engine.service';
import { AutomationsService } from '../src/modules/automations/services/automations.service';
import { AutomationStateTrackerService } from '../src/modules/automations/services/state-tracker.service';
import { BuddyContextService } from '../src/modules/buddy/services/buddy-context.service';
import {
	ChannelCategory,
	DataTypeType,
	DeviceCategory,
	PermissionType,
	PropertyCategory,
} from '../src/modules/devices/devices.constants';
import { ChannelInputOccurrencesService } from '../src/modules/devices/services/channel-input-occurrences.service';
import { ChannelsPropertiesService } from '../src/modules/devices/services/channels.properties.service';
import { CompositePropertyCommandRegistryService } from '../src/modules/devices/services/composite-property-command.registry.service';
import { DevicesService } from '../src/modules/devices/services/devices.service';
import { DisplaysService } from '../src/modules/displays/services/displays.service';
import { HomeCurrentStateQueryService } from '../src/modules/home-context/services/home-current-state-query.service';
import { HomeSearchQueryService } from '../src/modules/home-context/services/home-search-query.service';
import { HomeStateQueryService } from '../src/modules/home-context/services/home-state-query.service';
import { HomeTargetQueryService } from '../src/modules/home-context/services/home-target-query.service';
import { IntentsService } from '../src/modules/intents/services/intents.service';
import { SceneExecutorService } from '../src/modules/scenes/services/scene-executor.service';
import { ScenesService } from '../src/modules/scenes/services/scenes.service';
import { HouseMode, EventType as SystemEvent } from '../src/modules/system/system.constants';
import { ToolAccessKind, ToolAudience } from '../src/modules/tools/platforms/tool-provider.platform';
import { ScopedShortIdTargetKind, ShortIdMappingService } from '../src/modules/tools/services/short-id-mapping.service';
import { ToolProviderRegistryService } from '../src/modules/tools/services/tool-provider-registry.service';
import { DisplayCapabilitiesService } from '../src/plugins/devices-display/services/display-capabilities.service';
import { SCENES_LOCAL_TYPE } from '../src/plugins/scenes-local/scenes-local.constants';
import { SimulatorDevicePlatform } from '../src/plugins/simulator/platforms/simulator-device.platform';
import { SIMULATOR_TYPE } from '../src/plugins/simulator/simulator.constants';

import {
	Inventory,
	audioProfile,
	connect,
	disconnect,
	hallProfile,
	inventory,
	pair,
	withDisplayHome,
} from './support/display-hardware.fixture';
import { diagnostics, hallAutomation, lux, near, press } from './support/display-traces';
import { SimulatedDisplay, until } from './support/simulated-display';

jest.setTimeout(90000);

const target = (panel: Inventory, channel: string, property: string) => ({
	device_id: panel.device,
	channel_id: panel.channels[channel],
	property_id: panel.properties[channel + '.' + property],
});

const screen = (panel: Inventory, property: string, value: string | number) => ({
	...target(panel, 'screen', property),
	value,
});

function rule(
	name: string,
	trigger: string,
	when: Record<string, unknown>,
	action: string,
	then: Record<string, unknown>,
) {
	return {
		name,
		enabled: true,
		graph: {
			version: 1,
			nodes: [
				{ id: 'when', type: trigger, position: { x: 0, y: 0 }, config: when },
				{ id: 'then', type: action, position: { x: 260, y: 0 }, config: then },
			],
			edges: [{ id: 'edge', source: 'when', source_port: 'out', target: 'then', target_port: 'in' }],
		},
	};
}

async function hallLight(app: INestApplication, hall: SimulatedDisplay, ids: Inventory, offline: Inventory) {
	const lamp = await app.get(DevicesService).create({
		type: SIMULATOR_TYPE,
		category: DeviceCategory.LIGHTING,
		name: 'Hall light',
		room_id: ids.room,
		channels: [
			{
				type: SIMULATOR_TYPE,
				category: ChannelCategory.LIGHT,
				name: 'Light',
				identifier: 'light',
				properties: [
					{
						type: SIMULATOR_TYPE,
						category: PropertyCategory.ON,
						identifier: 'on',
						data_type: DataTypeType.BOOL,
						permissions: [PermissionType.READ_WRITE],
						value: false,
					},
				],
			},
		],
	});
	const light = lamp.channels.find((item) => item.category === ChannelCategory.LIGHT);
	const on = light.properties.find((item) => item.category === PropertyCategory.ON);
	const writes = jest.spyOn(app.get(SimulatorDevicePlatform), 'processBatch');
	const lampTarget = { device_id: lamp.id, channel_id: light.id, property_id: on.id };
	const automation = await app.get(AutomationsService).create(hallAutomation(ids, lampTarget));
	const engine = app.get(AutomationEngineService);
	const check = async (runs: number, count: number, value: boolean) => {
		await until(() => engine.runtime(automation.id)?.activeRuns === 0, 'hall automation');
		await engine.settled();
		expect(engine.runtime(automation.id)).toMatchObject({ armed: true, triggers: { started: runs } });
		expect(writes).toHaveBeenCalledTimes(count);
		expect((await app.get(ChannelsPropertiesService).getOneOrThrow(on.id)).value.value).toBe(value);
	};
	await engine.settled();
	await app.get(AutomationStateTrackerService).settled();
	await hall.report(lux(0));
	await hall.report(near(true));
	jest.advanceTimersByTime(1000);
	await hall.report(near(true));
	await check(0, 0, false);
	await hall.report(near(false));
	await hall.report(near(true));
	await check(1, 1, true);
	await hall.report(press('left', 1));
	await check(2, 2, false);
	await hall.report(lux(50));
	await hall.report(near(false));
	await hall.report(near(true));
	await check(3, 2, false);
	jest.advanceTimersByTime(1000);
	await hall.report(lux(1));
	jest.advanceTimersByTime(18000);
	await hall.report(near(false));
	jest.advanceTimersByTime(12000);
	await hall.report(near(true));
	await check(4, 2, false);
	await hall.report(near(false));
	await disconnect(app, hall, ids.device);
	expect(await connect(app, hall)).toEqual(ids);
	await hall.report(lux(1));
	await hall.report(near(true));
	await check(4, 2, false);
	await hall.report(near(false));
	await hall.report(near(true));
	await check(5, 3, true);

	// Temporary loss invalidates the reading but keeps the subscription and all IDs.
	const others = hallProfile.channels.filter((channel) => channel.category !== 'proximity');
	await hall.declare([
		...others,
		{ category: 'proximity', properties: [{ category: 'detected', read: 'unavailable' }] },
	]);
	expect(await inventory(app, hall)).toEqual(ids);
	await check(5, 3, true);
	await hall.declare();
	await hall.ready();
	await hall.report(lux(1));
	await hall.report(near(true));
	await check(5, 3, true);
	await hall.declare([...others, { category: 'proximity', removed: true }]);
	await engine.settled();
	expect(engine.runtime(automation.id)).toMatchObject({ status: 'invalid', armed: false });
	await hall.declare();
	await hall.ready();
	expect((await inventory(app, hall)).properties['proximity.detected']).not.toBe(ids.properties['proximity.detected']);
	expect(engine.runtime(automation.id).armed).toBe(false);
	// A scene can also contain a composite target. Use an unavailable leaf from a test planner
	// to exercise the real dispatch and intent result paths without any additional device provider.
	const unregister = app.get(CompositePropertyCommandRegistryService).register({
		canHandle: (property) => property.id === on.id,
		plan: () =>
			Promise.resolve({
				revision: 1,
				children: [{ memberId: offline.device, update: null, reason: 'offline' }],
				isCurrent: () => Promise.resolve(true),
			}),
	});
	const complete = jest.spyOn(app.get(IntentsService), 'completeIntent');
	try {
		const lightAction = { ...lampTarget, value: true };
		const scene = await app.get(ScenesService).create({
			name: 'Wake and light',
			actions: [
				{ type: SCENES_LOCAL_TYPE, order: 0, ...screen(ids, 'command', 'wake') },
				{ type: SCENES_LOCAL_TYPE, order: 1, ...lightAction },
			],
		});
		const run = app.get(SceneExecutorService).triggerScene(scene.id, 'automation', { origin: 'automation' });
		expect(await hall.execute()).toMatchObject({ source: 'automation', value: 'wake' });
		const composite = { status: 'failed', children: [{ status: 'unavailable', memberId: offline.device }] };
		expect(await run).toMatchObject({
			status: 'partially_completed',
			actionResults: [{ success: true }, { success: false, composite }],
		});
		const [, targets, outcomes] = complete.mock.calls.at(-1);
		expect(targets).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					deviceId: ids.device,
					propertyId: ids.properties['screen.command'],
					status: 'success',
				}),
				expect.objectContaining({ deviceId: lamp.id, propertyId: on.id, status: 'failed' }),
			]),
		);
		expect(outcomes).toMatchObject([composite]);
		expect(writes).toHaveBeenCalledTimes(3);
		await hall.ready();
		expect(hall.pending).toBe(0);
	} finally {
		complete.mockRestore();
		unregister();
		writes.mockRestore();
	}
}

async function wakeAndSleep(app: INestApplication, hall: SimulatedDisplay, bedroom: SimulatedDisplay, ids: Inventory) {
	const bell = await app.get(DevicesService).create({
		type: SIMULATOR_TYPE,
		category: DeviceCategory.DOORBELL,
		name: 'Front door',
		channels: [
			{
				type: SIMULATOR_TYPE,
				category: ChannelCategory.DOORBELL,
				name: 'Doorbell',
				identifier: 'doorbell',
				properties: [
					{
						type: SIMULATOR_TYPE,
						category: PropertyCategory.EVENT,
						identifier: 'event',
						data_type: DataTypeType.ENUM,
						permissions: [PermissionType.READ_ONLY],
						format: ['single_press'],
					},
				],
			},
		],
	});
	const channel = bell.channels.find((item) => item.category === ChannelCategory.DOORBELL);
	const event = channel.properties.find((item) => item.category === PropertyCategory.EVENT);
	const automations = app.get(AutomationsService);
	const ring = await automations.create(
		rule(
			'Ring',
			'device.button.pressed',
			{
				device_id: bell.id,
				channel_id: channel.id,
				property_id: event.id,
				events: ['single_press'],
			},
			'device.property.set',
			{ writes: [screen(ids, 'command', 'wake')] },
		),
	);
	const leave = await automations.create(
		rule('Leave home', 'house-mode.changed', { to: HouseMode.AWAY }, 'device.property.set', {
			writes: [screen(ids, 'command', 'sleep')],
		}),
	);
	const engine = app.get(AutomationEngineService);
	await engine.settled();
	const occurrence = {
		deviceId: bell.id,
		channelId: channel.id,
		propertyId: event.id,
		event: 'single_press',
		sourceOccurrenceId: 'ring-1',
	};
	await app.get(ChannelInputOccurrencesService).publishOccurrence(occurrence);
	expect(await hall.execute()).toMatchObject({
		channel: 'screen',
		property: 'command',
		value: 'wake',
		source: 'automation',
	});
	expect(await app.get(ChannelInputOccurrencesService).publishOccurrence(occurrence)).toBeNull();
	await until(() => engine.runtime(ring.id)?.lastRunStatus === 'completed', 'wake');
	app
		.get(EventEmitter2)
		.emit(SystemEvent.HOUSE_MODE_CHANGED, { previousMode: HouseMode.HOME, newMode: HouseMode.AWAY });
	expect(await hall.execute()).toMatchObject({
		channel: 'screen',
		property: 'command',
		value: 'sleep',
		source: 'automation',
	});
	await until(() => engine.runtime(leave.id)?.lastRunStatus === 'completed', 'sleep');
	await engine.settled();
	expect((await app.get(DisplaysService).getOneOrThrow(hall.id)).screenLockDuration).toBe(137);
	// Two actions for one endpoint share a batch. Preserve both outcomes without replaying either.
	const batch = await automations.create(
		rule('Show arrival', 'manual.start', {}, 'device.property.set', {
			writes: [screen(ids, 'command', 'wake'), { ...target(ids, 'indicator:left', 'on'), value: true }],
		}),
	);
	await engine.settled();
	const complete = jest.spyOn(app.get(IntentsService), 'completeIntent');
	try {
		await engine.triggerOrThrow(batch.id);
		expect(await hall.execute()).toMatchObject({ source: 'automation', property: 'command', value: 'wake' });
		expect(await hall.execute('rejected')).toMatchObject({
			source: 'automation',
			channel: 'indicator:left',
			value: true,
		});
		await until(() => engine.runtime(batch.id)?.lastRunStatus === 'failed', 'partly rejected batch');
		expect(complete.mock.calls.at(-1)[1]).toMatchObject([
			{ propertyId: ids.properties['screen.command'], status: 'success' },
			{ propertyId: ids.properties['indicator:left.on'], status: 'failed' },
		]);
	} finally {
		complete.mockRestore();
	}
	await bedroom.ready();
	await hall.ready();
	expect(bedroom.pending).toBe(0);
	expect(hall.pending).toBe(0);
}

async function night(
	app: INestApplication,
	hall: SimulatedDisplay,
	bedroom: SimulatedDisplay,
	a: Inventory,
	b: Inventory,
) {
	const scene = await app.get(ScenesService).create({
		name: 'Night',
		actions: [screen(a, 'brightness', 18), screen(b, 'brightness', 7)].map((write, order) => ({
			type: SCENES_LOCAL_TYPE,
			order,
			...write,
		})),
	});
	const automation = await app
		.get(AutomationsService)
		.create(rule('Night', 'manual.start', {}, 'scene.run', { scene_id: scene.id }));
	const engine = app.get(AutomationEngineService);
	await engine.settled();
	await engine.triggerOrThrow(automation.id);
	expect(await hall.execute()).toMatchObject({ source: 'automation', property: 'brightness', value: 18 });
	expect(await bedroom.execute()).toMatchObject({ source: 'automation', property: 'brightness', value: 7 });
	await until(() => engine.runtime(automation.id)?.lastRunStatus === 'completed', 'Night scene');
	await engine.settled();
	for (const panel of [hall, bedroom]) {
		expect((await app.get(DisplaysService).getOneOrThrow(panel.id)).brightness).toBe(
			panel.applied.get('screen.brightness'),
		);
		expect(panel.pending).toBe(0);
	}

	const mixed = app.get(SceneExecutorService).triggerScene(scene.id);
	await hall.execute();
	await bedroom.execute('unconfirmed');
	expect(await mixed).toMatchObject({
		status: 'partially_completed',
		successfulActions: 1,
		failedActions: 1,
		actionResults: [{ success: true }, { success: false, error: 'Display command unconfirmed' }],
	});
	return scene.id;
}

it('uses the paired displays in ordinary automations, a multi-device scene and scoped Buddy tools', async () => {
	await withDisplayHome(async (app, rooms) => {
		const hall = await pair(app, rooms[0], hallProfile);
		const bedroom = await pair(app, rooms[1], {
			...audioProfile,
			channels: [...audioProfile.channels, hallProfile.channels[0]],
		});
		try {
			const displays = app.get(DisplaysService);
			await displays.update(hall.id, { name: 'Hall panel', screen_lock_duration: 137 });
			await displays.update(bedroom.id, { name: 'Bedroom panel' });
			const a = await connect(app, hall);
			await connect(app, bedroom);
			await bedroom.declare(
				bedroom.profile.channels.map((channel) =>
					channel.category === 'microphone'
						? { category: 'microphone', properties: [{ category: 'active', read: 'supported', write: 'supported' }] }
						: channel,
				),
			);
			await bedroom.ready();
			expect(await bedroom.execute()).toMatchObject({ source: 'reconcile', channel: 'microphone', property: 'active' });
			const b = await inventory(app, bedroom);
			expect(b.properties['microphone.active']).toBeDefined();
			for (const write of [
				{ ...target(a, 'illuminance', 'illuminance'), value: 10 },
				{ ...target(b, 'microphone', 'active'), value: true },
			]) {
				await expect(
					app
						.get(AutomationsService)
						.create(rule('Invalid', 'manual.start', {}, 'device.property.set', { writes: [write] })),
				).rejects.toThrow(AutomationsGraphValidationException);
			}
			await wakeAndSleep(app, hall, bedroom, a);
			const sceneId = await night(app, hall, bedroom, a, b);
			await buddy(app, hall, bedroom, a, b, sceneId);
			await disconnect(app, hall, a.device);
			expect(await connect(app, hall)).toEqual(a);
			await hallLight(app, hall, a, b);
		} finally {
			hall.close();
			bedroom.close();
		}
	});
});

async function buddy(
	app: INestApplication,
	hall: SimulatedDisplay,
	bedroom: SimulatedDisplay,
	a: Inventory,
	b: Inventory,
	sceneId: string,
) {
	const context = app.get(BuddyContextService);
	const read = async () => (await context.buildContext(a.room)).devices.find((device) => device.id === a.device);
	const tokens = app.get(ShortIdMappingService);
	const tools = app.get(ToolProviderRegistryService);
	const token = tokens.exposeScoped('hall-chat', a.properties['screen.command'], ScopedShortIdTargetKind.PROPERTY);
	const invoke = (property = token, conversationId = 'hall-chat', access = ToolAccessKind.WRITE) =>
		tools.executeTool(
			{ id: 'wake', name: 'control_device', arguments: { property_id: property, value: 'wake' } },
			{ audience: ToolAudience.BUDDY, conversationId, allowedAccessKinds: [access] },
		);
	await hall.report(lux(0));
	await hall.report(near(false));
	for (const reading of diagnostics(45, 'ok', 51)) await hall.report(reading);
	const inspect = jest.spyOn(app.get(DisplayCapabilitiesService), 'inspect');
	const panel = await read();
	expect(inspect).toHaveBeenCalledTimes(1);
	inspect.mockRejectedValueOnce(new Error('Grant check unavailable'));
	expect((await read()).channels).toEqual([]);
	inspect.mockRestore();
	const bedroomContext = (await context.buildContext(b.room)).devices.find((device) => device.id === b.device);
	expect(JSON.stringify(bedroomContext)).not.toContain('microphone');
	expect(JSON.stringify(bedroomContext)).not.toContain(b.properties['microphone.active']);
	const writable = async () =>
		(await app.get(HomeTargetQueryService).getWritableProperties({ profile: 'mcp-compatibility' })).properties.map(
			(property) => property.property_id,
		);
	const controls = await writable();
	expect(controls).toContain(a.properties['screen.command']);
	expect(controls).not.toContain(b.properties['microphone.active']);
	const deviceState = (deviceId: string) =>
		app.get(HomeStateQueryService).getDeviceState({ deviceId, profile: 'mcp-compatibility' });
	expect(JSON.stringify(await deviceState(b.device))).not.toContain('microphone');
	const hallState = await deviceState(a.device);
	expect(JSON.stringify(hallState)).not.toContain('diagnostic_temperature');
	expect(hallState.channels.flatMap((channel) => channel.properties)).toContainEqual(
		expect.objectContaining({ id: a.properties['illuminance.illuminance'], value: 0 }),
	);
	// A guessed canonical ID can also reach the MCP command path. Even a granted microphone
	// preference must be changed through Displays settings, never through an agent write.
	await expect(
		tools.executeTool(
			{
				id: 'private',
				name: 'control_device',
				arguments: { property_id: b.properties['microphone.active'], value: true },
			},
			{ audience: ToolAudience.MCP, allowedAccessKinds: [ToolAccessKind.WRITE] },
		),
	).resolves.toMatchObject({ success: false });
	expect(panel.name).toBe('Hall panel');
	expect(panel.state).toMatchObject({ 'illuminance.illuminance': 0, 'proximity.detected': false });
	expect(panel.channels.flatMap((channel) => channel.properties.map((prop) => prop.id)).sort()).toEqual(
		['screen.brightness', 'screen.command', 'indicator:left.on'].map((key) => a.properties[key]).sort(),
	);
	expect(JSON.stringify(panel)).not.toMatch(/microphone|device_information|diagnostic_temperature|button:/);
	const current = app.get(HomeCurrentStateQueryService);
	const rows = () =>
		current.queryCurrentState({ profile: 'buddy-current-state-v1', spaceId: a.room, operation: 'rows' });
	expect((await rows()).rows.map((row) => row.property_id)).toContain(a.properties['illuminance.illuminance']);
	expect((await rows()).rows.map((row) => row.property_id)).not.toContain(
		a.properties['diagnostic_temperature:cpu.value'],
	);
	const search = app.get(HomeSearchQueryService);
	const query = (term: string) =>
		search.searchEntities({ profile: 'buddy-search-v1', query: term, kinds: ['property'], spaceId: a.room });
	expect((await query('brightness')).entities).toEqual([
		expect.objectContaining({ id: a.properties['screen.brightness'] }),
	]);
	expect((await query('diagnostic')).total).toBe(0);
	await expect(invoke(token, 'another-chat')).resolves.toMatchObject({ success: false, status: 'denied' });
	await expect(invoke(token, 'hall-chat', ToolAccessKind.READ)).resolves.toMatchObject({
		success: false,
		status: 'denied',
	});
	await expect(invoke(a.properties['screen.command'])).resolves.toMatchObject({ success: false, status: 'denied' });
	const wake = invoke();
	expect(await hall.execute()).toMatchObject({ property: 'command', value: 'wake', source: 'api' });
	await expect(wake).resolves.toMatchObject({ success: true, status: 'completed', data: { device_id: a.device } });
	const uncertain = invoke();
	await hall.execute('unconfirmed');
	await expect(uncertain).resolves.toMatchObject({ success: false, message: 'Display command unconfirmed' });
	expect(hall.pending).toBe(0);
	expect(bedroom.pending).toBe(0);

	const rest = hallProfile.channels.filter(
		(channel) => channel.category !== 'screen' && channel.category !== 'illuminance',
	);
	await hall.declare([
		...rest,
		{ category: 'illuminance', properties: [{ category: 'illuminance', read: 'permission_denied' }] },
		{
			category: 'screen',
			properties: [
				{ category: 'command', write: 'permission_denied' },
				{ category: 'brightness', write: 'unavailable' },
			],
		},
	]);
	await hall.ready();
	expect(await inventory(app, hall)).toEqual(a);
	// A token issued before the grant was revoked is not a lasting authorization.
	await expect(invoke()).resolves.toMatchObject({ success: false });
	const revoked = await read();
	expect(revoked.channels.map((channel) => channel.name)).not.toContain('screen');
	expect(revoked.state['illuminance.illuminance']).toBeUndefined();
	expect((await rows()).rows.map((row) => row.property_id)).not.toContain(a.properties['illuminance.illuminance']);
	expect(await writable()).not.toContain(a.properties['screen.command']);
	expect(hall.pending).toBe(0);

	await hall.declare([
		...rest,
		{ category: 'screen', properties: [{ category: 'command', write: 'supported', values: ['sleep'] }] },
	]);
	await hall.ready();
	const limited = (await read()).channels.find((channel) => channel.name === 'screen');
	expect(limited?.properties).toMatchObject([{ id: a.properties['screen.command'], choices: ['sleep'] }]);
	await expect(invoke()).resolves.toMatchObject({ success: false });
	expect(hall.pending).toBe(0);

	await hall.declare();
	await hall.ready();
	expect(await hall.execute()).toMatchObject({ source: 'reconcile', property: 'brightness', value: 18 });
	await hall.report(lux(1));
	expect((await read()).state['illuminance.illuminance']).toBe(1);
	jest.advanceTimersByTime(30000);
	expect((await read()).state['illuminance.illuminance']).toBeUndefined();
	expect((await rows()).rows).toHaveLength(0);
	expect((await deviceState(a.device)).channels).toHaveLength(0);

	await disconnect(app, bedroom, b.device);
	const offline = tokens.exposeScoped('bedroom-chat', b.properties['screen.command'], ScopedShortIdTargetKind.PROPERTY);
	await expect(invoke(offline, 'bedroom-chat')).resolves.toMatchObject({ success: false });
	const sceneToken = tokens.exposeScoped('hall-chat', sceneId, ScopedShortIdTargetKind.SCENE);
	const partial = tools.executeTool(
		{ id: 'scene', name: 'run_scene', arguments: { scene_id: sceneToken } },
		{ audience: ToolAudience.BUDDY, conversationId: 'hall-chat', allowedAccessKinds: [ToolAccessKind.TRIGGER] },
	);
	expect(await hall.execute()).toMatchObject({ property: 'brightness', value: 18, source: 'api' });
	expect(await partial).toMatchObject({
		status: 'partial',
		data: { status: 'partially_completed', successful_actions: 1, total_actions: 2 },
	});
}
