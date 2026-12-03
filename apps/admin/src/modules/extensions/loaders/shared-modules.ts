/**
 * Runtime-loaded admin extensions keep `vue`, `vue-i18n`, `element-plus` and `zod` external, so they use the admin's
 * own copies (docs/extensions.md, "Admin plugin slots"). A browser cannot resolve those bare imports by itself, so the
 * loader fetches the entry and every chunk it imports by a relative path, rewrites their shared imports to small
 * modules that re-export the admin's instances, and runs each from a blob URL. A chunk the extension imports
 * dynamically is fetched only when that `import()` runs, as it would be without the loader.
 */
import { type ImportSpecifier, init, parse } from 'es-module-lexer';

type ModuleNamespace = Record<string, unknown>;

// Loaded only when an entry imports them: `element-plus` as a whole is a large chunk
export const SHARED_MODULES: Record<string, () => Promise<ModuleNamespace>> = {
	vue: () => import('vue'),
	'vue-i18n': () => import('vue-i18n'),
	'element-plus': () => import('element-plus'),
	zod: () => import('zod'),
};

export const SHARED_MODULES_GLOBAL = '__FB_ADMIN_SHARED_MODULES__';

// Per prepared entry, the function that fetches and rewrites a chunk the entry imports dynamically
export const CHUNK_LOADERS_GLOBAL = '__FB_ADMIN_CHUNK_LOADERS__';

const SHIM_BINDING = '__fbSharedModule';

const IMPORT_META_BINDING = '__fbImportMeta';

const IMPORT_CHUNK_BINDING = '__fbImportChunk';

// Export names an `export { local as name }` clause takes: reserved words included (zod exports `enum` and `null`)
const IDENTIFIER_NAME = /^[A-Za-z_$][\w$]*$/;

/** Turns the `:baseUrl` placeholder the backend puts in `remote_url` into the admin's API base */
export const resolveRemoteUrl = (remoteUrl: string, apiBase: string): string => remoteUrl.replace(/^:baseUrl(?=\/|$)/, apiBase);

/** The entry's imports, located by a module lexer: text inside strings, comments and regular expressions is left alone */
export const parseImports = async (source: string): Promise<readonly ImportSpecifier[]> => {
	await init;

	return parse(source)[0];
};

