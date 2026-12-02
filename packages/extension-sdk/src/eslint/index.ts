/*
 * ESLint preset with the admin design system rules (docs/admin-ui-design-spec.md, section 3), for the admin and for
 * admin plugins:
 *
 *   import pluginVue from 'eslint-plugin-vue';
 *   import { designSystemConfigs } from '@fastybird/smart-panel-extension-sdk/eslint';
 *
 *   export default [...pluginVue.configs['flat/recommended'], ...designSystemConfigs()];
 *
 * The rules read Vue templates, so the config needs eslint-plugin-vue (or another setup that parses `.vue` files with
 * vue-eslint-parser).
 */
import type { Linter } from 'eslint';

import { designSystemPlugin, designSystemRuleLevels } from './design-system';

export { designSystemPlugin, designSystemRuleLevels, designSystemRules } from './design-system';
export { DEPRECATED_CLASSES } from './deprecated-classes';

export type DesignSystemLevel = 'warn' | 'error' | 'off';

/** Every design system rule for the given files, at one severity (errors by default) */
export const designSystemConfigs = (options: { files?: string[]; level?: DesignSystemLevel } = {}): Linter.Config[] => [
	{
		name: 'fb-design/rules',
		files: options.files ?? ['**/*.vue'],
		plugins: { 'fb-design': designSystemPlugin },
		rules: designSystemRuleLevels(options.level ?? 'error'),
	},
];
