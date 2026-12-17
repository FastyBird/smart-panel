import { validate } from 'class-validator';
import { FastifyRequest as Request, FastifyReply as Response } from 'fastify';

import {
	BadRequestException,
	Body,
	ConflictException,
	Controller,
	Delete,
	Get,
	HttpCode,
	NotFoundException,
	Param,
	ParseUUIDPipe,
	Patch,
	Post,
	Req,
	Res,
	UnprocessableEntityException,
} from '@nestjs/common';
import { ApiBody, ApiHeader, ApiNoContentResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { createExtensionLogger } from '../../../common/logger';
import { toInstance } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import { ValidationExceptionFactory } from '../../../common/validation/validation-exception-factory';
import { parseIfMatchRevision } from '../../api/utils/if-match.utils';
import { setLocationHeader } from '../../api/utils/location-header.utils';
import {
	ApiBadRequestResponse,
	ApiConflictResponse,
	ApiCreatedSuccessResponse,
	ApiInternalServerErrorResponse,
	ApiNotFoundResponse,
	ApiSuccessResponse,
	ApiUnprocessableEntityResponse,
} from '../../swagger/decorators/api-documentation.decorator';
import { DASHBOARD_MODULE_API_TAG_NAME, DASHBOARD_MODULE_NAME, DASHBOARD_MODULE_PREFIX } from '../dashboard.constants';
import {
	DashboardAlreadyExistsException,
	DashboardException,
	DashboardNotFoundException,
	DashboardRevisionConflictException,
} from '../dashboard.exceptions';
import { ReqBulkRemovePagesDto } from '../dto/bulk-pages.dto';
import { CreatePageDto, ReqCreatePageDto } from '../dto/create-page.dto';
import { ReqReorderPagesDto } from '../dto/reorder-pages.dto';
import { ReqUpdatePageDto, UpdatePageDto } from '../dto/update-page.dto';
import { PageEntity } from '../entities/dashboard.entity';
import { BulkResultResponseModel, PageResponseModel, PagesResponseModel } from '../models/dashboard-response.model';
import { PagesBulkService } from '../services/pages-bulk.service';
import { PageTypeMapping, PagesTypeMapperService } from '../services/pages-type-mapper.service';
import { PagesService } from '../services/pages.service';

@ApiTags(DASHBOARD_MODULE_API_TAG_NAME)
@Controller('pages')
export class PagesController {
	private readonly logger = createExtensionLogger(DASHBOARD_MODULE_NAME, 'PagesController');

	constructor(
		private readonly pagesService: PagesService,
		private readonly pagesMapperService: PagesTypeMapperService,
		private readonly pagesBulkService: PagesBulkService,
	) {}

	// Pages
	@ApiOperation({
		tags: [DASHBOARD_MODULE_API_TAG_NAME],
		summary: 'Retrieve all pages',
		description: 'Fetches metadata for every dashboard page, including tiles and configured data sources.',
		operationId: 'get-dashboard-module-pages',
	})
	@ApiSuccessResponse(PagesResponseModel, 'All configured dashboard pages were successfully retrieved.')
	@ApiBadRequestResponse('Invalid request parameters')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get()
	async findAll(): Promise<PagesResponseModel> {
		this.logger.debug('Fetching all pages');

		const pages = await this.pagesService.findAll();

		this.logger.debug(`Retrieved ${pages.length} pages`);

		const response = new PagesResponseModel();
		response.data = pages;

		return response;
	}

	@ApiOperation({
		tags: [DASHBOARD_MODULE_API_TAG_NAME],
		summary: 'Retrieve a specific page by ID',
		description: 'Fetches the dashboard page identified by the provided UUID, including its tiles and metadata.',
		operationId: 'get-dashboard-module-page',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Page ID' })
	@ApiSuccessResponse(PageResponseModel, 'The requested dashboard page was retrieved successfully.')
	@ApiBadRequestResponse('Invalid UUID format')
	@ApiNotFoundResponse('Page not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@Get(':id')
	async findOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<PageResponseModel> {
		this.logger.debug(`Fetching page id=${id}`);

		const page = await this.getOneOrThrow(id);

		this.logger.debug(`Found page id=${page.id}`);

		const response = new PageResponseModel();
		response.data = page;

		return response;
	}

	@ApiOperation({
		tags: [DASHBOARD_MODULE_API_TAG_NAME],
		summary: 'Create a new page',
		description: 'Creates a new dashboard page with the provided metadata and nested resources.',
		operationId: 'create-dashboard-module-page',
	})
	@ApiBody({
		type: ReqCreatePageDto,
		description: 'Payload containing the page attributes to create.',
	})
	@ApiCreatedSuccessResponse(
		PageResponseModel,
		'The newly created page was returned successfully.',
		'/api/v1/modules/dashboard/pages/123e4567-e89b-12d3-a456-426614174000',
	)
	@ApiBadRequestResponse('Invalid request data or unsupported page type')
	@ApiConflictResponse('A page with the given identifier already exists')
	@ApiUnprocessableEntityResponse('Page could not be created')
	@ApiInternalServerErrorResponse('Internal server error')
	@Post()
	async create(
		@Body() createDto: { data: object },
		@Res({ passthrough: true }) res: Response,
		@Req() req: Request,
	): Promise<PageResponseModel> {
		this.logger.debug('Incoming request to create a new page');

		const type: string | undefined =
			'type' in createDto.data && typeof createDto.data.type === 'string' ? createDto.data.type : undefined;

		if (!type) {
			this.logger.error('[VALIDATION] Missing required field: type');

			throw new BadRequestException([JSON.stringify({ field: 'type', reason: 'Page property type is required.' })]);
		}

		const baseDtoInstance = toInstance(CreatePageDto, createDto.data, {
			excludeExtraneousValues: false,
		});

		const baseErrors = await validate(baseDtoInstance, {
			whitelist: true,
			stopAtFirstError: false,
		});

		if (baseErrors.length > 0) {
			this.logger.error(
				`[VALIDATION FAILED] Validation failed for tile creation error=${describeValidationErrors(baseErrors)}`,
			);

			throw ValidationExceptionFactory.createException(baseErrors);
		}

		let mapping: PageTypeMapping<PageEntity, CreatePageDto, UpdatePageDto>;

		try {
			mapping = this.pagesMapperService.getMapping<PageEntity, CreatePageDto, UpdatePageDto>(type);
		} catch (error) {
			const err = error as Error;

			this.logger.error(`[ERROR] Unsupported page type: ${type}`, { message: err.message, stack: err.stack });

			if (error instanceof DashboardException) {
				throw new BadRequestException([JSON.stringify({ field: 'type', reason: `Unsupported page type: ${type}` })]);
			}

			throw error;
		}

		const dtoInstance = toInstance(mapping.createDto, createDto.data, {
			excludeExtraneousValues: false,
		});

		const errors = await validate(dtoInstance, {
			whitelist: true,
			forbidNonWhitelisted: true,
			stopAtFirstError: false,
		});

		if (errors.length > 0) {
			this.logger.error(
				`[VALIDATION FAILED] Validation failed for page creation error=${describeValidationErrors(errors)}`,
			);

			throw ValidationExceptionFactory.createException(errors);
		}

		try {
			const page = await this.pagesService.create(dtoInstance);

			this.logger.debug(`Successfully created page id=${page.id}`);

			setLocationHeader(req, res, DASHBOARD_MODULE_PREFIX, 'pages', page.id);

			const response = new PageResponseModel();
			response.data = page;

			return response;
		} catch (error) {
			if (error instanceof DashboardAlreadyExistsException) {
				throw new ConflictException(error.message);
			}

			if (error instanceof DashboardException) {
				throw new UnprocessableEntityException('Page could not be created. Please try again later');
			}

			throw error;
		}
	}

	@ApiOperation({
		tags: [DASHBOARD_MODULE_API_TAG_NAME],
		summary: 'Update an existing page',
		description:
			'Partially updates the metadata or layout of an existing dashboard page. Send the page revision as `If-Match` (`"3"`, `W/"3"` or `3`) to make the update conditional: when the stored page holds another revision the update is refused with 409 Conflict and nothing is changed. Without the header, or with `*`, the update is applied to the page as it is stored now. A change of the page increments its revision.',
		operationId: 'update-dashboard-module-page',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Page ID' })
	@ApiHeader({
		name: 'If-Match',
		required: false,
		description: 'The page revision the update is based on. The update is refused with 409 when it is stale.',
		schema: { type: 'string', example: '"3"' },
	})
	@ApiBody({
		type: ReqUpdatePageDto,
		description: 'Payload containing the updated page attributes.',
	})
	@ApiSuccessResponse(PageResponseModel, 'The updated dashboard page was returned successfully.')
	@ApiBadRequestResponse('Invalid UUID format, request data, or unsupported page type')
	@ApiNotFoundResponse('Page not found')
	@ApiConflictResponse('The page was changed since the revision named in If-Match')
	@ApiUnprocessableEntityResponse('Page could not be updated')
	@ApiInternalServerErrorResponse('Internal server error')
	@Patch(':id')
	async update(
		@Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
		@Body() updateDto: { data: object },
		// Read from the request rather than with @Headers(), which Swagger would document as a required header
		@Req() req?: Request,
	): Promise<PageResponseModel> {
		this.logger.debug(`Incoming update request for page id=${id}`);

		const expectedRevision = parseIfMatchRevision(req?.headers['if-match']);

		if (expectedRevision === null) {
			throw new BadRequestException([
				JSON.stringify({ field: 'If-Match', reason: 'If-Match must name a single page revision.' }),
			]);
		}

		// Before the page is read with its relations: a stale update is refused as such also when they cannot be loaded
		if (expectedRevision !== undefined) {
			try {
				await this.pagesService.checkRevision(id, expectedRevision);
			} catch (error) {
				if (error instanceof DashboardRevisionConflictException) {
					throw new ConflictException(error.message);
				}

				throw error;
			}
		}

		const page = await this.getOneOrThrow(id);

		let mapping: PageTypeMapping<PageEntity, CreatePageDto, UpdatePageDto>;

		try {
			mapping = this.pagesMapperService.getMapping<PageEntity, CreatePageDto, UpdatePageDto>(page.type);
		} catch (error) {
			const err = error as Error;

			this.logger.error(`[ERROR] Unsupported page type for update: ${page.type}`, {
				message: err.message,
				stack: err.stack,
			});

			if (error instanceof DashboardException) {
				throw new BadRequestException([
					JSON.stringify({ field: 'type', reason: `Unsupported page type: ${page.type}` }),
				]);
			}

			throw error;
		}

		const dtoInstance = toInstance(mapping.updateDto, updateDto.data, {
			excludeExtraneousValues: false,
		});

		const errors = await validate(dtoInstance, {
			whitelist: true,
			forbidNonWhitelisted: true,
			stopAtFirstError: false,
		});

		if (errors.length > 0) {
			this.logger.error(
				`[VALIDATION FAILED] Validation failed for page modification error=${describeValidationErrors(errors)}`,
			);

			throw ValidationExceptionFactory.createException(errors);
		}

		try {
			const updatedPage = await this.pagesService.update(page.id, dtoInstance, { expectedRevision });

			this.logger.debug(`Successfully updated page id=${updatedPage.id}`);

			const response = new PageResponseModel();
			response.data = updatedPage;

			return response;
		} catch (error) {
			if (error instanceof DashboardRevisionConflictException) {
				throw new ConflictException(error.message);
			}

			if (error instanceof DashboardNotFoundException) {
				throw new NotFoundException('Requested page does not exist');
			}

			if (error instanceof DashboardException) {
				throw new UnprocessableEntityException('Page could not be updated. Please try again later');
			}

			throw error;
		}
	}

	@ApiOperation({
		tags: [DASHBOARD_MODULE_API_TAG_NAME],
		summary: 'Delete a page',
		description: 'Deletes the dashboard page identified by the provided UUID.',
		operationId: 'delete-dashboard-module-page',
	})
	@ApiParam({ name: 'id', type: 'string', format: 'uuid', description: 'Page ID' })
	@ApiNoContentResponse({ description: 'Page deleted successfully' })
	@ApiBadRequestResponse('Invalid UUID format')
	@ApiNotFoundResponse('Page not found')
	@ApiInternalServerErrorResponse('Internal server error')
	@HttpCode(204)
	@Delete(':id')
	async remove(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<void> {
		this.logger.debug(`Incoming request to delete page id=${id}`);

		const page = await this.getOneOrThrow(id);

		await this.pagesService.remove(page.id);

		this.logger.debug(`Successfully deleted page id=${id}`);
	}

	@ApiOperation({
		tags: [DASHBOARD_MODULE_API_TAG_NAME],
		summary: 'Remove several pages',
		description:
			'Removes every page in the supplied selection. Each page is processed independently, so a page that can not be removed is reported in the response rather than aborting the rest of the selection. This exists so that acting on a large selection is one request instead of one per page.',
		operationId: 'create-dashboard-module-pages-bulk-remove',
	})
	@ApiBody({ type: ReqBulkRemovePagesDto, description: 'The pages to remove' })
	@ApiSuccessResponse(BulkResultResponseModel, 'Returns which pages were removed and which were not')
	@ApiBadRequestResponse('Invalid request data')
	@ApiInternalServerErrorResponse('Internal server error')
	@Post('bulk-remove')
	@HttpCode(200)
	async bulkRemove(@Body() body: ReqBulkRemovePagesDto): Promise<BulkResultResponseModel> {
		const response = new BulkResultResponseModel();

		response.data = await this.pagesBulkService.remove(body.data.ids);

		return response;
	}

	@ApiOperation({
		tags: [DASHBOARD_MODULE_API_TAG_NAME],
		summary: 'Reorder pages',
		description:
			'Gives several pages a new display order in one transaction: either every page is saved or none is. Each page carries the revision the new order is based on; when any of them holds another revision the whole reorder is refused with 409 Conflict, and when any of them does not exist with 404, and nothing is changed. A page whose order changes gets a new revision and a page update event; a page already at the requested order keeps its revision, but its revision is still checked, so a client can list the pages a move was computed from as checks. The response carries the listed pages in the order they were sent.',
		operationId: 'create-dashboard-module-pages-reorder',
	})
	@ApiBody({ type: ReqReorderPagesDto, description: 'The pages to reorder, with their revisions' })
	@ApiSuccessResponse(PagesResponseModel, 'The reordered pages were returned successfully.')
	@ApiBadRequestResponse('Invalid request data')
	@ApiNotFoundResponse('One or more pages do not exist')
	@ApiConflictResponse('One or more pages were changed since the revision the reorder is based on')
	@ApiInternalServerErrorResponse('Internal server error')
	@Post('reorder')
	@HttpCode(200)
	async reorder(@Body() body: ReqReorderPagesDto): Promise<PagesResponseModel> {
		this.logger.debug(`Incoming request to reorder ${body.data.items.length} pages`);

		try {
			const response = new PagesResponseModel();

			response.data = await this.pagesService.reorder(body.data.items);

			return response;
		} catch (error) {
			if (error instanceof DashboardRevisionConflictException) {
				throw new ConflictException(error.message);
			}

			if (error instanceof DashboardNotFoundException) {
				throw new NotFoundException(error.message);
			}

			throw error;
		}
	}

	private async getOneOrThrow(id: string): Promise<PageEntity> {
		this.logger.debug(`Checking existence of page id=${id}`);

		const page = await this.pagesService.findOne(id);

		if (!page) {
			this.logger.error(`[ERROR] Page with id=${id} not found`);

			throw new NotFoundException('Requested page does not exist');
		}

		return page;
	}
}
