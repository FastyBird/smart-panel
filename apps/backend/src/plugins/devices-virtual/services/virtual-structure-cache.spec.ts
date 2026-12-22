import { DataSource } from 'typeorm';

import { ConfigService as NestConfigService } from '@nestjs/config';

import { PropertyMetadataService } from '../../../modules/devices/services/property-metadata.service';

import { VirtualDependencyGraphService } from './virtual-dependency-graph.service';
import { VirtualStructureCache } from './virtual-structure-cache';

describe('VirtualStructureCache', () => {
	const setup = () => {
		const structure = { generation: 1 };
		const cache = new VirtualStructureCache(
			{} as DataSource,
			{ capturePublishGuard: () => () => true } as unknown as VirtualDependencyGraphService,
			{ get: () => undefined } as unknown as NestConfigService,
			{ getGeneration: () => structure.generation } as unknown as PropertyMetadataService,
		);

		return { cache, structure };
	};

	it('keeps what it read until the structure changes', async () => {
		const { cache, structure } = setup();
		const load = jest.fn(() => Promise.resolve('row'));

		await cache.read('configs', load);
		await cache.read('configs', load);
		expect(load).toHaveBeenCalledTimes(1);

		structure.generation++;
		await cache.read('configs', load);
		expect(load).toHaveBeenCalledTimes(2);
	});

	it('does not take a reloaded structure for the one an evaluation started with', async () => {
		const { cache, structure } = setup();
		await cache.read('configs', () => Promise.resolve('old'));
		const isSameStructure = cache.pin();
		expect(isSameStructure()).toBe(true);

		structure.generation++;
		// Another read of the same evaluation makes the cache current again, but for the new structure.
		await cache.read('inputs', () => Promise.resolve('new'));

		expect(cache.isCurrent()).toBe(true);
		expect(isSameStructure()).toBe(false);
	});

	it('pins nothing that was not kept', () => {
		const { cache } = setup();

		expect(cache.pin()()).toBe(false);
	});
});
