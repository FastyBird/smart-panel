import { describe, expect, it, vi } from 'vitest';

import { AuthValidationException } from '../auth.exceptions';

import type { IAuthTokenPairRes, ISessionLoginReq } from './session.store.types';
import { transformLoginRequest, transformTokenPairResponse } from './session.transformers';

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		logger: {
			error: vi.fn(),
			info: vi.fn(),
			warning: vi.fn(),
			log: vi.fn(),
		},
	};
});

describe('Session Transformers', (): void => {
	describe('transformTokenPairResponse', (): void => {
		it('should transform a valid token pair response', (): void => {
			const mockResponse: IAuthTokenPairRes = {
				access_token: 'mockAccessToken',
				refresh_token: 'mockRefreshToken',
				expiration: new Date(1712345678).toISOString(),
				type: 'Bearer',
			};

			const result = transformTokenPairResponse(mockResponse);

			expect(result).toEqual({
				accessToken: 'mockAccessToken',
				expiration: new Date(1712345678),
				type: 'Bearer',
			});
		});

		it('keeps the refresh token out of the transformed pair', (): void => {
			const result = transformTokenPairResponse({
				access_token: 'mockAccessToken',
				refresh_token: 'mockRefreshToken',
				expiration: new Date(1712345678).toISOString(),
				type: 'Bearer',
			});

			expect(JSON.stringify(result)).not.toContain('mockRefreshToken');
		});

		it('should throw AuthValidationException for invalid token pair response', (): void => {
			const mockInvalidResponse = {
				access_token: '', // Invalid because the access token is empty
				refresh_token: 'mockRefreshToken',
				expiration: null,
				type: 'Bearer',
			};

			expect(() => transformTokenPairResponse(mockInvalidResponse as unknown as IAuthTokenPairRes)).toThrow(AuthValidationException);
		});
	});

	describe('transformLoginRequest', (): void => {
		it('should transform a valid user object into a login request', (): void => {
			const mockCredentials = {
				username: 'testUser',
				password: 'securePassword123',
			};

			const result = transformLoginRequest(mockCredentials);

			expect(result).toEqual<ISessionLoginReq>({
				username: 'testUser',
				password: 'securePassword123',
			});
		});

		it('should throw AuthValidationException for invalid login request', (): void => {
			const mockCredentials = {
				username: 'testUser',
				password: '', // Empty password is invalid
			};

			expect(() => transformLoginRequest(mockCredentials)).toThrow(AuthValidationException);
		});
	});
});
