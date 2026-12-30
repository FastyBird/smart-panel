const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
	['year', 365 * 24 * 60 * 60],
	['month', 30 * 24 * 60 * 60],
	['week', 7 * 24 * 60 * 60],
	['day', 24 * 60 * 60],
	['hour', 60 * 60],
	['minute', 60],
	['second', 1],
];

/**
 * "5 minutes ago" in the language of the application ("před 5 minutami", "vor 5 Minuten"). VueUse's `formatTimeAgo`
 * speaks English unless every message is passed in; the browser already knows how to say it in each language
 */
export const formatRelativeTime = (date: Date, locale: string, now: Date = new Date()): string => {
	const seconds = Math.round((date.getTime() - now.getTime()) / 1000);
	const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });

	for (const [unit, size] of UNITS) {
		if (Math.abs(seconds) >= size || unit === 'second') {
			// Under a minute reads as "now" rather than a count of seconds
			if (unit === 'second' && Math.abs(seconds) < 45) {
				return formatter.format(0, 'second');
			}

			return formatter.format(Math.round(seconds / size), unit);
		}
	}

	return formatter.format(0, 'second');
};

// By the first word of the source, so the plugins of a module share its icon: `devices-shelly-ng-plugin`
const SOURCE_ICONS: Record<string, string> = {
	automations: 'mdi:sitemap-outline',
	buddy: 'mdi:robot-happy-outline',
	cameras: 'mdi:cctv',
	devices: 'mdi:devices',
	displays: 'mdi:monitor',
	extensions: 'mdi:puzzle-outline',
	mcp: 'mdi:power-plug-outline',
	remote: 'mdi:cloud-lock-outline',
	scenes: 'mdi:play-box-multiple-outline',
	security: 'mdi:shield-home-outline',
	spaces: 'mdi:home-group',
	storage: 'mdi:database-outline',
	system: 'mdi:wrench-outline',
	users: 'mdi:account-group-outline',
	weather: 'mdi:weather-partly-cloudy',
};

export const notificationSourceIcon = (source: string): string => SOURCE_ICONS[source.split('-')[0] ?? ''] ?? 'mdi:bell-outline';

export type NotificationPeriod = 'today' | 'yesterday' | 'week' | 'older';

/** The heading a notification is listed under; days are those of the reader's clock */
export const notificationPeriod = (date: Date, now: Date = new Date()): NotificationPeriod => {
	const midnight = (of: Date): number => new Date(of).setHours(0, 0, 0, 0);
	// Rounded, as a day has 23 or 25 hours when the clocks change
	const days = Math.round((midnight(now) - midnight(date)) / 86_400_000);

	if (days <= 0) return 'today';
	if (days === 1) return 'yesterday';

	return days < 7 ? 'week' : 'older';
};
