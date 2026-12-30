/** 0 is no password, 4 the strongest */
export type PasswordStrength = 0 | 1 | 2 | 3 | 4;

/** Without the repeats: "abcdeabcdeabcde" is as good as "abcde" */
const lengthOnce = (password: string): number => {
	for (let period = 1; period <= password.length / 2; period++) {
		if (password.startsWith(password.slice(period))) return period;
	}

	return password.length;
};

/** How many characters only carry on a run: "3456" in "123456", "cdef" in "abcdef" */
const inRuns = (password: string): number => {
	const codes = Array.from({ length: password.length }, (_, index): number => password.charCodeAt(index));
	const steps = codes.slice(1).map((code, index): number => code - codes[index]!);

	return steps.filter((step, index) => index > 0 && Math.abs(step) <= 1 && step === steps[index - 1]).length;
};

/** A hint only, no rule: length counts most, as a short sentence is stronger than a few odd characters */
export const passwordStrength = (password: string): PasswordStrength => {
	if (password === '') return 0;

	// "aaaaaaaaaaaaaaaa" and "1212121212121212" are long, and still the first to be tried
	if (new Set(password).size < 5) return 1;

	const length = Math.min(lengthOnce(password), password.length - inRuns(password));

	return (1 + [8, 12, 16].filter((step) => length >= step).length) as PasswordStrength;
};
