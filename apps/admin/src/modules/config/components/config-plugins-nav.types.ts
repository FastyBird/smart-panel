import type { IPlugin, StatusTagStatus } from '../../../common';

export type ConfigPluginItem = {
	id: IPlugin['type'];
	name: string;
	/** Whether the plugin is on and how it runs. Left out until its settings are read */
	state?: { status: StatusTagStatus; label: string };
};

export type ConfigPluginGroup = {
	id: string;
	label: string;
	items: ConfigPluginItem[];
};

export type ConfigPluginsNavProps = {
	groups: ConfigPluginGroup[];
	/** The plugin whose settings are open */
	activeId?: ConfigPluginItem['id'] | null;
	/** The plugin to bring into view when the list appears without an open one: on phone, the one just closed */
	recentId?: ConfigPluginItem['id'] | null;
};
