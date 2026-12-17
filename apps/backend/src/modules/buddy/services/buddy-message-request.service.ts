import { createHash } from 'node:crypto';
import { EntityManager, LessThanOrEqual, QueryFailedError, Repository } from 'typeorm';

import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { BUDDY_MESSAGE_REQUEST_TTL_MS, BUDDY_MODULE_NAME, BuddyMessageRequestStatus } from '../buddy.constants';
import { BuddyIdempotencyKeyReusedException } from '../buddy.exceptions';
import { BuddyMessageRequestEntity } from '../entities/buddy-message-request.entity';

export type BuddyMessageRequestClaim =
	| { kind: 'new' }
	| { kind: 'completed'; assistantMessageId: string }
	| { kind: 'pending' }
	| { kind: 'failed'; status: number; actionsMayHaveRun: boolean };

/** A message whose text is known only once its key is claimed, such as the transcription of a recording */
export interface BuddyDeferredMessageContent {
	/** Compared with the stored hash when the key is sent again */
	hash: string;
	resolve: () => Promise<string>;
}

// As UTF-16: UTF-8 turns every lone surrogate into the same character
export const hashBuddyMessageContent = (content: string): string =>
	createHash('sha256').update(content, 'utf16le').digest('hex');

// The bytes, not their transcription, which may differ between two calls. The prefix keeps it apart from a text hash.
// The format is part of it: the STT provider reads the same bytes by their type, so another type is another request.
export const hashBuddyAudioContent = (audio: Buffer, mimeType: string): string =>
	`audio:${createHash('sha256')
		.update(`${mimeType.split(';')[0].trim().toLowerCase()}\n`)
		.update(audio)
		.digest('hex')}`;

const isUniqueViolation = (error: unknown): boolean =>
	error instanceof QueryFailedError &&
	(error.driverError as { code?: string } | undefined)?.code === 'SQLITE_CONSTRAINT';

@Injectable()
export class BuddyMessageRequestService implements OnApplicationBootstrap {
	private readonly logger = createExtensionLogger(BUDDY_MODULE_NAME, 'BuddyMessageRequestService');

	constructor(
		@InjectRepository(BuddyMessageRequestEntity)
		private readonly repository: Repository<BuddyMessageRequestEntity>,
	) {}

	/**
	 * Deletes expired rows, then inserts a pending row. A unique violation means the key exists already.
	 * Throws BuddyIdempotencyKeyReusedException when the stored content differs. A deferred content is not resolved.
	 */
	async claim(
		conversationId: string,
		idempotencyKey: string,
		content: string | BuddyDeferredMessageContent,
	): Promise<BuddyMessageRequestClaim> {
		await this.repository.delete({ expiresAt: LessThanOrEqual(Date.now()) });

		const contentHash = typeof content === 'string' ? hashBuddyMessageContent(content) : content.hash;

		// The row may vanish between the failed insert and the read, so the insert is tried twice.
		for (let attempt = 0; attempt < 2; attempt++) {
			try {
				await this.repository.insert({
					conversationId,
					idempotencyKey,
					contentHash,
					status: BuddyMessageRequestStatus.PENDING,
					assistantMessageId: null,
					errorStatus: null,
					expiresAt: Date.now() + BUDDY_MESSAGE_REQUEST_TTL_MS,
				});

				return { kind: 'new' };
			} catch (error) {
				if (!isUniqueViolation(error)) {
					throw error;
				}
			}

			const existing = await this.repository.findOneBy({ conversationId, idempotencyKey });

			if (!existing) {
				continue;
			}

			if (existing.contentHash !== contentHash) {
				throw new BuddyIdempotencyKeyReusedException();
			}

			if (existing.status === BuddyMessageRequestStatus.COMPLETED && existing.assistantMessageId) {
				return { kind: 'completed', assistantMessageId: existing.assistantMessageId };
			}

			if (existing.status === BuddyMessageRequestStatus.FAILED) {
				return {
					kind: 'failed',
					status: existing.errorStatus ?? 500,
					actionsMayHaveRun: existing.actionsMayHaveRun,
				};
			}

			return { kind: 'pending' };
		}

		return { kind: 'pending' };
	}

	/** Called inside the transaction that stores both messages. */
	async complete(
		manager: EntityManager,
		conversationId: string,
		idempotencyKey: string,
		assistantMessageId: string,
	): Promise<void> {
		await manager.update(
			BuddyMessageRequestEntity,
			{ conversationId, idempotencyKey },
			{ status: BuddyMessageRequestStatus.COMPLETED, assistantMessageId },
		);
	}

	async fail(
		conversationId: string,
		idempotencyKey: string,
		status: number,
		actionsMayHaveRun: boolean,
	): Promise<void> {
		await this.repository.update(
			{ conversationId, idempotencyKey, status: BuddyMessageRequestStatus.PENDING },
			{ status: BuddyMessageRequestStatus.FAILED, errorStatus: status, actionsMayHaveRun },
		);
	}

	/** pending -> failed (500). A restart ends every running send without storing it or what it had run by then. */
	async failInterrupted(): Promise<number> {
		const result = await this.repository.update(
			{ status: BuddyMessageRequestStatus.PENDING },
			{ status: BuddyMessageRequestStatus.FAILED, errorStatus: 500, actionsMayHaveRun: true },
		);

		return result.affected ?? 0;
	}

	/** Called inside the transaction that deletes the conversation. */
	async removeForConversation(manager: EntityManager, conversationId: string): Promise<void> {
		await manager.delete(BuddyMessageRequestEntity, { conversationId });
	}

	/** Called inside the transaction that clears the messages and conversations. */
	async clear(manager: EntityManager): Promise<void> {
		await manager.clear(BuddyMessageRequestEntity);
	}

	async onApplicationBootstrap(): Promise<void> {
		// A CLI process (openapi generation, migrations) is not the running backend: it must not end its sends.
		if (process.env.FB_CLI === 'on') {
			return;
		}

		const count = await this.failInterrupted();

		this.logger.debug(`Marked ${count} interrupted message request(s) as failed`);
	}
}
