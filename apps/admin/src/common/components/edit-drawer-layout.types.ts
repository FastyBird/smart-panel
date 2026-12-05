export type EditDrawerLayoutProps = {
	/** The form is showing */
	open: boolean;
	/**
	 * Called on Escape or a click on the scrim (an unsaved-changes guard). The guard leaves the form itself; `done` only
	 * lets the drawer animate out, and docked there is no drawer for it to hide
	 */
	beforeClose?: (done: () => void) => void;
	/** A panel without a route of its own (list adjustment): on phone it opens in a full-width drawer, as there is no page to show it on */
	routeless?: boolean;
};
