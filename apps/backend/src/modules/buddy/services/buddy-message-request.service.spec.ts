import { DataSource, QueryFailedError, Repository } from 'typeorm';

import { BUDDY_MESSAGE_REQUEST_TTL_MS, BuddyMessageRequestStatus } from '../buddy.constants';
import { BuddyIdempotencyKeyReusedException, BuddyMessageRequestFailedException } from '../buddy.exceptions';
import { BuddyMessageRequestEntity } from '../entities/buddy-message-request.entity';

import {
	BuddyMessageRequestService,
	hashBuddyAudioContent,
	hashBuddyMessageContent,
} from './buddy-message-request.service';

describe('BuddyMessageRequestService', () => {
	const NOW = 1_800_000_000_000;

	let dataSource: DataSource;
	let repository: Repository<BuddyMessageRequestEntity>;
	let service: BuddyMessageRequestService;
	let now: number;

	beforeEach(async () => {
		now = NOW;
		jest.spyOn(Date, 'now').mockImplementation(() => now);

		dataSource = new DataSource({
			type: 'sqlite',
			database: ':memory:',
			entities: [BuddyMessageRequestEntity],
			synchronize: true,
		});
		await dataSource.initialize();

		repository = dataSource.getRepository(BuddyMessageRequestEntity);
		service = new BuddyMessageRequestService(repository);
	});

	afterEach(async () => {
		jest.restoreAllMocks();
		await dataSource.destroy();
	});

	it('claims a new key as pending with expiresAt = now + BUDDY_MESSAGE_REQUEST_TTL_MS', async () => {
		await expect(service.claim('c-1', 'k-1', 'hello')).resolves.toEqual({ kind: 'new' });

		const row = await repository.findOneByOrFail({ conversationId: 'c-1', idempotencyKey: 'k-1' });

		expect(row.status).toBe(BuddyMessageRequestStatus.PENDING);
		expect(row.expiresAt).toBe(NOW + BUDDY_MESSAGE_REQUEST_TTL_MS);
		expect(row.contentHash).toBe(hashBuddyMessageContent('hello'));
	});

	it('reports a key that is still running as pending', async () => {
		await service.claim('c-1', 'k-1', 'hello');

		await expect(service.claim('c-1', 'k-1', 'hello')).resolves.toEqual({ kind: 'pending' });
	});

	it('reports two concurrent claims of one key as one new and one pending', async () => {
		const results = await Promise.all([service.claim('c-1', 'k-1', 'hello'), service.claim('c-1', 'k-1', 'hello')]);

		expect(results.map((result) => result.kind).sort()).toEqual(['new', 'pending']);
	});

	it('returns the assistant message id of a completed key', async () => {
		await service.claim('c-1', 'k-1', 'hello');
		await service.complete(dataSource.manager, 'c-1', 'k-1', 'm-2');

		await expect(service.claim('c-1', 'k-1', 'hello')).resolves.toEqual({
			kind: 'completed',
			assistantMessageId: 'm-2',
		});
	});

	it('does not overwrite a completed row when fail arrives late', async () => {
		await service.claim('c-1', 'k-1', 'hello');
		await service.complete(dataSource.manager, 'c-1', 'k-1', 'm-2');
		await service.fail('c-1', 'k-1', 500, true);

		await expect(service.claim('c-1', 'k-1', 'hello')).resolves.toEqual({
			kind: 'completed',
			assistantMessageId: 'm-2',
		});
	});

	it.each([true, false])('replays the status of a failed key, with actionsMayHaveRun=%s', async (actionsMayHaveRun) => {
		await service.claim('c-1', 'k-1', 'hello');
		await service.fail('c-1', 'k-1', 504, actionsMayHaveRun);

		await expect(service.claim('c-1', 'k-1', 'hello')).resolves.toEqual({
			kind: 'failed',
			status: 504,
			actionsMayHaveRun,
		});
	});

	it('rejects a key reused with different content', async () => {
		await service.claim('c-1', 'k-1', 'a');

		await expect(service.claim('c-1', 'k-1', 'b')).rejects.toBeInstanceOf(BuddyIdempotencyKeyReusedException);
	});

	it('rejects a key reused with content that differs only in surrounding whitespace', async () => {
		await service.claim('c-1', 'k-1', ' a ');

		await expect(service.claim('c-1', 'k-1', 'a')).rejects.toThrow(BuddyIdempotencyKeyReusedException);
	});

	it('rejects a key reused with content that differs only in an ill-formed character', async () => {
		await service.claim('c-1', 'k-1', '\ud800');

		await expect(service.claim('c-1', 'k-1', '\ufffd')).rejects.toThrow(BuddyIdempotencyKeyReusedException);
	});

	describe('deferred content', () => {
		const deferred = (hash: string) => ({ hash, resolve: jest.fn().mockResolvedValue('text') });

		it('stores and compares the hash it carries, without resolving it', async () => {
			const content = deferred(hashBuddyAudioContent(Buffer.from([1, 2, 3]), 'audio/wav'));

			await expect(service.claim('c-1', 'k-1', content)).resolves.toEqual({ kind: 'new' });
			await expect(service.claim('c-1', 'k-1', deferred(content.hash))).resolves.toEqual({ kind: 'pending' });

			const row = await repository.findOneByOrFail({ conversationId: 'c-1', idempotencyKey: 'k-1' });

			expect(row.contentHash).toBe(content.hash);
			expect(content.resolve).not.toHaveBeenCalled();
		});

		it('rejects a key reused with other audio', async () => {
			await service.claim('c-1', 'k-1', deferred(hashBuddyAudioContent(Buffer.from([1]), 'audio/wav')));

			await expect(
				service.claim('c-1', 'k-1', deferred(hashBuddyAudioContent(Buffer.from([2]), 'audio/wav'))),
			).rejects.toThrow(BuddyIdempotencyKeyReusedException);
		});

		it('rejects a key used for a text and then for audio', async () => {
			await service.claim('c-1', 'k-1', 'hello');

			await expect(
				service.claim('c-1', 'k-1', deferred(hashBuddyAudioContent(Buffer.from('hello', 'utf16le'), 'audio/wav'))),
			).rejects.toThrow(BuddyIdempotencyKeyReusedException);
		});
	});

	describe('hashBuddyAudioContent', () => {
		it('tells the same bytes of another audio format apart, whatever the case or parameters of the type', () => {
			const bytes = Buffer.from([1, 2, 3]);

			expect(hashBuddyAudioContent(bytes, 'audio/wav')).not.toBe(hashBuddyAudioContent(bytes, 'audio/webm'));
			expect(hashBuddyAudioContent(bytes, 'Audio/WebM; codecs=opus')).toBe(hashBuddyAudioContent(bytes, 'audio/webm'));
		});

		it('is the same for equal bytes and differs for other bytes', () => {
			expect(hashBuddyAudioContent(Buffer.from([1, 2, 3]), 'audio/wav')).toBe(
				hashBuddyAudioContent(Buffer.from([1, 2, 3]), 'audio/wav'),
			);
			expect(hashBuddyAudioContent(Buffer.from([1, 2, 3]), 'audio/wav')).not.toBe(
				hashBuddyAudioContent(Buffer.from([1, 2, 4]), 'audio/wav'),
			);
		});

		it('never equals the hash of a text with the same bytes', () => {
			expect(hashBuddyAudioContent(Buffer.from('hello', 'utf16le'), 'audio/wav')).not.toBe(
				hashBuddyMessageContent('hello'),
			);
		});
	});

	it('keeps keys of different conversations apart', async () => {
		await expect(service.claim('c-1', 'k', 'a')).resolves.toEqual({ kind: 'new' });
		await expect(service.claim('c-2', 'k', 'a')).resolves.toEqual({ kind: 'new' });
	});

	it('treats an expired key as new and prunes expired rows', async () => {
		await service.claim('c-1', 'k-1', 'hello');
		await service.complete(dataSource.manager, 'c-1', 'k-1', 'm-2');
		await service.claim('c-9', 'other', 'x');

		now = NOW + BUDDY_MESSAGE_REQUEST_TTL_MS;

		await expect(service.claim('c-1', 'k-1', 'hello')).resolves.toEqual({ kind: 'new' });
		await expect(repository.findOneBy({ conversationId: 'c-9', idempotencyKey: 'other' })).resolves.toBeNull();
	});

	it('keeps a key that expires later', async () => {
		await service.claim('c-1', 'k-1', 'hello');
		await service.complete(dataSource.manager, 'c-1', 'k-1', 'm-2');

		now = NOW + BUDDY_MESSAGE_REQUEST_TTL_MS - 1;

		await expect(service.claim('c-1', 'k-1', 'hello')).resolves.toEqual({
			kind: 'completed',
			assistantMessageId: 'm-2',
		});
	});

	it('marks pending rows failed with 500 on failInterrupted and leaves others alone', async () => {
		await service.claim('c-1', 'k-pending', 'a');
		await service.claim('c-1', 'k-done', 'b');
		await service.complete(dataSource.manager, 'c-1', 'k-done', 'm-2');

		await expect(service.failInterrupted()).resolves.toBe(1);

		await expect(service.claim('c-1', 'k-pending', 'a')).resolves.toEqual({
			kind: 'failed',
			status: 500,
			actionsMayHaveRun: true,
		});
		await expect(service.claim('c-1', 'k-done', 'b')).resolves.toEqual({
			kind: 'completed',
			assistantMessageId: 'm-2',
		});
	});

	it('removes the rows of one conversation', async () => {
		await service.claim('c-1', 'k-1', 'a');
		await service.claim('c-1', 'k-2', 'a');
		await service.claim('c-2', 'k-1', 'a');

		await service.removeForConversation(dataSource.manager, 'c-1');

		await expect(repository.count()).resolves.toBe(1);
		await expect(repository.findOneBy({ conversationId: 'c-2', idempotencyKey: 'k-1' })).resolves.not.toBeNull();
	});

	it('clears every row', async () => {
		await service.claim('c-1', 'k-1', 'a');
		await service.claim('c-2', 'k-1', 'a');

		await service.clear(dataSource.manager);

		await expect(repository.count()).resolves.toBe(0);
	});

	it('fails interrupted rows on application bootstrap', async () => {
		await service.claim('c-1', 'k-1', 'a');

		await service.onApplicationBootstrap();

		await expect(service.claim('c-1', 'k-1', 'a')).resolves.toEqual({
			kind: 'failed',
			status: 500,
			actionsMayHaveRun: true,
		});
	});

	it('leaves pending rows alone on bootstrap inside a CLI process', async () => {
		await service.claim('c-1', 'k-1', 'a');

		process.env.FB_CLI = 'on';

		try {
			await service.onApplicationBootstrap();
		} finally {
			delete process.env.FB_CLI;
		}

		await expect(service.claim('c-1', 'k-1', 'a')).resolves.toEqual({ kind: 'pending' });
	});

	it('rethrows a database error that is not a unique violation', async () => {
		const error = new QueryFailedError('INSERT', [], Object.assign(new Error('busy'), { code: 'SQLITE_BUSY' }));

		jest.spyOn(repository, 'insert').mockRejectedValueOnce(error);

		await expect(service.claim('c-1', 'k-1', 'a')).rejects.toBe(error);
	});

	it('gives the replayed failure the stored status and a fixed message', () => {
		const exception = new BuddyMessageRequestFailedException(503, false);

		expect(exception.getStatus()).toBe(503);
		expect(exception.message).toBe('The message could not be processed.');
	});

	// The HTTP exception filter sends the response of a 5xx as it is: a bare string is not a JSON body for the clients
	it('answers a replayed failure with a JSON object', () => {
		expect(new BuddyMessageRequestFailedException(504, true).getResponse()).toEqual({
			statusCode: 504,
			code: 'message-request-failed',
			message: 'The message could not be processed. Some of its actions may already have run.',
			actions_may_have_run: true,
		});
	});
});
