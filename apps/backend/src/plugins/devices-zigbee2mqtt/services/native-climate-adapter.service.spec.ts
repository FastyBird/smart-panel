import { ChannelCategory } from '../../../modules/devices/devices.constants';
import { NativeClimateUnit } from '../../../modules/devices/platforms/native-climate.contract';
import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { ChannelsService } from '../../../modules/devices/services/channels.service';
import { STARTUP_REPLAY_WINDOW_MS } from '../devices-zigbee2mqtt.constants';
import { Zigbee2mqttDeviceEntity } from '../entities/devices-zigbee2mqtt.entity';

import { Z2mBaseClientAdapter, Z2mSendOutcome } from './base-client-adapter';
import { Z2mMqttClientAdapterService } from './mqtt-client-adapter.service';
import { ZigbeeNativeClimateAdapterService } from './native-climate-adapter.service';
import { Zigbee2mqttService } from './zigbee2mqtt.service';
import { ZigbeeSampleSourcesService } from './zigbee-sample-sources.service';

/** Actual shared registry/packet/lease boundary, without opening transport or actuating equipment. */
class PacketAdapter extends Z2mBaseClientAdapter {
	readonly send = jest.fn<Promise<boolean>, [string, unknown, (() => boolean)?, number?]>().mockResolvedValue(true);
	constructor() {
		super('NativeClimateFixture');
	}
	connect(): Promise<void> {
		this.connected = true;
		return Promise.resolve();
	}
	disconnect(): Promise<void> {
		this.resetState();
		return Promise.resolve();
	}
	reopenStartupReplayWindow(): void {
		this.openStartupReplayWindow();
	}
	protected async sendCommand(...args: Parameters<Z2mBaseClientAdapter['publishCommand']>): Promise<Z2mSendOutcome> {
		return (await this.send(...args)) ? 'sent' : 'failed';
	}
	requestState(): Promise<boolean> {
		return Promise.resolve(true);
	}
	sendPermitJoin(): Promise<Z2mSendOutcome> {
		return Promise.resolve('sent');
	}
	feed(topic: string, payload: unknown, retained = false): void {
		this.handleMessage(`zigbee2mqtt/${topic}`, JSON.stringify(payload), false, retained);
	}
}
const definition = () => ({
	model: 'fixture-simple-trv',
	vendor: 'protocol-fixture',
	exposes: [
		{
			type: 'climate',
			features: [
				{ type: 'enum', property: 'system_mode', access: 3, values: ['off', 'heat', 'auto', 'heat_cool'] },
				{
					type: 'numeric',
					property: 'occupied_heating_setpoint',
					access: 3,
					unit: '°C',
					value_min: 5,
					value_max: 30,
					value_step: 0.5,
				},
				{ type: 'numeric', property: 'local_temperature', access: 1, unit: '°C' },
				{ type: 'enum', property: 'running_state', access: 1, values: ['idle', 'heat'] },
			],
		},
	],
});
const registry = (def = definition(), software_build_id = 'fixture-v1') => [
	{
		ieee_address: '0x00124b0000000001',
		friendly_name: 'trv',
		type: 'EndDevice',
		supported: true,
		disabled: false,
		software_build_id,
		definition: def,
	},
];

