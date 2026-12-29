import type { RouteLocationRaw } from 'vue-router';

export interface IStatTileProps {
	icon: string;
	label: string;
	/** The big number, formatted; empty while there is no figure yet: a skeleton while loading, a dash after */
	value: string;
	/** The unit after the number, smaller and grey */
	unit?: string;
	/** A line under the number: a total, a temperature, a second figure */
	hint?: string;
	/** The line under the number says something is wrong, such as devices being offline */
	hintDanger?: boolean;
	/** When the figure was measured: the tooltip says so, and warns once it is stale */
	lastUpdated?: Date | null;
	stale?: boolean;
	/** A usage meter at the bottom, 0–100 */
	progress?: number | null;
	loading?: boolean;
	/** The screen behind the figure; only admins and owners get the link, the others may not open it */
	to?: RouteLocationRaw;
}
