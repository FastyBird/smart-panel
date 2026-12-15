import { parseIfMatchRevision } from './if-match.utils';

describe('parseIfMatchRevision', () => {
	it('treats a missing header or a wildcard as unconditional', () => {
		expect(parseIfMatchRevision(undefined)).toBeUndefined();
		expect(parseIfMatchRevision('*')).toBeUndefined();
	});

	it('reads a strong, weak or bare revision', () => {
		expect(parseIfMatchRevision('"3"')).toBe(3);
		expect(parseIfMatchRevision('W/"12"')).toBe(12);
		expect(parseIfMatchRevision(' 7 ')).toBe(7);
	});

	it('rejects anything that is not one revision', () => {
		expect(parseIfMatchRevision('')).toBeNull();
		expect(parseIfMatchRevision('  ')).toBeNull();
		expect(parseIfMatchRevision('"3", "4"')).toBeNull();
		expect(parseIfMatchRevision(['"3"', '"4"'])).toBeNull();
		expect(parseIfMatchRevision('"0"')).toBeNull();
		expect(parseIfMatchRevision('"abc"')).toBeNull();
		expect(parseIfMatchRevision('"3')).toBeNull();
		expect(parseIfMatchRevision('1.5')).toBeNull();
		expect(parseIfMatchRevision('99999999999999999999')).toBeNull();
	});
});
