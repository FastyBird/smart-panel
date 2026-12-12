import { FastifyReply, FastifyRequest } from 'fastify';

import { Body, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiHeader, ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { createExtensionLogger } from '../../../common/logger';
import { ClientAddressService } from '../../api/services/client-address.service';
import {
	ApiBadRequestResponse,
	ApiCreatedSuccessResponse,
	ApiForbiddenResponse,
	ApiInternalServerErrorResponse,
	ApiNotFoundResponse,
	ApiSuccessResponse,
} from '../../swagger/decorators/api-documentation.decorator';
import { UsersService } from '../../users/services/users.service';
import {
	AUTH_MODULE_API_TAG_NAME,
	AUTH_MODULE_NAME,
	REFRESH_TOKEN_COOKIE_NAME,
	SESSION_TRANSPORT_HEADER,
	SESSION_TRANSPORT_STORAGE,
} from '../auth.constants';
import { AuthNotFoundException, AuthUnauthorizedException } from '../auth.exceptions';
import { ReqCheckEmailDto } from '../dto/check-email.dto';
import { ReqCheckUsernameDto } from '../dto/check-username.dto';
import { ReqLoginDto } from '../dto/login.dto';
import { ReqLogoutDto } from '../dto/logout.dto';
import { ReqRefreshDto } from '../dto/refresh-token.dto';
import { ReqRegisterDto } from '../dto/register.dto';
import { AuthenticatedRequest } from '../guards/auth.guard';
import { Public } from '../guards/auth.guard';
import {
	CheckEmailResponseModel,
	CheckUsernameResponseModel,
	LoginResponseModel,
	ProfileResponseModel,
	RefreshResponseModel,
} from '../models/auth-response.model';
import { AuthSessionService } from '../services/auth-session.service';
import { AuthService } from '../services/auth.service';

@ApiTags(AUTH_MODULE_API_TAG_NAME)
@Controller('auth')
export class AuthController {
	private readonly logger = createExtensionLogger(AUTH_MODULE_NAME, 'AuthController');

	constructor(
		private readonly authService: AuthService,
		private readonly userService: UsersService,
		private readonly clientAddressService: ClientAddressService,
		private readonly authSessionService: AuthSessionService,
	) {}

	@ApiOperation({
		tags: [AUTH_MODULE_API_TAG_NAME],
		summary: 'User login',
		description:
			'Authenticate user and return access tokens. Both tokens are returned in the body. The refresh token is also ' +
			`set as the HttpOnly, SameSite=Strict \`${REFRESH_TOKEN_COOKIE_NAME}\` cookie scoped to the auth endpoints ` +
			'(Secure over HTTPS), unless the storage session transport is granted.',
		operationId: 'create-auth-module-login',
	})
	@ApiHeader({
		name: SESSION_TRANSPORT_HEADER,
		required: false,
		description:
			`\`${SESSION_TRANSPORT_STORAGE}\` asks not to set the refresh token cookie (admin inside a cross-site frame). ` +
			'Honoured only when FB_ADMIN_FRAME_ANCESTORS is set and the Origin is the admin origin; otherwise ignored.',
		schema: { type: 'string', enum: [SESSION_TRANSPORT_STORAGE] },
	})
	@ApiBody({ type: ReqLoginDto, description: 'Login credentials' })
	@ApiSuccessResponse(LoginResponseModel, 'Successfully authenticated')
	@ApiBadRequestResponse('Invalid login credentials')
	@ApiNotFoundResponse('User not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Throttle({ default: { limit: 5, ttl: 60000 } })
	@Public()
	@Post('login')
	async login(
		@Body() body: ReqLoginDto,
		@Req() request: FastifyRequest,
		@Res({ passthrough: true }) reply: FastifyReply,
	): Promise<LoginResponseModel> {
		try {
			this.logger.debug(`Attempting login for username=${body.data.username}`);

			const clientIp = this.clientAddressService.resolve(request).address;
			const data = await this.authService.login(body.data, { ip: clientIp });

			this.logger.debug(`Successful login for username=${body.data.username}`);

			if (!this.authSessionService.useStorageTransport(request)) {
				this.authSessionService.setRefreshCookie(request, reply, data.refreshToken);
			}

			const response = new LoginResponseModel();
			response.data = data;

			return response;
		} catch (error) {
			if (error instanceof AuthNotFoundException) {
				throw new NotFoundException(error.message);
			}

			throw error;
		}
	}

	@ApiOperation({
		tags: [AUTH_MODULE_API_TAG_NAME],
		summary: 'Register new user',
		description: 'Register the application owner account',
		operationId: 'create-auth-module-register',
	})
	@ApiBody({ type: ReqRegisterDto, description: 'User registration data' })
	@ApiNoContentResponse({ description: 'User successfully registered' })
	@ApiBadRequestResponse('Invalid input data')
	@ApiForbiddenResponse('Owner already exists')
	@ApiInternalServerErrorResponse('Internal server error')
	@Throttle({ default: { limit: 5, ttl: 60000 } })
	@Public()
	@HttpCode(204)
	@Post('register')
	async register(@Body() body: ReqRegisterDto): Promise<void> {
		const owner = await this.userService.findOwner();

		if (owner) {
			this.logger.warn('Owner already registered');

			throw new ForbiddenException('Application owner already exists');
		}

		this.logger.debug(`Registering new user username=${body.data.username}, email=${body.data.email}`);

		await this.authService.register(body.data);

		this.logger.debug(`Successfully registered user username=${body.data.username}`);
	}

	@ApiOperation({
		tags: [AUTH_MODULE_API_TAG_NAME],
		summary: 'Refresh access token',
		description:
			'Get a new token pair using a refresh token, from the body or, when the body has none, from the ' +
			`\`${REFRESH_TOKEN_COOKIE_NAME}\` session cookie. The presented refresh token is rotated. A cookie request ` +
			'must be sent as application/json from a trusted origin. Both new tokens are returned in the body, and the ' +
			'new refresh token is set as the session cookie unless the storage session transport is granted.',
		operationId: 'update-auth-module-refresh',
	})
	@ApiHeader({
		name: SESSION_TRANSPORT_HEADER,
		required: false,
		description:
			`\`${SESSION_TRANSPORT_STORAGE}\` asks not to set the refresh token cookie (admin inside a cross-site frame). ` +
			'Honoured only when FB_ADMIN_FRAME_ANCESTORS is set and the Origin is the admin origin; otherwise ignored.',
		schema: { type: 'string', enum: [SESSION_TRANSPORT_STORAGE] },
	})
	@ApiBody({ type: ReqRefreshDto, required: false, description: 'Refresh token; optional with the session cookie' })
	@ApiCreatedSuccessResponse(RefreshResponseModel, 'Token successfully refreshed')
	@ApiBadRequestResponse('Invalid refresh token data')
	@ApiForbiddenResponse('Invalid, expired or missing refresh token, or a cookie request from an untrusted origin')
	@ApiNotFoundResponse('Refresh token not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Throttle({ default: { limit: 30, ttl: 60000 } })
	@Public()
	@Post('refresh')
	async refreshAccessToken(
		@Body() body: ReqRefreshDto,
		@Req() request: FastifyRequest,
		@Res({ passthrough: true }) reply: FastifyReply,
	): Promise<RefreshResponseModel> {
		const bodyToken = body?.data?.token;
		let token: string | null = bodyToken ?? null;

		if (!token) {
			this.authSessionService.assertCookieRequestAllowed(request);

			token = this.authSessionService.readRefreshCookie(request);

			if (!token) {
				throw new ForbiddenException('Invalid or expired token');
			}
		}

		try {
			const data = await this.authService.refreshAccessToken(token);

			this.logger.debug('Successfully refreshed user access token');

			if (!this.authSessionService.useStorageTransport(request)) {
				this.authSessionService.setRefreshCookie(request, reply, data.refreshToken);
			} else if (this.authSessionService.readRefreshCookie(request) === token) {
				// The cookie still holds the token just rotated; a later cookie refresh would replay it as reuse.
				this.authSessionService.clearRefreshCookie(request, reply);
			}

			const response = new RefreshResponseModel();
			response.data = data;

			return response;
		} catch (error) {
			if (error instanceof AuthUnauthorizedException) {
				// The cookie is left alone: a stale request can fail after a concurrent one stored a newer cookie, and
				// clearing it would end a live session. A dead cookie only costs a rejected refresh until it expires.
				throw new ForbiddenException(error.message);
			}

			throw error;
		}
	}

	@ApiOperation({
		tags: [AUTH_MODULE_API_TAG_NAME],
		summary: 'Log out',
		description:
			'End the login session of a refresh token, from the body or, when the body has none, from the ' +
			`\`${REFRESH_TOKEN_COOKIE_NAME}\` session cookie: every refresh token of the session and its access tokens ` +
			'are revoked, and the session cookie is cleared unless a body token of another session was given. A cookie ' +
			'request must be sent as application/json from a trusted origin. Answers 204 whether or not the token was ' +
			'valid.',
		operationId: 'create-auth-module-logout',
	})
	@ApiBody({ type: ReqLogoutDto, required: false, description: 'Refresh token; optional with the session cookie' })
	@ApiNoContentResponse({ description: 'Session ended (or there was none) and the session cookie cleared' })
	@ApiBadRequestResponse('Invalid logout data')
	@ApiForbiddenResponse('A cookie request from an untrusted origin')
	@ApiInternalServerErrorResponse('Internal server error')
	@Throttle({ default: { limit: 30, ttl: 60000 } })
	@Public()
	@HttpCode(204)
	@Post('logout')
	async logout(
		@Body() body: ReqLogoutDto,
		@Req() request: FastifyRequest,
		@Res({ passthrough: true }) reply: FastifyReply,
	): Promise<void> {
		const bodyToken = body?.data?.token ?? null;
		let token: string | null = bodyToken;

		if (!token) {
			this.authSessionService.assertCookieRequestAllowed(request);

			token = this.authSessionService.readRefreshCookie(request);
		}

		// Revoke first: if it fails, the cookie stays so the session can still be ended by a retry.
		if (token) {
			await this.authService.logout(token);
		}

		// A body token ends only its own session: a cookie holding another session's token (a top-level tab next to
		// a framed admin on the storage transport) stays, as that session is still live.
		if (!bodyToken || this.authSessionService.readRefreshCookie(request) === bodyToken) {
			this.authSessionService.clearRefreshCookie(request, reply);
		}

		this.logger.debug('Session logged out');
	}

	@ApiOperation({
		tags: [AUTH_MODULE_API_TAG_NAME],
		summary: 'Check username availability',
		description: 'Verify if a username is available for registration',
		operationId: 'validate-auth-module-check-username',
	})
	@ApiBody({ type: ReqCheckUsernameDto, description: 'Username to check' })
	@ApiSuccessResponse(CheckUsernameResponseModel, 'Username availability result')
	@ApiBadRequestResponse('Invalid username')
	@ApiInternalServerErrorResponse('Internal server error')
	@Throttle({ default: { limit: 5, ttl: 60000 } })
	@Public()
	@Post('check/username')
	async checkUsername(@Body() body: ReqCheckUsernameDto): Promise<CheckUsernameResponseModel> {
		this.logger.debug(`Checking availability for username=${body.data.username}`);

		const data = await this.authService.checkUsername(body.data);

		this.logger.debug(`Username=${body.data.username} available=${data.valid}`);

		const response = new CheckUsernameResponseModel();
		response.data = data;

		return response;
	}

	@ApiOperation({
		tags: [AUTH_MODULE_API_TAG_NAME],
		summary: 'Check email availability',
		description: 'Verify if an email is available for registration',
		operationId: 'validate-auth-module-check-email',
	})
	@ApiBody({ type: ReqCheckEmailDto, description: 'Email to check' })
	@ApiSuccessResponse(CheckEmailResponseModel, 'Email availability result')
	@ApiBadRequestResponse('Invalid email')
	@ApiInternalServerErrorResponse('Internal server error')
	@Throttle({ default: { limit: 5, ttl: 60000 } })
	@Public()
	@Post('check/email')
	async checkEmail(@Body() body: ReqCheckEmailDto): Promise<CheckEmailResponseModel> {
		this.logger.debug(`Checking availability for email=${body.data.email}`);

		const data = await this.authService.checkEmail(body.data);

		this.logger.debug(`Email=${body.data.email} available=${data.valid}`);

		const response = new CheckEmailResponseModel();
		response.data = data;

		return response;
	}

	@ApiOperation({
		tags: [AUTH_MODULE_API_TAG_NAME],
		summary: 'Get user profile',
		description: 'Retrieve the authenticated user profile information',
		operationId: 'get-auth-module-profile',
	})
	@ApiSuccessResponse(ProfileResponseModel, 'User profile retrieved')
	@ApiBadRequestResponse('Invalid request')
	@ApiNotFoundResponse('User not found')
	@ApiForbiddenResponse('User not authenticated')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get('profile')
	async getProfile(@Req() req: AuthenticatedRequest): Promise<ProfileResponseModel> {
		const { auth } = req;

		if (!auth || auth.type !== 'user') {
			throw new ForbiddenException('User not found');
		}

		this.logger.debug(`Fetching profile for user=${auth.id}`);

		const userData = await this.authService.getProfile(auth.id);

		this.logger.debug(`Successfully fetched profile for user=${auth.id}`);

		const response = new ProfileResponseModel();
		response.data = userData;

		return response;
	}
}
