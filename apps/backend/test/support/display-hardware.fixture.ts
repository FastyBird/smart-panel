import { useContainer } from 'class-validator';
import { AsyncLocalStorage } from 'node:async_hooks';
import crypto, { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AppModule } from '../../src/app.module';
import { AutomationEngineService } from '../../src/modules/automations/services/automation-engine.service';
import { DeviceConnectionStateService } from '../../src/modules/devices/services/device-connection-state.service';
import { DeviceCreationContext } from '../../src/modules/devices/services/device-creation-context';
import { DisplayEntity } from '../../src/modules/displays/entities/displays.entity';
import { DisplaysService } from '../../src/modules/displays/services/displays.service';
import { SpaceEntity } from '../../src/modules/spaces/entities/space.entity';
import { SpacesService } from '../../src/modules/spaces/services/spaces.service';
import { WebsocketGateway } from '../../src/modules/websocket/gateway/websocket.gateway';
import { DEVICES_DISPLAY_TYPE } from '../../src/plugins/devices-display/devices-display.constants';
import { DisplayDeviceEntity } from '../../src/plugins/devices-display/entities/devices-display.entity';
import { DisplayDeviceLifecycleService } from '../../src/plugins/devices-display/services/display-device-lifecycle.service';
import { ScenarioExecutorService } from '../../src/plugins/simulator/services/scenario-executor.service';

import { PanelProfile, SimulatedDisplay, until } from './simulated-display';

export const thermal = (identifier: string) => ({
	category: 'diagnostic_temperature',
	identifier,
	properties: [{ category: 'value', read: 'supported' }],
});

export const hallProfile: PanelProfile = {
	address: '02:00:00:20:65:01',
	audio: false,
	clockOffset: 3_600_000,
	channels: [
		{
			category: 'screen',
			properties: [
				{ category: 'brightness', write: 'supported', brightness: 'window' },
				{ category: 'command', write: 'supported', values: ['wake', 'sleep'] },
			],
		},
		{ category: 'illuminance', properties: [{ category: 'illuminance', read: 'supported' }] },
		{ category: 'proximity', properties: [{ category: 'detected', read: 'supported' }] },
		thermal('cpu'),
		{
			category: 'battery',
			properties: [
				{ category: 'percentage', read: 'supported' },
				{ category: 'status', read: 'supported', values: ['ok', 'low', 'charging'] },
			],
		},
		...['left', 'right'].map((identifier) => ({
			category: 'button',
			identifier,
			properties: [{ category: 'event', event: 'supported', values: ['press', 'up'] }],
		})),
		{ category: 'indicator', identifier: 'left', properties: [{ category: 'on', write: 'supported' }] },
	],
};

export const audioProfile: PanelProfile = {
	address: '02:00:00:20:65:02',
	audio: true,
	clockOffset: -7_200_000,
	channels: [
		{
			category: 'speaker',
			properties: [
				{ category: 'active', write: 'supported' },
				{ category: 'volume', write: 'supported' },
			],
		},
		{ category: 'microphone', properties: [{ category: 'active', write: 'permission_denied' }] },
	],
};

