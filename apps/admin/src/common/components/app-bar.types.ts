export type AppBarLeft = 'menu' | 'back' | 'close';

/** One entry of the menu an app bar action opens */
export type AppBarMenuItem = {
	icon: string;
	label: string;
	handler: () => void;
};

type AppBarActionBase = {
	icon: string;
	/** Accessible name and tooltip */
	label: string;
	/** Something the action started is still on its way: the button waits and its icon spins */
	loading?: boolean;
	disabled?: boolean;
};

/**
 * An icon button in the app bar; at most two are shown. It either runs its handler or opens a menu, which keeps a
 * screen with more than two header actions within the limit (Automations: one "+" for blank, template and import)
 */
export type AppBarAction = AppBarActionBase & ({ handler: () => void; menu?: never } | { menu: AppBarMenuItem[]; handler?: never });

/** The single text button that replaces the icon actions, such as Save on an edit screen */
export type AppBarPrimary = {
	label: string;
	handler: () => void;
	loading?: boolean;
	disabled?: boolean;
};

export type AppBarProps = {
	/** `page`: the dark phone app bar. `drawer`: the light header of a drawer or docked form, with the screen's icon */
	variant?: 'page' | 'drawer';
	/** Drawn by the `drawer` variant only */
	icon?: string;
	title?: string;
	subtitle?: string;
	/** No left button when omitted */
	left?: AppBarLeft | null;
	/** The left button waits, for example while a save is on its way */
	leftDisabled?: boolean;
	actions?: AppBarAction[];
	/** Shown instead of the actions */
	primary?: AppBarPrimary;
};
