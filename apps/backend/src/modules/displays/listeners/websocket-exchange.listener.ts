import { Injectable } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger';
import { TokenOwnerType } from '../../auth/auth.constants';
import { WsClientDto } from '../../websocket/dto/ws-client.dto';
import { WsEventType } from '../../websocket/websocket.constants';
import { ConnectionState, DISPLAYS_MODULE_NAME, EventType } from '../displays.constants';
import { DisplayConnectionStateService } from '../services/display-connection-state.service';
import { DisplaysService } from '../services/displays.service';

@Injectable()
export class WebsocketExchangeListener {
	private readonly logger = createExtensionLogger(DISPLAYS_MODULE_NAME, 'WebsocketExchangeListener');

	constructor(
		private readonly displaysService: DisplaysService,
		private readonly displayConnectionStateService: DisplayConnectionStateService,
		private readonly eventEmitter: EventEmitter2,
	) {}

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
		if (user?.type !== 'token' || user.ownerType !== TokenOwnerType.DISPLAY || !user.id || !socketId) return;

		const id = user.id;
		const current = this.displayConnectionStateService.transition(id, socketId, status);
		if (!current) return;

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
				await this.displaysService.updateCurrentIpAddress(id, ipAddress);
			}

			const updated = await this.displaysService.findOne(id);
			if (updated && current()) {
				this.eventEmitter.emit(EventType.DISPLAY_UPDATED, updated);
				await this.displaysService.reconcileDevice(id);
			}
		} catch (error) {
			const err = error as Error;
			this.logger.warn(`Failed to update display connection: ${err.message}`, err.stack);
		}
	}
}
