import { STALE_MS } from './stats.constants';

/** A figure measured long ago, or never */
export const isStaleSince = (lastUpdated?: Date | null): boolean => (lastUpdated ? Date.now() - lastUpdated.getTime() > STALE_MS : true);

/** The two largest units, "6 d 1 h", "1 h 12 min" or "12 min"; d, h and min are symbols, the same in every language */
export const formatDuration = (seconds?: number | null): string => {
	if (seconds === null || seconds === undefined || Number.isNaN(seconds)) {
		return '—';
	}

	const minutes = Math.floor(Math.max(0, seconds) / 60);
	const days = Math.floor(minutes / 1440);
	const hours = Math.floor((minutes % 1440) / 60);

	if (days > 0) {
		return `${days} d ${hours} h`;
	}

	return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
};

/** The release channel of a version: "1.1.0-alpha.74" is an alpha */
export const releaseChannel = (version: string): 'stable' | 'beta' | 'alpha' => {
	const prerelease = version.split('+')[0].split('-').slice(1).join('-');

	return /^alpha(\.|$)/.test(prerelease) ? 'alpha' : /^beta(\.|$)/.test(prerelease) ? 'beta' : 'stable';
};