const PLAIN_TEMPLATE = /^`([^`$\\]*)`$/;

/**
 * The import's specifier: the lexer reads quoted ones, and a dynamic import with a plain template literal
 * (`` import(`zod`) ``) is read here. `undefined` for `import.meta` and computed specifiers
 */
const specifierOf = (source: string, entry: ImportSpecifier): string | undefined => {
	if (entry.d === -2) {
		return undefined;
	}

	if (entry.n !== undefined) {
		return entry.n;
	}

	return entry.d > -1 ? PLAIN_TEMPLATE.exec(source.slice(entry.s, entry.e).trim())?.[1] : undefined;
};

/** The shared modules the entry imports */
export const findSharedSpecifiers = (source: string, imports: readonly ImportSpecifier[]): string[] => {
	const found = new Set<string>();

	for (const entry of imports) {
		const specifier = specifierOf(source, entry);

		if (specifier !== undefined && specifier in SHARED_MODULES) {
			found.add(specifier);
		}
	}

	return [...found];
};

/** A module that re-exports the admin's instance of `specifier`, read from the global the loader fills */
export const buildShimSource = (specifier: string, namespace: ModuleNamespace): string => {
	const names = Object.keys(namespace).filter((name) => name !== 'default' && IDENTIFIER_NAME.test(name));

	const lines = [
		`const ${SHIM_BINDING} = globalThis[${JSON.stringify(SHARED_MODULES_GLOBAL)}][${JSON.stringify(specifier)}];`,
		`export default ${SHIM_BINDING}.default;`,
	];

	// Each export gets a local binding with a safe name, as some export names are reserved words
	names.forEach((name: string, index: number): void => {
		lines.push(`const ${SHIM_BINDING}${index} = ${SHIM_BINDING}[${JSON.stringify(name)}];`);
	});

	if (names.length > 0) {
		lines.push(`export { ${names.map((name: string, index: number): string => `${SHIM_BINDING}${index} as ${name}`).join(', ')} };`);
	}

	return lines.join('\n');
};

// es-module-lexer's ImportType: a plain `import … from` and a plain `import()`; source and defer phases are neither
const STATIC_IMPORT = 1;
const DYNAMIC_IMPORT = 2;

/**
 * A JavaScript import the loader can prepare: a JSON or CSS module (`with { type: 'json' }`) or a source or defer phase
 * import is not JavaScript to rewrite, so it keeps pointing at the file's own address and the browser loads it as asked
 */
const isPreparable = (entry: ImportSpecifier, type: number): boolean => entry.t === type && entry.a === -1;

const isRelative = (specifier: string): boolean => specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('/');

/**
 * Prepares a module to run from a blob URL, against which nothing relative resolves:
 *
 * - each specifier in `targets` (the shared modules, the module's chunks) points at its blob URL;
 * - any other relative import points at its absolute URL next to the module;
 * - `import.meta` gives the module's own address, so `new URL('./asset.png', import.meta.url)` still finds its files.
 *
 * Other bare imports stay as they are and fail to load, so an extension bundles everything else.
 */
export const rewriteImports = (
	source: string,
	imports: readonly ImportSpecifier[],
	entryUrl: string,
	targets: Record<string, string>,
	chunkLoader?: string
): string => {
	let out = '';
	let cursor = 0;
	let usesImportMeta = false;
	let usesImportChunk = false;

	// Names the entry does not contain anywhere, so they cannot clash with or be shadowed by the entry's own bindings.
	// Unicode escapes are decoded first: `__fbImportMet\u0061` is the same identifier as `__fbImportMeta`
	const decoded = source.replace(/\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})/g, (escape: string, braced?: string, plain?: string): string => {
		const codePoint = parseInt(braced ?? plain ?? '', 16);

		return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : escape;
	});

	const unusedName = (base: string): string => {
		let name = base;

		for (let suffix = 0; decoded.includes(name); suffix++) {
			name = `${base}${suffix}`;
		}

		return name;
	};

	const importMetaBinding = unusedName(IMPORT_META_BINDING);
	const importChunkBinding = unusedName(IMPORT_CHUNK_BINDING);

	for (const entry of [...imports].sort((a, b) => a.s - b.s)) {
		let replacement: string | null = null;
		let start = entry.s;
		let end = entry.e;

		const specifier = specifierOf(source, entry);

		if (entry.d === -2) {
			replacement = importMetaBinding;
			usesImportMeta = true;
		} else if (
			chunkLoader !== undefined &&
			isPreparable(entry, DYNAMIC_IMPORT) &&
			specifier !== undefined &&
			targets[specifier] === undefined &&
			isRelative(specifier)
		) {
			// A dynamically imported chunk is fetched and rewritten when the import runs: `import("./view.js")` becomes
			// `__fbImportChunk("https://…/view.js")`, which resolves to that chunk's module like the import would
			replacement = `${importChunkBinding}(${JSON.stringify(new URL(specifier, entryUrl).href)}`;
			start = entry.ss;
			usesImportChunk = true;
		} else if (specifier !== undefined) {
			const target = targets[specifier] ?? (isRelative(specifier) ? new URL(specifier, entryUrl).href : null);

			if (target !== null) {
				// Always written as a fresh, escaped string: a URL can keep a quote (`/author's/`). A static import's range
				// is the text inside the quotes, so the quotes are replaced too; a dynamic import's range is the argument
				replacement = JSON.stringify(target);

				if (entry.d === -1) {
					start -= 1;
					end += 1;
				}
			}
		}

		if (replacement === null) {
			continue;
		}

		out += source.slice(cursor, start) + replacement;
		cursor = end;
	}

	out += source.slice(cursor);

	const prelude: string[] = [];

	if (usesImportMeta) {
		const url = JSON.stringify(entryUrl);

		prelude.push(`const ${importMetaBinding} = { url: ${url}, resolve: (specifier) => new URL(specifier, ${url}).href };`);
	}

	if (usesImportChunk) {
		const loader = `globalThis[${JSON.stringify(CHUNK_LOADERS_GLOBAL)}][${JSON.stringify(chunkLoader)}]`;

		prelude.push(`const ${importChunkBinding} = (url) => ${loader}(url).then((blobUrl) => import(blobUrl));`);
	}

	if (prelude.length === 0) {
		return out;
	}

	// A hashbang is only allowed as the very first line, so the prelude goes after it
	const hashbang = /^#![^\n\r\u2028\u2029]*/.exec(out)?.[0] ?? '';

	return `${hashbang}${hashbang ? '\n' : ''}${prelude.join('\n')}\n${out.slice(hashbang.length)}`;
};

