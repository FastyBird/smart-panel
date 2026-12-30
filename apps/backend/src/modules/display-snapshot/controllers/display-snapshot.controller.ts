import { isUUID } from 'class-validator';
import { randomUUID } from 'node:crypto';

import {
	BadRequestException,
	Controller,
	ForbiddenException,
	Get,
	Header,
	Query,
	Req,
	ServiceUnavailableException,
} from '@nestjs/common';
import { ApiExtraModels, ApiHeader, ApiOperation, ApiQuery, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';

import { RequestResultState } from '../../../app.constants';
import { TokenOwnerType } from '../../auth/auth.constants';
import { AuthenticatedRequest } from '../../auth/guards/auth.guard';
import { extractAccessTokenFromHeader, hashToken } from '../../auth/utils/token.utils';
import { DISPLAYS_MODULE_API_TAG_NAME, DISPLAY_SNAPSHOT_PROTOCOL } from '../../displays/displays.constants';
import {
	ApiBadRequestResponse,
	ApiConflictResponse,
	ApiForbiddenResponse,
	ApiServiceUnavailableResponse,
	ApiSuccessResponse,
	ApiUnprocessableEntityResponse,
} from '../../swagger/decorators/api-documentation.decorator';
import { SnapshotResponseModel } from '../models/snapshot-response.model';
import { DisplayLiveService } from '../services/display-live.service';
import { DisplaySnapshotService } from '../services/display-snapshot.service';

@ApiTags(DISPLAYS_MODULE_API_TAG_NAME)
@ApiExtraModels(SnapshotResponseModel)
@Controller('displays/me')
export class DisplaySnapshotController {
	constructor(
		private readonly snapshots: DisplaySnapshotService,
		private readonly live: DisplayLiveService,
	) {}

	@ApiOperation({
		tags: [DISPLAYS_MODULE_API_TAG_NAME],
		operationId: 'get-displays-module-snapshot',
		summary: 'Read one complete display snapshot',
		description:
			'Returns only the current display assignment and dependencies. Discard invalidated or incomplete reads and retry this endpoint without a revision.',
	})
	@ApiHeader({
		name: 'X-Display-Stream',
		required: false,
		description: 'Single-use stream ID from display-scope-start on this display socket. Omit for a standalone read.',
		schema: { type: 'string', format: 'uuid' },
	})
	@ApiQuery({ name: 'protocol', type: String, required: true, description: 'Snapshot protocol. Send 1.' })
	@ApiQuery({
		name: 'revision',
		type: String,
		required: false,
		description: 'Require this display configuration revision.',
	})
	@ApiQuery({
		name: 'master_room_id',
		type: String,
		format: 'uuid',
		required: false,
		description: 'Open a room in the current Master overview.',
	})
	@ApiSuccessResponse(SnapshotResponseModel, 'Complete snapshot, including empty selections')
	@ApiBadRequestResponse('Unsupported protocol or invalid selectors')
	@ApiUnauthorizedResponse({ description: 'Missing, revoked or expired token' })
	@ApiForbiddenResponse('A display token is required')
	@ApiUnprocessableEntityResponse('Room is not available on this display')
	@ApiConflictResponse('Snapshot invalidated. Start a fresh read.')
	@ApiServiceUnavailableResponse('Snapshot unavailable. No partial data.')
	@Get('snapshot')
	@Header('Cache-Control', 'private, no-store')
	async read(
		@Req() req: AuthenticatedRequest,
		@Query() query: Record<string, unknown>,
	): Promise<SnapshotResponseModel> {
		const auth = req.auth;
		const token = extractAccessTokenFromHeader(req);
		if (auth?.type !== 'token' || auth.ownerType !== TokenOwnerType.DISPLAY || !auth.ownerId || !token) {
			throw new ForbiddenException('A display token is required');
		}

		const { protocol, revision, master_room_id: masterRoomId } = query;
		if (
			protocol !== DISPLAY_SNAPSHOT_PROTOCOL ||
			Object.keys(query).some((key) => !['protocol', 'revision', 'master_room_id'].includes(key)) ||
			(revision !== undefined && (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision))) ||
			(masterRoomId !== undefined && (typeof masterRoomId !== 'string' || !isUUID(masterRoomId)))
		) {
			throw new BadRequestException('Unsupported snapshot protocol or selectors');
		}

		const stream = req.headers['x-display-stream'];
		if (stream !== undefined && (typeof stream !== 'string' || !isUUID(stream, '4'))) {
			throw new BadRequestException('Invalid display stream');
		}
		const response = new SnapshotResponseModel();
		try {
			const principal = { displayId: auth.ownerId, tokenId: auth.tokenId, hashedToken: hashToken(token) };
			const options = {
				revision: typeof revision === 'string' ? revision : undefined,
				masterRoomId: typeof masterRoomId === 'string' ? masterRoomId : undefined,
			};
			response.data =
				typeof stream === 'string'
					? await this.live.read(stream, principal, options)
					: await this.snapshots.read(principal, options);
		} catch (error) {
			if (!(error instanceof ServiceUnavailableException)) throw error;
			// The global HTTP filter passes 503 bodies through unchanged.
			const timestamp = new Date().toISOString();
			throw new ServiceUnavailableException({
				status: RequestResultState.ERROR,
				timestamp,
				request_id: randomUUID(),
				path: req.originalUrl,
				method: req.method,
				error: { code: 'ServiceUnavailableError', message: 'Snapshot unavailable', details: { code: 'unavailable' } },
				metadata: { server_time: timestamp },
			});
		}
		return response;
	}
}
