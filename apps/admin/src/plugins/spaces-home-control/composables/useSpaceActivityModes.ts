import { type Ref, computed, onScopeDispose, ref, watch } from 'vue';

import { isEqual } from 'lodash';

import { useBackend } from '../../../common';
import type { components } from '../../../openapi';
import { PathsModulesSpacesSpacesIdActivityModesModeConfigGetParametersPathMode as ActivityMode } from '../../../openapi';

export { ActivityMode };
export type ActivityConfig = components['schemas']['SpacesHomeControlPluginDataSpaceActivityConfigEntity'];
export type ActivityConfiguration = components['schemas']['SpacesHomeControlPluginDataActivityConfiguration'];
export type ActivityReadiness = components['schemas']['SpacesHomeControlPluginDataActivityDomainResult'][];
export type ActivityDraft = Pick<components['schemas']['SpacesHomeControlPluginUpdateActivityMode'], 'enabled' | 'display_order' | 'configuration'>;

/** `null` while a check failed, so it can be told from one that has not come yet */
type CheckedReadiness = { revision: number; results: ActivityReadiness | null };

// Configuration reads include disabled built-ins. The availability endpoint intentionally does not.
export const useSpaceActivityModes = (spaceId: Ref<string | undefined>) => {
	const { client } = useBackend();
	const configs = ref<ActivityConfig[]>([]);
	const checked = ref<Partial<Record<ActivityMode, CheckedReadiness>>>({});
	const loading = ref(false);
	const busy = ref(false);
	const error = ref<'loadFailed' | 'saveFailed' | 'conflict' | null>(null);
	let generation = 0;
	const checks: Partial<Record<ActivityMode, number>> = {};
	const checking = new Set<ActivityMode>();
	const base = '/modules/spaces/spaces/{id}/activity-modes' as const;
	const sorted = computed(() =>
		[...configs.value].sort((a, b) => a.activity_order - b.activity_order || a.activity_mode.localeCompare(b.activity_mode))
	);
	const current = (id: string, token: number) => id === spaceId.value && token === generation;
	const read = async (id: string, mode: ActivityMode): Promise<ActivityConfig> => {
		const result = await client.GET(`${base}/{mode}/config`, { params: { path: { id, mode } } });
		if (result.error || !result.data?.data) throw new Error('loadFailed');
		return result.data.data;
	};
	/** Asks whether each domain of the saved mode can run here. The server refuses to answer for a disabled mode */
	const check = async (mode: ActivityMode): Promise<void> => {
		const id = spaceId.value;
		const config = configs.value.find((row) => row.activity_mode === mode);
		if (!id || !config?.activity_enabled) return;
		const revision = config.activity_revision;
		const request = (checks[mode] ?? 0) + 1;
		checks[mode] = request;
		checking.add(mode);
		// A mode saved in the meantime has an answer or a check of its own
		const isCurrent = () =>
			id === spaceId.value &&
			checks[mode] === request &&
			configs.value.some((row) => row.activity_mode === mode && row.activity_revision === revision);
		let results: ActivityReadiness | null = null;
		try {
			const { data, response } = await client.POST(`${base}/{mode}/preview`, {
				params: { path: { id, mode } },
				body: { data: { expected_revision: revision } },
			});
			if (response.status === 409) {
				// Changed elsewhere: what is saved now is shown, and checked in place of this one
				const row = await read(id, mode);
				if (isCurrent() && row.activity_revision > revision) {
					// The answer known so far is what was to be checked again, so it does not go along
					checked.value = { ...checked.value, [mode]: undefined };
					return replace(row);
				}
			}
			results = data?.data ?? null;
		} catch {
			// Told by `null`
		} finally {
			if (checks[mode] === request) checking.delete(mode);
		}
		if (isCurrent()) checked.value = { ...checked.value, [mode]: { revision, results } };
	};
	const checkAll = async (): Promise<void> => {
		await Promise.all(configs.value.map((row) => check(row.activity_mode)));
	};
	/** `undefined` until the saved revision was checked, `null` when it could not be */
	const readiness = (mode: ActivityConfig): ActivityReadiness | null | undefined => {
		const found = checked.value[mode.activity_mode];
		return mode.activity_enabled && found?.revision === mode.activity_revision ? found.results : undefined;
	};
	const load = async () => {
		const id = spaceId.value;
		const token = ++generation;
		if (!id) return;
		loading.value = true;
		error.value = null;
		try {
			const rows = await Promise.all(Object.values(ActivityMode).map((mode) => read(id, mode)));
			if (current(id, token)) {
				configs.value = rows;
				void checkAll();
			}
		} catch {
			if (current(id, token)) error.value = 'loadFailed';
		} finally {
			if (current(id, token)) loading.value = false;
		}
	};
	const replace = (row: ActivityConfig) => {
		const { activity_mode: mode, activity_enabled, activity_configuration, activity_revision } = row;
		const before = configs.value.find((old) => old.activity_mode === mode);
		const known = before && readiness(before);
		configs.value = configs.value.map((old) => (old.activity_mode === mode ? row : old));
		// Another place in the list changes nothing about what the mode can do. The server limits how often it is asked
		const isMoved = known && activity_enabled === before.activity_enabled && isEqual(activity_configuration, before.activity_configuration);
		if (isMoved) checked.value = { ...checked.value, [mode]: { revision: activity_revision, results: known } };
		// A check on its way asked about the revision before, so its answer will not count
		if (!isMoved || checking.has(mode)) void check(mode);
	};
	const write = async (mode: ActivityMode, expectedRevision: number, draft: ActivityDraft): Promise<ActivityConfig | null> => {
		const id = spaceId.value;
		if (!id || busy.value || loading.value) return null;
		const token = ++generation;
		busy.value = true;
		error.value = null;
		try {
			const result = await client.PUT(`${base}/{mode}/config`, {
				params: { path: { id, mode } },
				body: { data: { ...draft, expected_revision: expectedRevision } },
			});
			if (!current(id, token)) return null;
			if (result.response.status === 409) {
				error.value = 'conflict';
				// Refresh truth without replacing the editor's independent draft or retrying the write.
				const row = await read(id, mode);
				if (current(id, token)) replace(row);
				return null;
			}
			if (result.error || !result.data?.data) throw new Error('saveFailed');
			replace(result.data.data);
			return result.data.data;
		} catch {
			if (current(id, token) && error.value !== 'conflict') error.value = 'saveFailed';
			return null;
		} finally {
			if (current(id, token)) busy.value = false;
		}
	};
	/** Puts a mode in another place. The order is a part of each mode, so every mode that moved is saved. */
	const move = async (mode: ActivityMode, to: number): Promise<void> => {
		const from = sorted.value.findIndex((row) => row.activity_mode === mode);
		if (busy.value || loading.value || from === -1 || from === to || !sorted.value[to]) return;
		const rows = [...sorted.value];
		const before = Object.fromEntries(rows.map((row) => [row.activity_mode, row.activity_order]));
		rows.splice(to, 0, ...rows.splice(from, 1));
		const moved = rows.flatMap((row, order) => (row.activity_order === order ? [] : [{ ...row, activity_order: order }]));
		// Shown at once: saved one by one, the rows would jump on the way
		configs.value = rows.map((row, order) => ({ ...row, activity_order: order }));
		const place = (row: ActivityConfig, order: number) =>
			write(row.activity_mode, row.activity_revision, {
				enabled: row.activity_enabled,
				display_order: order,
				configuration: row.activity_configuration,
			});
		const id = spaceId.value;
		for (const [index, row] of moved.entries()) {
			if (await place(row, row.activity_order)) continue;
			const reason = error.value;
			// Another space has its own load on the way
			if (reason === null) return;
			// Half of a new order is no order anybody chose. What is saved is read first: a write may have come through
			// without its answer, and a place given by somebody else meanwhile is left alone
			await load();
			if (error.value !== null || id !== spaceId.value) return;
			let isBack = true;
			for (const { activity_mode: written, activity_order: order } of moved.slice(0, index + 1)) {
				const now = configs.value.find((found) => found.activity_mode === written);
				if (now?.activity_order === order && !(await place(now, before[written]!))) isBack = false;
			}
			if (id !== spaceId.value) return;
			// Told by what is saved, whether or not everything went back
			if (!isBack) await load();
			error.value ??= reason;
			return;
		}
	};
	watch(
		spaceId,
		() => {
			configs.value = [];
			checked.value = {};
			busy.value = false;
			void load();
		},
		{ immediate: true }
	);
	onScopeDispose(() => {
		generation++;
	});
	return { configs: sorted, loading, busy, error, load, write, move, check, checkAll, readiness };
};
