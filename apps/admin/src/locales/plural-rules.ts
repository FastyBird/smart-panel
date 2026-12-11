// vue-i18n's default rule picks "zero | one | other" and so cannot say "2 akce" next to "5 akcí".
// A message with four choices in Czech, Slovak or Polish reads them as "zero | one | few | many";
// every other message keeps the default selection, so the existing three-form strings are unchanged.

type PluralRule = (choice: number, choicesLength: number) => number;

const defaultRule: PluralRule = (choice, choicesLength) => {
	const count = Math.abs(choice);

	if (choicesLength === 2) {
		return count ? (count > 1 ? 1 : 0) : 1;
	}

	return count ? Math.min(count, 2) : 0;
};

const withFewForm =
	(isFew: (count: number) => boolean): PluralRule =>
	(choice, choicesLength) => {
		if (choicesLength !== 4) {
			return defaultRule(choice, choicesLength);
		}

		const count = Math.abs(choice);

		if (count === 0) {
			return 0;
		}

		if (count === 1) {
			return 1;
		}

		return isFew(count) ? 2 : 3;
	};

// Czech and Slovak: 2–4 take the few form
const czechSlovakFew = (count: number): boolean => count >= 2 && count <= 4;

// Polish: numbers ending in 2–4, except 12–14, take the few form
const polishFew = (count: number): boolean => {
	const lastDigit = count % 10;
	const lastTwoDigits = count % 100;

	return lastDigit >= 2 && lastDigit <= 4 && (lastTwoDigits < 12 || lastTwoDigits > 14);
};

export const pluralRules: Record<string, PluralRule> = {
	'cs-CZ': withFewForm(czechSlovakFew),
	'sk-SK': withFewForm(czechSlovakFew),
	'pl-PL': withFewForm(polishFew),
};
