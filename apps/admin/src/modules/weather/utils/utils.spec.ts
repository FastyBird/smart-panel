import { describe, expect, it } from 'vitest';

import { weatherConditionKey } from './weather-condition';
import { windDirection } from './wind-direction';

describe('weather utils', () => {
	it.each([
		[0, 'n'],
		[22, 'n'],
		[23, 'ne'],
		[180, 's'],
		[350, 'n'],
		[-90, 'w'],
	])('turns a wind from %s° into %s', (deg, direction) => {
		expect(windDirection(deg)).toBe(direction);
	});

	it('knows the text of a condition, and leaves an unknown one to the provider', () => {
		expect(weatherConditionKey(800)).toBe('weatherModule.conditions.clearSky');
		expect(weatherConditionKey(999)).toBeNull();
	});
});
