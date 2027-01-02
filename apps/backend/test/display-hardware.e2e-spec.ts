import { DataSource } from 'typeorm';

import { INestApplication } from '@nestjs/common';

import { LongLiveTokenEntity } from '../src/modules/auth/entities/auth.entity';
import { ButtonOccurrence } from '../src/modules/automations/nodes/bus-events.types';
import { AutomationEngineService } from '../src/modules/automations/services/automation-engine.service';
import { AutomationsService } from '../src/modules/automations/services/automations.service';
import { AutomationEventSourceService } from '../src/modules/automations/services/event-source.service';
import { AutomationStateTrackerService } from '../src/modules/automations/services/state-tracker.service';
import { ChannelPropertyEntity } from '../src/modules/devices/entities/devices.entity';
import { ChannelsPropertiesService } from '../src/modules/devices/services/channels.properties.service';
import { PropertyCommandService } from '../src/modules/devices/services/property-command.service';
import { PropertyValueService } from '../src/modules/devices/services/property-value.service';
import { DisplaysValidationException } from '../src/modules/displays/displays.exceptions';
import { DisplaysService } from '../src/modules/displays/services/displays.service';
import { SpacesService } from '../src/modules/spaces/services/spaces.service';
import { SpaceType } from '../src/modules/spaces/spaces.constants';
import { REPORT_EVENT } from '../src/plugins/devices-display/display-capability-report';
import { TELEMETRY_EVENT } from '../src/plugins/devices-display/display-telemetry-report';
import { DisplayDeviceEntity } from '../src/plugins/devices-display/entities/devices-display.entity';
import { DisplayDeviceLifecycleService } from '../src/plugins/devices-display/services/display-device-lifecycle.service';

import {
	Inventory,
	audioProfile,
	connect,
	disconnect,
	fixtureId,
	hallProfile,
	inventory,
	pair,
	reset,
	thermal,
	withDisplayHome,
} from './support/display-hardware.fixture';
import { diagnostics, hallAutomation, lux, near, press } from './support/display-traces';
import { SimulatedDisplay, until } from './support/simulated-display';

jest.setTimeout(90000);

const denied = { success: false };

