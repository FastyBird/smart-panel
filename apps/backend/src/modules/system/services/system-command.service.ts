import { v4 as uuid } from 'uuid';

import { Injectable, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger';
import { AppInstanceHolder } from '../../../common/services/app-instance-holder.service';
import { TokenOwnerType } from '../../auth/auth.constants';
import { TokensService } from '../../auth/services/tokens.service';
import { DISPLAY_CREDENTIALS_CHANGED, DeploymentMode } from '../../displays/displays.constants';
import { DisplaysService } from '../../displays/services/displays.service';
import { PermitJoinService } from '../../displays/services/permit-join.service';
import { ManagedServiceManagerService } from '../../extensions/services/managed-service-manager.service';
import { PlatformNotSupportedException } from '../../platform/platform.exceptions';
import { PlatformService } from '../../platform/services/platform.service';
import { ClientUserDto } from '../../websocket/dto/client-user.dto';
import { EventType, SYSTEM_MODULE_NAME } from '../system.constants';

import { FactoryResetRegistryService } from './factory-reset-registry.service';

/**
 * The answer of a factory reset request. A reset that started names its `operation_id` (the one in its events), so
 * the client that asked can tell its own reset's answer from a refusal, which names none.
 */
export interface FactoryResetResult {
	success: boolean;
	reason?: string;
	data?: { operation_id: string };
}

@Injectable()
export class SystemCommandService implements OnModuleInit {
	private readonly logger = createExtensionLogger(SYSTEM_MODULE_NAME, 'SystemCommandService');

	private displaysService!: DisplaysService;
	private permitJoinService!: PermitJoinService;

	/**
	 * A factory reset runs. Only one runs at a time, so a client tracks one reset; a second request meanwhile is
	 * refused and sends no events. Each reset's events and answer carry its own `operation_id`.
	 */
	private factoryResetRunning = false;

	constructor(
		private readonly moduleRef: ModuleRef,
		private readonly factoryResetRegistry: FactoryResetRegistryService,
		private readonly managedServiceManager: ManagedServiceManagerService,
		private readonly platformService: PlatformService,
		private readonly tokensService: TokensService,
		private readonly eventEmitter: EventEmitter2,
		private readonly appInstanceHolder: AppInstanceHolder,
	) {}

	onModuleInit() {
		this.displaysService = this.moduleRef.get(DisplaysService, { strict: false });
		this.permitJoinService = this.moduleRef.get(PermitJoinService, { strict: false });
	}

	async reboot(user: ClientUserDto): Promise<{ success: boolean; reason?: string }> {
		try {
			this.eventEmitter.emit(EventType.SYSTEM_REBOOT, {
				triggered_by: user.id,
				status: 'processing',
			});

			await this.platformService.reboot();

			this.eventEmitter.emit(EventType.SYSTEM_REBOOT, {
				triggered_by: user.id,
				status: 'ok',
			});

			return {
				success: true,
			};
		} catch (error) {
			if (error instanceof PlatformNotSupportedException) {
				this.eventEmitter.emit(EventType.SYSTEM_REBOOT, {
					triggered_by: user.id,
					status: 'err',
					reason: 'not supported',
				});

				return {
					success: false,
					reason: 'This action is not supported by this platform',
				};
			}

			this.eventEmitter.emit(EventType.SYSTEM_REBOOT, {
				triggered_by: user.id,
				status: 'err',
				reason: 'unknown',
			});

			return {
				success: false,
				reason: 'Unknown error',
			};
		}
	}

	async powerOff(user: ClientUserDto): Promise<{ success: boolean; reason?: string }> {
		try {
			this.eventEmitter.emit(EventType.SYSTEM_POWER_OFF, {
				triggered_by: user.id,
				status: 'processing',
			});

			await this.platformService.powerOff();

			this.eventEmitter.emit(EventType.SYSTEM_POWER_OFF, {
				triggered_by: user.id,
				status: 'ok',
			});

			return {
				success: true,
			};
		} catch (error) {
			if (error instanceof PlatformNotSupportedException) {
				this.eventEmitter.emit(EventType.SYSTEM_POWER_OFF, {
					triggered_by: user.id,
					status: 'err',
					reason: 'not supported',
				});

				return {
					success: false,
					reason: 'This action is not supported by this platform',
				};
			}

			this.eventEmitter.emit(EventType.SYSTEM_POWER_OFF, {
				triggered_by: user.id,
				status: 'err',
				reason: 'unknown',
			});

			return {
				success: false,
				reason: 'Unknown error',
			};
		}
	}

	async restartService(user: ClientUserDto): Promise<{ success: boolean; reason?: string }> {
		this.logger.log('[SYSTEM] Service restart requested — performing graceful shutdown');

		try {
			this.eventEmitter.emit(EventType.SYSTEM_SERVICE_RESTART, {
				triggered_by: user.id,
				status: 'processing',
			});

			// Give the WebSocket event time to propagate before shutting down
			await new Promise((resolve) => setTimeout(resolve, 500));

			const app = this.appInstanceHolder.getApp();

			await app.close();
		} catch (error) {
			this.logger.warn(`Error during graceful shutdown: ${(error as Error).message}`);
		}

		// Exit with code 0 so systemd (Restart=always) restarts the process
		// without incrementing the failure counter toward StartLimitBurst.
		// Note: process.exit() terminates the process — the return below is unreachable
		// but satisfies the command handler interface contract.
		process.exit(0);

		return { success: true };
	}

	async factoryReset(user: ClientUserDto): Promise<FactoryResetResult> {
		if (this.factoryResetRunning) {
			return {
				success: false,
				reason: 'A factory reset is already running',
			};
		}

		this.factoryResetRunning = true;

		try {
			return await this.runFactoryReset(user);
		} finally {
			this.factoryResetRunning = false;
		}
	}

	private async runFactoryReset(user: ClientUserDto): Promise<FactoryResetResult> {
		// Names this reset in all of its events, so a client can tell a late result of an earlier reset from the
		// result of the one that runs now.
		const operationId = uuid();

		try {
			this.eventEmitter.emit(EventType.SYSTEM_FACTORY_RESET, {
				operation_id: operationId,
				triggered_by: user.id,
				status: 'processing',
			});

			// In gateway modes (standalone/combined), notify all connected displays to factory reset
			const deploymentMode = this.permitJoinService.getDeploymentMode();

			if (deploymentMode !== DeploymentMode.ALL_IN_ONE) {
				await this.cascadeFactoryResetToDisplays(user);
			}

			// Stop all managed services before wiping data
			await this.managedServiceManager.stopAllServices();

			// Sort seeders by priority (lower first)
			const handlers = this.factoryResetRegistry.get().sort((a, b) => a.priority - b.priority);

			for (const { name, handler } of handlers) {
				const result = await handler();

				if (!result?.success) {
					this.logger.error(`Reset handler "${name}" failed: ${result?.reason}`);

					// Every client saw 'processing', not only the one that gets this answer: each needs the end.
					this.eventEmitter.emit(EventType.SYSTEM_FACTORY_RESET, {
						operation_id: operationId,
						triggered_by: user.id,
						status: 'err',
						reason: result?.reason ?? 'handler failed',
					});

					return {
						success: false,
						reason: result?.reason ?? `Factory reset failed in handler: ${name}`,
						data: { operation_id: operationId },
					};
				}
			}

			this.eventEmitter.emit(EventType.SYSTEM_FACTORY_RESET, {
				operation_id: operationId,
				triggered_by: user.id,
				status: 'ok',
			});

			// Reboot is best-effort — the reset already succeeded at this point
			try {
				await this.platformService.reboot();
			} catch (rebootError) {
				if (rebootError instanceof PlatformNotSupportedException) {
					this.logger.warn('Reboot not supported on this platform after factory reset');
				} else {
					this.logger.warn(`Failed to reboot after factory reset: ${(rebootError as Error).message}`);
				}
			}

			return {
				success: true,
				data: { operation_id: operationId },
			};
		} catch (error) {
			this.eventEmitter.emit(EventType.SYSTEM_FACTORY_RESET, {
				operation_id: operationId,
				triggered_by: user.id,
				status: 'err',
				reason: 'unknown',
			});

			return {
				success: false,
				reason: error instanceof Error ? error.message : 'Unknown error',
				data: { operation_id: operationId },
			};
		}
	}

	private async cascadeFactoryResetToDisplays(user: ClientUserDto): Promise<void> {
		try {
			const displays = await this.displaysService.findAll();

			this.logger.log(`Cascading factory reset to ${displays.length} connected displays`);

			for (const display of displays) {
				// Notify each display to factory reset
				this.eventEmitter.emit(EventType.DISPLAY_FACTORY_RESET, {
					display_id: display.id,
					triggered_by: user.id,
					status: 'processing',
				});

				// Revoke display tokens
				await this.tokensService.revokeByOwnerId(display.id, TokenOwnerType.DISPLAY);
				this.eventEmitter.emit(DISPLAY_CREDENTIALS_CHANGED, { id: display.id });
			}
		} catch (error) {
			const err = error as Error;

			this.logger.error(`Failed to cascade factory reset to displays: ${err.message}`);
		}
	}
}
