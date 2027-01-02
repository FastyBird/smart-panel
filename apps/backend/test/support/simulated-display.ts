import { performance as realTime } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { Socket, io } from 'socket.io-client';
import request from 'supertest';

import { EventType as DevicesEvent } from '../../src/modules/devices/devices.constants';
import { EventType as DisplaysEvent } from '../../src/modules/displays/displays.constants';
import { CommandResultDto } from '../../src/modules/websocket/dto/command-result.dto';
import { DEVICES_DISPLAY_TYPE } from '../../src/plugins/devices-display/devices-display.constants';
import { REPORT_EVENT } from '../../src/plugins/devices-display/display-capability-report';
import {
	DisplayCommandHeader,
	DisplayCommandStatus,
	EXECUTE_EVENT,
	READY_EVENT,
	RESULT_EVENT,
} from '../../src/plugins/devices-display/display-command';
import { TELEMETRY_EVENT } from '../../src/plugins/devices-display/display-telemetry-report';

const REFRESH_EVENT = 'DisplaysModule.DisplayCapabilities.Refresh';

export interface Observation {
	channel: string;
	property: string;
	value: number | boolean | string;
	unit: string | null;
	occurrence_id?: string;
}

interface Execution extends DisplayCommandHeader {
	command_id: string;
	order: number;
	channel: string;
	property: string;
	value: unknown;
	source: string;
	timeout_ms: number;
	deadline_ms: number;
}

export interface PanelProfile {
	address: string;
	audio: boolean;
	clockOffset: number;
	channels: { category: string; identifier?: string; properties?: object[]; removed?: boolean }[];
}

// Only I/O uses real time. Waiting for the next socket packet must never advance a sensor or command clock.
export async function until(ready: () => boolean, what: string): Promise<void> {
	const deadline = realTime.now() + 15000;
	while (!ready()) {
		if (realTime.now() >= deadline) throw new Error('Timed out waiting for ' + what);
		await delay(5);
	}
}

/** One pairing. Socket.IO reconnect and buffering are deliberately off, just like the hardware publisher. */
export class SimulatedDisplay {
	private readonly socket: Socket;
	private revision = 0;
	private sequence = 0;
	private acceptedAt: number;
	private receivedAt: number;
	private readyAt: number;
	private order = 0;
	private readonly inbox: { execution: Execution; received: number }[] = [];
	readonly updates: string[] = [];
	readonly unexpected: string[] = [];
	readonly refreshes: object[] = [];
	readonly applied = new Map<string, unknown>();

	private constructor(
		url: string,
		readonly id: string,
		token: string,
		readonly profile: PanelProfile,
	) {
		this.socket = io(url, {
			transports: ['websocket'],
			forceNew: true,
			reconnection: false,
			autoConnect: false,
			useNativeTimers: true,
			auth: { token },
		});
		this.socket.on('event', ({ event, payload }: { event: string; payload: Record<string, unknown> }) => {
			if (event === EXECUTE_EVENT) {
				this.inbox.push({ execution: payload as unknown as Execution, received: performance.now() });
			} else if (event === REFRESH_EVENT) {
				this.refreshes.push(payload);
			} else if (event === String(DisplaysEvent.DISPLAY_UPDATED)) {
				this.updates.push(payload.id as string);
			} else if (
				event === String(DevicesEvent.CHANNEL_PROPERTY_SAMPLE_ACCEPTED) ||
				event === String(DevicesEvent.CHANNEL_PROPERTY_SAMPLE_INVALIDATED)
			) {
				this.unexpected.push(event);
			}
		});
	}

	static async pair(url: string, profile: PanelProfile): Promise<SimulatedDisplay> {
		const registration = await request(url)
			.post('/modules/displays/register')
			.set('User-Agent', 'FastyBird Smart Panel')
			.send({
				data: {
					mac_address: profile.address,
					version: '1.0.0',
					screen_width: 800,
					screen_height: 480,
					audio_output_supported: profile.audio,
					audio_input_supported: profile.audio,
				},
			})
			.expect(201);
		const { display, access_token: token } = (
			registration.body as {
				data: { display: { id: string }; access_token: string };
			}
		).data;
		const me = await request(url)
			.get('/modules/displays/displays/me')
			.set('Authorization', 'Bearer ' + token)
			.expect(200);
		expect((me.body as { data: { id: string } }).data.id).toBe(display.id);
		return new SimulatedDisplay(url, display.id, token, profile);
	}