async function sensors(app: INestApplication, hall: SimulatedDisplay, audio: SimulatedDisplay, ids: Inventory) {
	const engine = app.get(AutomationEngineService);
	const tracker = app.get(AutomationStateTrackerService);
	const values = app.get(PropertyValueService);
	const property = (key: string) => app.get(ChannelsPropertiesService).getOneOrThrow(ids.properties[key]);
	const light = await property('illuminance.illuminance');
	const proximity = await property('proximity.detected');
	const fresh = (slot: ChannelPropertyEntity) => values.readQualifiedSample(slot, 60000);
	expect(fresh(light)).toBeNull();
	expect(fresh(proximity)).toBeNull();
	const automation = await app.get(AutomationsService).create(hallAutomation(ids));
	const runtime = () => engine.runtime(automation.id);
	const runs = async (count: number) => {
		await until(() => runtime()?.activeRuns === 0, 'automation to finish');
		await engine.settled();
		expect(runtime()).toMatchObject({ armed: true, armedTriggers: 2, triggers: { started: count } });
	};
	const led = async (value: boolean) => {
		expect(await hall.execute()).toMatchObject({
			source: 'automation',
			channel: 'indicator:left',
			property: 'on',
			value,
		});
		expect(hall.applied.get('indicator:left.on')).toBe(value);
	};
	try {
		await engine.settled();
		await tracker.settled();
		await runs(0);

		// A valid token with the wrong display, a different socket, or no read grant is insufficient.
		const sample = hall.capture(near(true));
		expect(await audio.send(TELEMETRY_EVENT, sample)).toMatchObject(denied);
		expect(await audio.send(TELEMETRY_EVENT, audio.capture(near(true)))).toMatchObject(denied);
		expect(await hall.send(TELEMETRY_EVENT, { ...sample, session_id: audio.header.session_id })).toMatchObject(denied);
		expect(
			await audio.send(REPORT_EVENT, {
				version: 1,
				display_id: hall.id,
				session_id: audio.header.session_id,
				sequence: 2,
				complete: true,
				channels: hallProfile.channels,
			}),
		).toMatchObject(denied);
		expect(fresh(proximity)).toBeNull();

		for (const frame of [diagnostics(11, 'low', 48.5), diagnostics(12, 'charging', 47)]) {
			for (const reading of frame) {
				await hall.report(reading);
				const slot = await property(reading.channel + '.' + reading.property);
				expect((await values.readLatest(slot)).value).toBe(reading.value);
			}
			jest.advanceTimersByTime(2000);
		}

		await hall.report(lux(15.5));
		await hall.report(near(false));
		// The panel clock is an hour ahead, and the capability ACK spent 125 ms in transit.
		expect(fresh(light)?.sampledAt.getTime()).toBe(Date.now() - 125);
		const queued = hall.capture(near(true));
		jest.advanceTimersByTime(4875);
		expect(await hall.send(TELEMETRY_EVENT, queued)).toMatchObject(denied);
		await runs(0);
		await hall.report(near(true));
		await led(true);
		await runs(1);
		jest.advanceTimersByTime(10000);
		const repeated = hall.capture(near(true));
		expect(await hall.send(TELEMETRY_EVENT, repeated)).toMatchObject({ success: true });
		expect(await hall.send(TELEMETRY_EVENT, repeated)).toMatchObject(denied);
		expect(fresh(proximity)?.sampledAt.getTime()).toBe(Date.now() - 125);
		await runs(1);

		// Only the left key arms the action. Delivery of the same source ID on the right is independent.
		await hall.report(press('right', 1));
		expect(await audio.send(TELEMETRY_EVENT, audio.capture(press('left', 1)))).toMatchObject(denied);
		await runs(1);
		await hall.report(press('left', 1));
		await led(false);
		expect(await hall.send(TELEMETRY_EVENT, hall.capture(press('left', 1)))).toMatchObject(denied);
		await hall.report(press('left', 2));
		await led(false);
		await runs(3);
		expect((await property('button:left.event')).value?.value ?? null).toBeNull();
		expect((await property('indicator:left.on')).value?.value ?? null).toBeNull();

		// Only lux has expired. Another genuine approach starts a run, but cannot take the "dark" branch.
		jest.advanceTimersByTime(15000);
		expect(fresh(light)).toBeNull();
		expect(tracker.read(light.id).status).toBe('invalid');
		expect(tracker.read(proximity.id)).toEqual({ status: 'ok', value: true });
		await hall.report(near(false));
		await hall.report(near(true));
		await runs(4);
		expect(hall.pending).toBe(0);
		await hall.report(near(false));
		const old = hall.capture(near(true));
		await disconnect(app, hall, ids.device);
		expect(fresh(proximity)).toBeNull();
		expect(await connect(app, hall)).toEqual(ids);
		expect(await hall.send(TELEMETRY_EVENT, old)).toMatchObject(denied);
		await hall.report(lux(5));
		await hall.report(near(true));
		await runs(4);
		await hall.report(near(false));
		await refresh(app, hall, audio, ids);
		await runs(4);
		expect(hall.pending).toBe(0);
	} finally {
		await app.get(AutomationsService).remove(automation.id);
		await engine.settled();
	}
}

