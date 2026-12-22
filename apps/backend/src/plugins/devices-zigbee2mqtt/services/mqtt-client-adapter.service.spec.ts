import * as mqtt from 'mqtt';
import { EventEmitter } from 'node:events';

import { Z2M_PUBLISH_TIMEOUT_MS } from '../devices-zigbee2mqtt.constants';
import { Z2mMqttConfig } from '../interfaces/zigbee2mqtt.interface';

import { Z2mMqttClientAdapterService } from './mqtt-client-adapter.service';

jest.mock('mqtt', () => ({ connect: jest.fn() }));

type PublishCallback = (error?: Error) => void;

class BrokerFixture extends EventEmitter {
	readonly connected = true;
	readonly publish = jest.fn<void, [string, string, unknown, PublishCallback]>();
	readonly subscribe = jest.fn();
	readonly end = jest.fn((_force: boolean, _options: unknown, done?: () => void) => done?.());
}

describe('Z2mMqttClientAdapterService', () => {
	const config = {
		host: 'localhost',
		port: 1883,
		baseTopic: 'zigbee2mqtt',
		cleanSession: true,
		keepalive: 60,
		connectTimeout: 30_000,
	} as Z2mMqttConfig;

	let broker: BrokerFixture;
	let adapter: Z2mMqttClientAdapterService;

	beforeEach(() => {
		jest.useFakeTimers();
		broker = new BrokerFixture();
		(mqtt.connect as jest.Mock).mockReturnValue(broker);
		adapter = new Z2mMqttClientAdapterService();
	});

	afterEach(() => {
		jest.clearAllTimers();
		jest.useRealTimers();
	});

	const connect = async (): Promise<void> => {
		const connecting = adapter.connect(config);
		await jest.advanceTimersByTimeAsync(0);
		broker.emit('connect');
		await connecting;
	};

	it.each([
		['a command', () => adapter.publishCommand('plug', { state: 'ON' })],
		['a state request', () => adapter.requestState('plug')],
		['permit join', () => adapter.setPermitJoin(60)],
	])('ends %s as failed when the broker never acknowledges it', async (label, send) => {
		await connect();

		const settled = jest.fn();
		void send().then(settled);

		await jest.advanceTimersByTimeAsync(Z2M_PUBLISH_TIMEOUT_MS - 1);
		expect(broker.publish).toHaveBeenCalledTimes(1);
		expect(settled).not.toHaveBeenCalled();

		await jest.advanceTimersByTimeAsync(1);
		expect(settled).toHaveBeenCalledWith(false);
		// Only a command is acknowledged by the device, and this one may have been delivered.
		expect(adapter.hasPendingCommands('plug')).toBe(label === 'a command');
	});

	it('reports the answer of the broker', async () => {
		await connect();

		broker.publish.mockImplementationOnce((_topic, _message, _options, callback) => callback());
		await expect(adapter.publishCommand('plug', { state: 'ON' })).resolves.toBe(true);

		broker.publish.mockImplementationOnce((_topic, _message, _options, callback) => callback(new Error('refused')));
		await expect(adapter.publishCommand('lamp', { state: 'ON' })).resolves.toBe(false);
		expect(adapter.hasPendingCommands('lamp')).toBe(false);
	});

	it('fails to connect when the broker closes the connection before accepting it', async () => {
		const failure = expect(adapter.connect(config)).rejects.toThrow('Connection closed');
		await jest.advanceTimersByTimeAsync(0);
		broker.emit('close');

		await failure;
		expect(adapter.isConnected()).toBe(false);
	});
});
