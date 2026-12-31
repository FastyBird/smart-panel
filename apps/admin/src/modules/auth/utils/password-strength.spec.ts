import { describe, expect, it } from 'vitest';

import { passwordStrength } from './password-strength';

describe('passwordStrength', (): void => {
	it.each([
		['', 0],
		['short', 1],
		['newsecret', 2],
		['newsecret-twelve', 4],
		['twelve-chars', 3],
		['aaaaaaaaaaaaaaaaaaaa', 1],
		['1212121212121212', 1],
		['abcdeabcdeabcdeabcde', 1],
		['abcdeabcdeabc', 1],
		['newsecretnewsecret', 2],
		['password12345678', 2],
		['abcdefghijklmnop', 1],
		['🔑12345678password', 3],
		['my dog eats 3 shoes', 4],
	])('rates "%s" as %i', (password: string, strength: number): void => {
		expect(passwordStrength(password)).toBe(strength);
	});
});
