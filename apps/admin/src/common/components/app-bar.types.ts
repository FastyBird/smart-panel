export type AppBarLeft = 'menu' | 'back' | 'close';

/** An icon button in the app bar; at most two are shown */
export type AppBarAction = {
	icon: string;
	/** Accessible name and tooltip */
	label: string;
	handler: () => void;
	/** Something the action started is still on its way: the button waits and its icon spins */
	loading?: boolean;
	disabled?: boolean;
};

/** The single text button that replaces the icon actions, such as Save on an edit screen */
export type AppBarPrimary = {
	label: string;
	handler: () => void;
	loading?: boolean;
	disabled?: boolean;
};

export type AppBarProps = {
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
