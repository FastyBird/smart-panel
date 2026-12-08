export type FormFooterProps = {
	dirty?: boolean;
	saving?: boolean;
	canSave?: boolean;
	// Show "All changes saved" while clean. For page forms that stay open after a save; drawers close instead
	showSaved?: boolean;
	saveLabel?: string;
};
