import { nextTick } from 'vue';

import type { FormInstance } from 'element-plus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FormResult } from '../displays.constants';
import { DisplaySchema } from '../store/displays.store.schemas';
import type { IDisplay } from '../store/displays.store.types';

import { useDisplayEditForm } from './useDisplayEditForm';

const ID = '00000000-0000-4000-8000-00000000d001';

const mockEdit = vi.fn();

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async () => ({
	...(await vi.importActual<Record<string, unknown>>('../../../common')),
	injectStoresManager: () => ({ getStore: () => ({ edit: mockEdit }) }),
	useFlashMessage: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));

const display = (data: Partial<IDisplay> = {}): IDisplay =>
	DisplaySchema.parse({ id: ID, macAddress: 'aa:bb:cc:dd:ee:ff', version: '1.0.0', createdAt: '2026-12-01T10:00:00Z', ...data });

describe('useDisplayEditForm', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it.each([true, false])('starts with the doorbell overlay setting of the display: %s', (value) => {
		expect(useDisplayEditForm({ display: display({ doorbellOverlay: value }) }).model.doorbellOverlay).toBe(value);
	});

	it('resets a newly denied preference and lets the user retry other changes without replaying audio', async () => {
		const form = useDisplayEditForm({
			display: display({ audioInputSupported: true, audioOutputSupported: true, microphone: false, brightness: 45 }),
			canEditHardware: (key) => key === 'brightness',
		});
		form.formEl.value = { clearValidate: vi.fn(), validate: vi.fn().mockResolvedValue(true) } as unknown as FormInstance;
		form.model.microphone = true;
		form.model.brightness = 0;
		await expect(form.submit()).rejects.toThrow('displaysModule.hardware.recovery');
		expect(mockEdit).not.toHaveBeenCalled();
		expect(form.model.microphone).toBe(false);
		await form.submit();
		const data = mockEdit.mock.calls[0][0].data;
		expect(data.brightness).toBe(0);
		for (const key of ['microphone', 'microphoneVolume', 'speaker', 'speakerVolume']) expect(data).not.toHaveProperty(key);
	});

	it('marks the form as changed and sends the doorbell overlay setting', async () => {
		const form = useDisplayEditForm({ display: display() });

		form.formEl.value = { clearValidate: vi.fn(), validate: vi.fn().mockResolvedValue(true) } as unknown as FormInstance;

		form.model.doorbellOverlay = false;
		await nextTick();

		expect(form.formChanged.value).toBe(true);

		await expect(form.submit()).resolves.toBe('saved');

		expect(mockEdit).toHaveBeenCalledWith({ id: ID, data: expect.objectContaining({ doorbellOverlay: false }) });
		expect(form.formResult.value).toBe(FormResult.OK);
	});
});
