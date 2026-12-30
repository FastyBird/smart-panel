import type { Domain, StatusTagStatus } from '../../../common';

export interface ISpaceDomainRow {
	key: string;
	label: string;
	/** The devices of the row; without them it reads as not assigned */
	devices: string[];
}

export interface ISpaceDomainCardProps {
	domain: Domain;
	title: string;
	/** What the domain has, for example "3 lights · 2 roles" */
	summary?: string;
	/** Whether the wall display shows the domain */
	status?: { status: StatusTagStatus; label: string };
	/** Without rows the space has no device for the domain, and there is nothing to assign */
	rows: ISpaceDomainRow[];
	/** Said in place of the rows when there are none */
	emptyText: string;
	note?: string;
	/** The note is something to fix */
	noteWarn?: boolean;
	actionLabel: string;
	loading?: boolean;
	/** The last read failed */
	failed?: boolean;
}
