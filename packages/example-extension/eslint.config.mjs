import pluginVue from 'eslint-plugin-vue';
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript';
import { designSystemConfigs } from '@fastybird/smart-panel-extension-sdk/eslint';

// The admin's design system rules (docs/admin-ui-design-spec.md, section 3), at error level for the admin form
export default defineConfigWithVueTs(
	{ name: 'example/files', files: ['assets/**/*.{ts,vue}'] },
	{ name: 'example/ignores', ignores: ['admin/**', 'dist/**'] },
	pluginVue.configs['flat/recommended'],
	vueTsConfigs.recommended,
	{ name: 'example/style', rules: { 'vue/html-indent': ['warn', 'tab'] } },
	...designSystemConfigs({ files: ['assets/**/*.vue'] }),
);
