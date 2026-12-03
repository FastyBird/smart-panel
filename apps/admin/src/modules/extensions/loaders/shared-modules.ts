/**
 * Runtime-loaded admin extensions keep `vue`, `vue-i18n`, `element-plus` and `zod` external, so they use the admin's
 * own copies (docs/extensions.md, "Admin plugin slots"). A browser cannot resolve those bare imports by itself, so the
 * loader rewrites them in the fetched entry to small modules that re-export the admin's instances.
 */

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

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

// `from "x"`, `import "x"` and `import("x")`, minified or not
const SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)(["'])([^"'\n]+)\2/g;

/** Turns the `:baseUrl` placeholder the backend puts in `remote_url` into the admin's API base */
export const resolveRemoteUrl = (remoteUrl: string, apiBase: string): string => remoteUrl.replace(/^:baseUrl(?=\/|$)/, apiBase);

/** The shared modules the entry imports */
export const findSharedSpecifiers = (source: string): string[] => {
	const found = new Set<string>();

	for (const match of source.matchAll(SPECIFIER)) {
		const specifier = match[3];

		if (specifier !== undefined && specifier in SHARED_MODULES) {
			found.add(specifier);
		}
	}

	return [...found];
};

/** A module that re-exports the admin's instance of `specifier`, read from the global the loader fills */
export const buildShimSource = (specifier: string, namespace: ModuleNamespace): string => {
	const names = Object.keys(namespace).filter((name) => name !== 'default' && name !== SHIM_BINDING && IDENTIFIER.test(name));

	const lines = [
		`const ${SHIM_BINDING} = globalThis[${JSON.stringify(SHARED_MODULES_GLOBAL)}][${JSON.stringify(specifier)}];`,
		`export default ${SHIM_BINDING}.default;`,
	];

	if (names.length > 0) {
		lines.push(`export const { ${names.join(', ')} } = ${SHIM_BINDING};`);
	}

	return lines.join('\n');
};

/**
 * Points the entry's shared imports at their shims and its relative imports at absolute URLs: the rewritten entry runs
 * from a blob URL, against which a relative path means nothing. Other bare imports stay as they are and fail to load,
 * so an entry bundles everything else.
 */
export const rewriteImports = (source: string, entryUrl: string, sharedUrls: Record<string, string>): string =>
	source.replace(SPECIFIER, (match: string, prefix: string, quote: string, specifier: string): string => {
		const shared = sharedUrls[specifier];

		if (shared !== undefined) {
			return `${prefix}${quote}${shared}${quote}`;
		}

		if (specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('/')) {
			return `${prefix}${quote}${new URL(specifier, entryUrl).href}${quote}`;
		}

		return match;
	});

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

	const sharedUrls: Record<string, string> = {};

	for (const specifier of findSharedSpecifiers(source)) {
		sharedUrls[specifier] = await sharedModuleUrl(specifier);
	}

	// `sourceURL` keeps the entry's own address in stack traces and the browser's sources panel
	const rewritten = `${rewriteImports(source, entryUrl, sharedUrls)}\n//# sourceURL=${entryUrl}\n`;

	const blobUrl = URL.createObjectURL(new Blob([rewritten], { type: 'text/javascript' }));

	try {
		return await import(/* @vite-ignore */ blobUrl);
	} finally {
		URL.revokeObjectURL(blobUrl);
	}
};
