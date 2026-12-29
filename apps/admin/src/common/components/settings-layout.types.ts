export type SettingsLayoutSection = {
	/** The `id` of the section card it scrolls to */
	id: string;
	label: string;
	icon?: string;
	/** Shown after the label, for example the number of advisories */
	count?: number;
	/** Something in the section needs attention: a dot after the label, and this text for screen readers */
	warning?: string;
};

export type SettingsLayoutProps = {
	sections: SettingsLayoutSection[];
};

export type SettingsSectionProps = {
	/** Anchor target of the settings layout's nav */
	id: string;
	title: string;
	description?: string;
	icon?: string;
};
