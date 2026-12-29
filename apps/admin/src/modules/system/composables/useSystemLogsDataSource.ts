import { computed, onScopeDispose, ref, watch } from 'vue';

import { storeToRefs } from 'pinia';

import { isEqual } from 'lodash';

import { injectStoresManager, useListQuery } from '../../../common';
import { logsEntriesStoreKey } from '../store/keys';
import type { ILogEntry } from '../store/logs-entries.store.types';
import { SYSTEM_MODULE_NAME } from '../system.constants';

import { SystemLogsFilterSchema } from './schemas';
import type { ISystemLogsFilter, IUseSystemLogsDataSource } from './types';

// More than a screen of the table
const PAGE_SIZE = 50;

export const defaultSystemLogsFilter: ISystemLogsFilter = {
	search: undefined,
	levels: [],
	sources: [],
	tag: undefined,
};

interface IUseSystemLogsDataSourceProps {
	syncQuery?: boolean;
}

export const useSystemLogsDataSource = (props?: IUseSystemLogsDataSourceProps): IUseSystemLogsDataSource => {
	const storesManager = injectStoresManager();

	const logsStore = storesManager.getStore(logsEntriesStoreKey);

	const { firstLoad, hasMore, nextCursor, semaphore } = storeToRefs(logsStore);

	const { filters, reset: resetFilter } = useListQuery<typeof SystemLogsFilterSchema>({
		key: `${SYSTEM_MODULE_NAME}:logs:list`,
		filters: {
			schema: SystemLogsFilterSchema,
			defaults: defaultSystemLogsFilter,
		},
		syncQuery: props?.syncQuery ?? true,
		version: 1,
	});

	const filtersActive = computed<boolean>((): boolean => {
		return (
			filters.value.search !== defaultSystemLogsFilter.search ||
			!isEqual(filters.value.levels, defaultSystemLogsFilter.levels) ||
			!isEqual(filters.value.sources, defaultSystemLogsFilter.sources) ||
			filters.value.tag !== defaultSystemLogsFilter.tag
		);
	});

	const live = ref<boolean>(false);

	const systemLogs = computed<ILogEntry[]>((): ILogEntry[] => {
		return logsStore
			.findAll()
			.sort((a, b): number => {
				return Date.parse(b.ts) - Date.parse(a.ts);
			})
			.filter(
				(logEntry) =>
					(!filters.value.search ||
						logEntry.id.toLowerCase().includes(filters.value.search.toLowerCase()) ||
						logEntry.message?.toLowerCase().includes(filters.value.search.toLowerCase()) ||
						logEntry.source?.toLowerCase().includes(filters.value.search.toLowerCase())) &&
					(filters.value.levels.length === 0 || filters.value.levels.includes(logEntry.type)) &&
					(filters.value.sources.length === 0 || filters.value.sources.includes(logEntry.source)) &&
					(!filters.value.tag || (logEntry.tag || '').toLowerCase().includes(filters.value.tag.toLowerCase()))
			);
	});

	// Whether the last read of the entries failed. Every read updates it, the live tail's too, so a backend that answers
	// again clears the error without a manual retry
	const failed = ref<boolean>(false);

	const track = async (request: Promise<unknown>): Promise<void> => {
		try {
			await request;

			failed.value = false;
		} catch (error: unknown) {
			failed.value = true;

			throw error;
		}
	};

	const fetchSystemLogs = async (): Promise<void> => {
		await track(logsStore.fetch({ limit: PAGE_SIZE }));
	};

	const loadMoreSystemLogs = async (): Promise<void> => {
		await track(
			logsStore.fetch({
				afterId: nextCursor.value,
				append: true,
				limit: PAGE_SIZE,
			})
		);
	};

	const refreshSystemLogs = async (): Promise<void> => {
		await track(logsStore.fetch({ limit: PAGE_SIZE }));
	};

	const areLoading = computed<boolean>((): boolean => {
		return semaphore.value.fetching.items || !firstLoad.value;
	});

	const loaded = computed<boolean>((): boolean => {
		return firstLoad.value;
	});

	let timer: ReturnType<typeof setInterval> | null = null;

	watch(
		(): boolean => live.value,
		(on) => {
			if (timer) {
				clearInterval(timer);

				timer = null;
			}

			if (on) {
				timer = setInterval((): void => {
					// A slow backend must not stack overlapping requests, and a failed tick
					// simply retries on the next one.
					if (semaphore.value.fetching.items) {
						return;
					}

					track(logsStore.fetch({ append: true, limit: PAGE_SIZE })).catch((): void => undefined);
				}, 3000);
			}
		}
	);

	// Clean up timer when composable scope is disposed
	onScopeDispose((): void => {
		if (timer) {
			clearInterval(timer);

			timer = null;
		}
	});

	return {
		systemLogs,
		hasMore,
		areLoading,
		loaded,
		failed,
		fetchSystemLogs,
		loadMoreSystemLogs,
		filters,
		filtersActive,
		resetFilter,
		live,
		refreshSystemLogs,
	};
};
