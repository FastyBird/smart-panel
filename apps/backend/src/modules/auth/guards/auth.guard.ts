import { Cache } from 'cache-manager';
import { FastifyRequest as Request } from 'fastify';

import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
	CanActivate,
	ExecutionContext,
	Inject,
	Injectable,
	SetMetadata,
	UnauthorizedException,
	applyDecorators,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

import { createExtensionLogger } from '../../../common/logger';
import { IS_MCP_ENDPOINT_KEY, MCP_OAUTH_PRINCIPAL_TYPE, McpCapability } from '../../mcp/mcp.constants';
import { McpAuditService } from '../../mcp/services/mcp-audit.service';
import { McpClientService } from '../../mcp/services/mcp-client.service';
import { McpInstallationService } from '../../mcp/services/mcp-installation.service';
import { McpOAuthRouteGateService } from '../../mcp/services/mcp-oauth-route-gate.service';
import { ApiPublic } from '../../swagger/decorators/api-documentation.decorator';
import { UsersService } from '../../users/services/users.service';
import { UserRole } from '../../users/users.constants';
import { AUTH_MODULE_NAME, REFRESH_TOKEN_REUSE_GRACE_MS, TokenOwnerType } from '../auth.constants';
import { TokensService } from '../services/tokens.service';
import { extractAccessTokenFromHeader, hashToken } from '../utils/token.utils';

export const IS_PUBLIC_KEY = 'isPublic';
export const ACCEPT_ROTATED_DISPLAY_TOKEN_KEY = 'acceptRotatedDisplayToken';

/**
 * Authenticated user entity (via access token from login flow)
 */
export interface AuthenticatedUser {
	type: 'user';
	id: string;
	role: UserRole;
}

/**
 * Authenticated entity via long-live token (universal for display, user API tokens, third-party, etc.)
 */
export interface AuthenticatedLongLiveToken {
	type: 'token';
	tokenId: string;
	ownerType: TokenOwnerType;
	ownerId: string | null;
	role: UserRole;
	capabilities?: McpCapability[];
}

/**
 * Union type for all authenticated entity types
 */
export type AuthenticatedEntity = AuthenticatedUser | AuthenticatedLongLiveToken;

/**
 * Extended request with authentication info
 */
export interface AuthenticatedRequest extends Request {
	auth?: AuthenticatedEntity;
}

/**
 * Decorator to mark a route as public (no authentication required).
 * Also marks the route as public in Swagger documentation.
 */
export const Public = () => applyDecorators(SetMetadata(IS_PUBLIC_KEY, true), ApiPublic());

/**
 * Lets a display token that was rotated less than `REFRESH_TOKEN_REUSE_GRACE_MS` ago authenticate on this route,
 * although it is revoked. Only for the display token refresh route, so a display whose refresh answer was lost can
 * fetch the token that was already issued; the route handler must check the successor itself.
 */
export const AcceptRotatedDisplayToken = () => SetMetadata(ACCEPT_ROTATED_DISPLAY_TOKEN_KEY, true);

@Injectable()
export class AuthGuard implements CanActivate {
	private readonly logger = createExtensionLogger(AUTH_MODULE_NAME, 'AuthGuard');

