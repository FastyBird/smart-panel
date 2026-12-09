export class DashboardException extends Error {
	public exception: Error | null;

	constructor(message: string, exception: Error | null = null) {
		super(message);
		this.name = 'DashboardException';
		this.exception = exception;
	}
}

export class DashboardApiException extends DashboardException {
	public code: number | null;

	// Seconds the backend asks to wait before trying again, read from a throttled (429) answer's Retry-After header
	public readonly retryAfterSeconds: number | null;

	constructor(message: string, code: number | null = null, exception: Error | null = null, retryAfter: string | null = null) {
		super(message, exception);
		this.name = 'DashboardApiException';
		this.code = code;

		this.retryAfterSeconds = code === 429 ? parseRetryAfter(retryAfter) : null;
	}
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const LONG_DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// IMF-fixdate: "Sun, 06 Nov 1994 08:49:37 GMT"
const IMF_FIXDATE = /^([A-Za-z]{3}), (\d{2}) ([A-Za-z]{3}) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT$/;

// Obsolete RFC 850 date: "Sunday, 06-Nov-94 08:49:37 GMT"
const RFC850_DATE = /^([A-Za-z]+), (\d{2})-([A-Za-z]{3})-(\d{2}) (\d{2}):(\d{2}):(\d{2}) GMT$/;

// Obsolete asctime date, always UTC: "Sun Nov  6 08:49:37 1994"
const ASCTIME_DATE = /^([A-Za-z]{3}) ([A-Za-z]{3}) ([ \d]\d) (\d{2}):(\d{2}):(\d{2}) (\d{4})$/;

// The time a date's parts name, in UTC, or null when they do not name a real one (31 Feb, 25:00)
const utcTime = (year: number, month: string, day: number, hours: number, minutes: number, seconds: number): number | null => {
	const monthIndex = MONTHS.indexOf(month);

	if (monthIndex === -1 || hours > 23 || minutes > 59 || seconds > 60) {
		return null;
	}

	const time = Date.UTC(year, monthIndex, day, hours, minutes, Math.min(seconds, 59));

	return new Date(time).getUTCDate() === day ? time : null;
};

/*
 * An HTTP-date in any of the three forms RFC 9110 has recipients accept, as milliseconds since the epoch, or null. The
 * RFC 850 form names only the last two digits of the year; a year that would land more than 50 years ahead is taken as
 * the most recent past year with those digits, as the RFC says.
 */
export const parseHttpDate = (value: string, now: number = Date.now()): number | null => {
	let match = IMF_FIXDATE.exec(value);

	if (match !== null) {
		const [, dayName, day, month, year, hours, minutes, seconds] = match;

		return DAY_NAMES.includes(dayName!) ? utcTime(Number(year), month!, Number(day), Number(hours), Number(minutes), Number(seconds)) : null;
	}

	match = RFC850_DATE.exec(value);

	if (match !== null) {
		const [, dayName, day, month, shortYear, hours, minutes, seconds] = match;

		if (!LONG_DAY_NAMES.includes(dayName!)) {
			return null;
		}

		const currentYear = new Date(now).getUTCFullYear();

		let year = currentYear - (currentYear % 100) + Number(shortYear);

		if (year > currentYear + 50) {
			year -= 100;
		}

		return utcTime(year, month!, Number(day), Number(hours), Number(minutes), Number(seconds));
	}

	match = ASCTIME_DATE.exec(value);

	if (match !== null) {
		const [, dayName, month, day, hours, minutes, seconds, year] = match;

		return DAY_NAMES.includes(dayName!) ? utcTime(Number(year), month!, Number(day!.trim()), Number(hours), Number(minutes), Number(seconds)) : null;
	}

	return null;
};

/*
 * A Retry-After value in seconds: delay-seconds (any non-negative integer, however long, so the caller can refuse a
 * wait longer than it allows) or an HTTP-date in any of its three forms (the seconds until then, 0 once passed).
 * Anything else is null.
 */
export const parseRetryAfter = (retryAfter: string | null, now: number = Date.now()): number | null => {
	const value = retryAfter?.trim() ?? '';

	if (value === '') {
		return null;
	}

	if (/^[0-9]+$/.test(value)) {
		return Number(value);
	}

	const date = parseHttpDate(value, now);

	return date === null ? null : Math.max(0, Math.ceil((date - now) / 1000));
};

export class DashboardValidationException extends DashboardException {
	constructor(message: string, exception: Error | null = null) {
		super(message, exception);
		this.name = 'DashboardValidationException';
	}
}
