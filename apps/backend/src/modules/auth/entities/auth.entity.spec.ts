import { instanceToPlain } from 'class-transformer';

import { hashToken } from '../utils/token.utils';

import { LongLiveTokenEntity, RefreshTokenEntity } from './auth.entity';

describe('LongLiveTokenEntity', () => {
	it('hashes a raw credential before persistence', () => {
		const entity = new LongLiveTokenEntity();
		entity.hashedToken = 'raw-mcp-token';

		entity.updateToken();

		expect(entity.hashedToken).toBe(hashToken('raw-mcp-token'));
		expect(entity.hashedToken).not.toContain('raw-mcp-token');
	});

	it('never serialises the rotation columns of a long-lived token', () => {
		const entity = Object.assign(new LongLiveTokenEntity(), {
			id: 'display-token-id',
			hashedToken: 'h',
			rotatedAt: new Date(),
			successorId: 'x',
		});

		const plain = instanceToPlain(entity);

		expect(plain).not.toHaveProperty('rotatedAt');
		expect(plain).not.toHaveProperty('rotated_at');
		expect(plain).not.toHaveProperty('successorId');
	});
});

describe('RefreshTokenEntity', () => {
	it('never serialises the rotation columns of a refresh token', () => {
		const entity = Object.assign(new RefreshTokenEntity(), {
			id: 'refresh-id',
			hashedToken: 'h',
			rotatedAt: new Date(),
			successorId: 'x',
		});

		const plain = instanceToPlain(entity);

		expect(plain).not.toHaveProperty('rotatedAt');
		expect(plain).not.toHaveProperty('rotated_at');
		expect(plain).not.toHaveProperty('successorId');
	});
});
