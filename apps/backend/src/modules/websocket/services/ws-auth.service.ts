import { Socket } from 'socket.io';

import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { createExtensionLogger } from '../../../common/logger';
import { toInstance } from '../../../common/utils/transform.utils';
import { TokenOwnerType } from '../../auth/auth.constants';
import { TokensService } from '../../auth/services/tokens.service';
import { hashToken } from '../../auth/utils/token.utils';
import { MCP_OAUTH_PRINCIPAL_TYPE } from '../../mcp/mcp.constants';
import { UsersService } from '../../users/services/users.service';
import { UserRole } from '../../users/users.constants';
import { ClientUserDto } from '../dto/client-user.dto';
import { WEBSOCKET_MODULE_NAME } from '../websocket.constants';
import { WebsocketNotAllowedException } from '../websocket.exceptions';

@Injectable()
export class WsAuthService {
	private readonly logger = createExtensionLogger(WEBSOCKET_MODULE_NAME, 'WsAuthService');

	constructor(
		private readonly jwtService: JwtService,
		private readonly tokensService: TokensService,
		private readonly usersService: UsersService,
	) {}

	async validateClient(client: Socket): Promise<boolean> {
		// Try authenticating with JWT/token
		const token: unknown = client.handshake.auth.token ?? undefined;

		if (typeof token === 'string' && (await this.validateToken(client, token))) {
			return true;
		}

		// If auth method didn't work, reject the request
		this.logger.warn('Unauthorized request, missing valid credentials');

		return false;
	}

	/**
	 * Whether an admitted client's credentials would still be admitted now. A login session counts by its refresh
	 * tokens, because the access token the connection was opened with is usually replaced long before the session ends.
	 */
	async hasValidCredentials(client: Socket): Promise<boolean> {
		const { user, sessionId } = client.data as { user?: ClientUserDto; sessionId?: string | null };

		if (user?.type === 'user') {
			return !!sessionId && (await this.tokensService.isSessionActive(sessionId));
		}

		const token: unknown = client.handshake.auth.token;

		if (typeof token !== 'string') {
			return false;
		}

		const storedToken = await this.tokensService.findAuthenticationTokenByHash(hashToken(token));

		return !!storedToken && !storedToken.revoked && (!storedToken.expiresAt || storedToken.expiresAt >= new Date());
	}

	private async validateToken(client: Socket, token: string): Promise<boolean> {
		let payload: { sub?: string; type?: string; role?: string };

		try {
			payload = await this.jwtService.verifyAsync(token);
		} catch (error) {
			const err = error as Error;

			this.logger.warn('JWT authentication failed', { message: err.message });

			throw new WebsocketNotAllowedException('Invalid or expired token');
		}

		if ((payload.type as TokenOwnerType) === TokenOwnerType.MCP) {
			throw new WebsocketNotAllowedException('MCP credentials cannot authenticate WebSocket connections');
		}

		if (payload.type === MCP_OAUTH_PRINCIPAL_TYPE) {
			throw new WebsocketNotAllowedException('OAuth MCP credentials cannot authenticate WebSocket connections');
		}

		// Check if this is a display token (type: TokenOwnerType.DISPLAY in payload)
		if ((payload.type as TokenOwnerType) === TokenOwnerType.DISPLAY && payload.sub) {
			return this.validateDisplayToken(client, token, payload.sub);
		}

		// Check if this is a user access token (has sub and role, but no type)
		if (payload.sub && !payload.type) {
			return this.validateUserAccessToken(client, token, payload.sub);
		}

		// Try to validate as a long-live token (third-party or user-created)
		return this.validateLongLiveToken(client, token);
	}

	private async validateUserAccessToken(client: Socket, token: string, userId: string): Promise<boolean> {
		const storedAccessToken = await this.tokensService.findAuthenticationAccessToken(userId, hashToken(token));

		if (!storedAccessToken) {
			this.logger.warn('Access token not found in database');
			throw new WebsocketNotAllowedException('Token not found');
		}

		if (storedAccessToken.revoked || storedAccessToken.refreshRevoked) {
			this.logger.warn('Access token is revoked');
			throw new WebsocketNotAllowedException('Token revoked');
		}

		const user = storedAccessToken.owner;
		if (!user || user.id !== userId) {
			throw new WebsocketNotAllowedException('Invalid user');
		}

		(client.data as object)['user'] = toInstance(ClientUserDto, { id: user.id, role: user.role, type: 'user' });
		(client.data as object)['sessionId'] = storedAccessToken.sessionId;

		this.logger.debug(`User authentication successful for user=${user.id}`);

		return true;
	}

	private async validateDisplayToken(client: Socket, token: string, displayId: string): Promise<boolean> {
		const storedToken = await this.tokensService.findAuthenticationTokenByHash(hashToken(token));

		if (!storedToken) {
			this.logger.warn('Display token not found in database');
			throw new WebsocketNotAllowedException('Token not found');
		}

		if (storedToken.revoked) {
			this.logger.warn('Display token is revoked');
			throw new WebsocketNotAllowedException('Token revoked');
		}

		if (storedToken.expiresAt && storedToken.expiresAt < new Date()) {
			this.logger.warn('Display token is expired');
			throw new WebsocketNotAllowedException('Token expired');
		}

		if (storedToken.ownerType !== TokenOwnerType.DISPLAY || storedToken.ownerId !== displayId) {
			throw new WebsocketNotAllowedException('Invalid display token owner');
		}

		(client.data as object)['displayExpiresAt'] = storedToken.expiresAt?.getTime();

		// Set universal long-live token client data
		(client.data as object)['user'] = toInstance(ClientUserDto, {
			id: storedToken.ownerId,
			role: UserRole.USER,
			type: 'token',
			owner_type: storedToken.ownerType,
			token_id: storedToken.id,
		});

		this.logger.debug(`Display authentication successful for display=${displayId}`);

		return true;
	}

	private async validateLongLiveToken(client: Socket, token: string): Promise<boolean> {
		const storedLongLiveToken = await this.tokensService.findAuthenticationTokenByHash(hashToken(token));

		if (!storedLongLiveToken) {
			this.logger.warn('Long-live token not found');
			throw new WebsocketNotAllowedException('Unknown token');
		}

		if (storedLongLiveToken.revoked) {
			this.logger.warn('Long-live token is revoked');
			throw new WebsocketNotAllowedException('Token revoked');
		}

		if (storedLongLiveToken.expiresAt && storedLongLiveToken.expiresAt < new Date()) {
			this.logger.warn('Long-live token is expired');
			throw new WebsocketNotAllowedException('Token expired');
		}

		if (storedLongLiveToken.ownerType === TokenOwnerType.MCP) {
			throw new WebsocketNotAllowedException('MCP credentials cannot authenticate WebSocket connections');
		}

		// Determine the role based on owner type
		let role = UserRole.USER;

		if (storedLongLiveToken.ownerType === TokenOwnerType.USER && storedLongLiveToken.ownerId) {
			const user = await this.usersService.findOne(storedLongLiveToken.ownerId);
			if (user) {
				role = user.role;
			}
		}

		// Set universal long-live token client data
		(client.data as object)['user'] = toInstance(ClientUserDto, {
			id: storedLongLiveToken.ownerId,
			role: role,
			type: 'token',
			ownerType: storedLongLiveToken.ownerType,
			tokenId: storedLongLiveToken.id,
		});

		this.logger.debug(`Long-live token authentication successful (ownerType=${storedLongLiveToken.ownerType})`);

		return true;
	}
}
