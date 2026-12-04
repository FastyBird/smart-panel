// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import pluginImport from 'eslint-plugin-import';
import pluginVue from 'eslint-plugin-vue';

import { designSystemPlugin, designSystemRuleLevels } from '@fastybird/smart-panel-extension-sdk/eslint';
import pluginVitest from '@vitest/eslint-plugin';
import skipFormatting from '@vue/eslint-config-prettier/skip-formatting';
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript';

// ✅ Import ESLint Import Plugin

// To allow more languages other than `ts` in `.vue` files, uncomment the following lines:
// import { configureVueProject } from '@vue/eslint-config-typescript'
// configureVueProject({ scriptLangs: ['ts', 'tsx'] })
// More info at https://github.com/vuejs/eslint-config-typescript/#advanced-setup

/*
 * Design system rules (docs/admin-ui-design-spec.md, section 3), shipped to plugin authors in the extension SDK
 * (`@fastybird/smart-panel-extension-sdk/eslint`). Every screen is on the design system, so they are errors everywhere.
 */
export default defineConfigWithVueTs(
	{
		name: 'app/files-to-lint',
		files: ['**/*.{ts,mts,tsx,vue}'],
	},

	{
		name: 'app/files-to-ignore',
		ignores: ['**/dist/**', '**/dist-ssr/**', '**/coverage/**'],
	},

	pluginVue.configs['flat/essential'],
	pluginVue.configs['flat/strongly-recommended'],
	pluginVue.configs['flat/recommended'],
	vueTsConfigs.recommended,

	{
		...pluginVitest.configs.recommended,
		files: ['src/**/__tests__/*'],
	},

	{
		name: 'import-rules',
		plugins: { import: pluginImport },
		rules: {
			'import/extensions': [
				'error',
				'ignorePackages',
				{
					ts: 'never',
					tsx: 'never',
					vue: 'always',
				},
			],
		},
		settings: {
			'import/resolver': {
				node: {
					extensions: ['.js', '.jsx', '.ts', '.tsx', '.json'],
				},
			},
		},
	},

	{
		name: 'design-system',
		files: ['src/**/*.vue'],
		plugins: { 'fb-design': designSystemPlugin },
		rules: designSystemRuleLevels('error'),
	},

	skipFormatting
);