describe('Zigbee native climate production profile', () => {
	let adapter: PacketAdapter;
	let service: ZigbeeNativeClimateAdapterService;
	let device: Zigbee2mqttDeviceEntity;
	let unit: NativeClimateUnit;
	let boundProperties: Set<string>;
	let bindingTime: Date;
	let prepareDispatch: jest.Mock;
	beforeEach(async () => {
		jest.useFakeTimers();
		const now = Date.parse('2026-10-31T12:00:00Z');
		// The bridge comes online one startup replay window earlier, so test packets are device reports.
		jest.setSystemTime(now - STARTUP_REPLAY_WINDOW_MS);
		boundProperties = new Set(['heater-on', 'heater-setpoint', 'thermostat-on', 'thermostat-setpoint']);
		bindingTime = new Date(now - 60_000);
		prepareDispatch = jest.fn((id: string, route: string, required: readonly string[] = []) => {
			const current = () =>
				id === 'device' && route === 'trv' && required.length > 0 && required.every((key) => boundProperties.has(key));
			return Promise.resolve({
				bound: boundProperties.size > 0,
				allowed: current(),
				observedAfter: bindingTime,
				isCurrent: current,
			});
		});

		adapter = new PacketAdapter();
		await adapter.connect();
		adapter.feed('bridge/state', { state: 'online' });
		adapter.feed('bridge/info', { config: { advanced: { cache_state: false } } });
		adapter.feed('bridge/devices', registry());
		jest.advanceTimersByTime(STARTUP_REPLAY_WINDOW_MS);
		device = Object.assign(new Zigbee2mqttDeviceEntity(), { id: 'device', identifier: 'trv', enabled: true });
		service = new ZigbeeNativeClimateAdapterService(
			{ getActiveAdapter: () => adapter } as unknown as Zigbee2mqttService,
			{ prepareDispatch } as unknown as ZigbeeSampleSourcesService,
			{
				findAll: () =>
					Promise.resolve([
						{ id: 'heater', category: ChannelCategory.HEATER },
						{ id: 'thermostat', category: ChannelCategory.THERMOSTAT },
					]),
			} as unknown as ChannelsService,
			{
				findAll: (id: string) => Promise.resolve([{ id: `${id}-on` }, { id: `${id}-setpoint` }]),
			} as unknown as ChannelsPropertiesService,
		);
		unit = (await service.capture(device))!;
	});
	afterEach(() => jest.useRealTimers());

	it('requires deliberate binding of every climate control instead of an unrelated leaf', async () => {
		expect(prepareDispatch).toHaveBeenLastCalledWith('device', 'trv', [
			'heater-on',
			'heater-setpoint',
			'thermostat-on',
			'thermostat-setpoint',
		]);
		boundProperties.delete('heater-setpoint');
		boundProperties.add('unrelated-light');
		expect(await service.capture(device)).toBeNull();
	});

	it.each([undefined, null, 'not-an-array', {}])(
		'keeps ordinary packet delivery when the registered expose list is %p',
		(exposes) => {
			const received = jest.fn();
			adapter.setCallbacks({ onDeviceStateChanged: received });
			Object.assign(adapter.getDevice('trv').definition, { exposes });
			adapter.feed('trv', { local_temperature: 20 });
			expect(received).toHaveBeenCalledWith('trv', { local_temperature: 20 }, expect.any(Object));
		},
	);

	it.each([-1, 0, 1])('requires measurement time strictly after its binding (offset=%s)', (offset) => {
		adapter.feed('trv', { local_temperature: 20, last_seen: new Date(bindingTime.getTime() + offset).toISOString() });
		expect(unit.observe().available).toBe(offset > 0);
	});

	it.each([
		['features', undefined],
		['features', null],
		['features', 'invalid'],
		['features', {}],
		['features', [null]],
		['values', undefined],
		['values', null],
		['values', 'invalid'],
		['values', {}],
	])('refuses a malformed native climate %s profile without throwing (%p)', async (field, value) => {
		const climate = adapter.getDevice('trv').definition.exposes.find((expose) => expose.type === 'climate');
		if (field === 'features') Object.assign(climate, { features: value });
		else Object.assign((climate as { features: object[] }).features[0], { values: value });
		await expect(service.capture(device)).resolves.toBeNull();
	});

	it('dispatches exact native settings and snapshots the original request', async () => {
		expect(unit.physicalIdentity).toBe('zigbee2mqtt:0x00124b0000000001:default');
		expect(unit.ownedPropertyIds).toContain('heater-on');
		const request = { heatingSetpoint: 21.5 };
		const prepared = unit.prepare(request);
		request.heatingSetpoint = 29;
		expect(await prepared.dispatch(() => true)).toEqual([
			{ operation: 'heatingSetpoint', outcome: 'accepted', confirmed: false },
		]);
		expect(adapter.send).toHaveBeenCalledWith(
			'trv',
			{ occupied_heating_setpoint: 21.5 },
			expect.any(Function),
			expect.any(Number),
		);
	});

	it('preserves uncertain publication outcomes and never replays a consumed preparation', async () => {
		adapter.send.mockRejectedValueOnce(new Error('socket lost after write'));
		const prepared = unit.prepare({ mode: 'heat' });
		expect((await prepared.dispatch(() => true))[0]).toMatchObject({ outcome: 'unknown', confirmed: false });
		expect((await prepared.dispatch(() => true))[0].outcome).toBe('refused');
		expect(adapter.send).toHaveBeenCalledTimes(1);
	});

	it('refuses auto, compound, off-grid and nonfinite requests before publication', () => {
		for (const request of [
			{ mode: 'auto' as const },
			{ mode: 'heat' as const, heatingSetpoint: 20 },
			{ heatingSetpoint: 21.25 },
			{ heatingSetpoint: NaN },
			{ heatingSetpoint: 31 },
		])
			expect(unit.prepare(request)).toBeNull();
		expect(adapter.send).not.toHaveBeenCalled();
	});

	it('fences a prepared command on admission withdrawal, firmware change and offline/online cycle', async () => {
		const prepared = unit.prepare({ mode: 'heat' });
		expect((await prepared.dispatch(() => false))[0].outcome).toBe('refused');
		adapter.feed('bridge/devices', registry(definition(), 'fixture-v2'));
		expect(prepared.isCurrent()).toBe(false);
		adapter.feed('bridge/devices', registry());
		adapter.feed('trv/availability', { state: 'offline' });
		adapter.feed('trv/availability', { state: 'online' });
		expect((await prepared.dispatch(() => true))[0].outcome).toBe('refused');
		expect(adapter.send).not.toHaveBeenCalled();
	});

	it('uses explicit live packet fields; mode does not prove activity and missing temperature is not merged', () => {
		adapter.feed('trv', { local_temperature: 20, running_state: 'heat' });
		expect(unit.observe()).toMatchObject({ available: true, temperature: 20, activity: 'heating' });
		adapter.feed('trv', { system_mode: 'heat' });
		expect(unit.observe()).toMatchObject({ available: true, temperature: null, activity: null, mode: 'heat' });
		// A retained replay is not a current observation and does not displace the last qualified one.
		adapter.feed('trv', { local_temperature: 21 }, true);
		expect(unit.observe()).toMatchObject({ available: true, temperature: null, mode: 'heat' });
		adapter.feed('trv', { local_temperature: 20 });
		jest.advanceTimersByTime(120_001);
		expect(unit.observe().available).toBe(false);
	});

	it('never takes a possible command acknowledgement as a native observation, and drops the last one', async () => {
		adapter.feed('trv', { local_temperature: 20, system_mode: 'off' });
		expect(unit.observe()).toMatchObject({ available: true, mode: 'off' });
		await adapter.publishCommand('trv', { system_mode: 'heat' });
		adapter.feed('trv', { local_temperature: 20, system_mode: 'heat' });
		expect(unit.observe().available).toBe(false);
		// The device's own report after the acknowledgement qualifies again.
		adapter.feed('trv', { local_temperature: 20, system_mode: 'heat' });
		expect(unit.observe()).toMatchObject({ available: true, mode: 'heat' });
	});

	it('preserves an older explicit measurement timestamp instead of renewing it at packet receipt', () => {
		adapter.feed('trv', { local_temperature: 20, last_seen: '2026-10-31T11:59:15Z' });
		const observed = unit.observe();
		expect(observed).toMatchObject({ available: true, temperature: 20, observedAt: '2026-10-31T11:59:15.000Z' });
		expect(observed.isCurrent()).toBe(true);
		jest.advanceTimersByTime(75_001);
		expect(observed.isCurrent()).toBe(false);
	});

	it('refuses a startup-window replay even when last_seen dates it recently', () => {
		adapter.reopenStartupReplayWindow();
		const recent = new Date(Date.now() - 1_000).toISOString();
		adapter.feed('trv', { local_temperature: 20, last_seen: recent });
		expect(unit.observe().available).toBe(false);
		jest.advanceTimersByTime(STARTUP_REPLAY_WINDOW_MS);
		adapter.feed('trv', { local_temperature: 20, last_seen: new Date(Date.now() - 1_000).toISOString() });
		expect(unit.observe()).toMatchObject({ available: true, temperature: 20 });
	});

	it('times an observation by arrival when the adapter rejected last_seen, never by the raw value', () => {
		adapter.feed('trv', { local_temperature: 20, last_seen: new Date(Date.now() + 70_000).toISOString() });
		expect(unit.observe()).toMatchObject({
			available: true,
			temperature: 20,
			observedAt: new Date(Date.now()).toISOString(),
		});
	});

	it('accepts cache-merged device reports but never upgrades stale source timestamps', () => {
		adapter.feed('bridge/info', { config: { advanced: { cache_state: true } } });
		adapter.feed('trv', { local_temperature: 20 });
		expect(unit.observe()).toMatchObject({ available: true, temperature: 20 });
		adapter.feed('bridge/info', { config: { advanced: { cache_state: false } } });
		adapter.feed('trv', { local_temperature: 20, last_seen: '2026-10-30T12:00:00Z' });
		expect(unit.observe().available).toBe(false);
	});

	it('refuses ambiguous endpoints and invalid units', async () => {
		const def = definition();
		Object.assign(def.exposes[0], { endpoint: 'left' });
		adapter.feed('bridge/devices', registry(def));
		expect(await service.capture(device)).toBeNull();
		const fahrenheit = definition();
		Object.assign(fahrenheit.exposes[0].features[1], { unit: '°F' });
		adapter.feed('bridge/devices', registry(fahrenheit));
		const limited = await service.capture(device);
		expect(limited?.capabilities.heating).toBeNull();
		expect(limited?.prepare({ heatingSetpoint: 20 })).toBeNull();
	});
});

