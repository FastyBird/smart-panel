import { Expose, Type } from 'class-transformer';
import {
	ArrayMaxSize,
	ArrayNotEmpty,
	ArrayUnique,
	IsArray,
	IsDefined,
	IsInt,
	IsNumber,
	IsUUID,
	Min,
	ValidateNested,
} from 'class-validator';

import { ApiProperty, ApiSchema } from '@nestjs/swagger';

import { BULK_PAGES_MAX_IDS } from './bulk-pages.dto';

@ApiSchema({ name: 'DashboardModuleReorderPagesItem' })
export class ReorderPagesItemDto {
	@ApiProperty({
		description: 'Identifier of the page',
		type: 'string',
		format: 'uuid',
		example: 'f1e09ba1-429f-4c6a-a2fd-aca6a7c4a8c6',
	})
	@Expose()
	@IsUUID('4', { message: '[{"field":"id","reason":"Page identifier must be a valid UUID (version 4)."}]' })
	id: string;

	@ApiProperty({ description: 'The new display order of the page', type: 'number', example: 1 })
	@Expose()
	// Any finite number, as the page update takes: older installs may hold orders a reorder has to keep
	@IsNumber(
		{ allowNaN: false, allowInfinity: false },
		{ message: '[{"field":"order","reason":"Order must be a finite number."}]' },
	)
	order: number;

	@ApiProperty({
		description: 'The revision of the page the new order is based on',
		type: 'integer',
		minimum: 1,
		example: 1,
	})
	@Expose()
	@IsInt({ message: '[{"field":"revision","reason":"Revision must be an integer of at least 1."}]' })
	@Min(1, { message: '[{"field":"revision","reason":"Revision must be an integer of at least 1."}]' })
	revision: number;
}

@ApiSchema({ name: 'DashboardModuleReorderPages' })
export class ReorderPagesDto {
	@ApiProperty({
		description: 'The pages to give a new order, each with the revision it was read at',
		type: () => [ReorderPagesItemDto],
	})
	@Expose()
	@IsArray({ message: '[{"field":"items","reason":"Items must be an array."}]' })
	@ArrayNotEmpty({ message: '[{"field":"items","reason":"At least one page is required."}]' })
	@ArrayMaxSize(BULK_PAGES_MAX_IDS, {
		message: `[{"field":"items","reason":"At most ${BULK_PAGES_MAX_IDS} pages can be sent in one request."}]`,
	})
	// Each page once: two entries for one page would leave its order to whichever is written last
	@ArrayUnique((item: ReorderPagesItemDto | null) => item?.id, {
		message: '[{"field":"items","reason":"Each page can be listed only once."}]',
	})
	@ValidateNested({ each: true })
	@Type(() => ReorderPagesItemDto)
	items: ReorderPagesItemDto[];
}

@ApiSchema({ name: 'DashboardModuleReqReorderPages' })
export class ReqReorderPagesDto {
	@ApiProperty({ description: 'Reorder data', type: () => ReorderPagesDto })
	@Expose()
	@IsDefined({ message: '[{"field":"data","reason":"Reorder data is required."}]' })
	@ValidateNested()
	@Type(() => ReorderPagesDto)
	data: ReorderPagesDto;
}