	async connect(): Promise<void> {
		try {
			await new Promise<void>((resolve, reject) => {
				this.socket.once('connect_error', reject);
				this.socket.once('connect', resolve);
				this.socket.connect();
			});
		} finally {
			this.socket.off('connect_error');
			this.socket.off('connect');
		}
		this.revision = this.sequence = this.order = 0;
		this.readyAt = undefined;
	}

	close(): void {
		this.socket.disconnect();
		this.inbox.length = 0;
	}

	get header(): DisplayCommandHeader {
		return { version: 1, display_id: this.id, session_id: this.socket.id, capability_sequence: this.revision };
	}

	get pending(): number {
		return this.inbox.length;
	}

	async send(event: string, payload: object) {
		if (!this.socket.connected) throw new Error('Cannot queue a display message offline');
		let ack: CommandResultDto;
		try {
			ack = (await this.socket.timeout(15000).emitWithAck('command', { event, payload })) as CommandResultDto;
		} catch (cause) {
			throw new Error(`No acknowledgement for ${event} on display ${this.id} (revision ${this.revision})`, { cause });
		}
		const result = ack.results?.find(({ handler }) => handler === DEVICES_DISPLAY_TYPE);
		if (ack.status !== 'ok' || !result) throw new Error('Missing display acknowledgement for ' + event);
		return result;
	}

	async declare(channels = this.profile.channels, transitMs = 0): Promise<void> {
		const { version, display_id, session_id } = this.header;
		const ack = await this.send(REPORT_EVENT, {
			version,
			display_id,
			session_id,
			sequence: ++this.revision,
			complete: true,
			channels,
		});
		expect(ack).toMatchObject({ success: true });
		const accepted = ack.data?.accepted_at;
		if (typeof accepted !== 'number' || !Number.isSafeInteger(accepted) || accepted <= 0) {
			throw new Error('Missing capability clock reference');
		}
		jest.advanceTimersByTime(transitMs);
		this.acceptedAt = accepted;
		this.receivedAt = this.localTime();
		this.sequence = 0;
		this.readyAt = undefined;
	}

	async ready(): Promise<void> {
		this.readyAt ??= performance.now();
		expect(await this.send(READY_EVENT, this.header)).toMatchObject({ success: true });
	}

	private localTime(): number {
		return Date.now() + this.profile.clockOffset;
	}

	capture(observation: Observation) {
		return {
			...this.header,
			...observation,
			sequence: ++this.sequence,
			quality: 'good',
			observed_at: this.acceptedAt + (this.localTime() - this.receivedAt),
		};
	}

	async report(observation: Observation): Promise<void> {
		expect(await this.send(TELEMETRY_EVENT, this.capture(observation))).toMatchObject({ success: true });
	}

	/** Consume exactly one delivered action, checking both clocks again at the point of execution. */
	async execute(status: DisplayCommandStatus | 'silent' = 'applied') {
		await until(() => this.pending > 0, 'Execute on ' + this.id);
		const { execution, received } = this.inbox.shift();
		expect(execution).toMatchObject({ ...this.header, order: ++this.order });
		expect(execution.timeout_ms).toBeGreaterThan(0);
		expect(execution.timeout_ms).toBeLessThanOrEqual(5000);
		expect(this.readyAt).toBeDefined();
		if (status === 'silent') return execution;
		const now = performance.now();
		if (now - this.readyAt >= execution.deadline_ms || now - received >= execution.timeout_ms) status = 'timed_out';
		if (status === 'applied') this.applied.set(execution.channel + '.' + execution.property, execution.value);
		expect(await this.result(execution.command_id, status)).toMatchObject({ success: true });
		return execution;
	}

	result(commandId: string, status: DisplayCommandStatus) {
		return this.send(RESULT_EVENT, { ...this.header, command_id: commandId, status });
	}
}
