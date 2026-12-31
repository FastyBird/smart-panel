import { StorageService } from '../../storage/services/storage.service';
import { ConnectionState } from '../displays.constants';
import { DisplayEntity } from '../entities/displays.entity';

import { DisplayConnectionStateService } from './display-connection-state.service';

describe('DisplayConnectionStateService', () => {
	const display = Object.assign(new DisplayEntity(), { id: 'panel' });

	it('uses the first live write even when a pending history lookup returns no samples', async () => {
		let finish: (rows: unknown[]) => void;
		const query = jest.fn(() => new Promise<unknown[]>((resolve) => (finish = resolve)));
		const connections = new DisplayConnectionStateService({
			isConnected: () => true,
			query,
			writePoints: jest.fn(),
		} as unknown as StorageService);
		const pending = connections.readLatest(display);
		expect(query).toHaveBeenCalledTimes(1);
		await connections.write(display, ConnectionState.CONNECTED);
		finish([]);
		await expect(pending).resolves.toEqual({ online: true, status: ConnectionState.CONNECTED });
	});

	it('keeps availability separate from the current socket and never revives a superseded grant', () => {
		const connections = new DisplayConnectionStateService({} as StorageService);
		const { id } = display;
		const first = connections.transition(id, 'a', ConnectionState.CONNECTED);
		const grant = connections.currentSession(id);
		const second = connections.transition(id, 'b', ConnectionState.CONNECTED);
		expect(first()).toBe(false);
		expect(connections.currentSession(id)?.socketId).toBe('b');
		connections.transition(id, 'b', ConnectionState.DISCONNECTED);
		expect(second()).toBe(false);
		expect(connections.currentState(id)).toBe(ConnectionState.CONNECTED);
		expect(connections.currentSession(id)).toBeUndefined();
		expect(connections.transition(id, 'b', ConnectionState.LOST)).toBeNull();
		connections.transition(id, 'a', ConnectionState.CONNECTED);
		expect(connections.currentSession(id)).not.toBe(grant);
		connections.transition(id, 'a', ConnectionState.LOST);
		expect(connections.currentState(id)).toBe(ConnectionState.LOST);
	});

	it('does not disturb a pending new connection when an older socket closes and forgets all on removal', () => {
		const connections = new DisplayConnectionStateService({} as StorageService);
		const { id } = display;
		connections.transition(id, 'a', ConnectionState.CONNECTED);
		const current = connections.transition(id, 'b', ConnectionState.CONNECTED);
		const grant = connections.currentSession(id);
		expect(connections.transition(id, 'a', ConnectionState.LOST)).toBeNull();
		expect(current()).toBe(true);
		expect(connections.currentSession(id)).toBe(grant);
		connections.forgetSession(id);
		expect(current()).toBe(false);
		expect(connections.currentState(id)).toBe(ConnectionState.UNKNOWN);
		expect(connections.transition(id, 'b', ConnectionState.DISCONNECTED)).toBeNull();
	});
});
