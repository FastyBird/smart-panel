import { DataSource } from 'typeorm';

import { ShortIdMappingService } from '../../tools/services/short-id-mapping.service';
import { BuddyMessageRequestStatus, MessageRole } from '../buddy.constants';
import { BuddyConversationEntity } from '../entities/buddy-conversation.entity';
import { BuddyMessageRequestEntity } from '../entities/buddy-message-request.entity';
import { BuddyMessageEntity } from '../entities/buddy-message.entity';
import { BuddySuggestionEntity } from '../entities/buddy-suggestion.entity';

import { BuddyMessageRequestService } from './buddy-message-request.service';
import { BuddyModuleResetService } from './module-reset.service';

describe('BuddyModuleResetService', () => {
	let dataSource: DataSource;
	let shortIdMapping: { clearAllScopes: jest.Mock };
	let service: BuddyModuleResetService;

	const counts = async (): Promise<Record<string, number>> => ({
		requests: await dataSource.getRepository(BuddyMessageRequestEntity).count(),
		messages: await dataSource.getRepository(BuddyMessageEntity).count(),
		conversations: await dataSource.getRepository(BuddyConversationEntity).count(),
		suggestions: await dataSource.getRepository(BuddySuggestionEntity).count(),
	});

	/** Makes the database refuse to delete any row of one table. */
	const refuseDeletes = (table: string): Promise<unknown> =>
		dataSource.query(
			`CREATE TRIGGER refuse_delete BEFORE DELETE ON ${table} BEGIN SELECT RAISE(ABORT, 'database unavailable'); END`,
		);

	beforeEach(async () => {
		dataSource = new DataSource({
			type: 'sqlite',
			database: ':memory:',
			entities: [BuddyConversationEntity, BuddyMessageEntity, BuddyMessageRequestEntity, BuddySuggestionEntity],
			synchronize: true,
		});
		await dataSource.initialize();

		await dataSource.getRepository(BuddyConversationEntity).insert({ id: 'c-1', title: 'Chat', spaceId: null });
		await dataSource
			.getRepository(BuddyMessageEntity)
			.insert({ id: 'm-1', conversationId: 'c-1', role: MessageRole.ASSISTANT, content: 'Hello' });
		await dataSource.getRepository(BuddyMessageRequestEntity).insert({
			conversationId: 'c-1',
			idempotencyKey: 'k-1',
			contentHash: 'hash',
			status: BuddyMessageRequestStatus.COMPLETED,
			assistantMessageId: 'm-1',
			errorStatus: null,
			expiresAt: Date.now() + 60_000,
		});

		shortIdMapping = { clearAllScopes: jest.fn() };
		service = new BuddyModuleResetService(
			dataSource.getRepository(BuddyConversationEntity),
			shortIdMapping as unknown as ShortIdMappingService,
			new BuddyMessageRequestService(dataSource.getRepository(BuddyMessageRequestEntity)),
		);
	});

	afterEach(async () => {
		await dataSource.destroy();
	});

	it('clears all Buddy data and the scoped action references', async () => {
		await expect(service.reset()).resolves.toEqual({ success: true });

		expect(await counts()).toEqual({ requests: 0, messages: 0, conversations: 0, suggestions: 0 });
		expect(shortIdMapping.clearAllScopes).toHaveBeenCalledTimes(1);
	});

	it.each(['buddy_module_messages', 'buddy_module_conversations'])(
		'keeps the message request ledger and the messages when clearing %s fails',
		async (table) => {
			await refuseDeletes(table);

			const result = await service.reset();

			expect(result.success).toBe(false);
			expect(result.reason).toContain('database unavailable');
			expect(await counts()).toEqual({ requests: 1, messages: 1, conversations: 1, suggestions: 0 });
		},
	);

	it('clears scoped references before a persistent reset can fail', async () => {
		await refuseDeletes('buddy_module_messages');

		await expect(service.reset()).resolves.toMatchObject({ success: false });
		expect(shortIdMapping.clearAllScopes).toHaveBeenCalledTimes(1);
	});
});
