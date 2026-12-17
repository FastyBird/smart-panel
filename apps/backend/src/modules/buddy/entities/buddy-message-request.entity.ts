import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

import { BuddyMessageRequestStatus } from '../buddy.constants';

/**
 * Ledger of idempotent message sends, internal only (never part of an API response).
 */
@Entity('buddy_module_message_requests')
export class BuddyMessageRequestEntity {
	@PrimaryColumn({ type: 'varchar' })
	conversationId: string;

	@PrimaryColumn({ type: 'varchar' })
	idempotencyKey: string;

	@Column({ type: 'varchar' })
	contentHash: string;

	@Column({ type: 'varchar' })
	status: BuddyMessageRequestStatus;

	@Column({ type: 'varchar', nullable: true, default: null })
	assistantMessageId: string | null;

	@Column({ type: 'integer', nullable: true, default: null })
	errorStatus: number | null;

	/** A failed send may have run some of its actions, so sending the text again may repeat them */
	@Column({ type: 'boolean', default: false })
	actionsMayHaveRun: boolean;

	@Index('IDX_buddy_module_message_requests_expiresAt')
	@Column({ type: 'integer' })
	expiresAt: number;
}
