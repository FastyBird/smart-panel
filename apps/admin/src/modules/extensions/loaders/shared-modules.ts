/**
 * Runtime-loaded admin extensions keep `vue`, `vue-i18n`, `element-plus` and `zod` external, so they use the admin's
 * own copies (docs/extensions.md, "Admin plugin slots"). A browser cannot resolve those bare imports by itself, so the
 * loader rewrites them in the fetched entry to small modules that re-export the admin's instances.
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

/**
 * Prepares the entry to run from a blob URL, against which nothing relative resolves:
 *
 * - the shared imports point at their shims;
 * - relative imports point at absolute URLs next to the entry;
 * - `import.meta` gives the entry's own address, so `new URL('./asset.png', import.meta.url)` still finds its files.
 *
 * Other bare imports stay as they are and fail to load, so an entry bundles everything else.
 */
export const rewriteImports = (source: string, imports: readonly ImportSpecifier[], entryUrl: string, sharedUrls: Record<string, string>): string => {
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
			const target =
				sharedUrls[specifier] ??
				(specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('/') ? new URL(specifier, entryUrl).href : null);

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

/** Imports a runtime admin extension entry with the admin's shared modules */
export const importRemoteEntry = async (entryUrl: string): Promise<unknown> => {
	const response = await fetch(entryUrl);

	if (!response.ok) {
		throw new Error(`HTTP ${response.status}`);
	}

	const source = await response.text();

	// After a redirect the module lives at the final address: relative imports and assets resolve against that
	const moduleUrl = response.url || entryUrl;

	const imports = await parseImports(source);

	const sharedUrls: Record<string, string> = {};

	for (const specifier of findSharedSpecifiers(source, imports)) {
		sharedUrls[specifier] = await sharedModuleUrl(specifier);
	}

	// `sourceURL` keeps the entry's own address in stack traces and the browser's sources panel
	const rewritten = `${rewriteImports(source, imports, moduleUrl, sharedUrls)}\n//# sourceURL=${moduleUrl}\n`;

	const blobUrl = URL.createObjectURL(new Blob([rewritten], { type: 'text/javascript' }));

	try {
		return await import(/* @vite-ignore */ blobUrl);
	} finally {
		URL.revokeObjectURL(blobUrl);
	}
};