/** Exercise the actual MQTT publisher too, replacing only the broker socket. */
class NativeMqttFixture extends Z2mMqttClientAdapterService {
	readonly publish = jest.fn((_topic: string, _payload: string, _options: unknown, callback: (error?: Error) => void) =>
		callback(),
	);
	activate(): void {
		this.connected = true;
		Reflect.set(this, 'client', { publish: this.publish });
	}
	feed(topic: string, payload: unknown): void {
		this.handleMessage(`zigbee2mqtt/${topic}`, JSON.stringify(payload));
	}
}

it('native unit reaches the production MQTT publisher with exact nonretained QoS1 settings', async () => {
	const mqtt = new NativeMqttFixture();
	mqtt.activate();
	mqtt.feed('bridge/state', { state: 'online' });
	mqtt.feed('bridge/devices', registry());
	const service = new ZigbeeNativeClimateAdapterService(
		{ getActiveAdapter: () => mqtt } as unknown as Zigbee2mqttService,
		{
			prepareDispatch: (id: string, route: string, required: readonly string[]) => {
				expect([id, route, required]).toEqual(['device', 'trv', ['mode', 'setpoint']]);
				return Promise.resolve({ bound: true, allowed: true, observedAfter: new Date(0), isCurrent: () => true });
			},
		} as unknown as ZigbeeSampleSourcesService,
		{
			findAll: () => Promise.resolve([{ id: 'heater', category: ChannelCategory.HEATER }]),
		} as unknown as ChannelsService,
		{ findAll: () => Promise.resolve([{ id: 'mode' }, { id: 'setpoint' }]) } as unknown as ChannelsPropertiesService,
	);
	const device = Object.assign(new Zigbee2mqttDeviceEntity(), { id: 'device', identifier: 'trv', enabled: true });
	const unit = await service.capture(device);
	const outcome = await unit.prepare({ mode: 'heat' }).dispatch(() => true);
	expect(outcome[0]).toMatchObject({ outcome: 'accepted', confirmed: false });
	expect(mqtt.publish).toHaveBeenCalledWith(
		'zigbee2mqtt/trv/set',
		'{"system_mode":"heat"}',
		{ qos: 1 },
		expect.any(Function),
	);
});
