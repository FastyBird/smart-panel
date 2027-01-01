import { EventEmitter } from 'node:events';
import type { Socket } from 'socket.io';

import type { DisplayContentScopeService } from '../../dashboard/services/display-content-scope.service';
import { EventType as Devices } from '../../devices/devices.constants';
import type { DisplayDevicesService } from '../../devices/services/display-devices.service';
import { IntentType } from '../../intents/intents.constants';
import type { DisplayMessage } from '../../websocket/display-delivery';

import { intentSummary, securitySummary } from './display-live-selection';
import { DisplayLiveService } from './display-live.service';
import { DisplaySnapshotService, SnapshotInvalidated } from './display-snapshot.service';

describe('Display stream lifetime and private projections', () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('expires an unused ticket once, rejects a different token, and evicts the session on expiry', async () => {
		const transport = Object.assign(new EventEmitter(), { disconnect: jest.fn() });
		const socket = transport as unknown as Socket;
		const service = new DisplayLiveService(null, null, null, null);
		const frames: object[] = [];
		transport.on('display-scope', (frame: object) => frames.push(frame));
		service.prepare(socket);
		service.connect(socket, 'display', 'token', Date.now() + 60_000);
		let ticket: string;
		transport.emit('display-scope-start', {}, (ack: { stream_id: string }) => {
			ticket = ack.stream_id;
		});
		const principal = { displayId: 'display', tokenId: 'other', hashedToken: 'hash' };
		await expect(service.read(ticket, principal, {})).rejects.toBeInstanceOf(SnapshotInvalidated);
		jest.advanceTimersByTime(29_999);
		expect(frames).toHaveLength(0);
		jest.advanceTimersByTime(1);
		expect(frames).toEqual([{ stream_id: ticket, kind: 'invalidated', sequence: 1 }]);
		await expect(service.read(ticket, { ...principal, tokenId: 'token' }, {})).rejects.toBeInstanceOf(
			SnapshotInvalidated,
		);
		jest.advanceTimersByTime(30_000);
		expect(transport.disconnect).toHaveBeenCalledWith(true);
		service.onModuleDestroy();
		expect(jest.getTimerCount()).toBe(0);
	});

	it('releases superseded and disconnected waiters without starting another read', async () => {
		const transport = Object.assign(new EventEmitter(), { disconnect: jest.fn() });
		const socket = transport as unknown as Socket;
		let finish: () => void;
		const read = jest.fn(
			() =>
				new Promise<never>((_, reject) => {
					finish = () => reject(new SnapshotInvalidated());
				}),
		);
		const service = new DisplayLiveService(null, { read } as unknown as DisplaySnapshotService, null, null);
		service.prepare(socket);
		service.connect(socket, 'display', 'token', Date.now() + 60_000);
		const start = () => {
			let ticket: string;
			transport.emit('display-scope-start', {}, (ack: { stream_id: string }) => {
				ticket = ack.stream_id;
			});
			return service.read(ticket, { displayId: 'display', tokenId: 'token', hashedToken: 'hash' }, {});
		};
		const running = start();
		const superseded = start();
		const disconnected = start();
		await expect(superseded).rejects.toBeInstanceOf(SnapshotInvalidated);
		service.disconnect(socket);
		await expect(disconnected).rejects.toBeInstanceOf(SnapshotInvalidated);
		finish();
		await expect(running).rejects.toBeInstanceOf(SnapshotInvalidated);
		expect(read).toHaveBeenCalledTimes(1);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('releases a stalled read at its original deadline and activates a later ticket on the same socket', async () => {
		const transport = Object.assign(new EventEmitter(), { disconnect: jest.fn() });
		const socket = transport as unknown as Socket;
		const frames: object[] = [];
		transport.on('display-scope', (frame: object) => frames.push(frame));
		let late: () => void;
		let firstSignal: AbortSignal;
		const admitBoard = (admit: (...args: object[]) => void) => {
			admit(
				{
					views: [],
					summaries: {},
					content: { automations: [], scenes: [], pageIds: [], cardIds: [], tileIds: [], dataSourceIds: [] },
				},
				{ dependencies: [] },
				{
					revision: 'v1',
					spaces: [],
					devices: [],
					scenes: [],
					automations: [],
					weather: [],
					board: { id: 'board', showAnnouncements: true, announcements: [] },
				},
				{},
			);
		};
		const read = jest.fn(
			async (_principal: object, _options: object, admit: (...args: object[]) => void, signal: AbortSignal) => {
				if (!firstSignal) {
					firstSignal = signal;
					await new Promise<void>((resolve) => {
						late = resolve;
					});
				}
				admitBoard(admit);
				return { revision: 'v1' };
			},
		);
		const service = new DisplayLiveService(null, { read } as unknown as DisplaySnapshotService, null, null);
		service.prepare(socket);
		service.connect(socket, 'display', 'token', Date.now() + 60_000);
		const start = () => {
			let ticket: string;
			transport.emit('display-scope-start', {}, (ack: { stream_id: string }) => {
				ticket = ack.stream_id;
			});
			return service.read(ticket, { displayId: 'display', tokenId: 'token', hashedToken: 'hash' }, {});
		};
		const stalled = expect(start()).rejects.toBeInstanceOf(SnapshotInvalidated);
		jest.advanceTimersByTime(10_000);
		const next = start();
		jest.advanceTimersByTime(19_999);
		expect(read).toHaveBeenCalledTimes(1);
		jest.advanceTimersByTime(1);
		await stalled;
		expect(firstSignal.aborted).toBe(true);
		await expect(next).resolves.toEqual({ revision: 'v1' });
		late();
		await jest.advanceTimersByTimeAsync(1);
		expect(frames).toEqual([expect.objectContaining({ kind: 'ready' })]);
		service.publish({
			event: 'SpacesSignageInfoPanelPlugin.Announcement.Created',
			payload: { id: 'new', space_id: 'board' },
			metadata: { timestamp: 'now' },
		});
		expect(frames.at(-1)).toMatchObject({ kind: 'invalidated' });
		service.onModuleDestroy();
		expect(jest.getTimerCount()).toBe(0);
	});

	it('drops a Master read that finishes after the selection has been checked again', async () => {
		const transport = Object.assign(new EventEmitter(), { disconnect: jest.fn() });
		const socket = transport as unknown as Socket;
		const frames: object[] = [];
		transport.on('display-scope', (frame: object) => frames.push(frame));
		const scope = {
			views: ['master'],
			summaries: { master: { roomIds: ['kitchen'] } },
			content: { automations: [], scenes: [], pageIds: [], cardIds: [], tileIds: [], dataSourceIds: [] },
		};
		const read = (_principal: object, _options: object, admit: (...args: object[]) => void) =>
			admit(
				scope,
				{ dependencies: [] },
				{ revision: 'v1', spaces: [], devices: [], scenes: [], automations: [], weather: [] },
				{},
			);
		const resolve = jest.fn().mockResolvedValue(scope);
		let finish: () => void;
		const readMaster = jest
			.fn()
			.mockImplementationOnce(
				() =>
					new Promise((done) => {
						finish = () => done({ totalDevices: 3, onlineDevices: 2, rooms: [] });
					}),
			)
			.mockResolvedValue({ totalDevices: 4, onlineDevices: 3, rooms: [] });
		const service = new DisplayLiveService(
			null,
			{ read } as unknown as DisplaySnapshotService,
			{ resolve } as unknown as DisplayContentScopeService,
			{ readMaster } as unknown as DisplayDevicesService,
		);
		service.prepare(socket);
		service.connect(socket, 'display', 'token', Date.now() + 60_000);
		let ticket: string;
		transport.emit('display-scope-start', {}, (ack: { stream_id: string }) => {
			ticket = ack.stream_id;
		});
		await service.read(ticket, { displayId: 'display', tokenId: 'token', hashedToken: 'hash' }, {});
		const message = { payload: { id: 'outside' }, metadata: { timestamp: 'now' } };
		service.publish({ ...message, event: Devices.DEVICE_CONNECTION_CHANGED });
		await jest.advanceTimersByTimeAsync(500);
		expect(readMaster).toHaveBeenCalledTimes(1);
		service.publish({ ...message, event: Devices.DEVICE_CREATED });
		await jest.advanceTimersByTimeAsync(50);
		expect(resolve).toHaveBeenCalledTimes(1);
		finish();
		await jest.advanceTimersByTimeAsync(0);
		expect(frames).toHaveLength(1);
		await jest.advanceTimersByTimeAsync(1000);
		expect(readMaster).toHaveBeenCalledTimes(2);
		expect(frames).toHaveLength(2);
		expect(frames[1]).toMatchObject({
			sequence: 1,
			event: 'DisplayScope.Master',
			payload: { total_devices: 4, online_devices: 3 },
		});
		service.onModuleDestroy();
		expect(jest.getTimerCount()).toBe(0);
	});

	it('rechecks a ring when the overlay changes during eligibility lookup and never replays to a replacement', async () => {
		const transport = Object.assign(new EventEmitter(), { disconnect: jest.fn() });
		const socket = transport as unknown as Socket;
		const messages: DisplayMessage[] = [];
		transport.on('event', (message: DisplayMessage) => messages.push(message));
		const resolve = jest
			.fn()
			.mockResolvedValueOnce({ doorbellDeviceIds: ['bell'] })
			.mockResolvedValueOnce({ doorbellDeviceIds: null })
			.mockResolvedValue({ doorbellDeviceIds: ['bell'] });
		const devices = {
			doorbellInputs: jest.fn().mockResolvedValue(new Map([['event', { deviceId: 'bell', channelId: 'channel' }]])),
		};
		const service = new DisplayLiveService(
			null,
			null,
			{ resolve } as unknown as DisplayContentScopeService,
			devices as unknown as DisplayDevicesService,
		);
		service.prepare(socket);
		service.connect(socket, 'display', 'token', Date.now() + 60_000);
		const message = {
			event: Devices.CHANNEL_INPUT_OCCURRENCE,
			payload: {
				deviceId: 'bell',
				channelId: 'channel',
				propertyId: 'event',
				channelCategory: 'doorbell',
				sourceOccurrenceId: 'private',
			},
			metadata: { timestamp: 'now' },
		};
		service.publish(message);
		service.assignmentChanged({ id: 'display', doorbell_overlay: false });
		await jest.advanceTimersByTimeAsync(1);
		expect(resolve).toHaveBeenCalledTimes(2);
		expect(messages).toHaveLength(0);
		service.publish(message);
		await jest.advanceTimersByTimeAsync(1);
		expect(messages).toEqual([
			{
				...message,
				payload: { deviceId: 'bell', channelId: 'channel', propertyId: 'event', channelCategory: 'doorbell' },
			},
		]);
		service.publish({ ...message, payload: { ...message.payload, propertyId: 'forbidden' } });
		await jest.advanceTimersByTimeAsync(1);
		expect(messages).toHaveLength(1);
		service.publish(message);
		service.disconnect(socket);
		await jest.advanceTimersByTimeAsync(1);
		expect(messages).toHaveLength(1);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('preserves partial scene outcomes without revealing physical members or granting any new targets', () => {
		const result = intentSummary({
			intent_id: 'intent',
			type: IntentType.SCENE_RUN,
			status: 'completed_partial',
			targets: [{ scene_id: 'scene' }, { device_id: 'private' }],
			results: [{ device_id: 'private', status: 'failed', error: 'private' }],
			composites: [
				{
					id: 'composite',
					status: 'partial',
					children: [
						{ member_id: 'private', status: 'confirmed' },
						{ property_id: 'private', status: 'timed_out' },
					],
				},
			],
		});
		expect(result.composites).toEqual([
			{ id: 'composite', status: 'partial', children: [{ status: 'confirmed' }, { status: 'timed_out' }] },
		]);
		expect(JSON.stringify(result)).not.toContain('private');
		expect(result.status).toBe('completed_partial');
	});

	it('sends alerts without source identity or overview state on an alerts-only display', () => {
		const input = {
			armed_state: 'armed_home',
			has_critical_alert: true,
			active_alerts: [{ id: 'private', source_device_id: 'private', type: 'smoke', severity: 'critical' }],
		};
		expect(securitySummary(input, false)).toEqual({
			has_critical_alert: true,
			active_alerts: [{ type: 'smoke', severity: 'critical' }],
		});
		expect(securitySummary(input, true).armed_state).toBe('armed_home');
	});
});
