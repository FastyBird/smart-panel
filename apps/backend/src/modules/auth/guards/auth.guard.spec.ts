/*
eslint-disable @typescript-eslint/unbound-method
*/
/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { v4 as uuid } from 'uuid';

import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';

import { IS_MCP_ENDPOINT_KEY, MCP_OAUTH_PRINCIPAL_TYPE } from '../../mcp/mcp.constants';
import { McpAuditService } from '../../mcp/services/mcp-audit.service';
import { McpClientService } from '../../mcp/services/mcp-client.service';
import { McpInstallationService } from '../../mcp/services/mcp-installation.service';
import { McpOAuthRouteGateService } from '../../mcp/services/mcp-oauth-route-gate.service';
import { UserEntity } from '../../users/entities/users.entity';
import { UsersService } from '../../users/services/users.service';
import { UserRole } from '../../users/users.constants';
import { REFRESH_TOKEN_REUSE_GRACE_MS, TokenOwnerType } from '../auth.constants';
import { LongLiveTokenEntity } from '../entities/auth.entity';
import { AuthenticationAccessToken } from '../services/token-metadata.service';
import { TokensService } from '../services/tokens.service';
import { hashToken } from '../utils/token.utils';

import { ACCEPT_ROTATED_DISPLAY_TOKEN_KEY, AuthGuard, AuthenticatedRequest, IS_PUBLIC_KEY } from './auth.guard';

jest.mock('../utils/token.utils', () => ({
	hashToken: jest.fn((token) => `hashed-${token}`),
	// `extractAccessTokenFromHeader` was promoted to a shared util when the
	// `DisplayAwareThrottlerGuard` was added; preserve the historical
	// behavior previously inlined as `extractTokenFromHeader` on the guard.
	extractAccessTokenFromHeader: jest.fn((request: { headers: { authorization?: string } }) => {
		const header = request?.headers?.authorization;
		if (!header) return undefined;
		const [scheme, token] = header.split(' ');
		return scheme === 'Bearer' ? token : undefined;
	}),
}));

