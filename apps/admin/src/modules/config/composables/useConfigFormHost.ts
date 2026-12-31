import { type ComputedRef, type Ref, type ShallowRef, computed, onBeforeMount, reactive, ref, shallowRef, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router';

import { deepClone, useSizeClass } from '../../../common';
import { FormResult } from '../config.constants';

import { useConfigDiscard } from './useConfigDiscard';

export interface IUseConfigFormHostProps<T extends object> {
	/** The saved settings, as the store has them */
	config: ComputedRef<T | null>;
	fetchConfig: () => Promise<void>;
	/** The route parameter that says whose settings these are */
	param: 'module' | 'plugin';
	/** The list these settings were opened from */
	listRoute: string;
}

export interface IUseConfigFormHost<T extends object> {
	formConfig: ShallowRef<T | null>;
	/** Changes when the form has to start over from the saved settings */
	formVersion: Ref<number>;
	loadError: Ref<boolean>;
	remoteFormSubmit: Ref<boolean>;
	remoteFormResult: Ref<FormResult>;
	remoteFormReset: Ref<boolean>;
	remoteFormChanged: Ref<boolean>;
	saving: ComputedRef<boolean>;
	canSave: ComputedRef<boolean>;
	onSave: () => void;
	onDiscard: () => void;
	onClose: () => void;
	load: () => Promise<void>;
}

/**
 * What the host does around the settings form of a module or a plugin (spec section 7): it reads the settings, gives the
 * form a draft of them, saves, discards, and asks before changes are lost.
 */
export const useConfigFormHost = <T extends object>({ config, fetchConfig, param, listRoute }: IUseConfigFormHostProps<T>): IUseConfigFormHost<T> => {
	const router = useRouter();

	const { isPhone } = useSizeClass();
	const { confirmDiscard } = useConfigDiscard();

	const remoteFormSubmit = ref<boolean>(false);
	const remoteFormResult = ref<FormResult>(FormResult.NONE);
	const remoteFormReset = ref<boolean>(false);
	const remoteFormChanged = ref<boolean>(false);
	const loadError = ref<boolean>(false);
	const formVersion = ref<number>(0);

	// A draft the form edits: until Save nothing reaches the store, so the list beside the form keeps showing the saved
	// state. A newer copy the store receives meanwhile does not swap the draft under the form
	const formConfig: ShallowRef<T | null> = shallowRef(null);

	const startOver = (): void => {
		formConfig.value = config.value === null ? null : (reactive(deepClone(config.value)) as T);
		remoteFormChanged.value = false;
		formVersion.value++;
	};

	const load = async (): Promise<void> => {
		loadError.value = false;
		formConfig.value = null;

		try {
			await fetchConfig();
		} catch {
			loadError.value = true;

			return;
		}

		startOver();

		if (formConfig.value === null) {
			loadError.value = true;
		}
	};

	const saving = computed<boolean>((): boolean => remoteFormResult.value === FormResult.WORKING);

	// Saves only what changed, and once: a second press while the first save runs would send it again
	const canSave = computed<boolean>((): boolean => remoteFormChanged.value && !saving.value);

	const onSave = (): void => {
		if (canSave.value) {
			remoteFormSubmit.value = true;
		}
	};

	const onDiscard = (): void => {
		if (!saving.value) {
			startOver();
		}
	};

	const onClose = (): void => {
		void router.push({ name: listRoute });
	};

	// Whether a way out waits for a save to end
	let leaving = false;

	const saveEnd = (): Promise<void> =>
		new Promise((resolve): void => {
			const stop = watch(saving, (isSaving: boolean): void => {
				if (!isSaving) {
					stop();
					resolve();
				}
			});
		});

	// Whatever replaces these settings with changes in them asks first: Close, another plugin of the list, a tab, a
	// breadcrumb, the menu, browser Back. Kept changes stay, and so does the route
	const confirmLeave = async (): Promise<boolean> => {
		// Changes already on their way can not be discarded any more. Only when the save fails is there something to ask
		if (saving.value) {
			leaving = true;

			await saveEnd();

			leaving = false;
		}

		if (!remoteFormChanged.value) {
			return true;
		}

		// The changes stay marked: another guard may still stop the way out, and then they are here to be saved
		return confirmDiscard();
	};

	onBeforeRouteLeave(confirmLeave);

	// Only another module or plugin replaces the form: a query or hash change keeps it, changes and all
	onBeforeRouteUpdate((to, from): Promise<boolean> | boolean => (to.params[param] === from.params[param] ? true : confirmLeave()));

	// Saved: the form already holds what the backend confirmed. It stays open beside the list; on phone, where it had
	// replaced the list, that comes back
	watch(remoteFormResult, (result: FormResult): void => {
		if (result !== FormResult.OK) {
			return;
		}

		remoteFormChanged.value = false;

		// A way out that waited for this goes where it was going
		if (isPhone.value && !leaving) {
			onClose();
		}
	});

	onBeforeMount((): void => {
		void load();
	});

	return {
		formConfig,
		formVersion,
		loadError,
		remoteFormSubmit,
		remoteFormResult,
		remoteFormReset,
		remoteFormChanged,
		saving,
		canSave,
		onSave,
		onDiscard,
		onClose,
		load,
	};
};
