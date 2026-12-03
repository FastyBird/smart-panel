/**
 * Runtime-loaded admin extensions keep `vue`, `vue-i18n`, `element-plus` and `zod` external, so they use the admin's
 * own copies (docs/extensions.md, "Admin plugin slots"). A browser cannot resolve those bare imports by itself, so the
 * loader fetches the entry and every chunk it imports by a relative path, rewrites their shared imports to small
 * modules that re-export the admin's instances, and runs each from a blob URL.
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

const SHIM_BINDING = '__fbSharedModule';

const IMPORT_META_BINDING = '__fbImportMeta';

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
export const rewriteImports = (source: string, imports: readonly ImportSpecifier[], entryUrl: string, targets: Record<string, string>): string => {
	let out = '';
	let cursor = 0;
	let usesImportMeta = false;

	// A name the entry does not contain anywhere, so it cannot clash with or be shadowed by the entry's own bindings.
	// Unicode escapes are decoded first: `__fbImportMet\u0061` is the same identifier as `__fbImportMeta`
	const decoded = source.replace(/\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})/g, (escape: string, braced?: string, plain?: string): string => {
		const codePoint = parseInt(braced ?? plain ?? '', 16);

		return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : escape;
	});

	let importMetaBinding = IMPORT_META_BINDING;

	for (let suffix = 0; decoded.includes(importMetaBinding); suffix++) {
		importMetaBinding = `${IMPORT_META_BINDING}${suffix}`;
	}

	for (const entry of [...imports].sort((a, b) => a.s - b.s)) {
		let replacement: string | null = null;
		let start = entry.s;
		let end = entry.e;

		const specifier = specifierOf(source, entry);

		if (entry.d === -2) {
			replacement = importMetaBinding;
			usesImportMeta = true;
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

	if (!usesImportMeta) {
		return out;
	}

	const url = JSON.stringify(entryUrl);

	return `const ${importMetaBinding} = { url: ${url}, resolve: (specifier) => new URL(specifier, ${url}).href };\n${out}`;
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

const loadModule = async (url: string, loaded: Map<string, Promise<string>>, path: readonly string[]): Promise<string> => {
	if (path.includes(url)) {
		throw new Error(`Circular imports between ${[...path.slice(path.indexOf(url)), url].join(' -> ')}: build the extension as a single file`);
	}

	let blobUrl = loaded.get(url);

	if (blobUrl !== undefined) {
		return blobUrl;
	}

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

		// The module's own chunks get the same treatment: their shared imports would not resolve either
		for (const entry of imports) {
			const specifier = specifierOf(source, entry);

			if (specifier !== undefined && isRelative(specifier) && targets[specifier] === undefined) {
				targets[specifier] = await loadModule(new URL(specifier, moduleUrl).href, loaded, [...path, url]);
			}
		}

		// `sourceURL` keeps the module's own address in stack traces and the browser's sources panel
		const rewritten = `${rewriteImports(source, imports, moduleUrl, targets)}\n//# sourceURL=${moduleUrl}\n`;

		// Not revoked: a chunk imported dynamically is loaded only when the extension asks for it
		return URL.createObjectURL(new Blob([rewritten], { type: 'text/javascript' }));
	})();

	loaded.set(url, blobUrl);

	return blobUrl;
};

/** Fetches and rewrites the entry and the chunks it imports; resolves to the entry's blob URL */
export const prepareRemoteEntry = (entryUrl: string): Promise<string> => loadModule(entryUrl, new Map<string, Promise<string>>(), []);

/** Imports a runtime admin extension entry, and the chunks it imports, with the admin's shared modules */
export const importRemoteEntry = async (entryUrl: string): Promise<unknown> => {
	const blobUrl = await prepareRemoteEntry(entryUrl);

	return import(/* @vite-ignore */ blobUrl);
};
