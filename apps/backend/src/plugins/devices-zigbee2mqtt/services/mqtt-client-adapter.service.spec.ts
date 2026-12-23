import * as mqtt from 'mqtt';
import { EventEmitter } from 'node:events';

import { Z2M_BRIDGE_ANSWER_TIMEOUT_MS, Z2M_PUBLISH_TIMEOUT_MS } from '../devices-zigbee2mqtt.constants';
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
		['a command', false, () => adapter.publishCommand('plug', { state: 'ON' })],
		['a state request', false, () => adapter.requestState('plug')],
	])('ends %s as %s when the broker never acknowledges it', async (label, outcome, send) => {
		await connect();

		const settled = jest.fn();
		void send().then(settled);

		await jest.advanceTimersByTimeAsync(Z2M_PUBLISH_TIMEOUT_MS - 1);
		expect(broker.publish).toHaveBeenCalledTimes(1);
		expect(settled).not.toHaveBeenCalled();

		await jest.advanceTimersByTimeAsync(1);
		expect(settled).toHaveBeenCalledWith(outcome);
		// Only a command is acknowledged by the device, and this one may have been delivered.
		expect(adapter.hasPendingCommands('plug')).toBe(label === 'a command');
	});

	describe('permit join', () => {
		const request = () => {
			const outcome = jest.fn();
			void adapter.setPermitJoin(0).then(outcome);
			const [topic, message] = broker.publish.mock.calls.at(-1);
			expect(topic).toBe('zigbee2mqtt/bridge/request/permit_join');
			const { transaction, ...body } = JSON.parse(message) as { transaction: string };
			expect(body).toEqual({ value: false, time: 0 });
			const answer = (payload: object) =>
				broker.emit('message', 'zigbee2mqtt/bridge/response/permit_join', Buffer.from(JSON.stringify(payload)), {});
			return { outcome, transaction, answer };
		};

		beforeEach(async () => {
			await connect();
			broker.publish.mockImplementation((_topic, _message, _options, callback) => callback());
		});

		it.each([
			['confirmed', { status: 'ok', data: { time: 0 } }],
			['refused', { status: 'error', error: 'Adapter failed', data: {} }],
		])('is %s by the answer of the bridge, not by the delivery', async (expected, payload) => {
			const { outcome, transaction, answer } = request();

			answer({ ...payload, transaction: 'of another client' });
			await jest.advanceTimersByTimeAsync(1_000);
			expect(outcome).not.toHaveBeenCalled();

			answer({ ...payload, transaction });
			await jest.advanceTimersByTimeAsync(0);
			expect(outcome).toHaveBeenCalledWith(expected);
		});

		it('stays unconfirmed without an answer or after a lost connection', async () => {
			const { outcome } = request();
			await jest.advanceTimersByTimeAsync(Z2M_BRIDGE_ANSWER_TIMEOUT_MS - 1);
			expect(outcome).not.toHaveBeenCalled();
			await jest.advanceTimersByTimeAsync(1);
			expect(outcome).toHaveBeenCalledWith('unconfirmed');

			const { outcome: interrupted } = request();
			broker.emit('close');
			await jest.advanceTimersByTimeAsync(0);
			expect(interrupted).toHaveBeenCalledWith('unconfirmed');
		});

		it('fails when the broker did not take it', async () => {
			broker.publish.mockImplementation((_topic, _message, _options, callback) => callback(new Error('refused')));

			await expect(adapter.setPermitJoin(60)).resolves.toBe('failed');
		});
	});

	it('waits for the broker only as long as the command allows', async () => {
		await connect();

		const settled = jest.fn();
		void adapter.publishCommand('plug', { state: 'ON' }, () => true, 1_000).then(settled);

		await jest.advanceTimersByTimeAsync(999);
		expect(settled).not.toHaveBeenCalled();
		await jest.advanceTimersByTimeAsync(1);
		expect(settled).toHaveBeenCalledWith(false);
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
