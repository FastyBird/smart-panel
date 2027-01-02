import {
	Body,
	Controller,
	Delete,
	ForbiddenException,
	Get,
	Header,
	Headers,
	HttpCode,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Req,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ApiBody, ApiNoContentResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { createExtensionLogger } from '../../../common/logger';
import { TokenOwnerType } from '../../auth/auth.constants';
import { AcceptRotatedDisplayToken, AuthenticatedRequest } from '../../auth/guards/auth.guard';
import { TokensService } from '../../auth/services/tokens.service';
import {
	ApiBadRequestResponse,
	ApiForbiddenResponse,
	ApiInternalServerErrorResponse,
	ApiNotFoundResponse,
	ApiSuccessResponse,
	ApiUnprocessableEntityResponse,
} from '../../swagger/decorators/api-documentation.decorator';
import { Roles } from '../../users/guards/roles.guard';
import { UserRole } from '../../users/users.constants';
import {
	DISPLAYS_MODULE_API_TAG_NAME,
	DISPLAYS_MODULE_NAME,
	DISPLAY_SNAPSHOT_PROTOCOL,
	DeploymentMode,
	EventType,
} from '../displays.constants';
import { ReqBulkRemoveDisplaysDto } from '../dto/bulk-displays.dto';
import { ReqUpdateDisplayDto } from '../dto/update-display.dto';
import {
	BulkResultResponseModel,
	DisplayResponseModel,
	DisplayTokenRefreshDataModel,
	DisplayTokenRefreshResponseModel,
	DisplayTokensResponseModel,
	DisplaysResponseModel,
	PermitJoinDataModel,
	PermitJoinResponseModel,
	PermitJoinStatusDataModel,
	PermitJoinStatusResponseModel,
} from '../models/displays-response.model';
import { DisplaysBulkService } from '../services/displays-bulk.service';
import { DisplaysService } from '../services/displays.service';
import { HomeResolutionService } from '../services/home-resolution.service';
import { PermitJoinService } from '../services/permit-join.service';
import { RegistrationService } from '../services/registration.service';

@ApiTags(DISPLAYS_MODULE_API_TAG_NAME)
@Controller('displays')
export class DisplaysController {
	private readonly logger = createExtensionLogger(DISPLAYS_MODULE_NAME, 'DisplaysController');

	constructor(
		private readonly displaysService: DisplaysService,
		private readonly tokensService: TokensService,
		private readonly registrationService: RegistrationService,
		private readonly permitJoinService: PermitJoinService,
		private readonly homeResolutionService: HomeResolutionService,
		private readonly displaysBulkService: DisplaysBulkService,
		private readonly eventEmitter: EventEmitter2,
	) {}

	@ApiOperation({
		operationId: 'get-displays-module-display-me',
		summary: 'Get current display',
		description: "Retrieves the authenticated display's own data. Only accessible by displays.",
	})
	@ApiSuccessResponse(DisplayResponseModel, 'Returns the current display')
	@ApiForbiddenResponse('Not authenticated as a display')
	@ApiNotFoundResponse('Display not found')
	@Get('me')
	@Header('X-Display-Snapshot-Protocols', DISPLAY_SNAPSHOT_PROTOCOL)
	@Header('X-Display-Stream-Protocols', DISPLAY_SNAPSHOT_PROTOCOL)
	async getMe(@Req() req: AuthenticatedRequest): Promise<DisplayResponseModel> {
		const auth = req.auth;

		if (!auth || auth.type !== 'token' || auth.ownerType !== TokenOwnerType.DISPLAY || !auth.ownerId) {
			this.logger.warn('Attempted access by non-display entity');
			throw new ForbiddenException('This endpoint is only accessible by displays');
		}

		this.logger.debug(`Fetching display data for id=${auth.ownerId}`);

		const display = await this.displaysService.getOneOrThrow(auth.ownerId);

		// Resolve home page for the display
		const resolved = await this.homeResolutionService.resolveHomePage(display);
		display.resolvedHomePageId = resolved.pageId;

		const response = new DisplayResponseModel();

		response.data = display;

		return response;
	}

	@Patch('me')
	@ApiOperation({
		operationId: 'update-displays-module-display-me',
		summary: 'Update current display',
		description: "Updates the authenticated display's own configuration. Only accessible by displays.",
	})
	@ApiSuccessResponse(DisplayResponseModel, 'Returns the updated display')
	@ApiForbiddenResponse('Not authenticated as a display')
	@ApiNotFoundResponse('Display not found')
	@ApiUnprocessableEntityResponse('Invalid display data')
	async updateMe(@Req() req: AuthenticatedRequest, @Body() body: ReqUpdateDisplayDto): Promise<DisplayResponseModel> {
		const auth = req.auth;

		if (!auth || auth.type !== 'token' || auth.ownerType !== TokenOwnerType.DISPLAY || !auth.ownerId) {
			this.logger.warn('Attempted access by non-display entity');
			throw new ForbiddenException('This endpoint is only accessible by displays');
		}

		this.logger.debug(`Updating display with id=${auth.ownerId}`);

		const display = await this.displaysService.update(auth.ownerId, body.data, 'panel');

		// Resolve home page for the display
		const resolved = await this.homeResolutionService.resolveHomePage(display);
		display.resolvedHomePageId = resolved.pageId;

		const response = new DisplayResponseModel();

		response.data = display;

		return response;
	}

	@Post('me/refresh-token')
	@ApiOperation({
		operationId: 'create-displays-module-display-refresh-token',
		summary: 'Refresh display token',
		description:
			'Refreshes the current display token. Returns a new long-lived token and revokes the old one. Only accessible by displays.',
	})
	@ApiSuccessResponse(DisplayTokenRefreshResponseModel, 'Returns the new access token')
	@ApiForbiddenResponse('Not authenticated as a display')
	// A display whose refresh answer was lost may repeat the refresh with its previous token for a short grace period.
	@AcceptRotatedDisplayToken()
	async refreshToken(
		@Req() req: AuthenticatedRequest,
		@Headers('authorization') authHeader: string,
	): Promise<DisplayTokenRefreshResponseModel> {
		const auth = req.auth;

		if (!auth || auth.type !== 'token' || auth.ownerType !== TokenOwnerType.DISPLAY || !auth.ownerId) {
			this.logger.warn('Attempted access by non-display entity');
			throw new ForbiddenException('This endpoint is only accessible by displays');
		}

		// Extract the token from the Authorization header
		const token = authHeader?.replace('Bearer ', '');

		this.logger.debug(`Refreshing token for display=${auth.ownerId}`);

		const result = await this.registrationService.refreshDisplayToken(auth.ownerId, token);

		const responseData = new DisplayTokenRefreshDataModel();
		responseData.accessToken = result.accessToken;
		responseData.expiresAt = result.expiresAt;

		const response = new DisplayTokenRefreshResponseModel();
		response.data = responseData;

		return response;
	}

	@Delete('me')
	@ApiOperation({
		operationId: 'delete-displays-module-display-me',
		summary: 'Unregister current display',
		description:
			'Removes the current display from the system and revokes its tokens. Used by displays to self-unregister during factory reset. Only accessible by displays.',
	})
	@ApiNoContentResponse({ description: 'Display unregistered successfully' })
	@ApiForbiddenResponse('Not authenticated as a display')
	@ApiNotFoundResponse('Display not found')
	@HttpCode(204)
	async unregisterMe(@Req() req: AuthenticatedRequest): Promise<void> {
		const auth = req.auth;

		if (!auth || auth.type !== 'token' || auth.ownerType !== TokenOwnerType.DISPLAY || !auth.ownerId) {
			this.logger.warn('Attempted access by non-display entity');
			throw new ForbiddenException('This endpoint is only accessible by displays');
		}

		this.logger.debug(`Display self-unregistering with id=${auth.ownerId}`);

		// Remove the display, which also revokes its tokens
		await this.displaysService.remove(auth.ownerId);

		this.logger.debug(`Display ${auth.ownerId} successfully self-unregistered`);
	}

	@Get()
	@ApiOperation({
		operationId: 'get-displays-module-displays',
		summary: 'List all displays',
		description: 'Retrieves a list of all registered displays.',
	})
	@ApiSuccessResponse(DisplaysResponseModel, 'Returns a list of displays')
	async findAll(): Promise<DisplaysResponseModel> {
		this.logger.debug('Fetching all displays');

		const displays = await this.displaysService.findAll();

		// Batch resolve home pages for all displays (avoids N+1 queries)
		const resolvedHomePages = await this.homeResolutionService.resolveHomePagesBatch(displays);
		for (const display of displays) {
			const resolved = resolvedHomePages.get(display.id);
			display.resolvedHomePageId = resolved?.pageId ?? null;
		}

		const response = new DisplaysResponseModel();

		response.data = displays;

		return response;
	}

	@Get(':id')
	@ApiOperation({
		operationId: 'get-displays-module-display',
		summary: 'Get display by ID',
		description: 'Retrieves a specific display by its unique identifier.',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Display ID' })
	@ApiSuccessResponse(DisplayResponseModel, 'Returns the display')
	@ApiNotFoundResponse('Display not found')
	async findOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<DisplayResponseModel> {
		this.logger.debug(`Fetching display with id=${id}`);

		const display = await this.displaysService.getOneOrThrow(id);

		// Resolve home page for the display
		const resolved = await this.homeResolutionService.resolveHomePage(display);
		display.resolvedHomePageId = resolved.pageId;

		const response = new DisplayResponseModel();

		response.data = display;

		return response;
	}

	@Patch(':id')
	@Roles(UserRole.OWNER, UserRole.ADMIN)
	@ApiOperation({
		operationId: 'update-displays-module-display',
		summary: 'Update display',
		description: 'Updates an existing display configuration. Requires owner or admin role.',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Display ID' })
	@ApiSuccessResponse(DisplayResponseModel, 'Returns the updated display')
	@ApiNotFoundResponse('Display not found')
	@ApiUnprocessableEntityResponse('Invalid display data')
	async update(
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
		@Body() body: ReqUpdateDisplayDto,
	): Promise<DisplayResponseModel> {
		this.logger.debug(`Updating display with id=${id}`);

		const display = await this.displaysService.update(id, body.data);

		// Resolve home page for the display
		const resolved = await this.homeResolutionService.resolveHomePage(display);
		display.resolvedHomePageId = resolved.pageId;

		const response = new DisplayResponseModel();

		response.data = display;

		return response;
	}

	@Delete(':id')
	@Roles(UserRole.OWNER, UserRole.ADMIN)
	@ApiOperation({
		operationId: 'delete-displays-module-display',
		summary: 'Delete display',
		description: 'Removes a display from the system. Requires owner or admin role.',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Display ID' })
	@ApiNoContentResponse({ description: 'Display deleted successfully' })
	@ApiNotFoundResponse('Display not found')
	@HttpCode(204)
	async remove(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
		this.logger.debug(`Removing display with id=${id}`);

		await this.displaysService.remove(id);

		this.logger.debug(`Successfully removed display with id=${id}`);
	}

	@ApiOperation({
		tags: [DISPLAYS_MODULE_API_TAG_NAME],
		summary: 'Remove several displays',
		description:
			'Removes every display in the supplied selection. Each display is processed independently, so a display that can not be removed is reported in the response rather than aborting the rest of the selection. This exists so that acting on a large selection is one request instead of one per display. Requires owner or admin role.',
		operationId: 'create-displays-module-displays-bulk-remove',
	})
	@ApiBody({ type: ReqBulkRemoveDisplaysDto, description: 'The displays to remove' })
	@ApiSuccessResponse(BulkResultResponseModel, 'Returns which displays were removed and which were not')
	@ApiBadRequestResponse('Invalid request data')
	@ApiInternalServerErrorResponse('Internal server error')
	@Roles(UserRole.OWNER, UserRole.ADMIN)
	@Post('bulk-remove')
	@HttpCode(200)
	async bulkRemove(@Body() body: ReqBulkRemoveDisplaysDto): Promise<BulkResultResponseModel> {
		this.logger.debug(`Removing ${body.data.ids.length} display(s)`);

		const response = new BulkResultResponseModel();

		response.data = await this.displaysBulkService.remove(body.data.ids);

		return response;
	}

	@Get(':id/tokens')
	@Roles(UserRole.OWNER, UserRole.ADMIN)
	@ApiOperation({
		operationId: 'get-displays-module-display-tokens',
		summary: 'List display tokens',
		description:
			'Retrieves all active (non-revoked) tokens for a specific display. Requires owner or admin role. Note: Each display should have at most one active token.',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Display ID' })
	@ApiSuccessResponse(DisplayTokensResponseModel, 'Returns the list of display tokens')
	@ApiNotFoundResponse('Display not found')
	async getTokens(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<DisplayTokensResponseModel> {
		this.logger.debug(`Fetching tokens for display with id=${id}`);

		// Verify display exists
		await this.displaysService.getOneOrThrow(id);

		// Get all tokens for this display (only active, non-revoked tokens)
		const allTokens = await this.tokensService.findByOwnerId(id, TokenOwnerType.DISPLAY);
		const activeTokens = allTokens.filter((token) => !token.revoked);

		this.logger.debug(`Found ${activeTokens.length} active tokens for display with id=${id}`);

		const response = new DisplayTokensResponseModel();

		response.data = activeTokens;

		return response;
	}

	@Post(':id/revoke-token')
	@Roles(UserRole.OWNER, UserRole.ADMIN)
	@ApiOperation({
		operationId: 'create-displays-module-display-revoke-token',
		summary: 'Revoke display token',
		description:
			'Revokes all active tokens for a specific display. The display will need to re-register to get a new token. Requires owner or admin role.',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Display ID' })
	@ApiNoContentResponse({ description: 'Display tokens revoked successfully' })
	@ApiNotFoundResponse('Display not found')
	@HttpCode(204)
	async revokeToken(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
		this.logger.debug(`Revoking tokens for display with id=${id}`);

		// Verify display exists
		const display = await this.displaysService.getOneOrThrow(id);

		// Revoke all tokens for this display
		await this.tokensService.revokeByOwnerId(id, TokenOwnerType.DISPLAY);

		this.logger.debug(`Successfully revoked tokens for display with id=${id}`);

		// Emit token revoked event for socket notification
		this.eventEmitter.emit(EventType.DISPLAY_TOKEN_REVOKED, { id: display.id });
	}

	@Post('permit-join')
	@Roles(UserRole.OWNER, UserRole.ADMIN)
	@ApiOperation({
		operationId: 'create-displays-module-permit-join',
		summary: 'Permit display join',
		description:
			'Opens registration endpoint for the configured duration (default: 2 minutes). Requires owner or admin role. Not available in all-in-one mode.',
	})
	@ApiSuccessResponse(PermitJoinResponseModel, 'Permit join activated successfully')
	@ApiBadRequestResponse('Permit join is not available in all-in-one deployment mode')
	permitJoin(): PermitJoinResponseModel {
		this.logger.debug('Activating permit join');

		this.permitJoinService.activatePermitJoin();

		const expiresAt = this.permitJoinService.getExpiresAt();
		const remainingTime = this.permitJoinService.getRemainingTime();

		if (!expiresAt || remainingTime === null) {
			throw new Error('Failed to activate permit join');
		}

		this.logger.debug(`Successfully activated, expires at ${expiresAt.toISOString()}`);

		const data = new PermitJoinDataModel();
		data.success = true;
		data.expiresAt = expiresAt;
		data.remainingTime = remainingTime;

		const response = new PermitJoinResponseModel();
		response.data = data;

		return response;
	}

	@Get('permit-join/status')
	@Roles(UserRole.OWNER, UserRole.ADMIN)
	@ApiOperation({
		operationId: 'get-displays-module-permit-join-status',
		summary: 'Get permit join status',
		description: 'Returns the current permit join status. Requires owner or admin role.',
	})
	@ApiSuccessResponse(PermitJoinStatusResponseModel, 'Returns permit join status')
	getPermitJoinStatus(): PermitJoinStatusResponseModel {
		const deploymentMode = this.permitJoinService.getDeploymentMode();
		const available = deploymentMode !== DeploymentMode.ALL_IN_ONE;
		const active = this.permitJoinService.isPermitJoinActive();
		const expiresAt = this.permitJoinService.getExpiresAt();
		const remainingTime = this.permitJoinService.getRemainingTime();

		const data = new PermitJoinStatusDataModel();
		data.active = active;
		data.expiresAt = expiresAt;
		data.remainingTime = remainingTime;
		data.deploymentMode = deploymentMode;
		data.available = available;

		const response = new PermitJoinStatusResponseModel();
		response.data = data;

		return response;
	}

	@Delete('permit-join')
	@Roles(UserRole.OWNER, UserRole.ADMIN)
	@ApiOperation({
		operationId: 'delete-displays-module-permit-join',
		summary: 'Deactivate permit join',
		description: 'Immediately deactivates permit join. Requires owner or admin role.',
	})
	@ApiNoContentResponse({ description: 'Permit join deactivated successfully' })
	@HttpCode(204)
	deactivatePermitJoin(): void {
		this.logger.debug('Deactivating permit join');
		this.permitJoinService.deactivatePermitJoin();
		this.logger.debug('Successfully deactivated');
	}
}
