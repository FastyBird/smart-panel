import { afterEach, describe, expect, it, vi } from 'vitest';

import {
	CHUNK_LOADERS_GLOBAL,
	SHARED_MODULES,
	SHARED_MODULES_GLOBAL,
	buildShimSource,
	findSharedSpecifiers,
	parseImports,
	prepareRemoteEntry,
	resolveRemoteUrl,
	rewriteImports,
	sharedModuleUrl,
} from './shared-modules';

const ENTRY = 'http://panel.local/api/v1/modules/extensions/discovered/assets/%40acme%2Fext/admin/index.js';

const rewrite = async (source: string, sharedUrls: Record<string, string>): Promise<string> =>
	rewriteImports(source, await parseImports(source), ENTRY, sharedUrls);

describe('shared modules for runtime extensions', () => {
	it('resolves the :baseUrl placeholder to the API base', () => {
		expect(resolveRemoteUrl(':baseUrl/modules/extensions/discovered/assets/x/admin/index.js', 'http://panel.local/api/v1')).toBe(
			'http://panel.local/api/v1/modules/extensions/discovered/assets/x/admin/index.js'
		);
		expect(resolveRemoteUrl('https://cdn.example.com/index.js', 'http://panel.local/api/v1')).toBe('https://cdn.example.com/index.js');
	});

	it('finds the shared modules an entry imports, minified or not', async () => {
		const source = [
			'import { defineComponent as a } from "vue";',
			"import{useI18n as b}from'vue-i18n';",
			'import"element-plus";',
			'const z = await import(`zod`);',
			'import { other } from "lodash";',
			'export const help = \'import { x } from "vue-router"\';',
		].join('\n');

		expect(findSharedSpecifiers(source, await parseImports(source)).sort()).toEqual(['element-plus', 'vue', 'vue-i18n', 'zod']);
	});

	it('points shared imports at their shims and relative imports at absolute URLs', async () => {
		const source = [
			'import{ref as r}from"vue";',
			'import { z } from "zod";',
			'import x from "./chunk.js";',
			'import y from "lodash";',
			'const lazy = () => import("zod");',
			'const lazier = () => import(`vue`);',
		].join('\n');

		const rewritten = await rewrite(source, { vue: 'blob:vue', zod: 'blob:zod' });

		expect(rewritten).toContain('from"blob:vue"');
		expect(rewritten).toContain('from "blob:zod"');
		expect(rewritten).toContain('import("blob:zod")');
		expect(rewritten).toContain('import("blob:vue")');
		expect(rewritten).toContain('from "http://panel.local/api/v1/modules/extensions/discovered/assets/%40acme%2Fext/admin/chunk.js"');
		expect(rewritten).toContain('from "lodash"');
	});

	it('escapes a resolved URL that contains a quote', async () => {
		const entry = "http://panel.local/author's/index.js";
		const source = ["import a from './chunk.js';", 'import b from "./other.js";'].join('\n');

		const imports = await parseImports(source);
		const rewritten = rewriteImports(source, imports, entry, {});

		// Still a valid module: both imports parse, with the full URLs as their specifiers
		const reparsed = await parseImports(rewritten);

		expect(reparsed.map((entry) => entry.n)).toEqual(["http://panel.local/author's/chunk.js", "http://panel.local/author's/other.js"]);
	});

	it('leaves strings, comments and regular expressions alone', async () => {
		const source = [
			'import { ref } from "vue";',
			'export const help = \'import "vue"\';',
			'// import { z } from "zod"',
			'export const pattern = /from "vue"/;',
		].join('\n');

		const rewritten = await rewrite(source, { vue: 'blob:vue', zod: 'blob:zod' });

		expect(rewritten).toContain('import { ref } from "blob:vue";');
		expect(rewritten).toContain('export const help = \'import "vue"\';');
		expect(rewritten).toContain('// import { z } from "zod"');
		expect(rewritten).toContain('export const pattern = /from "vue"/;');
	});

	it("keeps import.meta.url at the entry's own address", async () => {
		const source = 'export const icon = new URL("./icon.png", import.meta.url).href;';

		const rewritten = await rewrite(source, {});

		const body = rewritten.replace('export const icon = ', 'const icon = ');
		const icon = new Function(`${body}\nreturn icon;`)() as string;

		expect(icon).toBe('http://panel.local/api/v1/modules/extensions/discovered/assets/%40acme%2Fext/admin/icon.png');
	});

	it("does not clash with the entry's own bindings", async () => {
		const source = [
			'const __fbImportMeta = "mine";',
			'export const icon = new URL("./icon.png", import.meta.url).href;',
			'export const own = __fbImportMeta;',
		].join('\n');

		const rewritten = await rewrite(source, {});

		const body = rewritten.replace(/export const /g, 'const ');
		const result = new Function(`${body}\nreturn [icon, own];`)() as [string, string];

		expect(result[0]).toBe('http://panel.local/api/v1/modules/extensions/discovered/assets/%40acme%2Fext/admin/icon.png');
		expect(result[1]).toBe('mine');
	});

	it('does not clash with a binding spelled with unicode escapes', async () => {
		const source = ['const __fbImportMet\\u0061 = "mine";', 'export const icon = new URL("./icon.png", import.meta.url).href;'].join('\n');

		const rewritten = await rewrite(source, {});

		const body = rewritten.replace(/export const /g, 'const ');
		const icon = new Function(`${body}\nreturn icon;`)() as string;

		expect(icon).toBe('http://panel.local/api/v1/modules/extensions/discovered/assets/%40acme%2Fext/admin/icon.png');
	});

	it('keeps a hashbang on the first line', async () => {
		const source = '#!/usr/bin/env node\nexport const icon = new URL("./icon.png", import.meta.url).href;';

		const rewritten = await rewrite(source, {});

		expect(rewritten.startsWith('#!/usr/bin/env node\nconst __fbImportMeta = ')).toBe(true);
		await expect(parseImports(rewritten)).resolves.toBeDefined();
	});

	it('builds a shim that re-exports the admin instance, reserved-word names included', async () => {
		const namespace = {
			ref: (): string => 'admin-ref',
			enum: 'admin-enum',
			null: 'admin-null',
			default: { name: 'default' },
			'not-an-identifier': 1,
		};

		const shim = buildShimSource('zod', namespace);

		expect(shim).toContain(`globalThis[${JSON.stringify(SHARED_MODULES_GLOBAL)}]["zod"]`);
		expect(shim).toMatch(/as enum/);
		expect(shim).toMatch(/as null/);
		expect(shim).not.toContain('not-an-identifier');

		// The shim must parse as a module, which a reserved word used as a binding would break
		const [, exports] = await import('es-module-lexer').then(async (lexer) => {
			await lexer.init;

			return lexer.parse(shim);
		});

		expect(exports.map((entry) => entry.n).sort()).toEqual(['default', 'enum', 'null', 'ref']);

		// Evaluate its body to check it reads the admin's instance
		const registry = { zod: namespace };
		const body = shim
			.replace(`globalThis[${JSON.stringify(SHARED_MODULES_GLOBAL)}]`, 'registry')
			.replace(/^export default .*$/m, '')
			.replace(/^export \{.*$/m, '');
		const values = new Function('registry', `${body}\nreturn [__fbSharedModule0, __fbSharedModule1, __fbSharedModule2];`)(registry) as [
			() => string,
			string,
			string,
		];

		expect(values[0]()).toBe('admin-ref');
		expect(values[1]).toBe('admin-enum');
		expect(values[2]).toBe('admin-null');
	});

	describe('shared module cache', () => {
		const loadZod = SHARED_MODULES['zod']!;
		const createObjectURL = URL.createObjectURL;

		afterEach(() => {
			SHARED_MODULES['zod'] = loadZod;
			URL.createObjectURL = createObjectURL;
		});

		it('retries a shared module whose load failed', async () => {
			URL.createObjectURL = vi.fn((): string => 'blob:zod-shim');

			const load = vi
				.fn<() => Promise<Record<string, unknown>>>()
				.mockRejectedValueOnce(new Error('chunk request failed'))
				.mockResolvedValueOnce({ z: {} });

			SHARED_MODULES['zod'] = load;

			await expect(sharedModuleUrl('zod')).rejects.toThrow('chunk request failed');
			await expect(sharedModuleUrl('zod')).resolves.toBe('blob:zod-shim');
			await expect(sharedModuleUrl('zod')).resolves.toBe('blob:zod-shim');

			expect(load).toHaveBeenCalledTimes(2);
		});
	});

	describe('module graph', () => {
		const createObjectURL = URL.createObjectURL;
		const revokeObjectURL = URL.revokeObjectURL;
		const loadVue = SHARED_MODULES['vue']!;

		afterEach(() => {
			SHARED_MODULES['vue'] = loadVue;
			URL.createObjectURL = createObjectURL;
			URL.revokeObjectURL = revokeObjectURL;
			vi.unstubAllGlobals();
		});

		// Serves `files` by URL and records every blob the loader creates, by its URL
		const serve = (files: Record<string, string>): Map<string, string> => {
			const blobs = new Map<string, string>();
			let next = 0;

			vi.stubGlobal(
				'fetch',
				vi.fn(async (url: string) => {
					const body = files[url];

					return body === undefined ? new Response('', { status: 404 }) : new Response(body, { status: 200 });
				})
			);

			URL.createObjectURL = vi.fn((blob: Blob): string => {
				const url = `blob:module-${next++}`;

				void blob.text().then((text: string): void => {
					blobs.set(url, text);
				});

				return url;
			}) as typeof URL.createObjectURL;

			return blobs;
		};

		const BASE = 'http://panel.local/ext/admin/';

		const flush = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 0));

		it('rewrites the chunks an entry imports, and their shared imports', async () => {
			SHARED_MODULES['vue'] = async () => ({ ref: (): null => null });

			const blobs = serve({
				[`${BASE}index.js`]: 'import { view } from "./chunk-a.js";\nexport default { view, lazy: () => import("./chunk-b.js") };',
				[`${BASE}chunk-a.js`]: 'import { ref } from "vue";\nexport const view = ref;',
				[`${BASE}chunk-b.js`]: 'import { view } from "./chunk-a.js";\nexport const again = view;',
			});

			const root = await prepareRemoteEntry(`${BASE}index.js`);

			await flush();

			const rootSource = blobs.get(root)!;
			const chunkA = [...blobs.entries()].find(([, text]) => text.includes('export const view'))!;

			// Each static chunk is fetched once, rewritten, and imported by its blob URL; its shared import points at the shim
			expect(rootSource).toContain(`from ${JSON.stringify(chunkA[0])}`);
			expect(chunkA[1]).not.toContain('from "vue"');
			expect(chunkA[1]).toMatch(/from "blob:module-\d+"/);

			// The dynamic chunk is not fetched yet: its import goes through the entry's chunk loader
			expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
			expect(rootSource).toMatch(/__fbImportChunk\("http:\/\/panel\.local\/ext\/admin\/chunk-b\.js"\) \}/);

			// Still valid JavaScript: the call keeps the import's own closing parenthesis
			await expect(parseImports(rootSource)).resolves.toBeDefined();

			const key = /\]\[("[^"]+")\]\(url\)/.exec(rootSource)![1]!;
			const loaders = (globalThis as Record<string, unknown>)[CHUNK_LOADERS_GLOBAL] as Record<string, (url: string) => Promise<string>>;

			// When the import runs, the chunk is prepared and reuses the modules the entry already loaded
			const chunkBUrl = await loaders[JSON.parse(key) as string]!(`${BASE}chunk-b.js`);

			await flush();

			expect(blobs.get(chunkBUrl)).toContain(`from ${JSON.stringify(chunkA[0])}`);
			expect(vi.mocked(fetch)).toHaveBeenCalledTimes(3);
		});

		it('refuses chunks loaded at the same time that import each other, instead of waiting forever', async () => {
			serve({
				[`${BASE}host.js`]: 'export const a = () => import("./x.js");\nexport const b = () => import("./y.js");',
				[`${BASE}x.js`]: 'import { y } from "./y.js";\nexport const x = 1;',
				[`${BASE}y.js`]: 'import { x } from "./x.js";\nexport const y = 1;',
			});

			const root = await prepareRemoteEntry(`${BASE}host.js`);

			await flush();

			const loaders = (globalThis as Record<string, unknown>)[CHUNK_LOADERS_GLOBAL] as Record<string, (url: string) => Promise<string>>;
			const load = Object.values(loaders).at(-1)!;

			expect(root).toMatch(/^blob:/);

			const results = await Promise.allSettled([load(`${BASE}x.js`), load(`${BASE}y.js`)]);

			expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected']);
			expect(String((results[0] as PromiseRejectedResult).reason)).toMatch(/Circular imports/);
		});

		it('drops the chunk loader and the blob URLs of an entry that fails', async () => {
			serve({
				[`${BASE}broken.js`]: 'import "./ok.js";\nimport "./gone.js";',
				[`${BASE}ok.js`]: 'export const ok = 1;',
			});

			const revoke = vi.fn();

			URL.revokeObjectURL = revoke;

			const registry = ((globalThis as Record<string, unknown>)[CHUNK_LOADERS_GLOBAL] ?? {}) as Record<string, unknown>;
			const before = Object.keys(registry).length;

			await expect(prepareRemoteEntry(`${BASE}broken.js`)).rejects.toThrow(/HTTP 404/);

			expect(Object.keys((globalThis as Record<string, unknown>)[CHUNK_LOADERS_GLOBAL] as object)).toHaveLength(before);
			expect(revoke).toHaveBeenCalledWith('blob:module-0');
		});

		it('leaves JSON modules to the browser, at their own address', async () => {
			const blobs = serve({
				[`${BASE}data.js`]: [
					'import labels from "./labels.json" with { type: "json" };',
					'export const more = () => import("./more.json", { with: { type: "json" } });',
					'export default labels;',
				].join('\n'),
			});

			const root = await prepareRemoteEntry(`${BASE}data.js`);

			await flush();

			expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
			expect(blobs.get(root)).toContain(`from "${BASE}labels.json" with { type: "json" }`);
			expect(blobs.get(root)).toContain(`import("${BASE}more.json", { with: { type: "json" } })`);
		});

		it('installs an entry whose dynamic chunk is missing until that chunk is imported', async () => {
			serve({
				[`${BASE}optional.js`]: 'export const later = () => import("./missing.js");',
			});

			await expect(prepareRemoteEntry(`${BASE}optional.js`)).resolves.toMatch(/^blob:/);
			expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
		});

		it('refuses circular chunks and computed dynamic imports', async () => {
			serve({
				[`${BASE}index.js`]: 'import "./a.js";',
				[`${BASE}a.js`]: 'import "./index.js";',
				[`${BASE}computed.js`]: 'export const load = (name) => import("./views/" + name + ".js");',
			});

			await expect(prepareRemoteEntry(`${BASE}index.js`)).rejects.toThrow(/Circular imports/);
			await expect(prepareRemoteEntry(`${BASE}computed.js`)).rejects.toThrow(/is computed/);
		});
	});
});
