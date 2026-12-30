import { type ComputedRef, computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { injectStoresManager, useFlashMessage } from '../../../common';
import type { IDisplay } from '../store/displays.store.types';
import { displaysStoreKey } from '../store/keys';

export type IDisplayLiveSettings = Pick<
	IDisplay,
	| 'brightness'
	| 'darkMode'
	| 'screenSaver'
	| 'screenPowerOff'
	| 'doorbellOverlay'
	| 'screenLockDuration'
	| 'speaker'
	| 'speakerVolume'
	| 'microphone'
	| 'microphoneVolume'
>;

type Setting = keyof IDisplayLiveSettings;

export interface IUseDisplayLiveSettings {
	pending: ComputedRef<Setting[]>;
	failed: ComputedRef<Setting[]>;
	settings: ComputedRef<IDisplayLiveSettings>;
	save: (change: Partial<IDisplayLiveSettings>) => Promise<void>;
	/** Ends once every change made so far is saved or refused */
	settled: () => Promise<void>;
}

/**
 * The settings changed straight from the display's page, saved as soon as they change. The store takes one edit of a
 * display at a time: a change made during a save waits for it, and the newest value of a setting wins.
 */
export const useDisplayLiveSettings = (display: () => IDisplay, allowed: (key: Setting) => boolean = () => true): IUseDisplayLiveSettings => {
	const displaysStore = injectStoresManager().getStore(displaysStoreKey);

	const { t } = useI18n();
	const flashMessage = useFlashMessage();

	const sending = ref<Setting[]>([]);
	const failures = ref<Setting[]>([]);
	const queued = ref<Partial<IDisplayLiveSettings>>({});

	let saving = false;

	let saves: Promise<void> = Promise.resolve();

	const saveQueued = async (): Promise<void> => {
		const { id, name } = display();
		const refused = new Set<Setting>();
		let updated = false;

		saving = true;

		try {
			while (Object.keys(queued.value).length > 0) {
				const data = { ...queued.value };
				const sameDisplay = id === display().id;

				queued.value = {};

				// A grant can change while the preceding save is in flight. Keep unrelated preferences.
				for (const key of Object.keys(data) as Setting[]) {
					if (!sameDisplay || !allowed(key)) {
						refused.add(key);
						delete data[key];
					}
				}

				sending.value = Object.keys(data) as Setting[];
				if (!sending.value.length) continue;

				await displaysStore.edit({ id, data });
				updated = true;
				for (const key of sending.value) refused.delete(key);
				failures.value = failures.value.filter((key) => !sending.value.includes(key));
			}
		} catch {
			for (const key of [...sending.value, ...(Object.keys(queued.value) as Setting[])]) refused.add(key);
			// The store puts the saved values back; what was waiting is not sent after a failure
			queued.value = {};
		} finally {
			sending.value = [];
			saving = false;
		}

		if (refused.size) {
			failures.value = [...new Set([...failures.value, ...refused])];
			const message = updated ? 'displaysModule.messages.partiallyEdited' : 'displaysModule.messages.notEdited';
			flashMessage.error(t(message, { display: name || t('displaysModule.menu.title') }));
		}
	};

	const save = (change: Partial<IDisplayLiveSettings>): Promise<void> => {
		queued.value = { ...queued.value, ...change };

		if (!saving) {
			saves = saveQueued();
		}

		return saves;
	};

	return {
		pending: computed(() => [...sending.value, ...(Object.keys(queued.value) as Setting[])]),
		failed: computed(() => failures.value),
		settings: computed<IDisplayLiveSettings>((): IDisplayLiveSettings => ({ ...display(), ...queued.value })),
		save,
		settled: (): Promise<void> => saves,
	};
};
