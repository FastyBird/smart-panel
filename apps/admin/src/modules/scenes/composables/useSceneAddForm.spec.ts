import { ref } from 'vue';

import type { FormInstance } from 'element-plus';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FormResult } from '../scenes.constants';

import { useSceneAddForm } from './useSceneAddForm';

const ID = '6d3f9f3e-7a0a-4b0e-9d0f-1c5f0a4f6b11';

const add = vi.fn();

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', () => ({
	deepClone: (value: unknown) => structuredClone(value),
	injectStoresManager: () => ({ getStore: () => ({ add }) }),
	useFlashMessage: () => ({ error: vi.fn(), success: vi.fn(), warning: vi.fn() }),
	useLogger: () => ({ error: vi.fn() }),
}));

vi.mock('../../spaces/composables', () => ({
	useSpaces: () => ({ spaces: ref([]), fetching: ref(false), fetchSpaces: vi.fn() }),
}));

vi.mock('./useScenesActionPlugins', () => ({
	useScenesActionPlugins: () => ({ options: ref([]), getElement: vi.fn() }),
}));

describe('useSceneAddForm', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		add.mockReset();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('stays working through a retry, also when the message of the failure before it ends', async () => {
		const form = useSceneAddForm({ id: ID });

		form.formEl.value = { clearValidate: vi.fn(), validate: () => Promise.resolve(true) } as unknown as FormInstance;
		form.model.name = 'Evening';

		add.mockRejectedValueOnce(new Error('offline'));
		await expect(form.submit()).rejects.toThrow();
		expect(form.formResult.value).toBe(FormResult.ERROR);

		let answer: (scene: { id: string }) => void = () => {};

		add.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

		const retry = form.submit();

		await vi.advanceTimersByTimeAsync(2500);
		expect(form.formResult.value).toBe(FormResult.WORKING);

		answer({ id: ID });
		await retry;
		expect(form.formResult.value).toBe(FormResult.OK);
	});
});
