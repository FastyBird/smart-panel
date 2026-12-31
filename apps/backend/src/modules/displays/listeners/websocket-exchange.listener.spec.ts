import { EventEmitter2 } from '@nestjs/event-emitter';

import { TokenOwnerType } from '../../auth/auth.constants';
import { StorageService } from '../../storage/services/storage.service';
import { WsClientDto } from '../../websocket/dto/ws-client.dto';
import { ConnectionState, EventType } from '../displays.constants';
import { DisplayEntity } from '../entities/displays.entity';
import { DisplayConnectionStateService } from '../services/display-connection-state.service';
import { DisplaysService } from '../services/displays.service';

import { WebsocketExchangeListener } from './websocket-exchange.listener';

describe('Display socket reconciliation', () => {
	const id = 'panel';
	const socket = {
		socketId: 'socket',
		user: { id, type: 'token', ownerType: TokenOwnerType.DISPLAY },
		ipAddress: '192.0.2.1',
	} as WsClientDto;
	const create = () => {
		const connections = new DisplayConnectionStateService({ isConnected: () => false } as StorageService);
		const reconcileDevice = jest.fn().mockResolvedValue(undefined);
		const displays = {
			findOne: jest.fn().mockResolvedValue({ id }),
			updateCurrentIpAddress: jest.fn().mockResolvedValue(undefined),
			reconcileDevice,
		};
		const events = new EventEmitter2();
		const emit = jest.spyOn(events, 'emit');
		const listener = new WebsocketExchangeListener(displays as unknown as DisplaysService, connections, events);
		return { listener, connections, displays, reconcileDevice, emit };
	};

	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it.each([true, false])(
		'serializes socket IP writes and skips superseded ones (first succeeds: %s)',
		async (success) => {
			const { listener, displays, emit } = create();
			let release: () => void;
			const pending = new Promise<void>((resolve) => {
				release = resolve;
			});
			displays.updateCurrentIpAddress.mockImplementationOnce(async () => {
				await pending;
				if (!success) throw new Error('address write failed');
			});
			const first = listener.handleClientConnected(socket);
			await jest.advanceTimersByTimeAsync(0);
			const next = listener.handleClientConnected({ ...socket, socketId: 'next', ipAddress: '192.0.2.2' });
			await jest.advanceTimersByTimeAsync(0);
			const last = listener.handleClientConnected({ ...socket, socketId: 'last', ipAddress: '192.0.2.3' });
			await jest.advanceTimersByTimeAsync(0);
			expect(displays.updateCurrentIpAddress.mock.calls).toEqual([[id, socket.ipAddress]]);
			release();
			await Promise.all([first, next, last]);
			expect(displays.updateCurrentIpAddress.mock.calls).toEqual([
				[id, socket.ipAddress],
				[id, '192.0.2.3'],
			]);
			expect(emit).toHaveBeenCalledTimes(1);
		},
	);

	it('repairs a stable socket with backoff without repeating the display event or IP write', async () => {
		const { listener, displays, reconcileDevice, emit } = create();
		const error = new Error('device storage unavailable');
		reconcileDevice.mockRejectedValueOnce(error).mockRejectedValueOnce(error);
		await listener.handleClientConnected(socket);
		expect(reconcileDevice).toHaveBeenCalledTimes(1);
		await jest.advanceTimersByTimeAsync(1000);
		expect(reconcileDevice).toHaveBeenCalledTimes(2);
		await jest.advanceTimersByTimeAsync(1999);
		expect(reconcileDevice).toHaveBeenCalledTimes(2);
		await jest.advanceTimersByTimeAsync(1);
		expect(reconcileDevice).toHaveBeenCalledTimes(3);
		expect(displays.updateCurrentIpAddress).toHaveBeenCalledTimes(1);
		expect(emit).toHaveBeenCalledTimes(1);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('repairs the cached state and event after a failed disconnect lookup without replaying device work', async () => {
		const { listener, connections, displays, reconcileDevice, emit } = create();
		await listener.handleClientConnected(socket);
		displays.findOne.mockRejectedValueOnce(new Error('lookup unavailable'));
		await listener.handleClientDisconnected(socket);
		const display = Object.assign(new DisplayEntity(), { id });
		expect((await connections.readLatest(display)).online).toBe(true);
		expect(reconcileDevice).toHaveBeenCalledTimes(2);
		await jest.advanceTimersByTimeAsync(1000);
		expect(await connections.readLatest(display)).toEqual({
			online: false,
			status: ConnectionState.DISCONNECTED,
		});
		expect(emit).toHaveBeenCalledTimes(2);
		expect(emit).toHaveBeenLastCalledWith(EventType.DISPLAY_UPDATED, { id });
		expect(reconcileDevice).toHaveBeenCalledTimes(2);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('retries failed IP and reload steps without repeating a successful address write', async () => {
		const { listener, displays, reconcileDevice, emit } = create();
		displays.updateCurrentIpAddress.mockRejectedValueOnce(new Error('address write failed'));
		reconcileDevice.mockRejectedValueOnce(new Error('device unavailable'));
		await listener.handleClientConnected(socket);
		displays.findOne.mockResolvedValueOnce({ id }).mockRejectedValueOnce(new Error('reload failed'));
		await jest.advanceTimersByTimeAsync(1000);
		expect(displays.updateCurrentIpAddress).toHaveBeenCalledTimes(2);
		expect(emit).not.toHaveBeenCalled();
		await jest.advanceTimersByTimeAsync(2000);
		expect(displays.updateCurrentIpAddress).toHaveBeenCalledTimes(2);
		expect(reconcileDevice).toHaveBeenCalledTimes(2);
		expect(emit).toHaveBeenCalledTimes(1);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('never restores an old address when a fresh socket supersedes a pending display retry', async () => {
		const { listener, displays, emit } = create();
		displays.updateCurrentIpAddress.mockRejectedValueOnce(new Error('address write failed'));
		await listener.handleClientConnected(socket);
		expect(jest.getTimerCount()).toBe(1);
		await listener.handleClientConnected({ ...socket, socketId: 'new', ipAddress: '192.0.2.2' });
		await jest.advanceTimersByTimeAsync(30000);
		expect(displays.updateCurrentIpAddress.mock.calls).toEqual([
			[id, socket.ipAddress],
			[id, '192.0.2.2'],
		]);
		expect(emit).toHaveBeenCalledTimes(1);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('repairs a disconnect and abandons retries for a superseded socket', async () => {
		const { listener, reconcileDevice } = create();
		reconcileDevice.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
		await listener.handleClientConnected(socket);
		await listener.handleClientDisconnected(socket);
		expect(jest.getTimerCount()).toBe(1);
		await jest.advanceTimersByTimeAsync(1000);
		expect(reconcileDevice).toHaveBeenCalledTimes(3);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('ignores a pending retry after removal', async () => {
		const { listener, connections, reconcileDevice } = create();
		reconcileDevice.mockRejectedValue(new Error('offline'));
		await listener.handleClientConnected(socket);
		connections.forgetSession(id);
		await jest.advanceTimersByTimeAsync(60000);
		expect(reconcileDevice).toHaveBeenCalledTimes(1);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('cancels retries at shutdown even when the last write is still in flight', async () => {
		const { listener, reconcileDevice } = create();
		reconcileDevice.mockRejectedValueOnce(new Error('offline'));
		await listener.handleClientConnected(socket);
		expect(jest.getTimerCount()).toBe(1);
		reconcileDevice.mockImplementationOnce(() => {
			listener.onModuleDestroy();
			return Promise.reject(new Error('shutdown'));
		});
		await listener.handleClientConnected({ ...socket, socketId: 'other', user: { ...socket.user, id: 'other' } });
		expect(jest.getTimerCount()).toBe(0);
	});
});
