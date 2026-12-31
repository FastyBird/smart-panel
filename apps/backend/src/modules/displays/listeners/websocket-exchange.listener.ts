import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger';
import { TokenOwnerType } from '../../auth/auth.constants';
import { WsClientDto } from '../../websocket/dto/ws-client.dto';
import { WsEventType } from '../../websocket/websocket.constants';
import { ConnectionState, DISPLAYS_MODULE_NAME, EventType } from '../displays.constants';
import { DisplayConnectionStateService } from '../services/display-connection-state.service';
import { DisplaysService } from '../services/displays.service';

interface PendingTransition {
	display: boolean;
	device: boolean;
	address?: string;
}

@Injectable()
export class WebsocketExchangeListener implements OnModuleDestroy {
	private readonly logger = createExtensionLogger(DISPLAYS_MODULE_NAME, 'WebsocketExchangeListener');
	private readonly retries = new Map<string, NodeJS.Timeout>();
	private readonly ipWrites = new Map<string, Promise<void>>();
	private destroyed = false;

	constructor(
		private readonly displaysService: DisplaysService,
		private readonly displayConnectionStateService: DisplayConnectionStateService,
		private readonly eventEmitter: EventEmitter2,
	) {}

	onModuleDestroy(): void {
		this.destroyed = true;
		for (const timer of this.retries.values()) clearTimeout(timer);
		this.retries.clear();
	}

	@OnEvent(WsEventType.CLIENT_CONNECTED)
	handleClientConnected(payload: WsClientDto): Promise<void> {
		return this.transition(payload, ConnectionState.CONNECTED);
	}

	@OnEvent(WsEventType.CLIENT_DISCONNECTED)
	handleClientDisconnected(payload: WsClientDto): Promise<void> {
		return this.transition(payload, ConnectionState.DISCONNECTED);
	}

	@OnEvent(WsEventType.CLIENT_LOST)
	handleClientLost(payload: WsClientDto): Promise<void> {
		return this.transition(payload, ConnectionState.LOST);
	}

	private async transition({ user, socketId, ipAddress }: WsClientDto, status: ConnectionState): Promise<void> {
		if (this.destroyed || user?.type !== 'token' || user.ownerType !== TokenOwnerType.DISPLAY || !user.id || !socketId)
			return;

		const id = user.id;
		const claimed = this.displayConnectionStateService.transition(id, socketId, status);
		if (!claimed) return;
		clearTimeout(this.retries.get(id));
		this.retries.delete(id);

		await this.reconcile(id, () => !this.destroyed && claimed(), {
			display: true,
			device: true,
			address: status === ConnectionState.CONNECTED && ipAddress !== 'unknown' ? ipAddress : undefined,
		});
	}

	private async updateDisplay(id: string, current: () => boolean, pending: PendingTransition): Promise<void> {
		const display = await this.displaysService.findOne(id);
		if (!current()) return;
		if (!display) {
			this.displayConnectionStateService.forgetSession(id);
			return;
		}

		await this.displayConnectionStateService.write(display, this.displayConnectionStateService.currentState(id));
		if (!current()) return;
		if (pending.address) {
			await this.updateIp(id, pending.address, current);
			pending.address = undefined;
			if (!current()) return;
		}

		const updated = await this.displaysService.findOne(id);
		if (!current()) return;
		if (!updated) {
			this.displayConnectionStateService.forgetSession(id);
			return;
		}
		this.eventEmitter.emit(EventType.DISPLAY_UPDATED, updated);
		pending.display = false;
	}

	// A newer socket can take over during a database write. Wait for that write
	// to settle, then let only the current socket persist its address.
	private async updateIp(id: string, address: string, current: () => boolean): Promise<void> {
		await this.ipWrites.get(id);
		if (this.destroyed || !current()) return;
		const write = this.displaysService.updateCurrentIpAddress(id, address);
		// The originating callback logs failures. A failed write must not block its successor.
		this.ipWrites.set(
			id,
			write.catch((): void => undefined),
		);
		try {
			await write;
		} finally {
			this.ipWrites.delete(id);
		}
	}

	// Keep the original session claim across retries. Replaying transition() would
	// reclaim an old socket or discard the disconnect of an already removed socket.
	private async reconcile(
		id: string,
		current: () => boolean,
		pending: PendingTransition,
		delayMs = 1000,
	): Promise<void> {
		if (pending.display && current()) {
			try {
				await this.updateDisplay(id, current, pending);
			} catch (error) {
				this.logger.warn(`Failed to update display connection ${id}`, (error as Error).stack);
			}
		}
		if (pending.device && current()) {
			try {
				await this.displaysService.reconcileDevice(id);
				pending.device = false;
			} catch (error) {
				this.logger.warn(`Failed to reconcile display device ${id}`, (error as Error).stack);
			}
		}
		if (!current() || (!pending.display && !pending.device)) return;
		const timer = setTimeout(() => {
			this.retries.delete(id);
			void this.reconcile(id, current, pending, Math.min(30000, delayMs * 2));
		}, delayMs);
		this.retries.set(id, timer.unref());
	}
}
