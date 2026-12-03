import { describe, expect, it } from 'vitest';

import { SHARED_MODULES_GLOBAL, buildShimSource, findSharedSpecifiers, resolveRemoteUrl, rewriteImports } from './shared-modules';

const ENTRY = 'http://panel.local/api/v1/modules/extensions/discovered/assets/%40acme%2Fext/admin/index.js';

describe('shared modules for runtime extensions', () => {
	it('resolves the :baseUrl placeholder to the API base', () => {
		expect(resolveRemoteUrl(':baseUrl/modules/extensions/discovered/assets/x/admin/index.js', 'http://panel.local/api/v1')).toBe(
			'http://panel.local/api/v1/modules/extensions/discovered/assets/x/admin/index.js'
		);
		expect(resolveRemoteUrl('https://cdn.example.com/index.js', 'http://panel.local/api/v1')).toBe('https://cdn.example.com/index.js');
	});

	it('finds the shared modules an entry imports, minified or not', () => {
		const source = [
			'import { defineComponent as a } from "vue";',
			"import{useI18n as b}from'vue-i18n';",
			'import"element-plus";',
			'const z = await import("zod");',
			'import { other } from "lodash";',
		].join('\n');

		expect(findSharedSpecifiers(source).sort()).toEqual(['element-plus', 'vue', 'vue-i18n', 'zod']);
	});

	it('points shared imports at their shims and relative imports at absolute URLs', () => {
		const source = ['import{ref as r}from"vue";', 'import { z } from "zod";', 'import x from "./chunk.js";', 'import y from "lodash";'].join('\n');

		const rewritten = rewriteImports(source, ENTRY, { vue: 'blob:vue', zod: 'blob:zod' });

		expect(rewritten).toContain('from"blob:vue"');
		expect(rewritten).toContain('from "blob:zod"');
		expect(rewritten).toContain('from "http://panel.local/api/v1/modules/extensions/discovered/assets/%40acme%2Fext/admin/chunk.js"');
		expect(rewritten).toContain('from "lodash"');
	});

	it('builds a shim that re-exports the admin instance', async () => {
		const namespace = { ref: (): string => 'admin-ref', default: { name: 'default' }, 'not-an-identifier': 1 };

		const shim = buildShimSource('vue', namespace);

		expect(shim).toContain(`globalThis[${JSON.stringify(SHARED_MODULES_GLOBAL)}]["vue"]`);
		expect(shim).toContain('export const { ref } =');
		expect(shim).not.toContain('not-an-identifier');

		// The shim runs as a module: evaluate its body to check it reads the admin's instance
		const registry = { vue: namespace };
		const body = shim
			.replace(`globalThis[${JSON.stringify(SHARED_MODULES_GLOBAL)}]`, 'registry')
			.replace('export default ', 'const exportedDefault = ')
			.replace('export const ', 'const ');
		const evaluate = new Function('registry', `${body}\nreturn { ref, exportedDefault };`) as (r: typeof registry) => {
			ref: () => string;
			exportedDefault: unknown;
		};

		const exported = evaluate(registry);

		expect(exported.ref()).toBe('admin-ref');
		expect(exported.exportedDefault).toBe(namespace.default);
	});
});
