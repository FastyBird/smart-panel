import type { RouteLocationRaw } from 'vue-router';

export interface ISpaceAssignment {
	id: string;
	name: string;
	icon: string;
	/** Said at the end of the row: the integration, the state, the category */
	meta: string;
	/** The meta is something to look at, such as an offline device */
	warn?: boolean;
	route: RouteLocationRaw;
}

export interface ISpaceAssignmentsCardProps {
	/** The anchor the page's nav scrolls to */
	id: string;
	title: string;
	items: ISpaceAssignment[];
	emptyText: string;
	addLabel: string;
	reassignLabel: string;
	removeLabel: string;
	/** A zone shares its devices, so there is nothing to move to another room */
	canReassign?: boolean;
	loading?: boolean;
}