const shimUrls = new Map<string, Promise<string>>();

export const sharedModuleUrl = (specifier: string): Promise<string> => {
	let url = shimUrls.get(specifier);

	if (url === undefined) {
		url = (async (): Promise<string> => {
			const namespace = await SHARED_MODULES[specifier]!();

			const registry = ((globalThis as Record<string, unknown>)[SHARED_MODULES_GLOBAL] ??= {}) as Record<string, ModuleNamespace>;

			registry[specifier] = namespace;

			return URL.createObjectURL(new Blob([buildShimSource(specifier, namespace)], { type: 'text/javascript' }));
		})();

		shimUrls.set(specifier, url);

		// A failed load is not kept: the next extension that needs the module tries again
		url.catch((): void => {
			shimUrls.delete(specifier);
		});
	}

	return url;
};

/**
 * A dynamic import whose specifier is computed (`import('./views/' + name + '.js')`) cannot be pointed at a rewritten
 * chunk, so such a module is refused with a clear error instead of failing later against the blob URL
 */
export const assertStaticImports = (source: string, imports: readonly ImportSpecifier[], moduleUrl: string): void => {
	for (const entry of imports) {
		if (entry.d > -1 && specifierOf(source, entry) === undefined) {
			const expression = source.slice(entry.s, entry.e).trim().slice(0, 80);

			throw new Error(`${moduleUrl}: the dynamic import(${expression}) is computed; a runtime extension imports fixed paths only`);
		}
	}
};

type ModuleGraph = {
	// Each module's blob URL by its address: a chunk imported from several modules is fetched and run once
	loaded: Map<string, Promise<string>>;
	// Which module waits on which: a module whose load is running, to the static imports it awaits. Two dynamic chunks
	// loaded at the same time each wait on the other's pending load, so a cycle is found here, not along one path
	waits: Map<string, Set<string>>;
	// Every blob URL the graph created, revoked when preparing the entry fails
	blobs: string[];
	// The key of the graph's loader in the CHUNK_LOADERS_GLOBAL registry
	chunkLoader: string;
};

let nextChunkLoader = 0;

// The modules from `from` to `to` along the waits, when `to` waits on `from`'s load, directly or through others
const waitPath = (waits: ModuleGraph['waits'], from: string, to: string, seen = new Set<string>()): string[] | null => {
	if (from === to) {
		return [from];
	}

	seen.add(from);

	for (const next of waits.get(from) ?? []) {
		const rest = seen.has(next) ? null : waitPath(waits, next, to, seen);

		if (rest !== null) {
			return [from, ...rest];
		}
	}

	return null;
};

