import { Injectable } from '@nestjs/common';

import { CreatePageDto } from '../../../modules/dashboard/dto/create-page.dto';
import { IPageNestedCreateBuilder } from '../../../modules/dashboard/entities/dashboard.relations';
import { TilesPageEntity } from '../entities/pages-tiles.entity';
import { PAGES_TILES_TYPE } from '../pages-tiles.constants';

@Injectable()
export class TilesPageNestedBuilderService implements IPageNestedCreateBuilder {
	supports(dto: CreatePageDto): boolean {
		return dto.type === PAGES_TILES_TYPE;
	}

	// A new page has no tiles, each is created with its own request. The empty list answers the creation when the stored
	// tiles cannot be read after it
	build(_dto: CreatePageDto, page: TilesPageEntity): Promise<void> {
		page.tiles = [];

		return Promise.resolve();
	}
}