async function commands(
	app: INestApplication,
	hall: SimulatedDisplay,
	audio: SimulatedDisplay,
	a: Inventory,
	b: Inventory,
) {
	const write = (propertyId: string, value: unknown) =>
		app
			.get(PropertyCommandService)
			.executePropertyCommandById(propertyId, value, { context: { origin: 'automation' } });
	const volume = b.properties['speaker.volume'];
	expect(await write(a.properties['proximity.detected'], true)).toMatchObject(denied);
	await expect(app.get(DisplaysService).update(audio.id, { microphone: true })).rejects.toBeInstanceOf(
		DisplaysValidationException,
	);
	// Retrying Ready keeps the original monotonic origin, even across a step of the wall clock.
	jest.advanceTimersByTime(1800);
	// Keep the unrelated audio socket within its heartbeat window while jumping the wall clock.
	jest.setSystemTime(Date.now() + 1000);
	await hall.ready();
	const wake = write(a.properties['screen.command'], 'wake');
	expect(await hall.execute()).toMatchObject({
		channel: 'screen',
		property: 'command',
		value: 'wake',
		timeout_ms: 5000,
		deadline_ms: 6800,
	});
	expect(await wake).toMatchObject({ success: true });
	const rejected = write(volume, 23);
	const request = await audio.execute('silent');
	expect(request).toMatchObject({ channel: 'speaker', property: 'volume', value: 23, source: 'automation' });
	expect(await hall.result(request.command_id, 'applied')).toMatchObject(denied);
	expect(await audio.result(request.command_id, 'rejected')).toMatchObject({ success: true });
	expect(await rejected).toMatchObject({ success: false, reason: 'Display command rejected' });
	expect(await app.get(DisplaysService).getOneOrThrow(audio.id)).toMatchObject({
		speakerVolume: 23,
		microphone: false,
	});
	expect(audio.applied.get('speaker.volume')).toBe(50);

	// A repeated Ready retries the saved volume on this socket. The following disconnect
	// also sends Ready and must not receive another copy once the retry was applied.
	await audio.ready();
	const retry = await audio.execute();
	expect(retry).toMatchObject({ channel: 'speaker', property: 'volume', value: 23, source: 'reconcile' });
	expect(retry.command_id).not.toBe(request.command_id);
	expect(audio.applied.get('speaker.volume')).toBe(23);

	const pending = write(a.properties['indicator:left.on'], true);
	const silent = await hall.execute('silent');
	expect(silent).toMatchObject({ channel: 'indicator:left', property: 'on', value: true, timeout_ms: 5000 });
	await jest.advanceTimersByTimeAsync(silent.timeout_ms);
	expect(await pending).toMatchObject({ success: false, reason: 'Display command timed out' });
	expect(await hall.result(silent.command_id, 'applied')).toMatchObject(denied);
	expect(hall.applied.get('indicator:left.on')).toBe(false);

	await disconnect(app, audio, b.device);
	expect(await write(volume, 99)).toMatchObject(denied);
	expect(await connect(app, audio)).toEqual(b);
	expect(audio.applied.get('speaker.volume')).toBe(23);
	expect(await app.get(DisplaysService).getOneOrThrow(hall.id)).toMatchObject({ speakerVolume: 50 });
	const restore = write(volume, 50);
	expect(await audio.execute()).toMatchObject({ channel: 'speaker', property: 'volume', value: 50 });
	expect(await restore).toMatchObject({ success: true });
}

async function refresh(app: INestApplication, hall: SimulatedDisplay, audio: SimulatedDisplay, ids: Inventory) {
	const lifecycle = app.get(DisplayDeviceLifecycleService);
	lifecycle.requestCapabilityRefresh(hall.id);
	await until(() => hall.refreshes.length > 0, 'a private capability refresh');
	expect(hall.refreshes).toEqual([{ version: 1 }]);
	const old = hall.capture(near(true));
	const restricted = hallProfile.channels.map((channel) =>
		channel.category === 'proximity'
			? { category: 'proximity', properties: [{ category: 'detected', read: 'permission_denied' }] }
			: channel,
	);
	await hall.declare([...restricted, thermal('case')]);
	await hall.ready();
	const extra = await inventory(app, hall);
	expect(extra.properties['diagnostic_temperature:case.value']).toBeDefined();
	expect(extra.properties['proximity.detected']).toBe(ids.properties['proximity.detected']);
	const slot = await app.get(ChannelsPropertiesService).getOneOrThrow(ids.properties['proximity.detected']);
	expect(app.get(PropertyValueService).readQualifiedSample(slot, 60000)).toBeNull();
	expect(await hall.send(TELEMETRY_EVENT, hall.capture(near(false)))).toMatchObject(denied);
	const sensor = { channel: 'diagnostic_temperature:case', property: 'value', value: 32, unit: '°C' };
	await hall.report(sensor);
	await hall.declare([
		...hallProfile.channels,
		{ category: 'diagnostic_temperature', identifier: 'case', removed: true },
	]);
	await hall.ready();
	expect(await hall.send(TELEMETRY_EVENT, old)).toMatchObject(denied);
	expect(await hall.send(TELEMETRY_EVENT, hall.capture(sensor))).toMatchObject(denied);
	expect(
		await app.get(ChannelsPropertiesService).findOne(extra.properties['diagnostic_temperature:case.value']),
	).toBeNull();
	// A new grant needs a new baseline, even when the previous known state was far.
	await hall.report(lux(5));
	await hall.report(near(true));
	expect(await inventory(app, hall)).toEqual(ids);
	expect(audio.refreshes).toEqual([]);
}

