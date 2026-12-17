import { validate as uuidValidate, version as uuidVersion } from 'uuid';

import { BuddyMessageRequestFailedException } from './buddy.exceptions';
import {
	getBuddyPlatformMessageKey,
	getLocalTimeOfDay,
	getSendFailureReply,
	runSingleFlight,
	sendBuddyPlatformMessage,
	toMinuteOfDay,
} from './buddy.utils';
import { BuddyConversationService } from './services/buddy-conversation.service';
import { FakeIdempotentConversationService } from './testing/fake-idempotent-conversation.helper';

const asConversationService = (fake: FakeIdempotentConversationService): BuddyConversationService =>
	fake as unknown as BuddyConversationService;

describe('getBuddyPlatformMessageKey', () => {
	it('gives the same UUID v5 for the same platform message', () => {
		const key = getBuddyPlatformMessageKey('telegram', 42, 1001, 7);

		expect(getBuddyPlatformMessageKey('telegram', 42, 1001, 7)).toBe(key);
		expect(uuidValidate(key)).toBe(true);
		expect(uuidVersion(key)).toBe(5);
	});

	it('gives a different key for another platform, chat or message', () => {
		const key = getBuddyPlatformMessageKey('telegram', 42, 1001, 7);

		expect(getBuddyPlatformMessageKey('discord', 42, 1001, 7)).not.toBe(key);
		expect(getBuddyPlatformMessageKey('telegram', 43, 1001, 7)).not.toBe(key);
		expect(getBuddyPlatformMessageKey('telegram', 42, 1002, 7)).not.toBe(key);
		expect(getBuddyPlatformMessageKey('telegram', 42, 1001, 8)).not.toBe(key);
	});

	it('does not confuse ids that contain the separator', () => {
		expect(getBuddyPlatformMessageKey('whatsapp', 'a:b', 'c')).not.toBe(
			getBuddyPlatformMessageKey('whatsapp', 'a', 'b:c'),
		);
	});
});

describe('runSingleFlight', () => {
	it('runs concurrent calls for one key once and gives them the same result', async () => {
		const inFlight = new Map<string, Promise<string>>();
		let release = (): void => {};
		const task = jest.fn(
			() =>
				new Promise<string>((resolve) => {
					release = () => resolve('conv-1');
				}),
		);

		const first = runSingleFlight(inFlight, 'chat-1', task);
		const second = runSingleFlight(inFlight, 'chat-1', task);

		await new Promise((resolve) => setImmediate(resolve));

		expect(inFlight.size).toBe(1);

		release();

		await expect(Promise.all([first, second])).resolves.toEqual(['conv-1', 'conv-1']);
		expect(task).toHaveBeenCalledTimes(1);
		expect(inFlight.size).toBe(0);
	});

	it('runs different keys independently', async () => {
		const inFlight = new Map<string, Promise<string>>();

		await expect(
			Promise.all([
				runSingleFlight(inFlight, 'chat-1', () => Promise.resolve('conv-1')),
				runSingleFlight(inFlight, 'chat-2', () => Promise.resolve('conv-2')),
			]),
		).resolves.toEqual(['conv-1', 'conv-2']);
	});

	it('clears the key after a failure, so the next call runs again', async () => {
		const inFlight = new Map<string, Promise<string>>();

		await expect(runSingleFlight(inFlight, 'chat-1', () => Promise.reject(new Error('db down')))).rejects.toThrow(
			'db down',
		);
		expect(inFlight.size).toBe(0);

		await expect(runSingleFlight(inFlight, 'chat-1', () => Promise.resolve('conv-1'))).resolves.toBe('conv-1');
	});

	it('clears the key when the task throws synchronously', async () => {
		const inFlight = new Map<string, Promise<string>>();

		await expect(
			runSingleFlight(inFlight, 'chat-1', () => {
				throw new Error('boom');
			}),
		).rejects.toThrow('boom');
		expect(inFlight.size).toBe(0);
	});
});

describe('sendBuddyPlatformMessage', () => {
	const KEY = getBuddyPlatformMessageKey('test', 'chat-1', 'msg-1');
	let service: FakeIdempotentConversationService;

	beforeEach(() => {
		service = new FakeIdempotentConversationService();
	});

	it('returns the reply of a new message', async () => {
		await expect(sendBuddyPlatformMessage(asConversationService(service), 'conv-1', 'Hi', KEY)).resolves.toEqual({
			repeat: null,
			reply: { id: 'reply-1', content: 'Reply to Hi' },
		});
		expect(service.sendMessage).toHaveBeenCalledWith('conv-1', 'Hi', expect.objectContaining({ idempotencyKey: KEY }));
	});

	it('reports a repeat while the first send runs, without running it again', async () => {
		const hold = service.holdNextSend();
		const first = sendBuddyPlatformMessage(asConversationService(service), 'conv-1', 'Hi', KEY);

		await hold.started;

		await expect(sendBuddyPlatformMessage(asConversationService(service), 'conv-1', 'Hi', KEY)).resolves.toEqual({
			repeat: 'pending',
			reply: null,
		});

		hold.release();

		await expect(first).resolves.toMatchObject({ repeat: null });
		expect(service.processed).toEqual(['Hi']);
	});

	it('reports a repeat after the first send completed, without its reply', async () => {
		await sendBuddyPlatformMessage(asConversationService(service), 'conv-1', 'Hi', KEY);

		await expect(sendBuddyPlatformMessage(asConversationService(service), 'conv-1', 'Hi', KEY)).resolves.toEqual({
			repeat: 'completed',
			reply: null,
		});
		expect(service.processed).toEqual(['Hi']);
	});

	it('throws the failure of a new send, and reports a repeat of it afterwards', async () => {
		service.failNextSend();

		await expect(sendBuddyPlatformMessage(asConversationService(service), 'conv-1', 'Hi', KEY)).rejects.toBeInstanceOf(
			BuddyMessageRequestFailedException,
		);
		await expect(sendBuddyPlatformMessage(asConversationService(service), 'conv-1', 'Hi', KEY)).resolves.toEqual({
			repeat: 'failed',
			reply: null,
		});
		expect(service.processed).toEqual(['Hi']);
	});

	it('reports the same key with other content as reused', async () => {
		await sendBuddyPlatformMessage(asConversationService(service), 'conv-1', 'Hi', KEY);

		await expect(sendBuddyPlatformMessage(asConversationService(service), 'conv-1', 'Bye', KEY)).resolves.toEqual({
			repeat: 'reused',
			reply: null,
		});
		expect(service.processed).toEqual(['Hi']);
	});

	it('throws other errors unchanged', async () => {
		const error = new Error('conversation gone');

		service.sendMessage.mockRejectedValueOnce(error);

		await expect(sendBuddyPlatformMessage(asConversationService(service), 'conv-1', 'Hi', KEY)).rejects.toBe(error);
	});
});

