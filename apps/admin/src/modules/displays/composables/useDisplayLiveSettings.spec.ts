import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises } from '@vue/test-utils';

import type { IDisplay } from '../store/displays.store.types';

import { useDisplayLiveSettings } from './useDisplayLiveSettings';

const edit = vi.fn();
const error = vi.fn();

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', () => ({
	injectStoresManager: () => ({ getStore: () => ({ edit }) }),
	useFlashMessage: () => ({ error }),
}));

describe('useDisplayLiveSettings', () => {
	const display = ref<IDisplay>({ id: 'd1', name: 'Kitchen', macAddress: 'aa:bb', brightness: 50, darkMode: false } as IDisplay);

	beforeEach(() => {
		edit.mockReset();
		error.mockReset();
	});

	it('sends one save at a time and the newest value of what changed meanwhile', async () => {
		let finish: () => void = () => {};

		edit.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve))).mockResolvedValue(undefined);

		const { settings, save, settled } = useDisplayLiveSettings(() => display.value);
		const done = vi.fn();

		save({ brightness: 60 });
		save({ brightness: 70 });
		save({ brightness: 80, darkMode: true });

		expect(edit).toHaveBeenCalledTimes(1);
		expect(settings.value).toMatchObject({ brightness: 80, darkMode: true });

		void settled().then(done);
		await flushPromises();

		expect(done).not.toHaveBeenCalled();

		finish();
		await flushPromises();

		expect(done).toHaveBeenCalled();
		expect(edit.mock.calls.map(([payload]) => payload)).toEqual([
			{ id: 'd1', data: { brightness: 60 } },
			{ id: 'd1', data: { brightness: 80, darkMode: true } },
		]);
		expect(error).not.toHaveBeenCalled();
	});

	it('drops a queued change when the display loses write permission during a save', async () => {
		let allowed = true;
		let finish!: () => void;
		edit.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
		const { save, settled, pending, failed, settings } = useDisplayLiveSettings(
			() => display.value,
			() => allowed
		);
		save({ darkMode: true });
		save({ brightness: 70 });
		expect(pending.value).toEqual(['darkMode', 'brightness']);
		allowed = false;
		finish();
		await settled();
		expect(edit.mock.calls).toEqual([[{ id: 'd1', data: { darkMode: true } }]]);
		expect(failed.value).toEqual(['brightness']);
		expect(pending.value).toEqual([]);
		expect(settings.value.brightness).toBe(50);
	});

	it('saves permitted changes before reporting a queued setting that lost access', async () => {
		let granted = true;
		let finishFirst!: () => void;
		let finishSecond!: () => void;
		edit
			.mockImplementationOnce(() => new Promise<void>((resolve) => (finishFirst = resolve)))
			.mockImplementationOnce(() => new Promise<void>((resolve) => (finishSecond = resolve)));
		const { save, settled, failed, pending, settings } = useDisplayLiveSettings(
			() => display.value,
			(key) => key !== 'brightness' || granted
		);
		save({ screenSaver: true });
		save({ brightness: 70, darkMode: false });
		save({ darkMode: true });
		granted = false;
		finishFirst();
		await flushPromises();

		expect(edit).toHaveBeenNthCalledWith(2, { id: 'd1', data: { darkMode: true } });
		expect(pending.value).toEqual(['darkMode']);
		expect(settings.value.brightness).toBe(50);
		expect(error).not.toHaveBeenCalled();
		save({ screenPowerOff: true });
		finishSecond();
		await settled();
		expect(edit).toHaveBeenNthCalledWith(3, { id: 'd1', data: { screenPowerOff: true } });
		expect(failed.value).toEqual(['brightness']);
		expect(pending.value).toEqual([]);
		expect(error).toHaveBeenCalledTimes(1);
		expect(error).toHaveBeenCalledWith('displaysModule.messages.partiallyEdited');

		granted = true;
		await save({ brightness: 80 });
		expect(failed.value).toEqual([]);
	});

	it('does not send queued settings to either registration after switching displays', async () => {
		let current = display.value;
		let finish!: () => void;
		edit.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
		const { save, settled, failed } = useDisplayLiveSettings(() => current);
		save({ screenSaver: true });
		save({ brightness: 70, darkMode: true });
		current = { ...display.value, id: 'd2' };
		finish();
		await settled();
		expect(edit).toHaveBeenCalledTimes(1);
		expect(failed.value).toEqual(['brightness', 'darkMode']);
	});

	it('reports a failed save, shows the saved values again and can save the next change', async () => {
		edit.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);

		const { settings, save } = useDisplayLiveSettings(() => display.value);

		save({ brightness: 60 });
		save({ brightness: 70 });
		await flushPromises();

		expect(edit).toHaveBeenCalledTimes(1);
		expect(error).toHaveBeenCalledWith('displaysModule.messages.notEdited');
		expect(settings.value.brightness).toBe(50);

		await save({ brightness: 90 });

		expect(edit).toHaveBeenLastCalledWith({ id: 'd1', data: { brightness: 90 } });
	});
});
