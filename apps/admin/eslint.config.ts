// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import pluginImport from 'eslint-plugin-import';
import pluginVue from 'eslint-plugin-vue';

import pluginVitest from '@vitest/eslint-plugin';
import skipFormatting from '@vue/eslint-config-prettier/skip-formatting';
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript';

import { designSystemPlugin, designSystemRuleLevels } from './eslint/design-system';

// ✅ Import ESLint Import Plugin

// To allow more languages other than `ts` in `.vue` files, uncomment the following lines:
// import { configureVueProject } from '@vue/eslint-config-typescript'
// configureVueProject({ scriptLangs: ['ts', 'tsx'] })
// More info at https://github.com/vuejs/eslint-config-typescript/#advanced-setup

/*
 * Design system rules (docs/admin-ui-design-spec.md, section 3). They warn everywhere during the
 * migration. When a task moves a folder onto the design system, it adds the folder here and the
 * rules become errors for it, for example 'src/modules/devices' or 'src/plugins/devices-*'.
 */
const DESIGN_SYSTEM_MIGRATED_FOLDERS: string[] = [
	// AR-9 … AR-12: the devices list, detail, edit drawer, wizards and the device plugin forms
	'src/modules/devices',
	'src/plugins/devices-*',
	// AR-13: the automations list, edit drawer and flow editor
	'src/modules/automations',
	// AR-14: remote access and its provider plugins
	'src/modules/remote-access',
	'src/plugins/remote-access-*',
	// AR-15: the MCP clients, OAuth management and consent screens, and the MCP config form
	'src/modules/mcp',
	// AR-16: the notifications inbox, the bell and the notifications config form
	'src/modules/notifications',
	// AR-17: the spaces list, add, edit and configure screens, the wizard and the space plugins
	'src/modules/spaces',
	'src/plugins/spaces-*',
	// AR-18: the scenes list, add and edit, the action list and the local scenes plugin
	'src/modules/scenes',
	'src/plugins/scenes-local',
	// AR-19: the displays list, detail, edit and access tokens
	'src/modules/displays',
	// AR-20: wall-display pages, tiles and data sources, their host form frames and the page, tile and data source plugins
	'src/modules/dashboard',
	'src/plugins/pages-*',
	'src/plugins/tiles-*',
	'src/plugins/data-sources-*',
	// AR-21: weather locations, their detail and forms, the location form frame and the weather provider plugins
	'src/modules/weather',
	'src/plugins/weather-*',
	// AR-22: the overview dashboard
	'src/modules/stats',
	// AR-23: the Buddy chat (two panes) and the Buddy setup wizard
	'src/modules/buddy',
	// AR-24: the users list, add and edit; the extensions catalogue and detail; system info, backups and logs
	'src/modules/users',
	'src/modules/extensions',
	'src/modules/system',
	// AR-25: sign in, sign up, the lock screen and onboarding (the maintenance screens are in the system folder)
	'src/modules/auth',
	'src/modules/onboarding',
	// AR-26: the Configuration page, and the host frame of the module and plugin settings forms
	'src/modules/config',
	// AR-26: the storage and logging, and the notification plugin settings
	'src/plugins/influx-*',
	'src/plugins/logger-*',
	'src/plugins/notifications-*',
	// AR-26: the Buddy provider and channel plugin settings (the rest of the Buddy family follows)
	'src/plugins/buddy-claude',
	'src/plugins/buddy-elevenlabs',
	'src/plugins/buddy-ollama',
	'src/plugins/buddy-openai',
	'src/plugins/buddy-stt-whisper-local',
	'src/plugins/buddy-system-tts',
	'src/plugins/buddy-telegram',
	'src/plugins/buddy-voiceai',
];

/** Files that may keep a rule during the migration, with the task that removes the exception */
const DESIGN_SYSTEM_EXCEPTIONS: { files: string[]; rules: string[] }[] = [];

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
		rules: designSystemRuleLevels('warn'),
	},

	...(DESIGN_SYSTEM_MIGRATED_FOLDERS.length > 0
		? [
				{
					name: 'design-system/migrated',
					files: DESIGN_SYSTEM_MIGRATED_FOLDERS.map((folder) => `${folder}/**/*.vue`),
					rules: designSystemRuleLevels('error'),
				},
			]
		: []),

	...DESIGN_SYSTEM_EXCEPTIONS.map((exception, index) => ({
		name: `design-system/exception-${index}`,
		files: exception.files,
		rules: Object.fromEntries(exception.rules.map((rule) => [rule, 'off' as const])),
	})),

	skipFormatting
);