it('replays a two-room hardware trace twice with the same registrations and no queued inputs', async () => {
	await withDisplayHome(async (app, rooms) => {
		const spaces = app.get(SpacesService);
		const other = await spaces.create({ name: 'Outside the fixture', type: SpaceType.ROOM });
		const devices = app.get(DataSource).getRepository(DisplayDeviceEntity);
		const tokens = app.get(DataSource).getRepository(LongLiveTokenEntity);
		const issued = new Set<string>();
		const occurrences: ButtonOccurrence[] = [];
		const stop = app.get(AutomationEventSourceService).onButtonOccurrence((event) => occurrences.push(event));
		let initial: Inventory[];
		for (let pass = 0; pass < 2; pass++) {
			const hall = await pair(app, rooms[0], hallProfile);
			const audio = await pair(app, rooms[1], audioProfile);
			try {
				const a = await connect(app, hall);
				const b = await connect(app, audio);
				expect(rooms).toEqual([fixtureId(1), fixtureId(2)]);
				expect([a.display, b.display]).toEqual([fixtureId(3), fixtureId(4)]);
				expect([a.device, b.device]).toEqual([fixtureId(100), fixtureId(106)]);
				expect([a.room, b.room]).toEqual(rooms);
				expect(Object.keys(b.channels).sort()).toEqual(['device_information', 'speaker']);
				expect(await devices.count()).toBe(2);
				for (const panel of [hall, audio]) {
					const active = await tokens.find({
						select: { id: true },
						where: { tokenOwnerId: panel.id, revoked: false },
					});
					expect(active).toHaveLength(1);
					expect(issued.has(active[0].id)).toBe(false);
					issued.add(active[0].id);
					expect(panel.pending).toBe(0);
				}
				initial ??= [a, b];
				expect([a, b]).toEqual(initial);
				expect(occurrences).toEqual([]);
				expect(app.get(AutomationStateTrackerService).pendingTimers()).toBe(0);
				await sensors(app, hall, audio, a);
				await commands(app, hall, audio, a, b);
				await disconnect(app, hall, a.device);
				await disconnect(app, audio, b.device);
				for (const panel of [hall, audio]) {
					expect(panel.unexpected).toEqual([]);
					expect(new Set(panel.updates)).toEqual(new Set([panel.id]));
				}
				expect(occurrences.splice(0)).toMatchObject(
					['button:right', 'button:left', 'button:left'].map((key) => ({
						deviceId: a.device,
						channelId: a.channels[key],
						propertyId: a.properties[key + '.event'],
						event: 'press',
					})),
				);
			} finally {
				hall.close();
				audio.close();
			}
		}
		stop();
		await reset(app, initial);
		expect(await devices.count()).toBe(0);
		for (const { display } of initial) {
			expect(await app.get(DisplaysService).findOne(display)).toBeNull();
			expect(await tokens.countBy({ tokenOwnerId: display, revoked: false })).toBe(0);
		}
		expect((await spaces.findAll()).map(({ id }) => id)).toEqual([other.id]);
	});
});