// Pin only structural IDs. Registration still has to insert a new display and provision the graph.
// Neither the registration request nor the auth, socket and command ID generators get a fixture ID.
export function fixtureId(index: number): crypto.UUID {
	return `00002065-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function installInventoryIds(database: DataSource) {
	database.subscribers.push({
		beforeInsert({ entity }) {
			if (entity instanceof SpaceEntity && !entity.id) {
				if (entity.name === 'Hall') entity.id = fixtureId(1);
				if (entity.name === 'Bedroom') entity.id = fixtureId(2);
			}
			if (entity instanceof DisplayEntity && !entity.id) {
				if (entity.macAddress === hallProfile.address) entity.id = fixtureId(3);
				if (entity.macAddress === audioProfile.address) entity.id = fixtureId(4);
			}
		},
	});

	// Devices needs its IDs before the insert, to link parent and child in the same transaction.
	const allocating = new AsyncLocalStorage<boolean>();
	const run = DeviceCreationContext.run.bind(DeviceCreationContext) as typeof DeviceCreationContext.run;
	const random = crypto.randomUUID;
	let next = 100;
	const ids = jest
		.spyOn(crypto, 'randomUUID')
		.mockImplementation((options) => (allocating.getStore() ? fixtureId(next++) : random(options)));
	const creation = jest
		.spyOn(DeviceCreationContext, 'run')
		.mockImplementation((writer, type, provision, ...rest) =>
			run(writer, type, (context) => allocating.run(type === DEVICES_DISPLAY_TYPE, provision, context), ...rest),
		);
	return () => {
		creation.mockRestore();
		ids.mockRestore();
		allocating.disable();
	};
}

export async function inventory(app: INestApplication, panel: SimulatedDisplay) {
	const device = await app
		.get(DataSource)
		.getRepository(DisplayDeviceEntity)
		.findOneOrFail({
			where: { identifier: panel.id },
			relations: ['channels', 'channels.properties'],
		});
	const channels = Object.fromEntries(device.channels.map((channel) => [channel.identifier, channel.id]));
	const properties = Object.fromEntries(
		device.channels.flatMap((channel) =>
			channel.properties.map((property) => [channel.identifier + '.' + property.category, property.id]),
		),
	);
	return { display: panel.id, device: device.id, room: device.roomId, channels, properties };
}

export type Inventory = Awaited<ReturnType<typeof inventory>>;

export async function connect(app: INestApplication, panel: SimulatedDisplay) {
	const { device } = await inventory(app, panel);
	await panel.connect();
	await until(() => app.get(DeviceConnectionStateService).isCurrentlyOnline(device), 'device online');
	await panel.declare(panel.profile.channels, 125);
	jest.advanceTimersByTime(750);
	await panel.ready();
	const settings = panel.profile.audio ? ['speaker.active', 'speaker.volume'] : [];
	if (panel.profile.channels.some((channel) => channel.category === 'screen')) settings.unshift('screen.brightness');
	const received: string[] = [];
	while (received.length < settings.length) {
		const action = await panel.execute();
		expect(action.source).toBe('reconcile');
		expect(action.deadline_ms).toBe(action.timeout_ms);
		received.push(action.channel + '.' + action.property);
	}
	expect(received.sort()).toEqual(settings);
	return inventory(app, panel);
}

export async function disconnect(app: INestApplication, panel: SimulatedDisplay, device: string) {
	// Complete a round trip before closing, so an incorrectly broadcast action can't be lost on disconnect.
	await panel.ready();
	expect(panel.pending).toBe(0);
	panel.close();
	await until(() => !app.get(DeviceConnectionStateService).isCurrentlyOnline(device), 'device offline');
}

/** Keep all filesystem state and credentials private to this in-memory installation. */
export async function withDisplayHome(run: (app: INestApplication, rooms: string[]) => Promise<void>) {
	const directory = mkdtempSync(join(tmpdir(), 'display-hardware-'));
	const env = jest.replaceProperty(process, 'env', {
		...process.env,
		NODE_ENV: 'test',
		FB_CONFIG_PATH: directory,
		FB_DATA_DIR: directory,
		FB_DB_PATH: directory,
		FB_DB_SYNC: 'false',
		FB_DB_MIGRATIONS_RUN: 'true',
		FB_TOKEN_SECRET: randomBytes(32).toString('hex'),
		// Start only the two managed services under test. No discovery, adapters or audio devices.
		FB_CLI: 'on',
	});
	let app: INestApplication;
	let restoreIds: () => void;
	try {
		const module = await Test.createTestingModule({
			imports: [AppModule.register({ moduleExtensions: [], pluginExtensions: [] })],
		}).compile();
		app = module.createNestApplication();
		app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
		useContainer(module, { fallbackOnErrors: true });
		await app.listen(0, '127.0.0.1');
		expect(app.get(DataSource).options.database).toBe(':memory:');
		app.get(WebsocketGateway).enable();
		await app.get(DisplayDeviceLifecycleService).start();
		await app.get(AutomationEngineService).start();
		restoreIds = installInventoryIds(app.get(DataSource));
		const scenario = await app.get(ScenarioExecutorService).execute(
			{
				version: '1.0',
				name: 'Display hardware',
				rooms: [
					{ id: 'hall', name: 'Hall' },
					{ id: 'bedroom', name: 'Bedroom' },
				],
				devices: [],
			},
			{ applyRoles: false },
		);
		expect(scenario.errors).toEqual([]);
		expect(scenario.roomIds).toHaveLength(2);
		jest.useFakeTimers({
			now: 1_800_000_000_000,
			doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'hrtime', 'setInterval', 'clearInterval'],
		});
		await run(app, scenario.roomIds);
	} finally {
		restoreIds?.();
		jest.useRealTimers();
		try {
			await app?.close();
		} finally {
			useContainer(undefined);
			env.restore();
			rmSync(directory, { recursive: true, force: true });
		}
	}
}

export async function pair(app: INestApplication, room: string, profile: PanelProfile) {
	const panel = await SimulatedDisplay.pair(await app.getUrl(), profile);
	await app.get(DisplaysService).update(panel.id, { space_id: room });
	return panel;
}

export async function reset(app: INestApplication, fixture: Inventory[]) {
	for (const { display } of fixture) await app.get(DisplaysService).remove(display);
	for (const { room } of fixture) await app.get(SpacesService).remove(room);
}
