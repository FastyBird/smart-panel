import { Injectable } from '@nestjs/common';

import { EventType } from '../dashboard.constants';
import { IPageRelationsLoader } from '../entities/dashboard.relations';

@Injectable()
export class PageRelationsLoaderRegistryService {
	private readonly loaders: IPageRelationsLoader[] = [];

	// The events of a page's children, of every depth: a page payload carries them, and clients keep them apart from it
	private readonly childEvents = new Set<string>([
		EventType.TILE_CREATED,
		EventType.TILE_UPDATED,
		EventType.TILE_DELETED,
		EventType.TILE_RESET,
		EventType.DATA_SOURCE_CREATED,
		EventType.DATA_SOURCE_UPDATED,
		EventType.DATA_SOURCE_DELETED,
		EventType.DATA_SOURCE_RESET,
	]);

	// For a plugin whose pages have children of their own. The events are named `<Plugin>.<Kind>.<Action>`, the page holds the
	// children in a list named after the kind, and their payload names the parent: `parentType` and `parentId`, or `page`
	registerChildEvents(events: string[]): void {
		for (const event of events) {
			this.childEvents.add(event);
		}
	}

	isChildEvent(event: string): boolean {
		return this.childEvents.has(event);
	}

	register(loader: IPageRelationsLoader): void {
		this.loaders.push(loader);
	}

	getLoaders(): IPageRelationsLoader[] {
		return this.loaders;
	}
}
