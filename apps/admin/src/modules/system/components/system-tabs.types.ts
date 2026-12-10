export type SystemTabName = 'info' | 'backups' | 'logs';

export type SystemTabsProps = {
	/** The tab of the screen showing it */
	active: SystemTabName;
	/** The number of backups when the screen knows it (null while it reads them); left out, the tabs read it */
	backupsCount?: number | null;
};
