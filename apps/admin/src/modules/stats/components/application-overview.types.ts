export type IApplicationOverviewProps = {
	currentVersion: string | null;
	latestVersion: string | null;
	updateAvailable: boolean;
	updating: boolean;
	/** The last read of the update status failed: the versions read before are not current then */
	failed: boolean;
	lastChecked: Date | null;
	changelogUrl: string | null;
};
