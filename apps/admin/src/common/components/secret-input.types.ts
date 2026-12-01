export type SecretInputProps = {
	/** `undefined` keeps what is stored, a string replaces it and `null` (only when `removable`) removes it */
	modelValue?: string | null;
	/** Set when a secret is stored: shown instead of the secret, which is never sent to the admin. An empty string
	 * shows only that a secret is saved */
	savedHint?: string | null;
	placeholder?: string;
	name?: string;
	disabled?: boolean;
	/** Offers Remove for a stored secret, which sets the value to `null` until the user keeps it again */
	removable?: boolean;
	/** `textarea` for multi-line credentials such as a private key; a masked single line otherwise */
	type?: 'password' | 'textarea';
	rows?: number;
};

export type SecretInputExpose = {
	/** Shows the stored secret again: the form calls it after a save or reset, which may leave an empty replacement
	 * field with an unchanged `undefined` value */
	reset: () => void;
};