describe('getSendFailureReply', () => {
	it('asks to check the state first when actions may have run', () => {
		expect(getSendFailureReply(new BuddyMessageRequestFailedException(500, true))).toContain('check the current state');
	});

	it.each([new BuddyMessageRequestFailedException(500, false), new Error('boom')])(
		'asks to try again otherwise',
		(error) => {
			expect(getSendFailureReply(error)).toContain('Please try again.');
		},
	);
});

describe('getLocalTimeOfDay', () => {
	it('should extract correct local time for a known timezone', () => {
		// 2026-03-15T22:30:00Z = 23:30 in Europe/Prague (CET = UTC+1)
		const date = new Date('2026-03-15T22:30:00Z');
		const result = getLocalTimeOfDay(date, 'Europe/Prague');

		expect(result.hour).toBe(23);
		expect(result.minute).toBe(30);
	});

	it('should handle DST spring-forward correctly', () => {
		// 2026-03-29 is DST transition in Europe/Prague (clocks move from 02:00 to 03:00)
		// 2026-03-28T22:00:00Z = 23:00 CET (before DST)
		const beforeDST = new Date('2026-03-28T22:00:00Z');
		const resultBefore = getLocalTimeOfDay(beforeDST, 'Europe/Prague');

		expect(resultBefore.hour).toBe(23);

		// 2026-03-29T21:00:00Z = 23:00 CEST (after DST, UTC+2)
		const afterDST = new Date('2026-03-29T21:00:00Z');
		const resultAfter = getLocalTimeOfDay(afterDST, 'Europe/Prague');

		expect(resultAfter.hour).toBe(23);
	});

	it('should handle DST fall-back correctly', () => {
		// 2026-10-25 is DST transition in Europe/Prague (clocks move from 03:00 to 02:00)
		// Before fall-back: 2026-10-24T21:00:00Z = 23:00 CEST (UTC+2)
		const beforeFallback = new Date('2026-10-24T21:00:00Z');
		const resultBefore = getLocalTimeOfDay(beforeFallback, 'Europe/Prague');

		expect(resultBefore.hour).toBe(23);

		// After fall-back: 2026-10-25T22:00:00Z = 23:00 CET (UTC+1)
		const afterFallback = new Date('2026-10-25T22:00:00Z');
		const resultAfter = getLocalTimeOfDay(afterFallback, 'Europe/Prague');

		expect(resultAfter.hour).toBe(23);
	});

	it('should work correctly when server is in UTC', () => {
		// A server in UTC should still compute Prague local time correctly
		const date = new Date('2026-06-15T21:15:00Z');
		const result = getLocalTimeOfDay(date, 'Europe/Prague');

		// June = CEST = UTC+2, so 21:15 UTC = 23:15 Prague
		expect(result.hour).toBe(23);
		expect(result.minute).toBe(15);
	});
});

describe('toMinuteOfDay', () => {
	it('should convert to minute-of-day in the given timezone', () => {
		const date = new Date('2026-03-15T22:30:00Z');
		const minutes = toMinuteOfDay(date, 'Europe/Prague');

		// 23:30 = 23*60 + 30 = 1410
		expect(minutes).toBe(1410);
	});

	it('should return consistent values across DST transition', () => {
		// Both should be 23:00 local time = 1380 minutes
		const beforeDST = new Date('2026-03-28T22:00:00Z'); // 23:00 CET
		const afterDST = new Date('2026-03-29T21:00:00Z'); // 23:00 CEST

		expect(toMinuteOfDay(beforeDST, 'Europe/Prague')).toBe(1380);
		expect(toMinuteOfDay(afterDST, 'Europe/Prague')).toBe(1380);
	});

	it('should return 0 at midnight, not 1440', () => {
		// 2026-03-15T23:00:00Z = 00:00 in Europe/Prague (CET = UTC+1)
		const midnight = new Date('2026-03-15T23:00:00Z');

		expect(toMinuteOfDay(midnight, 'Europe/Prague')).toBe(0);
	});
});