describe('AuthGuard', () => {
	let module: TestingModule | undefined;
	let guard: AuthGuard;
	let jwtService: JwtService;
	let reflector: Reflector;
	let tokensService: TokensService;
	let usersService: UsersService;
	let mcpClientsService: McpClientService;
	let mcpInstallationService: McpInstallationService;
	let mcpAuditService: { getRequestId: jest.Mock; recordAuthenticationFailure: jest.Mock };
	let mcpOAuthRouteGate: { isOpen: boolean };

	const mockUserId = uuid().toString();
	const mockDisplayId = uuid().toString();
	const mockTokenId = uuid().toString();

	const mockUser: UserEntity = {
		id: mockUserId,
		email: 'test@example.com',
		firstName: 'Test',
		lastName: 'User',
		username: 'testuser',
		role: UserRole.ADMIN,
		language: null,
		isHidden: false,
		password: null,
		createdAt: new Date(),
		updatedAt: null,
	};

	const mockAccessToken = 'valid-access-token';
	const mockDisplayToken = 'valid-display-token';
	const mockLongLiveToken = 'valid-long-live-token';
	const mockMcpToken = 'valid-mcp-token';
	const mockMcpClientId = uuid().toString();
	const mockMcpAudience = 'urn:fastybird:smart-panel:installation-id:mcp';

	// Create mock refresh token
	const mockAccessTokenEntity: AuthenticationAccessToken = {
		id: uuid(),
		revoked: false,
		expiresAt: new Date(Date.now() + 3600000),
		owner: mockUser,
		refreshRevoked: false,
		sessionId: null,
	};

	const mockDisplayLongLiveToken = {
		id: mockTokenId,
		name: 'Display Token',
		description: 'Test display token',
		hashedToken: `hashed-${mockDisplayToken}`,
		revoked: false,
		expiresAt: new Date(Date.now() + 31536000000), // 1 year
		createdAt: new Date(),
		ownerType: TokenOwnerType.DISPLAY,
		ownerId: mockDisplayId,
	} as unknown as LongLiveTokenEntity;

	const mockThirdPartyLongLiveToken = {
		id: uuid().toString(),
		name: 'Third Party Token',
		description: 'Test third party token',
		hashedToken: `hashed-${mockLongLiveToken}`,
		revoked: false,
		expiresAt: new Date(Date.now() + 31536000000),
		createdAt: new Date(),
		ownerType: TokenOwnerType.THIRD_PARTY,
		ownerId: null,
	} as unknown as LongLiveTokenEntity;

	const mockMcpLongLiveToken = {
		...mockThirdPartyLongLiveToken,
		id: uuid().toString(),
		hashedToken: `hashed-${mockMcpToken}`,
		ownerType: TokenOwnerType.MCP,
		ownerId: mockMcpClientId,
	} as unknown as LongLiveTokenEntity;

	const createMockExecutionContext = (headers: Record<string, string> = {}): ExecutionContext => {
		const request: Partial<AuthenticatedRequest> = {
			headers: headers as unknown as AuthenticatedRequest['headers'],
		};

		return {
			switchToHttp: () => ({
				getRequest: () => request,
			}),
			getHandler: () => ({}),
			getClass: () => ({}),
		} as ExecutionContext;
	};

	beforeEach(async () => {
		mcpOAuthRouteGate = { isOpen: false };
		mcpAuditService = {
			getRequestId: jest.fn().mockReturnValue('request-1'),
			recordAuthenticationFailure: jest.fn(),
		};
		module = await Test.createTestingModule({
			providers: [
				AuthGuard,
				{
					provide: JwtService,
					useValue: {
						verifyAsync: jest.fn(),
					},
				},
				{
					provide: Reflector,
					useValue: {
						getAllAndOverride: jest.fn(),
					},
				},
				{
					provide: TokensService,
					useValue: {
						findAllByOwner: jest.fn(),
						findAuthenticationAccessToken: jest.fn(),
						findByOwnerId: jest.fn(),
						findAll: jest.fn(),
						findAuthenticationTokenByHash: jest.fn(),
						recordUsage: jest.fn(),
					},
				},
				{
					provide: UsersService,
					useValue: {
						getOneOrThrow: jest.fn(),
						findOne: jest.fn(),
					},
				},
				{
					provide: McpClientService,
					useValue: {
						findActiveByToken: jest.fn(),
						getEffectiveCapabilities: jest.fn().mockReturnValue([]),
					},
				},
				{
					provide: McpInstallationService,
					useValue: {
						getAudience: jest.fn().mockResolvedValue(mockMcpAudience),
					},
				},
				{
					provide: McpAuditService,
					useValue: mcpAuditService,
				},
				{
					provide: McpOAuthRouteGateService,
					useValue: mcpOAuthRouteGate,
				},
				{
					provide: CACHE_MANAGER,
					useValue: {
						get: jest.fn(),
						set: jest.fn(),
					},
				},
			],
		}).compile();

		guard = module.get<AuthGuard>(AuthGuard);
		jwtService = module.get<JwtService>(JwtService);
		reflector = module.get<Reflector>(Reflector);
		tokensService = module.get<TokensService>(TokensService);
		usersService = module.get<UsersService>(UsersService);
		mcpClientsService = module.get<McpClientService>(McpClientService);
		mcpInstallationService = module.get<McpInstallationService>(McpInstallationService);
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.clearAllMocks();
	});

	it('should be defined', () => {
		expect(guard).toBeDefined();
	});

	describe('canActivate', () => {
		it('should allow access to public routes', async () => {
			const context = createMockExecutionContext({});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);

			const result = await guard.canActivate(context);

			expect(result).toBe(true);
			expect(reflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
				context.getHandler(),
				context.getClass(),
			]);
		});

		it('should throw UnauthorizedException when no token provided', async () => {
			const context = createMockExecutionContext({});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});

		it('should throw UnauthorizedException for invalid token', async () => {
			const context = createMockExecutionContext({
				authorization: 'Bearer invalid-token',
			});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockRejectedValue(new Error('Invalid token'));

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});
	});

	describe('validateUserAccessToken', () => {
		it('should authenticate user with valid access token', async () => {
			const context = createMockExecutionContext({
				authorization: `Bearer ${mockAccessToken}`,
			});
			const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: mockUserId });
			jest.spyOn(tokensService, 'findAuthenticationAccessToken').mockResolvedValue(mockAccessTokenEntity);
			jest.spyOn(usersService, 'getOneOrThrow').mockResolvedValue(mockUser);

			const result = await guard.canActivate(context);

			expect(result).toBe(true);
			expect(tokensService.findAuthenticationAccessToken).toHaveBeenCalledWith(mockUserId, hashToken(mockAccessToken));
			expect(tokensService.findAllByOwner).not.toHaveBeenCalled();
			expect(request.auth).toEqual({ type: 'user', id: mockUser.id, role: mockUser.role });
		});

		it('should throw UnauthorizedException when access token not found', async () => {
			const context = createMockExecutionContext({
				authorization: `Bearer unknown-token`,
			});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: mockUserId });
			jest.spyOn(tokensService, 'findAuthenticationAccessToken').mockResolvedValue(null);

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});

		it('should throw UnauthorizedException when access token is revoked', async () => {
			const revokedToken = { ...mockAccessTokenEntity, revoked: true };

			const context = createMockExecutionContext({
				authorization: `Bearer ${mockAccessToken}`,
			});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: mockUserId });
			jest.spyOn(tokensService, 'findAuthenticationAccessToken').mockResolvedValue(revokedToken);

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});

		it('should throw UnauthorizedException when refresh token is revoked', async () => {
			const tokenWithRevokedRefresh = { ...mockAccessTokenEntity, refreshRevoked: true };

			const context = createMockExecutionContext({
				authorization: `Bearer ${mockAccessToken}`,
			});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: mockUserId });
			jest.spyOn(tokensService, 'findAuthenticationAccessToken').mockResolvedValue(tokenWithRevokedRefresh);

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});

		it('should throw UnauthorizedException when user not found', async () => {
			const context = createMockExecutionContext({
				authorization: `Bearer ${mockAccessToken}`,
			});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: mockUserId });
			jest
				.spyOn(tokensService, 'findAuthenticationAccessToken')
				.mockResolvedValue({ ...mockAccessTokenEntity, owner: null });

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});
	});

	describe('validateDisplayToken', () => {
		it('should authenticate display with valid display token', async () => {
			const context = createMockExecutionContext({
				authorization: `Bearer ${mockDisplayToken}`,
			});
			const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: mockDisplayId, type: 'display' });
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(mockDisplayLongLiveToken);

			const result = await guard.canActivate(context);

			expect(result).toBe(true);
			expect(tokensService.recordUsage).toHaveBeenCalledWith(mockDisplayLongLiveToken);
			expect(request.auth).toEqual({
				type: 'token',
				tokenId: mockDisplayLongLiveToken.id,
				ownerType: TokenOwnerType.DISPLAY,
				ownerId: mockDisplayId,
				role: UserRole.USER,
			});
		});

		it('should throw UnauthorizedException when display token not found', async () => {
			const context = createMockExecutionContext({
				authorization: `Bearer unknown-display-token`,
			});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: mockDisplayId, type: 'display' });
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(null);

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});

		it('should throw UnauthorizedException when display token is revoked', async () => {
			const revokedToken = { ...mockDisplayLongLiveToken, revoked: true } as unknown as LongLiveTokenEntity;

			const context = createMockExecutionContext({
				authorization: `Bearer ${mockDisplayToken}`,
			});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: mockDisplayId, type: 'display' });
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(revokedToken);

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});

		it('should throw UnauthorizedException when display token is expired', async () => {
			const expiredToken = {
				...mockDisplayLongLiveToken,
				expiresAt: new Date(Date.now() - 1000),
			} as unknown as LongLiveTokenEntity;

			const context = createMockExecutionContext({
				authorization: `Bearer ${mockDisplayToken}`,
			});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: mockDisplayId, type: 'display' });
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(expiredToken);

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});
	});

	describe('rotated display token', () => {
		const rotatedToken = (rotatedAgoMs: number) =>
			({
				...mockDisplayLongLiveToken,
				revoked: true,
				rotatedAt: new Date(Date.now() - rotatedAgoMs),
			}) as unknown as LongLiveTokenEntity;

		const activate = (stored: LongLiveTokenEntity, acceptRotated: boolean) => {
			const context = createMockExecutionContext({
				authorization: `Bearer ${mockDisplayToken}`,
			});

			jest
				.spyOn(reflector, 'getAllAndOverride')
				.mockImplementation((key: unknown) => key === ACCEPT_ROTATED_DISPLAY_TOKEN_KEY && acceptRotated);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: mockDisplayId, type: 'display' });
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(stored);

			return { context, result: guard.canActivate(context) };
		};

		it('admits a display token rotated within its grace period on a route that accepts it', async () => {
			const { context, result } = activate(rotatedToken(1_000), true);

			await expect(result).resolves.toBe(true);
			expect(context.switchToHttp().getRequest<AuthenticatedRequest>().auth).toEqual({
				type: 'token',
				tokenId: mockDisplayLongLiveToken.id,
				ownerType: TokenOwnerType.DISPLAY,
				ownerId: mockDisplayId,
				role: UserRole.USER,
			});
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});

		it('rejects a display token whose grace period has passed, also on a route that accepts rotated tokens', async () => {
			const { result } = activate(rotatedToken(REFRESH_TOKEN_REUSE_GRACE_MS + 1_000), true);

			await expect(result).rejects.toThrow(UnauthorizedException);
		});

		it('rejects a display token rotated within its grace period on any other route', async () => {
			const { result } = activate(rotatedToken(1_000), false);

			await expect(result).rejects.toThrow(UnauthorizedException);
		});

		it('rejects a revoked display token that was never rotated, also on a route that accepts rotated tokens', async () => {
			const { result } = activate(
				{ ...mockDisplayLongLiveToken, revoked: true, rotatedAt: null } as unknown as LongLiveTokenEntity,
				true,
			);

			await expect(result).rejects.toThrow(UnauthorizedException);
		});

		it('rejects a rotated display token of another display', async () => {
			const { result } = activate({ ...rotatedToken(1_000), ownerId: uuid() } as unknown as LongLiveTokenEntity, true);

			await expect(result).rejects.toThrow(UnauthorizedException);
		});

		it('rejects an expired rotated display token', async () => {
			const { result } = activate(
				{ ...rotatedToken(1_000), expiresAt: new Date(Date.now() - 1_000) } as unknown as LongLiveTokenEntity,
				true,
			);

			await expect(result).rejects.toThrow(UnauthorizedException);
		});
	});

	describe('validateLongLiveToken', () => {
		it('should authenticate third-party with valid long-live token', async () => {
			const context = createMockExecutionContext({
				authorization: `Bearer ${mockLongLiveToken}`,
			});
			const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			// JWT verify returns a payload that doesn't indicate display or user type
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: 'some-id', type: 'api' });
			jest.spyOn(tokensService, 'findAllByOwner').mockResolvedValue([]);
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(mockThirdPartyLongLiveToken);

			const result = await guard.canActivate(context);

			expect(result).toBe(true);
			expect(tokensService.recordUsage).toHaveBeenCalledWith(mockThirdPartyLongLiveToken);
			expect(request.auth).toEqual({
				type: 'token',
				tokenId: mockThirdPartyLongLiveToken.id,
				ownerType: TokenOwnerType.THIRD_PARTY,
				ownerId: null,
				role: UserRole.USER,
			});
		});

		it('should throw UnauthorizedException when long-live token not found', async () => {
			const context = createMockExecutionContext({
				authorization: `Bearer unknown-long-live-token`,
			});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: 'some-id', type: 'api' });
			jest.spyOn(tokensService, 'findAllByOwner').mockResolvedValue([]);
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(null);

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});

		it('should throw UnauthorizedException when long-live token is revoked', async () => {
			const revokedToken = { ...mockThirdPartyLongLiveToken, revoked: true } as unknown as LongLiveTokenEntity;

			const context = createMockExecutionContext({
				authorization: `Bearer ${mockLongLiveToken}`,
			});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: 'some-id', type: 'api' });
			jest.spyOn(tokensService, 'findAllByOwner').mockResolvedValue([]);
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(revokedToken);

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});

		it('should throw UnauthorizedException when long-live token is expired', async () => {
			const expiredToken = {
				...mockThirdPartyLongLiveToken,
				expiresAt: new Date(Date.now() - 1000),
			} as unknown as LongLiveTokenEntity;

			const context = createMockExecutionContext({
				authorization: `Bearer ${mockLongLiveToken}`,
			});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: 'some-id', type: 'api' });
			jest.spyOn(tokensService, 'findAllByOwner').mockResolvedValue([]);
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(expiredToken);

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});

		it('should authenticate user long-live token with owner', async () => {
			const userLongLiveToken = {
				...mockThirdPartyLongLiveToken,
				ownerType: TokenOwnerType.USER,
				ownerId: mockUserId,
			} as unknown as LongLiveTokenEntity;

			const context = createMockExecutionContext({
				authorization: `Bearer ${mockLongLiveToken}`,
			});
			const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: 'some-id', type: 'api' });
			jest.spyOn(tokensService, 'findAllByOwner').mockResolvedValue([]);
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(userLongLiveToken);
			jest.spyOn(usersService, 'findOne').mockResolvedValue(mockUser);

			const result = await guard.canActivate(context);

			expect(result).toBe(true);
			expect(request.auth).toEqual({
				type: 'token',
				tokenId: userLongLiveToken.id,
				ownerType: TokenOwnerType.USER,
				ownerId: mockUserId,
				role: mockUser.role,
			});
		});

		it('should authenticate display long-live token', async () => {
			const displayLongLiveToken = {
				...mockThirdPartyLongLiveToken,
				ownerType: TokenOwnerType.DISPLAY,
				ownerId: mockDisplayId,
			} as unknown as LongLiveTokenEntity;

			const context = createMockExecutionContext({
				authorization: `Bearer ${mockLongLiveToken}`,
			});
			const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: 'some-id', type: 'api' });
			jest.spyOn(tokensService, 'findAllByOwner').mockResolvedValue([]);
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(displayLongLiveToken);

			const result = await guard.canActivate(context);

			expect(result).toBe(true);
			expect(request.auth).toEqual({
				type: 'token',
				tokenId: displayLongLiveToken.id,
				ownerType: TokenOwnerType.DISPLAY,
				ownerId: mockDisplayId,
				role: UserRole.USER,
			});
		});

		it('should authenticate display token without ownerId', async () => {
			const displayTokenWithoutOwner = {
				...mockThirdPartyLongLiveToken,
				ownerType: TokenOwnerType.DISPLAY,
				ownerId: null,
			} as unknown as LongLiveTokenEntity;

			const context = createMockExecutionContext({
				authorization: `Bearer ${mockLongLiveToken}`,
			});
			const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: 'some-id', type: 'api' });
			jest.spyOn(tokensService, 'findAllByOwner').mockResolvedValue([]);
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(displayTokenWithoutOwner);

			const result = await guard.canActivate(context);

			expect(result).toBe(true);
			expect(request.auth).toEqual({
				type: 'token',
				tokenId: displayTokenWithoutOwner.id,
				ownerType: TokenOwnerType.DISPLAY,
				ownerId: null,
				role: UserRole.USER,
			});
		});
	});

	describe('MCP endpoint isolation', () => {
		const markMcpEndpoint = () => {
			jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: string) => {
				return key === IS_MCP_ENDPOINT_KEY;
			});
		};

		it('should authenticate an active MCP client only on an MCP endpoint', async () => {
			const context = createMockExecutionContext({ authorization: `Bearer ${mockMcpToken}` });
			const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
			markMcpEndpoint();
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({
				sub: mockMcpClientId,
				type: TokenOwnerType.MCP,
			});
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(mockMcpLongLiveToken);
			jest.spyOn(mcpClientsService, 'findActiveByToken').mockResolvedValue({ id: mockMcpClientId } as never);

			await expect(guard.canActivate(context)).resolves.toBe(true);
			expect(jwtService.verifyAsync).toHaveBeenCalledWith(mockMcpToken, { audience: mockMcpAudience });
			expect(request.auth).toMatchObject({
				ownerType: TokenOwnerType.MCP,
				ownerId: mockMcpClientId,
				capabilities: [],
			});
		});

		it('defers an opaque bearer and missing credentials to the isolated OAuth verifier only while the gate is open', async () => {
			mcpOAuthRouteGate.isOpen = true;
			const opaque = createMockExecutionContext({ authorization: 'Bearer opaque-oauth-token' });
			const missing = createMockExecutionContext();
			markMcpEndpoint();
			jest.spyOn(jwtService, 'verifyAsync').mockRejectedValue(new UnauthorizedException('not a static JWT'));

			await expect(guard.canActivate(opaque)).resolves.toBe(true);
			await expect(guard.canActivate(missing)).resolves.toBe(true);
			expect(opaque.switchToHttp().getRequest<AuthenticatedRequest>().auth).toBeUndefined();
			expect(missing.switchToHttp().getRequest<AuthenticatedRequest>().auth).toBeUndefined();
			expect(mcpAuditService.recordAuthenticationFailure).not.toHaveBeenCalled();
		});

		it('should reject an MCP credential on an ordinary REST endpoint', async () => {
			const context = createMockExecutionContext({ authorization: `Bearer ${mockMcpToken}` });
			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({
				sub: mockMcpClientId,
				type: TokenOwnerType.MCP,
			});

			await expect(guard.canActivate(context)).rejects.toThrow('MCP credentials are only valid on the MCP endpoint');
		});

		it.each([false, true])(
			'should reject an OAuth MCP discriminator on static/ordinary auth paths (%s)',
			async (mcp) => {
				const context = createMockExecutionContext({ authorization: 'Bearer oauth-token' });
				jest
					.spyOn(reflector, 'getAllAndOverride')
					.mockImplementation((key: string) => (key === IS_MCP_ENDPOINT_KEY ? mcp : false));
				jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({
					sub: 'oauth-access-token',
					type: MCP_OAUTH_PRINCIPAL_TYPE,
				});

				await expect(guard.canActivate(context)).rejects.toThrow(
					'OAuth MCP credentials require the isolated OAuth verifier',
				);
				expect(tokensService.findAuthenticationTokenByHash).not.toHaveBeenCalled();
			},
		);

		it('should reject a personal token on an MCP endpoint', async () => {
			const context = createMockExecutionContext({ authorization: `Bearer ${mockLongLiveToken}` });
			markMcpEndpoint();
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({ sub: mockUserId, type: 'personal' });

			await expect(guard.canActivate(context)).rejects.toThrow('An MCP credential is required');
			expect(mcpAuditService.recordAuthenticationFailure).toHaveBeenCalledWith(
				{ requestId: 'request-1' },
				'invalid_credential',
			);
		});

		it('should reject a rotated or disabled MCP client credential', async () => {
			const context = createMockExecutionContext({ authorization: `Bearer ${mockMcpToken}` });
			markMcpEndpoint();
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({
				sub: mockMcpClientId,
				type: TokenOwnerType.MCP,
			});
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockResolvedValue(mockMcpLongLiveToken);
			jest.spyOn(mcpClientsService, 'findActiveByToken').mockResolvedValue(null);

			await expect(guard.canActivate(context)).rejects.toThrow(
				'MCP client is disabled or the credential has been rotated',
			);
			expect(mcpAuditService.recordAuthenticationFailure).toHaveBeenCalledWith(
				{ requestId: 'request-1' },
				'invalid_credential',
			);
		});

		it('should distinguish an MCP authentication backend failure from an invalid credential', async () => {
			const context = createMockExecutionContext({ authorization: `Bearer ${mockMcpToken}` });
			markMcpEndpoint();
			jest.spyOn(jwtService, 'verifyAsync').mockResolvedValue({
				sub: mockMcpClientId,
				type: TokenOwnerType.MCP,
			});
			jest.spyOn(tokensService, 'findAuthenticationTokenByHash').mockRejectedValue(new Error('database unavailable'));

			await expect(guard.canActivate(context)).rejects.toThrow('database unavailable');
			expect(mcpAuditService.recordAuthenticationFailure).toHaveBeenCalledWith(
				{ requestId: 'request-1' },
				'authentication_error',
			);
		});

		it('should preserve an MCP audience lookup failure as an authentication backend error', async () => {
			const context = createMockExecutionContext({ authorization: `Bearer ${mockMcpToken}` });
			markMcpEndpoint();
			jest.spyOn(mcpInstallationService, 'getAudience').mockRejectedValue(new Error('database unavailable'));

			await expect(guard.canActivate(context)).rejects.toThrow('database unavailable');
			expect(jwtService.verifyAsync).not.toHaveBeenCalled();
			expect(mcpAuditService.recordAuthenticationFailure).toHaveBeenCalledWith(
				{ requestId: 'request-1' },
				'authentication_error',
			);
		});
	});

	describe('extractTokenFromHeader', () => {
		it('should return undefined for missing authorization header', async () => {
			const context = createMockExecutionContext({});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});

		it('should return undefined for non-Bearer token', async () => {
			const context = createMockExecutionContext({
				authorization: 'Basic some-token',
			});

			jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);

			await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
			expect(tokensService.recordUsage).not.toHaveBeenCalled();
		});
	});
});
