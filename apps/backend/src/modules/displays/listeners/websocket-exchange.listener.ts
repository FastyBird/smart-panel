import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger';
import { TokenOwnerType } from '../../auth/auth.constants';
import { WsClientDto } from '../../websocket/dto/ws-client.dto';
import { WsEventType } from '../../websocket/websocket.constants';
import { ConnectionState, DISPLAYS_MODULE_NAME, EventType } from '../displays.constants';
import { DisplayConnectionStateService } from '../services/display-connection-state.service';
import { DisplaysService } from '../services/displays.service';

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
		const current = this.displayConnectionStateService.transition(id, socketId, status);
		if (!current) return;
		clearTimeout(this.retries.get(id));
		this.retries.delete(id);

		try {
			const display = await this.displaysService.findOne(id);
			if (!current()) return;
			if (!display) {
				this.displayConnectionStateService.forgetSession(id);
				return;
			}

			await this.displayConnectionStateService.write(display, this.displayConnectionStateService.currentState(id));
			if (!current()) return;
			if (status === ConnectionState.CONNECTED && ipAddress && ipAddress !== 'unknown') {
				await this.updateIp(id, ipAddress, current);
				if (!current()) return;
			}

			const updated = await this.displaysService.findOne(id);
			if (updated && current()) {
				this.eventEmitter.emit(EventType.DISPLAY_UPDATED, updated);
			}
		} catch (error) {
			const err = error as Error;
			this.logger.warn(`Failed to update display connection: ${err.message}`, err.stack);
		}
		await this.reconcile(id, current);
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

	// A stable socket may never emit another transition. Retry only the device
	// update, without publishing the display event or writing its IP again.
	private async reconcile(id: string, current: () => boolean, delayMs = 1000): Promise<void> {
		if (this.destroyed || !current()) return;
		try {
			await this.displaysService.reconcileDevice(id);
		} catch (error) {
			if (this.destroyed || !current()) return;
			this.logger.warn(`Failed to reconcile display device ${id}. Retrying in ${delayMs} ms.`, (error as Error).stack);
			const timer = setTimeout(() => {
				this.retries.delete(id);
				void this.reconcile(id, current, Math.min(30000, delayMs * 2));
			}, delayMs);
			this.retries.set(id, timer.unref());
		}
	}
}
