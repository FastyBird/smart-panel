import {
	RefreshTokenHousekeepingService,
	refreshTokenHousekeepingIntervalMs,
} from './refresh-token-housekeeping.service';
import { TokensService } from './tokens.service';

describe('RefreshTokenHousekeepingService', () => {
	let tokens: { removeExpiredRotatedRefreshTokens: jest.Mock };
	let service: RefreshTokenHousekeepingService;

	beforeEach(() => {
		jest.useFakeTimers();
		tokens = { removeExpiredRotatedRefreshTokens: jest.fn().mockResolvedValue(0) };
		service = new RefreshTokenHousekeepingService(tokens as unknown as TokensService);
	});

	afterEach(async () => {
		await service.beforeApplicationShutdown();
		jest.useRealTimers();
	});

	it('sweeps expired rotated refresh tokens on its interval, without any refresh', () => {
		service.onModuleInit();

		expect(tokens.removeExpiredRotatedRefreshTokens).not.toHaveBeenCalled();

		jest.advanceTimersByTime(refreshTokenHousekeepingIntervalMs);

		expect(tokens.removeExpiredRotatedRefreshTokens).toHaveBeenCalledTimes(1);
	});

	it('joins a running sweep and never throws', async () => {
		let fail!: (error: Error) => void;
		tokens.removeExpiredRotatedRefreshTokens.mockReturnValueOnce(
			new Promise((_resolve, reject) => {
				fail = reject;
			}),
		);

		const first = service.sweep();
		const second = service.sweep();

		expect(second).toBe(first);
		fail(new Error('database busy'));
		await expect(first).resolves.toBeUndefined();
		expect(tokens.removeExpiredRotatedRefreshTokens).toHaveBeenCalledTimes(1);
	});

	it('stops sweeping on shutdown', async () => {
		service.onModuleInit();
		await service.beforeApplicationShutdown();

		jest.advanceTimersByTime(refreshTokenHousekeepingIntervalMs * 2);

		expect(tokens.removeExpiredRotatedRefreshTokens).not.toHaveBeenCalled();
	});
});
