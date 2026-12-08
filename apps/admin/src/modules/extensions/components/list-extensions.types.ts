import type { IExtensionsFilter } from '../composables/types';
import type { IExtension } from '../store/extensions.store.types';

export interface IListExtensionsProps {
	items: IExtension[];
	loading?: boolean;
	filtersActive?: boolean;
	filters: IExtensionsFilter;
}
