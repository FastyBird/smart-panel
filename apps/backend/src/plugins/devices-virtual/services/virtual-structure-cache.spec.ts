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

	it('does not let old rows be pinned to a newer structure that another read has kept meanwhile', async () => {
		const { cache, structure } = setup();
		let finish: (row: string) => void = () => undefined;
		const reading = cache.read('configs', () => new Promise<string>((resolve) => (finish = resolve)));
		structure.generation++;
		await cache.read('other', () => Promise.resolve('new'));

		finish('old');
		await expect(reading).resolves.toBe('old');

		expect(cache.pin()()).toBe(false);
		expect(cache.pinPublication()()).toBe(false);
	});

	it('refuses to publish what was computed from a structure that changed since', async () => {
		const { cache, structure } = setup();
		await cache.read('output', () => Promise.resolve('row'));
		const isPublishable = cache.pinPublication();
		expect(isPublishable()).toBe(true);

		structure.generation++;
		expect(isPublishable()).toBe(false);
	});

	it('does not hold a publication back where nothing tells about changes', async () => {
		const cache = new VirtualStructureCache(
			{} as DataSource,
			{ capturePublishGuard: () => () => true } as unknown as VirtualDependencyGraphService,
			{ get: () => undefined } as unknown as NestConfigService,
		);
		await cache.read('output', () => Promise.resolve('row'));

		expect(cache.pinPublication()()).toBe(true);
	});

	it('does not keep a row that was being read when the cache was cleared', async () => {
		const { cache } = setup();
		let finish: (row: string) => void = () => undefined;
		const reading = cache.read('configs', () => new Promise<string>((resolve) => (finish = resolve)));

		cache.clear();
		finish('old');

		await expect(reading).resolves.toBe('old');
		await expect(cache.read('configs', () => Promise.resolve('new'))).resolves.toBe('new');
	});

	it('keeps all rows read at the same time', async () => {
		const { cache } = setup();
		await Promise.all(['configs', 'inputs'].map((key) => cache.read(key, () => Promise.resolve(key))));

		const load = jest.fn(() => Promise.resolve('again'));
		await cache.read('configs', load);
		await cache.read('inputs', load);
		expect(load).not.toHaveBeenCalled();
	});

	it('pins nothing that was not kept', () => {
		const { cache } = setup();

		expect(cache.pin()()).toBe(false);
	});
});
