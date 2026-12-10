import { Injectable } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger';
import { EventType as ConfigEventType } from '../../config/config.constants';
import { EXTENSIONS_MODULE_NAME, EventType, ExtensionUpdatedEventPayload } from '../extensions.constants';
import { ExtensionNotFoundException } from '../extensions.exceptions';
import { ExtensionsService } from '../services/extensions.service';

/**
 * Announces the enabled state of a toggleable extension after any module or plugin config write.
 *
 * Listeners run synchronously inside the config write, so this must never throw.
 */
@Injectable()
export class ExtensionStateListener {
	private readonly logger = createExtensionLogger(EXTENSIONS_MODULE_NAME, 'ExtensionStateListener');

	constructor(
		private readonly extensionsService: ExtensionsService,
		private readonly eventEmitter: EventEmitter2,
	) {}

	@OnEvent(ConfigEventType.CONFIG_UPDATED)
	onConfigUpdated(event?: { source?: string; type?: string }): void {
		const source = event?.source;

		if ((event?.type !== 'module' && event?.type !== 'plugin') || typeof source !== 'string' || source === '') {
			return;
		}

		try {
			const extension = this.extensionsService.findOne(source);

			if (!extension.canToggleEnabled) {
				return;
			}

			const payload: ExtensionUpdatedEventPayload = {
				type: extension.type,
				kind: extension.kind,
				enabled: extension.enabled,
			};

			this.eventEmitter.emit(EventType.EXTENSION_UPDATED, payload);
		} catch (error) {
			if (error instanceof ExtensionNotFoundException) {
				this.logger.debug(`No registered extension for config source=${source}`);

				return;
			}

			this.logger.warn(`Failed to announce extension state source=${source}`);
		}
	}
}
