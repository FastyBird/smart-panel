/** 0 is no password, 4 the strongest */
export type PasswordStrength = 0 | 1 | 2 | 3 | 4;

/** A hint only, no rule: length counts most, as a short sentence is stronger than a few odd characters */
export const passwordStrength = (password: string): PasswordStrength => {
	if (password === '') return 0;

	// "aaaaaaaaaaaaaaaa" and "1212121212121212" are long, and still the first to be tried
	if (new Set(password).size < 5) return 1;

	return (1 + [8, 12, 16].filter((length) => password.length >= length).length) as PasswordStrength;
};
