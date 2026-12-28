import { defineComponent } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import { FormResult } from '../scenes.constants';

import { type IUseSceneEditorPage, useSceneEditorPage } from './useSceneEditorPage';

const push = vi.fn();
const confirm = vi.fn();
let leaveGuard: () => Promise<boolean> = () => Promise.resolve(true);

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('vue-router', () => ({
	useRouter: () => ({ push }),
	onBeforeRouteLeave: (guard: () => Promise<boolean>) => (leaveGuard = guard),
	onBeforeRouteUpdate: vi.fn(),
}));

vi.mock('element-plus', () => ({
	ElMessageBox: { confirm: (...args: unknown[]) => confirm(...args) },
}));

const setup = (options?: Parameters<typeof useSceneEditorPage>[0]): IUseSceneEditorPage => {
	let page!: IUseSceneEditorPage;

	mount(
		defineComponent({
			setup: () => {
				page = useSceneEditorPage(options);

				return () => null;
			},
		})
	);

	return page;
};

describe('useSceneEditorPage', () => {
	beforeEach(() => {
		[push, confirm].forEach((mock) => mock.mockReset());
	});

	it.each([true, false])('takes changes again after a save it could not leave only when it can save them: %s', async (editableAfterSave) => {
		const page = setup({ editableAfterSave });

		push.mockResolvedValueOnce({ type: 4 });
		page.remoteFormResult.value = FormResult.OK;
		await flushPromises();
		page.remoteFormResult.value = FormResult.NONE;

		// Nothing is running any more, so the buttons that leave work again
		expect(page.saving.value).toBe(false);
		expect(page.locked.value).toBe(!editableAfterSave);

		// Everything is saved, so the way out is open
		expect(await leaveGuard()).toBe(true);
		expect(confirm).not.toHaveBeenCalled();
	});

	it('holds the browser back while a save is running, also when nothing was changed', () => {
		const page = setup();
		const prevented = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

		expect(prevented()).toBe(false);

		page.remoteFormResult.value = FormResult.WORKING;

		expect(prevented()).toBe(true);
	});
});
