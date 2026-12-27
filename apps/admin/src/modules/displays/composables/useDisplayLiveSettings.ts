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

export interface IUseDisplayLiveSettings {
	settings: ComputedRef<IDisplayLiveSettings>;
	save: (change: Partial<IDisplayLiveSettings>) => Promise<void>;
	/** Ends once every change made so far is saved or refused */
	settled: () => Promise<void>;
}

/**
 * The settings changed straight from the display's page, saved as soon as they change. The store takes one edit of a
 * display at a time: a change made during a save waits for it, and the newest value of a setting wins.
 */
export const useDisplayLiveSettings = (display: () => IDisplay): IUseDisplayLiveSettings => {
	const displaysStore = injectStoresManager().getStore(displaysStoreKey);

	const { t } = useI18n();
	const flashMessage = useFlashMessage();

	const queued = ref<Partial<IDisplayLiveSettings>>({});

	let saving = false;

	let saves: Promise<void> = Promise.resolve();

	const saveQueued = async (): Promise<void> => {
		const { id, name, macAddress } = display();

		saving = true;

		try {
			while (Object.keys(queued.value).length > 0) {
				const data = queued.value;

				queued.value = {};

				await displaysStore.edit({ id, data });
			}
		} catch {
			// The store puts the saved values back; what was waiting is not sent after a failure
			queued.value = {};

			flashMessage.error(t('displaysModule.messages.notEdited', { display: name || macAddress }));
		} finally {
			saving = false;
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
		settings: computed<IDisplayLiveSettings>((): IDisplayLiveSettings => ({ ...display(), ...queued.value })),
		save,
		settled: (): Promise<void> => saves,
	};
};
