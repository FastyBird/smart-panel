import { CreatePageDto } from '../../../modules/dashboard/dto/create-page.dto';
import { TilesPageEntity } from '../entities/pages-tiles.entity';
import { PAGES_TILES_TYPE } from '../pages-tiles.constants';

import { TilesPageNestedBuilderService } from './page-create-nested-builder.service';

describe('TilesPageNestedBuilderService', () => {
	const service = new TilesPageNestedBuilderService();

	it('should support "tiles" page type', () => {
		expect(service.supports({ type: PAGES_TILES_TYPE } as CreatePageDto)).toBe(true);
	});

	it('should not support other page types', () => {
		expect(service.supports({ type: 'unknown' } as CreatePageDto)).toBe(false);
	});

	it('should start a page without tiles', async () => {
		const page = new TilesPageEntity();

		await service.build({ type: PAGES_TILES_TYPE } as CreatePageDto, page);

		expect(page.tiles).toEqual([]);
	});
});
