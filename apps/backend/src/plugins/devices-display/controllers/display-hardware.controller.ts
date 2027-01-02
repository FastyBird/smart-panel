import { Controller, Get, Header, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiExtraModels, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import {
	ApiForbiddenResponse,
	ApiNotFoundResponse,
	ApiSuccessResponse,
} from '../../../modules/swagger/decorators/api-documentation.decorator';
import { Roles } from '../../../modules/users/guards/roles.guard';
import { UserRole } from '../../../modules/users/users.constants';
import { DEVICES_DISPLAY_PLUGIN_API_TAG_NAME } from '../devices-display.constants';
import { DisplayHardwareResponseModel } from '../models/display-hardware.model';
import { DisplayHardwareService } from '../services/display-hardware.service';

@ApiExtraModels(DisplayHardwareResponseModel)
@ApiTags(DEVICES_DISPLAY_PLUGIN_API_TAG_NAME)
@Controller('hardware')
export class DisplayHardwareController {
	constructor(private readonly hardware: DisplayHardwareService) {}

	@ApiOperation({
		tags: [DEVICES_DISPLAY_PLUGIN_API_TAG_NAME],
		summary: 'Inspect registered display hardware',
		description:
			'Returns current operation grants, last measurements and correlated execution outcomes for one registration.',
		operationId: 'get-devices-display-plugin-hardware',
	})
	@ApiParam({ name: 'id', type: String, format: 'uuid', description: 'Display registration' })
	@ApiSuccessResponse(DisplayHardwareResponseModel, 'Current hardware and diagnostics')
	@ApiForbiddenResponse('Administrator access required')
	@ApiNotFoundResponse('No linked device')
	@Get(':id')
	@Roles(UserRole.OWNER, UserRole.ADMIN)
	@Header('Cache-Control', 'no-store')
	async inspect(@Param('id', ParseUUIDPipe) id: string): Promise<DisplayHardwareResponseModel> {
		const response = new DisplayHardwareResponseModel();
		response.data = await this.hardware.inspect(id);
		if (!response.data) throw new NotFoundException('No linked display device');
		return response;
	}
}