	constructor(
		private readonly jwtService: JwtService,
		private readonly reflector: Reflector,
		private readonly tokensService: TokensService,
		private readonly usersService: UsersService,
		private readonly mcpClientsService: McpClientService,
		private readonly mcpInstallationService: McpInstallationService,
		private readonly mcpAuditService: McpAuditService,
		private readonly mcpOAuthRouteGate: McpOAuthRouteGateService,
		@Inject(CACHE_MANAGER)
		private readonly cacheManager: Cache,
	) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
			context.getHandler(),
			context.getClass(),
		]);

		if (isPublic) {
			this.logger.debug('Route is public, allowing access');

			return true;
		}

		const isMcpEndpoint = this.reflector.getAllAndOverride<boolean>(IS_MCP_ENDPOINT_KEY, [
			context.getHandler(),
			context.getClass(),
		]);

		const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

		// Try authenticating with JWT (Bearer token)
		const token = extractAccessTokenFromHeader(request);

		const acceptsRotatedDisplayToken =
			this.reflector.getAllAndOverride<boolean>(ACCEPT_ROTATED_DISPLAY_TOKEN_KEY, [
				context.getHandler(),
				context.getClass(),
			]) === true;

		try {
			if (token && (await this.validateToken(request, token, isMcpEndpoint, acceptsRotatedDisplayToken))) {
				return true;
			}
		} catch (error) {
			if (isMcpEndpoint && this.mcpOAuthRouteGate.isOpen && error instanceof UnauthorizedException) {
				return true;
			}

			if (isMcpEndpoint) {
				this.mcpAuditService.recordAuthenticationFailure(
					{ requestId: this.mcpAuditService.getRequestId(request.body) },
					error instanceof UnauthorizedException ? 'invalid_credential' : 'authentication_error',
				);
			}

			throw error;
		}

		if (isMcpEndpoint && this.mcpOAuthRouteGate.isOpen) {
			return true;
		}

		// If auth method didn't work, reject the request
		this.logger.warn('Unauthorized request, missing valid credentials');

		if (isMcpEndpoint) {
			this.mcpAuditService.recordAuthenticationFailure(
				{ requestId: this.mcpAuditService.getRequestId(request.body) },
				'authentication_required',
			);
		}

		throw new UnauthorizedException('Authentication required');
	}

	private async validateToken(
		request: AuthenticatedRequest,
		token: string,
		isMcpEndpoint: boolean,
		acceptsRotatedDisplayToken = false,
	): Promise<boolean> {
		let payload: { sub?: string; type?: string; role?: string };
		const audience = isMcpEndpoint ? await this.mcpInstallationService.getAudience() : undefined;

		try {
			payload = isMcpEndpoint
				? await this.jwtService.verifyAsync(token, { audience })
				: await this.jwtService.verifyAsync(token);
		} catch {
			throw new UnauthorizedException('Invalid or expired token');
		}

		if (payload.type === MCP_OAUTH_PRINCIPAL_TYPE) {
			throw new UnauthorizedException('OAuth MCP credentials require the isolated OAuth verifier');
		}

		if (isMcpEndpoint) {
			if ((payload.type as TokenOwnerType) !== TokenOwnerType.MCP || !payload.sub) {
				throw new UnauthorizedException('An MCP credential is required');
			}

			return this.validateLongLiveToken(request, token, TokenOwnerType.MCP, payload.sub);
		}

		if ((payload.type as TokenOwnerType) === TokenOwnerType.MCP) {
			throw new UnauthorizedException('MCP credentials are only valid on the MCP endpoint');
		}

		// Check if this is a display token (type: TokenOwnerType.DISPLAY in payload)
		if ((payload.type as TokenOwnerType) === TokenOwnerType.DISPLAY && payload.sub) {
			return this.validateDisplayToken(request, token, payload.sub, acceptsRotatedDisplayToken);
		}

		// Check if this is a user access token (has sub and role, but no type)
		if (payload.sub && !payload.type) {
			return this.validateUserAccessToken(request, token, payload.sub);
		}

		// Try to validate as a long-live token (third-party or user-created)
		return this.validateLongLiveToken(request, token);
	}

	private async validateUserAccessToken(
		request: AuthenticatedRequest,
		token: string,
		userId: string,
	): Promise<boolean> {
		const storedAccessToken = await this.tokensService.findAuthenticationAccessToken(userId, hashToken(token));

		if (!storedAccessToken) {
			this.logger.warn('Access token not found in database');
			throw new UnauthorizedException('Token not found');
		}

		if (storedAccessToken.revoked || storedAccessToken.refreshRevoked) {
			this.logger.warn('Access token is revoked');
			throw new UnauthorizedException('Token revoked');
		}

		const user = storedAccessToken.owner;
		if (!user || user.id !== userId) {
			throw new UnauthorizedException('Invalid user');
		}

		request.auth = { type: 'user', id: user.id, role: user.role };

		this.logger.debug(`User authentication successful for user=${user.id}`);

		return true;
	}

	private async validateDisplayToken(
		request: AuthenticatedRequest,
		token: string,
		_displayId: string,
		acceptsRotatedDisplayToken: boolean,
	): Promise<boolean> {
		const hashedValue = hashToken(token);
		const storedToken = await this.tokensService.findAuthenticationTokenByHash(hashedValue);

		if (!storedToken) {
			this.logger.warn('Display token not found in database');
			throw new UnauthorizedException('Token not found');
		}

		// A rotated token is revoked; the refresh route alone admits it during its grace period (see
		// AcceptRotatedDisplayToken) so it can fetch the token already issued in its place.
		const admittedAsRotated =
			storedToken.revoked &&
			acceptsRotatedDisplayToken &&
			storedToken.rotatedAt != null &&
			// Facts are structured clones, so compare the time value rather than rely on `instanceof Date`.
			Date.now() <= new Date(storedToken.rotatedAt).getTime() + REFRESH_TOKEN_REUSE_GRACE_MS;

		if (storedToken.revoked && !admittedAsRotated) {
			this.logger.warn('Display token is revoked');
			throw new UnauthorizedException('Token revoked');
		}

		if (storedToken.expiresAt && storedToken.expiresAt < new Date()) {
			this.logger.warn('Display token is expired');
			throw new UnauthorizedException('Token expired');
		}

		if (storedToken.ownerType !== TokenOwnerType.DISPLAY || storedToken.ownerId !== _displayId) {
			throw new UnauthorizedException('Invalid display token owner');
		}

		if (admittedAsRotated) {
			this.logger.debug(`Rotated display token id=${storedToken.id} admitted within its grace period`);
		} else {
			// Record usage in memory; persistence runs outside the request path.
			this.tokensService.recordUsage(storedToken);
		}

		request.auth = {
			type: 'token',
			tokenId: storedToken.id,
			ownerType: storedToken.ownerType,
			ownerId: storedToken.ownerId,
			role: UserRole.USER,
		};

		this.logger.debug(`Token authentication successful (ownerType=${storedToken.ownerType})`);

		return true;
	}

	private async validateLongLiveToken(
		request: AuthenticatedRequest,
		token: string,
		expectedOwnerType?: TokenOwnerType,
		expectedOwnerId?: string,
	): Promise<boolean> {
		const hashedValue = hashToken(token);
		const storedLongLiveToken = await this.tokensService.findAuthenticationTokenByHash(hashedValue);
		let effectiveMcpCapabilities: McpCapability[] | undefined;

		if (!storedLongLiveToken) {
			this.logger.warn('Long-live token not found');
			throw new UnauthorizedException('Unknown token');
		}

		if (storedLongLiveToken.revoked) {
			this.logger.warn('Long-live token is revoked');
			throw new UnauthorizedException('Token revoked');
		}

		if (storedLongLiveToken.expiresAt && storedLongLiveToken.expiresAt < new Date()) {
			this.logger.warn('Long-live token is expired');
			throw new UnauthorizedException('Token expired');
		}

		if (expectedOwnerType) {
			if (storedLongLiveToken.ownerType !== expectedOwnerType || storedLongLiveToken.ownerId !== expectedOwnerId) {
				throw new UnauthorizedException('Token owner does not match the credential');
			}
		} else if (storedLongLiveToken.ownerType === TokenOwnerType.MCP) {
			throw new UnauthorizedException('MCP credentials are only valid on the MCP endpoint');
		}

		if (storedLongLiveToken.ownerType === TokenOwnerType.MCP) {
			const client = await this.mcpClientsService.findActiveByToken(
				storedLongLiveToken.id,
				storedLongLiveToken.ownerId ?? '',
			);

			if (!client) {
				throw new UnauthorizedException('MCP client is disabled or the credential has been rotated');
			}

			effectiveMcpCapabilities = this.mcpClientsService.getEffectiveCapabilities(client);
		}

		// Determine the role based on owner type
		let role = UserRole.USER;

		if (storedLongLiveToken.ownerType === TokenOwnerType.USER && storedLongLiveToken.ownerId) {
			const user = await this.usersService.findOne(storedLongLiveToken.ownerId);
			if (user) {
				role = user.role;
			}
		}

		// Record usage in memory; persistence runs outside the request path.
		this.tokensService.recordUsage(storedLongLiveToken);

		request.auth = {
			type: 'token',
			tokenId: storedLongLiveToken.id,
			ownerType: storedLongLiveToken.ownerType,
			ownerId: storedLongLiveToken.ownerId,
			role: role,
			...(effectiveMcpCapabilities ? { capabilities: effectiveMcpCapabilities } : {}),
		};

		this.logger.debug(`Long-live token authentication successful (ownerType=${storedLongLiveToken.ownerType})`);

		return true;
	}
}
