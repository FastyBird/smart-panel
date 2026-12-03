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

/** The shared modules the entry imports */
export const findSharedSpecifiers = (imports: readonly ImportSpecifier[]): string[] => {
	const found = new Set<string>();

	for (const entry of imports) {
		if (entry.d !== -2 && entry.n !== undefined && entry.n in SHARED_MODULES) {
			found.add(entry.n);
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

	for (const entry of [...imports].sort((a, b) => a.s - b.s)) {
		let replacement: string | null = null;

		if (entry.d === -2) {
			replacement = IMPORT_META_BINDING;
			usesImportMeta = true;
		} else if (entry.n !== undefined) {
			const target =
				sharedUrls[entry.n] ??
				(entry.n.startsWith('./') || entry.n.startsWith('../') || entry.n.startsWith('/') ? new URL(entry.n, entryUrl).href : null);

			if (target !== null) {
				// A static import's range is the text inside the quotes; a dynamic import's range is the whole argument
				replacement = entry.d === -1 ? target : JSON.stringify(target);
			}
		}

		if (replacement === null) {
			continue;
		}

		out += source.slice(cursor, entry.s) + replacement;
		cursor = entry.e;
	}

	out += source.slice(cursor);

	if (!usesImportMeta) {
		return out;
	}

	const url = JSON.stringify(entryUrl);

	return `const ${IMPORT_META_BINDING} = { url: ${url}, resolve: (specifier) => new URL(specifier, ${url}).href };\n${out}`;
};

const shimUrls = new Map<string, Promise<string>>();

const sharedModuleUrl = (specifier: string): Promise<string> => {
	let url = shimUrls.get(specifier);

	if (url === undefined) {
		url = (async (): Promise<string> => {
			const namespace = await SHARED_MODULES[specifier]!();

			const registry = ((globalThis as Record<string, unknown>)[SHARED_MODULES_GLOBAL] ??= {}) as Record<string, ModuleNamespace>;

			registry[specifier] = namespace;

			return URL.createObjectURL(new Blob([buildShimSource(specifier, namespace)], { type: 'text/javascript' }));
		})();

		shimUrls.set(specifier, url);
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

	const imports = await parseImports(source);

	const sharedUrls: Record<string, string> = {};

	for (const specifier of findSharedSpecifiers(imports)) {
		sharedUrls[specifier] = await sharedModuleUrl(specifier);
	}

	// `sourceURL` keeps the entry's own address in stack traces and the browser's sources panel
	const rewritten = `${rewriteImports(source, imports, entryUrl, sharedUrls)}\n//# sourceURL=${entryUrl}\n`;

	const blobUrl = URL.createObjectURL(new Blob([rewritten], { type: 'text/javascript' }));

	try {
		return await import(/* @vite-ignore */ blobUrl);
	} finally {
		URL.revokeObjectURL(blobUrl);
	}
};
