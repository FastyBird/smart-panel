import { Expose, Transform, Type } from 'class-transformer';
import {
	ArrayMaxSize,
	ArrayNotEmpty,
	ArrayUnique,
	IsArray,
	IsDefined,
	IsInt,
	IsNumber,
	IsObject,
	IsUUID,
	Min,
	ValidateNested,
} from 'class-validator';

import { ApiProperty, ApiSchema } from '@nestjs/swagger';

/**
 * The most pages one reorder can list. A move that renumbers every page lists them all, the unchanged ones as revision
 * checks, so the cap is well above any real dashboard while keeping the body far below the 1 MiB JSON limit (an item is
 * under 100 bytes).
 */
export const REORDER_PAGES_MAX_ITEMS = 2000;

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
	// The raw JSON value: implicit conversion would turn true into 1 before it is validated
	@Transform(({ obj }: { obj: { order?: unknown } }) => obj.order, { toClassOnly: true })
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
	@Transform(({ obj }: { obj: { revision?: unknown } }) => obj.revision, { toClassOnly: true })
	@IsInt({ message: '[{"field":"revision","reason":"Revision must be an integer of at least 1."}]' })
	@Min(1, { message: '[{"field":"revision","reason":"Revision must be an integer of at least 1."}]' })
	revision: number;
}

@ApiSchema({ name: 'DashboardModuleReorderPages' })
export class ReorderPagesDto {
	@ApiProperty({
		description:
			'The pages to give a new order, each with the revision it was read at. A page listed with the order it already holds is not changed, but its revision is still checked, so a move can make sure the pages it was computed from did not change meanwhile.',
		type: () => [ReorderPagesItemDto],
		minItems: 1,
		maxItems: REORDER_PAGES_MAX_ITEMS,
	})
	@Expose()
	@IsArray({ message: '[{"field":"items","reason":"Items must be an array."}]' })
	@ArrayNotEmpty({ message: '[{"field":"items","reason":"At least one page is required."}]' })
	@ArrayMaxSize(REORDER_PAGES_MAX_ITEMS, {
		message: `[{"field":"items","reason":"At most ${REORDER_PAGES_MAX_ITEMS} pages can be sent in one request."}]`,
	})
	// Each page once: two entries for one page would leave its order to whichever is written last
	@ArrayUnique((item: ReorderPagesItemDto | null) => item?.id, {
		message: '[{"field":"items","reason":"Each page can be listed only once."}]',
	})
	// Nested validation takes an array for an object and checks none of its fields
	@IsObject({ each: true, message: '[{"field":"items","reason":"Each item must be an object."}]' })
	@ValidateNested({ each: true })
	@Type(() => ReorderPagesItemDto)
	items: ReorderPagesItemDto[];
}

@ApiSchema({ name: 'DashboardModuleReqReorderPages' })
export class ReqReorderPagesDto {
	@ApiProperty({ description: 'Reorder data', type: () => ReorderPagesDto })
	@Expose()
	@IsDefined({ message: '[{"field":"data","reason":"Reorder data is required."}]' })
	@IsObject({ message: '[{"field":"data","reason":"Reorder data must be an object."}]' })
	@ValidateNested()
	@Type(() => ReorderPagesDto)
	data: ReorderPagesDto;
}
