import type { IModule } from '../../../common';

export type ConfigModuleItem = {
	id: IModule['type'];
	name: string;
	description?: string;
	icon: string;
	/** Not known until the extensions are read */
	enabled: boolean | null;
	/** Core modules the panel cannot run without are always on */
	canToggle: boolean;
	/** A change of `enabled` is on its way */
	toggling: boolean;
};

export type ConfigModulesTableProps = {
	items: ConfigModuleItem[];
	/** All the modules, those without settings too. Zero until they are read */
	total?: number;
};
