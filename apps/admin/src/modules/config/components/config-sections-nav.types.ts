import type { IFormSection } from '../../../common';

export interface ConfigSectionsNavProps {
	sections: readonly IFormSection[];
	/** What the sections scroll in */
	scroller: HTMLElement | null;
}
