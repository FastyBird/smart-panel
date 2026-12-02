/*
 * Types for admin plugins (docs/admin-ui-design-spec.md, section 7). An admin extension is built outside the admin, so
 * it cannot import the admin's components or types. The admin registers the components a plugin draws its slots with
 * globally (`<plugin-form-section>`, `<secret-input>`, `<test-connection>`, `<status-tag>`); these are their props,
 * and the props and events of the `pluginConfigEditForm` slot. Keep them in step with apps/admin/src/common/components.
 */

/** `<plugin-form-section>`: one titled group of fields. A plugin form is made of these, with no cards of its own */
export interface AdminPluginFormSectionProps {
	title: string;
	description?: string;
	/** Advanced options: the section starts collapsed and opens from its heading, or when a field in it fails
	 * validation. Its fields stay mounted, so the form still validates them */
	advanced?: boolean;
	/** Open state of an advanced section (`v-model:expanded`); without it the section keeps its own */
	expanded?: boolean;
}

/** `<secret-input>`: a write-only secret. The admin never receives a stored secret, only whether one is set */
export interface AdminSecretInputProps {
	/** `undefined` keeps what is stored, a string replaces it and `null` (only when `removable`) removes it */
	modelValue?: string | null;
	/** Set when a secret is stored (for example from the config's `<field>Configured` flag): shown instead of the
	 * secret. An empty string shows only that a secret is saved; `null` or `undefined` means nothing is stored */
	savedHint?: string | null;
	placeholder?: string;
	name?: string;
	disabled?: boolean;
	/** Offers Remove for a stored secret, which sets the value to `null` until the user keeps it again */
	removable?: boolean;
	/** `textarea` for multi-line credentials such as a private key; a masked single line otherwise */
	type?: 'password' | 'textarea';
	rows?: number;
}

/** What a `<secret-input>` template ref exposes */
export interface AdminSecretInputExpose {
	/** Shows the stored secret again: call it after a save or a reset */
	reset: () => void;
}

export interface AdminTestConnectionResult {
	ok: boolean;
	message: string;
}

/** `<test-connection>`: a button that runs a check and shows its result inline, at the end of the section it tests */
export interface AdminTestConnectionProps {
	/** Runs the test. A rejection is shown as a failed result with the error's message */
	run: () => Promise<AdminTestConnectionResult>;
	/** Overrides "Test connection" */
	label?: string;
	disabled?: boolean;
}

export type AdminStatusTagStatus = 'ok' | 'warn' | 'danger' | 'info' | 'critical' | 'primary';

/** `<status-tag>`: a connection or state tag in the status colours */
export interface AdminStatusTagProps {
	status: AdminStatusTagStatus;
	label?: string;
}

/** The element type that carries a plugin's settings form (`CONFIG_MODULE_PLUGIN_TYPE` in the admin) */
export const ADMIN_CONFIG_PLUGIN_ELEMENT_TYPE = 'config';

/** The module a settings form element belongs to (`CONFIG_MODULE_NAME` in the admin) */
export const ADMIN_CONFIG_MODULE_NAME = 'config-module';

/** State of a save, which the form reports to the host through `update:remote-form-result` */
export type AdminPluginFormResult = 'none' | 'working' | 'error' | 'ok';

/**
 * Props of the `pluginConfigEditForm` slot. The host draws the identity row (with the Enabled switch) and the Save
 * footer; the form draws only its sections. Save sets `remoteFormSubmit`: the form clears it, validates, saves its
 * config and reports the result. Discard sets `remoteFormReset`: the form clears it and restores the saved values.
 */
export interface AdminPluginConfigEditFormProps<
	TConfig extends { type: string; enabled: boolean } = { type: string; enabled: boolean },
> {
	/** The plugin's stored config, as the backend returns it (secrets only as `<field>Configured` flags) */
	config: TConfig;
	remoteFormSubmit?: boolean;
	remoteFormResult?: AdminPluginFormResult;
	remoteFormReset?: boolean;
	remoteFormChanged?: boolean;
}

/** Events of the `pluginConfigEditForm` slot, as `defineEmits` takes them */
export interface AdminPluginConfigEditFormEmits {
	(e: 'update:remote-form-submit', remoteFormSubmit: boolean): void;
	(e: 'update:remote-form-result', remoteFormResult: AdminPluginFormResult): void;
	(e: 'update:remote-form-reset', remoteFormReset: boolean): void;
	/** Whether the form differs from the saved config; the host enables Save and warns before leaving */
	(e: 'update:remote-form-changed', formChanged: boolean): void;
}
