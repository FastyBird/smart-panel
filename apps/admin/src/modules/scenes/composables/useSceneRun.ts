import { type Ref, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { useFlashMessage } from '../../../common';
import { ScenesUnconfirmedException } from '../scenes.exceptions';
import type { IScene } from '../store/scenes.store.types';

import { useScenes } from './useScenes';

export interface IUseSceneRun {
	/** The scenes started from here that have not answered yet */
	running: Ref<IScene['id'][]>;
	run: (scene: Pick<IScene, 'id' | 'name'>) => Promise<void>;
}

/** Runs a scene and says how it ended */
export const useSceneRun = (): IUseSceneRun => {
	const { t } = useI18n();
	const flashMessage = useFlashMessage();
	const { triggerScene } = useScenes();

	const running = ref<IScene['id'][]>([]);

	const run = async ({ id, name }: Pick<IScene, 'id' | 'name'>): Promise<void> => {
		running.value = [...running.value, id];

		try {
			const { failed_actions: failed, total_actions: total } = await triggerScene(id, 'admin');

			if (failed > 0) {
				flashMessage.warning(t('scenes.messages.triggeredPartially', { name, failed, total }));
			} else {
				flashMessage.success(t('scenes.messages.triggered', { name }));
			}
		} catch (error: unknown) {
			if (error instanceof ScenesUnconfirmedException) {
				flashMessage.warning(t('scenes.messages.triggerUnconfirmed', { name }));
			} else {
				flashMessage.error(t('scenes.messages.triggerFailed'));
			}
		} finally {
			running.value = running.value.filter((item) => item !== id);
		}
	};

	return { running, run };
};
