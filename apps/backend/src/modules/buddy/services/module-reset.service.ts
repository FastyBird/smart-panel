import { Repository } from 'typeorm';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { ShortIdMappingService } from '../../tools/services/short-id-mapping.service';
import { BUDDY_MODULE_NAME } from '../buddy.constants';
import { BuddyConversationEntity } from '../entities/buddy-conversation.entity';
import { BuddyMessageEntity } from '../entities/buddy-message.entity';
import { BuddySuggestionEntity } from '../entities/buddy-suggestion.entity';

import { BuddyMessageRequestService } from './buddy-message-request.service';

@Injectable()
export class BuddyModuleResetService {
	private readonly logger = createExtensionLogger(BUDDY_MODULE_NAME, 'BuddyModuleResetService');

	constructor(
		@InjectRepository(BuddyConversationEntity)
		private readonly conversationsRepository: Repository<BuddyConversationEntity>,
		private readonly shortIdMapping: ShortIdMappingService,
		private readonly messageRequests: BuddyMessageRequestService,
	) {}

	async reset(): Promise<{ success: boolean; reason?: string }> {
		this.logger.log('[RESET] Starting buddy module factory reset');
		// Fail closed at reset admission: a partial persistent reset must not leave
		// action references for conversations that may already have been deleted.
		this.shortIdMapping.clearAllScopes();

		try {
			// One transaction: conversations that stay keep their ledger too, so a repeated send still replays its reply
			await this.conversationsRepository.manager.transaction(async (manager) => {
				await this.messageRequests.clear(manager);
				// Delete messages first (foreign key to conversations)
				await manager.clear(BuddyMessageEntity);
				await manager.clear(BuddyConversationEntity);
				await manager.clear(BuddySuggestionEntity);
			});

			this.logger.log('[RESET] Buddy module factory reset completed successfully');

			return { success: true };
		} catch (error) {
			const err = error as Error;

			this.logger.error(`[RESET] Buddy module factory reset failed: ${err.message}`);

			return { success: false, reason: err.message };
		}
	}
}