const loadModule = async (url: string, graph: ModuleGraph, importer?: string): Promise<string> => {
	const { loaded, waits } = graph;

	if (importer !== undefined) {
		// `importer` is about to wait on `url`: if `url` already waits on `importer`, neither load would ever finish
		const cycle = waitPath(waits, url, importer);

		if (cycle !== null) {
			throw new Error(`Circular imports between ${[importer, ...cycle].join(' -> ')}: build the extension as a single file`);
		}
	}

	let blobUrl = loaded.get(url);

	if (blobUrl === undefined) {
		blobUrl = (async (): Promise<string> => {
			const response = await fetch(url);

			if (!response.ok) {
				throw new Error(`${url}: HTTP ${response.status}`);
			}

			const source = await response.text();

			// After a redirect the module lives at the final address: relative imports and assets resolve against that
			const moduleUrl = response.url || url;

			const imports = await parseImports(source);

			assertStaticImports(source, imports, moduleUrl);

			const targets: Record<string, string> = {};

			for (const specifier of findSharedSpecifiers(source, imports)) {
				targets[specifier] = await sharedModuleUrl(specifier);
			}

			// The chunks the module imports statically get the same treatment: their shared imports would not resolve
			// either. Dynamically imported ones are left to the graph's chunk loader, which prepares them when the import runs
			for (const entry of imports) {
				const specifier = specifierOf(source, entry);

				if (isPreparable(entry, STATIC_IMPORT) && specifier !== undefined && isRelative(specifier) && targets[specifier] === undefined) {
					targets[specifier] = await loadModule(new URL(specifier, moduleUrl).href, graph, url);
				}
			}

			// `sourceURL` keeps the module's own address in stack traces and the browser's sources panel
			const rewritten = `${rewriteImports(source, imports, moduleUrl, targets, graph.chunkLoader)}\n//# sourceURL=${moduleUrl}\n`;

			// Not revoked once the entry runs: a chunk imported dynamically is loaded only when the extension asks for it
			const created = URL.createObjectURL(new Blob([rewritten], { type: 'text/javascript' }));

			graph.blobs.push(created);

			return created;
		})();

		const pending = blobUrl;

		loaded.set(url, pending);

		// A failed load is not kept: a dynamic import that failed (offline, say) can be tried again
		pending.catch((): void => {
			if (loaded.get(url) === pending) {
				loaded.delete(url);
			}
		});
	}

	if (importer === undefined) {
		return blobUrl;
	}

	let importerWaits = waits.get(importer);

	if (importerWaits === undefined) {
		importerWaits = new Set<string>();
		waits.set(importer, importerWaits);
	}

	importerWaits.add(url);

	try {
		return await blobUrl;
	} finally {
		importerWaits.delete(url);

		if (importerWaits.size === 0) {
			waits.delete(importer);
		}
	}
};

const chunkLoaders = (): Record<string, (url: string) => Promise<string>> =>
	((globalThis as Record<string, unknown>)[CHUNK_LOADERS_GLOBAL] ??= {}) as Record<string, (url: string) => Promise<string>>;

type PreparedEntry = {
	blobUrl: string;
	// Drops the graph: its chunk loader and its blob URLs. For an entry that is not going to run
	release: () => void;
};

const prepare = async (entryUrl: string): Promise<PreparedEntry> => {
	const graph: ModuleGraph = {
		loaded: new Map<string, Promise<string>>(),
		waits: new Map<string, Set<string>>(),
		blobs: [],
		chunkLoader: `entry${nextChunkLoader++}`,
	};

	const release = (): void => {
		delete chunkLoaders()[graph.chunkLoader];

		for (const blob of graph.blobs.splice(0)) {
			URL.revokeObjectURL(blob);
		}
	};

	// A dynamic import starts with no importer: a chunk loaded later may import modules that are already loaded
	chunkLoaders()[graph.chunkLoader] = (url: string): Promise<string> => loadModule(url, graph);

	try {
		return { blobUrl: await loadModule(entryUrl, graph), release };
	} catch (error) {
		release();

		throw error;
	}
};

/**
 * Fetches and rewrites the entry and the chunks it imports statically; resolves to the entry's blob URL. The chunks it
 * imports dynamically are fetched and rewritten when their import runs. An entry that fails leaves nothing behind; one
 * that loads keeps its chunk loader for as long as the admin runs, as extensions are not unloaded
 */
export const prepareRemoteEntry = async (entryUrl: string): Promise<string> => (await prepare(entryUrl)).blobUrl;

/** Imports a runtime admin extension entry, and the chunks it imports, with the admin's shared modules */
export const importRemoteEntry = async (entryUrl: string): Promise<unknown> => {
	const { blobUrl, release } = await prepare(entryUrl);

	try {
		return await import(/* @vite-ignore */ blobUrl);
	} catch (error) {
		release();

		throw error;
	}
};
