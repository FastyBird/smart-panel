import { once } from 'node:events';
import { WebSocket } from 'ws';

export type Frame = {
	kind?: string;
	event?: string;
	payload?: Record<string, unknown>;
	stream_id?: string;
	sequence?: number;
	revision?: string;
};

// Exercise Engine.IO and Socket.IO over loopback, including the actual handshake, ACKs and disconnects.
export class Client {
	readonly messages: Frame[] = [];
	readonly closed: Promise<unknown>;
	id: string;
	private readonly socket: WebSocket;
	private ack = 0;
	private readonly callbacks = new Map<number, (reply: unknown) => void>();

	constructor(
		port: string,
		readonly token: string,
		auth: object,
	) {
		this.socket = new WebSocket('ws://127.0.0.1:' + port + '/socket.io/?EIO=4&transport=websocket');
		this.closed = once(this.socket, 'close');
		this.socket.on('message', (bytes: Buffer) => {
			const packet = bytes.toString();
			if (packet.startsWith('0')) this.socket.send('40' + JSON.stringify({ token, ...auth }));
			else if (packet === '2') this.socket.send('3');
			else if (packet.startsWith('40')) {
				this.id = (JSON.parse(packet.slice(2)) as { sid: string }).sid;
				this.socket.emit('admission', true);
			} else if (packet.startsWith('44')) this.socket.emit('admission', false);
			else if (packet.startsWith('42')) {
				const [channel, message] = JSON.parse(packet.slice(2)) as [string, Frame];
				if (channel === 'event' || channel === 'display-scope') this.messages.push(message);
			} else if (packet.startsWith('43')) {
				const start = packet.indexOf('[');
				const id = Number(packet.slice(2, start));
				const [reply] = JSON.parse(packet.slice(start)) as unknown[];
				this.callbacks.get(id)?.(reply);
				this.callbacks.delete(id);
			}
		});
	}

	async admitted() {
		const [ok] = (await once(this.socket, 'admission')) as [boolean];
		return ok;
	}

	close() {
		this.socket.terminate();
	}

	call<T = unknown>(event: string, payload: object = {}): Promise<T> {
		const id = ++this.ack;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error('Missing ACK for ' + event)), 5000);
			this.callbacks.set(id, (reply) => {
				clearTimeout(timer);
				resolve(reply as T);
			});
			this.socket.send('42' + id + JSON.stringify([event, payload]));
		});
	}

	status() {
		return this.call<Frame | false>('display-scope-status');
	}

	async start() {
		const ticket = await this.call<Frame>('display-scope-start');
		expect(ticket).toEqual({ protocol: '1', stream_id: expect.any(String) as unknown });
		return ticket.stream_id;
	}

	events(event: string) {
		return this.messages.filter((frame) => frame.event === event);
	}

	async waitFor(ready: () => boolean) {
		const deadline = Date.now() + 5000;
		while (!ready()) {
			if (Date.now() >= deadline)
				throw new Error('Missing delivery. Received ' + this.messages.map((m) => m.event ?? m.kind).join(', '));
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
	}
}
