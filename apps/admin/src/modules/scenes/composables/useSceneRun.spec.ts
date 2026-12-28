import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ScenesApiException, ScenesUnconfirmedException } from '../scenes.exceptions';

import { useSceneRun } from './useSceneRun';

const triggerScene = vi.fn();
const flash = { success: vi.fn(), warning: vi.fn(), error: vi.fn() };

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', () => ({
	useFlashMessage: () => flash,
}));

vi.mock('./useScenes', () => ({
	useScenes: () => ({ triggerScene }),
}));

describe('useSceneRun', () => {
	beforeEach(() => {
		triggerScene.mockReset();
		Object.values(flash).forEach((show) => show.mockReset());
	});

	it('says when the scene ran and tracks it until then', async () => {
		triggerScene.mockResolvedValue({ total_actions: 2, failed_actions: 0 });

		const { run, running } = useSceneRun();
		const done = run({ id: 'scene-a', name: 'Scene A' });

		expect(running.value).toEqual(['scene-a']);

		await done;

		expect(triggerScene).toHaveBeenCalledWith('scene-a', 'admin');
		expect(running.value).toEqual([]);
		expect(flash.success).toHaveBeenCalledWith('scenes.messages.triggered');
	});

	it('does not call a scene successful when some of its actions failed', async () => {
		triggerScene.mockResolvedValue({ total_actions: 5, failed_actions: 2 });

		await useSceneRun().run({ id: 'scene-a', name: 'Scene A' });

		expect(flash.warning).toHaveBeenCalledWith('scenes.messages.triggeredPartially');
		expect(flash.success).not.toHaveBeenCalled();
	});

	it('does not call a scene failed when only its answer is missing', async () => {
		const { run } = useSceneRun();

		triggerScene.mockRejectedValueOnce(new ScenesUnconfirmedException('No answer'));
		await run({ id: 'scene-a', name: 'Scene A' });

		expect(flash.warning).toHaveBeenCalledWith('scenes.messages.triggerUnconfirmed');
		expect(flash.error).not.toHaveBeenCalled();

		triggerScene.mockRejectedValueOnce(new ScenesApiException('Refused'));
		await run({ id: 'scene-a', name: 'Scene A' });

		expect(flash.warning).toHaveBeenCalledTimes(1);
		expect(flash.error).toHaveBeenCalledWith('scenes.messages.triggerFailed');
	});
});
