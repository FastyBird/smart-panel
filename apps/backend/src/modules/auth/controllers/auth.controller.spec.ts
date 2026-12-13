/*
eslint-disable @typescript-eslint/unbound-method,
@typescript-eslint/no-unsafe-argument
*/
/*
Reason: The mocking and test setup requires dynamic assignment and
handling of Jest mocks, which ESLint rules flag unnecessarily.
*/
import { FastifyReply, FastifyRequest } from 'fastify';

import { ForbiddenException, UnsupportedMediaTypeException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { toInstance } from '../../../common/utils/transform.utils';
import { ClientAddressService } from '../../api/services/client-address.service';
import { UserEntity } from '../../users/entities/users.entity';
import { UsersService } from '../../users/services/users.service';
import { UserRole } from '../../users/users.constants';
import { AuthException, AuthUnauthorizedException } from '../auth.exceptions';
import { CheckEmailDto } from '../dto/check-email.dto';
import { CheckUsernameDto } from '../dto/check-username.dto';
import { LoginDto } from '../dto/login.dto';
import { RegisterDto } from '../dto/register.dto';
import {
	CheckEmailResponseModel,
	CheckUsernameResponseModel,
	LoginResponseModel,
	ProfileResponseModel,
} from '../models/auth-response.model';
import { CheckModel, LoggedInModel, RefreshTokenModel } from '../models/auth.model';
import { AuthSessionService } from '../services/auth-session.service';
import { AuthService } from '../services/auth.service';

import { AuthController } from './auth.controller';

describe('AuthController', () => {
	let module: TestingModule | undefined;
	let controller: AuthController;
	let authService: AuthService;
	let usersService: UsersService;
	let clientAddressService: ClientAddressService;
	let session: jest.Mocked<
		Pick<
			AuthSessionService,
			| 'readRefreshCookie'
			| 'useStorageTransport'
			| 'setRefreshCookie'
			| 'clearRefreshCookie'
			| 'assertCookieRequestAllowed'
		>
	>;
	const reply = {} as FastifyReply;

	beforeEach(async () => {
		module = await Test.createTestingModule({
			controllers: [AuthController],
			providers: [
				{
					provide: AuthService,
					useValue: {
						login: jest.fn(),
						register: jest.fn(),
						checkUsername: jest.fn(),
						checkEmail: jest.fn(),
						getProfile: jest.fn(),
						refreshAccessToken: jest.fn(),
						logout: jest.fn(),
					},
				},
				{
					provide: AuthSessionService,
					useValue: {
						readRefreshCookie: jest.fn().mockReturnValue(null),
						useStorageTransport: jest.fn().mockReturnValue(false),
						setRefreshCookie: jest.fn(),
						clearRefreshCookie: jest.fn(),
						assertCookieRequestAllowed: jest.fn(),
					},
				},
				{
					provide: UsersService,
					useValue: {
						findByUsername: jest.fn(),
						findOwner: jest.fn(),
					},
				},
				{
					provide: ClientAddressService,
					useValue: {
						resolve: jest.fn().mockReturnValue({
							address: '203.0.113.5',
							forwarded: false,
							secure: false,
							peer: '203.0.113.5',
							ignoredForwardedHeaders: false,
						}),
					},
				},
			],
		}).compile();

		controller = module.get<AuthController>(AuthController);
		authService = module.get<AuthService>(AuthService);
		usersService = module.get<UsersService>(UsersService);
		clientAddressService = module.get<ClientAddressService>(ClientAddressService);
		session = module.get(AuthSessionService);
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.clearAllMocks();
	});

	it('should be defined', () => {
		expect(controller).toBeDefined();
		expect(authService).toBeDefined();
		expect(usersService).toBeDefined();
	});

	describe('login', () => {
		it('should return a valid token', async () => {
			const loginDto: LoginDto = { username: 'testuser', password: 'password' };
			const serviceResponse = toInstance(LoggedInModel, { accessToken: 'valid-token', refreshToken: 'refresh-token' });
			const expectedResponse = toInstance(LoginResponseModel, { data: serviceResponse });
			const request = {} as FastifyRequest;

			jest.spyOn(authService, 'login').mockResolvedValue(serviceResponse);

			await expect(controller.login({ data: loginDto }, request, reply)).resolves.toEqual(expectedResponse);
			expect(clientAddressService.resolve).toHaveBeenCalledWith(request);
			expect(authService.login).toHaveBeenCalledWith(loginDto, { ip: '203.0.113.5' });
			expect(session.setRefreshCookie).toHaveBeenCalledWith(request, reply, 'refresh-token');
		});

		it('does not set the cookie when the storage transport is granted, but still returns both tokens', async () => {
			const serviceResponse = toInstance(LoggedInModel, { accessToken: 'valid-token', refreshToken: 'refresh-token' });
			const request = {} as FastifyRequest;

			jest.spyOn(authService, 'login').mockResolvedValue(serviceResponse);
			session.useStorageTransport.mockReturnValue(true);

			const response = await controller.login({ data: { username: 'u', password: 'p' } }, request, reply);

			expect(response.data.refreshToken).toBe('refresh-token');
			expect(session.setRefreshCookie).not.toHaveBeenCalled();
		});
	});

	describe('refresh', () => {
		const pair = toInstance(RefreshTokenModel, { accessToken: 'new-access', refreshToken: 'new-refresh' });
		const request = {} as FastifyRequest;

		it('refreshes a body token without the cookie CSRF checks and sets the new cookie', async () => {
			jest.spyOn(authService, 'refreshAccessToken').mockResolvedValue(pair);

			const response = await controller.refreshAccessToken({ data: { token: 'body-token' } }, request, reply);

			expect(response.data).toEqual(pair);
			expect(authService.refreshAccessToken).toHaveBeenCalledWith('body-token');
			expect(session.assertCookieRequestAllowed).not.toHaveBeenCalled();
			expect(session.readRefreshCookie).not.toHaveBeenCalled();
			expect(session.setRefreshCookie).toHaveBeenCalledWith(request, reply, 'new-refresh');
		});

		it('falls back to the cookie when the body has no token, after the CSRF checks', async () => {
			jest.spyOn(authService, 'refreshAccessToken').mockResolvedValue(pair);
			session.readRefreshCookie.mockReturnValue('cookie-token');

			await controller.refreshAccessToken({}, request, reply);

			expect(session.assertCookieRequestAllowed).toHaveBeenCalledWith(request);
			expect(authService.refreshAccessToken).toHaveBeenCalledWith('cookie-token');
			expect(session.setRefreshCookie).toHaveBeenCalledWith(request, reply, 'new-refresh');
		});

		it('refuses a cookie request that fails the CSRF checks without reading the cookie', async () => {
			session.assertCookieRequestAllowed.mockImplementation(() => {
				throw new UnsupportedMediaTypeException();
			});

			await expect(controller.refreshAccessToken({ data: {} }, request, reply)).rejects.toThrow(
				UnsupportedMediaTypeException,
			);
			expect(session.readRefreshCookie).not.toHaveBeenCalled();
			expect(authService.refreshAccessToken).not.toHaveBeenCalled();
		});

		it('answers 403 when there is neither a body token nor a cookie', async () => {
			await expect(controller.refreshAccessToken({}, request, reply)).rejects.toThrow(ForbiddenException);
			expect(authService.refreshAccessToken).not.toHaveBeenCalled();
		});

		it('keeps a rejected cookie, which a concurrent refresh may already have replaced with a newer one', async () => {
			session.readRefreshCookie.mockReturnValue('cookie-token');
			jest.spyOn(authService, 'refreshAccessToken').mockRejectedValue(new AuthUnauthorizedException('nope'));

			await expect(controller.refreshAccessToken({}, request, reply)).rejects.toThrow(ForbiddenException);
			expect(session.clearRefreshCookie).not.toHaveBeenCalled();
		});

		it('keeps the cookie when the refresh fails operationally', async () => {
			session.readRefreshCookie.mockReturnValue('cookie-token');
			jest.spyOn(authService, 'refreshAccessToken').mockRejectedValue(new AuthException('db down'));

			await expect(controller.refreshAccessToken({}, request, reply)).rejects.toThrow(AuthException);
			expect(session.clearRefreshCookie).not.toHaveBeenCalled();
		});

		it('does not clear the cookie when a rejected token came from the body', async () => {
			jest.spyOn(authService, 'refreshAccessToken').mockRejectedValue(new AuthUnauthorizedException('nope'));

			await expect(controller.refreshAccessToken({ data: { token: 'body' } }, request, reply)).rejects.toThrow(
				ForbiddenException,
			);
			expect(session.clearRefreshCookie).not.toHaveBeenCalled();
		});

		it('does not set the cookie when the storage transport is granted', async () => {
			jest.spyOn(authService, 'refreshAccessToken').mockResolvedValue(pair);
			session.useStorageTransport.mockReturnValue(true);

			const response = await controller.refreshAccessToken({ data: { token: 'body-token' } }, request, reply);

			expect(response.data.refreshToken).toBe('new-refresh');
			expect(session.setRefreshCookie).not.toHaveBeenCalled();
			expect(session.clearRefreshCookie).not.toHaveBeenCalled();
		});

		it('expires a cookie still holding the token rotated under the storage transport', async () => {
			jest.spyOn(authService, 'refreshAccessToken').mockResolvedValue(pair);
			session.useStorageTransport.mockReturnValue(true);
			session.readRefreshCookie.mockReturnValue('body-token');

			await controller.refreshAccessToken({ data: { token: 'body-token' } }, request, reply);

			expect(session.setRefreshCookie).not.toHaveBeenCalled();
			expect(session.clearRefreshCookie).toHaveBeenCalledWith(request, reply);
		});

		it('keeps a cookie of another session under the storage transport', async () => {
			jest.spyOn(authService, 'refreshAccessToken').mockResolvedValue(pair);
			session.useStorageTransport.mockReturnValue(true);
			session.readRefreshCookie.mockReturnValue('other-session-token');

			await controller.refreshAccessToken({ data: { token: 'body-token' } }, request, reply);

			expect(session.clearRefreshCookie).not.toHaveBeenCalled();
		});
	});

	describe('logout', () => {
		const request = {} as FastifyRequest;

		it('revokes a body token and clears a cookie holding the same token', async () => {
			session.readRefreshCookie.mockReturnValue('body-token');

			await expect(controller.logout({ data: { token: 'body-token' } }, request, reply)).resolves.toBeUndefined();

			expect(session.assertCookieRequestAllowed).not.toHaveBeenCalled();
			expect(authService.logout).toHaveBeenCalledWith('body-token');
			expect(session.clearRefreshCookie).toHaveBeenCalledWith(request, reply);
		});

		it('revokes a body token but keeps a cookie of another session', async () => {
			session.readRefreshCookie.mockReturnValue('other-session-token');

			await controller.logout({ data: { token: 'body-token' } }, request, reply);

			expect(authService.logout).toHaveBeenCalledWith('body-token');
			expect(session.clearRefreshCookie).not.toHaveBeenCalled();
		});

		it('revokes a body token without touching cookies when the browser sends none', async () => {
			await controller.logout({ data: { token: 'body-token' } }, request, reply);

			expect(authService.logout).toHaveBeenCalledWith('body-token');
			expect(session.clearRefreshCookie).not.toHaveBeenCalled();
		});

		it('revokes the cookie token after the CSRF checks', async () => {
			session.readRefreshCookie.mockReturnValue('cookie-token');

			await controller.logout({}, request, reply);

			expect(session.assertCookieRequestAllowed).toHaveBeenCalledWith(request);
			expect(authService.logout).toHaveBeenCalledWith('cookie-token');
			expect(session.clearRefreshCookie).toHaveBeenCalled();
		});

		it('keeps the cookie when the revocation fails, so a retry can still end the session', async () => {
			session.readRefreshCookie.mockReturnValue('cookie-token');
			jest.spyOn(authService, 'logout').mockRejectedValue(new AuthException('db down'));

			await expect(controller.logout({}, request, reply)).rejects.toThrow(AuthException);
			expect(session.clearRefreshCookie).not.toHaveBeenCalled();
		});

		it('still clears the cookie when there is no token to revoke', async () => {
			await controller.logout({}, request, reply);

			expect(authService.logout).not.toHaveBeenCalled();
			expect(session.clearRefreshCookie).toHaveBeenCalled();
		});

		it('neither revokes nor clears on a cookie request that fails the CSRF checks', async () => {
			session.assertCookieRequestAllowed.mockImplementation(() => {
				throw new ForbiddenException();
			});

			await expect(controller.logout({}, request, reply)).rejects.toThrow(ForbiddenException);
			expect(authService.logout).not.toHaveBeenCalled();
			expect(session.clearRefreshCookie).not.toHaveBeenCalled();
		});
	});

	describe('register', () => {
		it('should register a new user', async () => {
			const registerDto: RegisterDto = { username: 'newuser', password: 'password' };

			jest.spyOn(authService, 'register');

			await expect(controller.register({ data: registerDto })).resolves.toBeUndefined();
			expect(authService.register).toHaveBeenCalledWith(registerDto);
		});
	});

	describe('checkUsername', () => {
		it('should check username availability', async () => {
			const username: CheckUsernameDto = { username: 'testuser' };
			const serviceResponse = toInstance(CheckModel, { valid: true });
			const expectedResponse = toInstance(CheckUsernameResponseModel, { data: serviceResponse });

			jest.spyOn(authService, 'checkUsername').mockResolvedValue(serviceResponse);

			await expect(controller.checkUsername({ data: username })).resolves.toEqual(expectedResponse);
			expect(authService.checkUsername).toHaveBeenCalledWith(username);
		});
	});

	describe('checkEmail', () => {
		it('should check email availability', async () => {
			const email: CheckEmailDto = { email: 'test@example.com' };
			const serviceResponse = toInstance(CheckModel, { valid: true });
			const expectedResponse = toInstance(CheckEmailResponseModel, { data: serviceResponse });

			jest.spyOn(authService, 'checkEmail').mockResolvedValue(serviceResponse);

			await expect(controller.checkEmail({ data: email })).resolves.toEqual(expectedResponse);
			expect(authService.checkEmail).toHaveBeenCalledWith(email);
		});
	});

	describe('getProfile', () => {
		it('should return user profile', async () => {
			const auth = { type: 'user', id: '123', role: UserRole.OWNER };
			const requestMock = { auth };
			const expectedUser = new UserEntity();
			expectedUser.id = '123';
			const expectedResponse = toInstance(ProfileResponseModel, { data: expectedUser });

			jest.spyOn(authService, 'getProfile').mockResolvedValue(expectedUser);

			await expect(controller.getProfile(requestMock as any)).resolves.toEqual(expectedResponse);
			expect(authService.getProfile).toHaveBeenCalledWith('123');
		});

		it('should throw ForbiddenException if no user is found', async () => {
			await expect(controller.getProfile({} as any)).rejects.toThrow(ForbiddenException);
			await expect(controller.getProfile({ auth: null } as any)).rejects.toThrow(ForbiddenException);
		});

		it('should throw ForbiddenException if auth type is not user', async () => {
			const auth = { type: 'token', tokenId: '123', ownerType: 'display', ownerId: '456', role: UserRole.USER };
			await expect(controller.getProfile({ auth } as any)).rejects.toThrow(ForbiddenException);
		});
	});
});
