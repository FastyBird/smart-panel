import { nextTick } from 'vue';

import type { FormInstance } from 'element-plus';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { CONFIG_MODULE_NAME, CONFIG_MODULE_MODULE_TYPE, FormResult } from '../config.constants';
import { ConfigValidationException } from '../config.exceptions';
import { ConfigModuleEditFormSchema } from '../schemas/modules.schemas';
import { ConfigModuleSchema } from '../store/config-modules.store.schemas';

import { useConfigModuleEditForm } from './useConfigModuleEditForm';

const TestConfigModuleSchema = ConfigModuleSchema.extend({
	value: z.string(),
});

type ITestConfigModuleSchema = z.infer<typeof TestConfigModuleSchema>;

const TestConfigModuleEditFormSchema = ConfigModuleEditFormSchema.extend({
	value: z.string(),
});

type ITestConfigModuleEditForm = z.infer<typeof TestConfigModuleEditFormSchema>;

const mockConfig: ITestConfigModuleSchema = {
	type: 'test-module',
	enabled: true,
	value: 'test-value',
} as ITestConfigModuleSchema;

const mockEdit = vi.fn();

const mockSuccess = vi.fn();
const mockError = vi.fn();
const mockInfo = vi.fn();

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string) => key,
	}),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		injectStoresManager: () => ({
			getStore: () => ({
				edit: mockEdit,
			}),
		}),
		useFlashMessage: () => ({
			success: mockSuccess,
			error: mockError,
			info: mockInfo,
		}),
		useLogger: vi.fn(() => ({
			error: vi.fn(),
			info: vi.fn(),
			warning: vi.fn(),
			log: vi.fn(),
			debug: vi.fn(),
		})),
	};
});

const mockModuleList = [
	{
		type: 'test-module',
		name: 'Test Module',
		description: 'Description',
		elements: [
			{
				type: CONFIG_MODULE_MODULE_TYPE,
				schemas: {
					moduleConfigSchema: TestConfigModuleSchema,
					moduleConfigEditFormSchema: TestConfigModuleEditFormSchema,
				},
			},
		],
		modules: [CONFIG_MODULE_NAME],
	},
];

vi.mock('./useModule', () => ({
	useModule: () => ({
		module: {
			value: mockModuleList.find((m) => m.type === 'test-module'),
		},
	}),
}));

describe('useConfigModuleEditForm', () => {
	beforeEach(() => {
		mockEdit.mockClear();
		mockSuccess.mockClear();
		mockError.mockClear();
	});

	it('initializes model with module config data', () => {
		const form = useConfigModuleEditForm<ITestConfigModuleEditForm>({ config: mockConfig });

		expect(form.model.type).toBe(mockConfig.type);
		expect(form.model.value).toBe(mockConfig.value);
	});

	it('sets formChanged to true if field is edited', async () => {
		const form = useConfigModuleEditForm<ITestConfigModuleEditForm>({ config: mockConfig });

		form.model.value = 'Updated';
		await nextTick();

		expect(form.formChanged.value).toBe(true);
	});

	it('throws validation error if form is invalid', async () => {
		const form = useConfigModuleEditForm<ITestConfigModuleEditForm>({ config: mockConfig });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(false),
		} as unknown as FormInstance;

		await expect(form.submit()).rejects.toThrow(ConfigValidationException);
	});

	it('goes on from the saved settings: the value before them is a change again', async () => {
		const form = useConfigModuleEditForm<ITestConfigModuleEditForm>({ config: { ...mockConfig } });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(true),
		} as unknown as FormInstance;

		mockEdit.mockResolvedValue({ ...mockConfig, value: 'Saved' });

		form.model.value = 'Updated';
		await form.submit();
		await nextTick();

		expect(form.model.value).toBe('Saved');
		expect(form.formChanged.value).toBe(false);

		form.model.value = mockConfig.value;
		await nextTick();

		expect(form.formChanged.value).toBe(true);
	});

	it('counts as saving from the press on, also while the fields validate, and no more when they are not valid', async () => {
		const form = useConfigModuleEditForm({ config: { ...mockConfig } });

		let finish: (valid: boolean) => void = () => {};

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve))),
		} as unknown as FormInstance;

		const submitted = form.submit();

		expect(form.formResult.value).toBe(FormResult.WORKING);

		finish(false);

		await expect(submitted).rejects.toThrow(ConfigValidationException);
		expect(form.formResult.value).toBe(FormResult.NONE);
	});

	it('submits and edits if module config', async () => {
		const config = { ...mockConfig, enabled: true };
		const form = useConfigModuleEditForm<ITestConfigModuleEditForm>({ config });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(true),
		} as unknown as FormInstance;

		mockEdit.mockResolvedValue(config);

		await form.submit();

		expect(mockEdit).toHaveBeenCalled();
		expect(mockSuccess).toHaveBeenCalled();
		expect(form.formResult.value).toBe(FormResult.OK);
	});

	it('sends a field that also changes by itself only when it was changed here', async () => {
		const form = useConfigModuleEditForm<ITestConfigModuleEditForm>({ config: { ...mockConfig }, sendOnlyChanged: ['value'] });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(true),
		} as unknown as FormInstance;

		// Changed elsewhere meanwhile, which is what the backend answers with
		mockEdit.mockResolvedValue({ ...mockConfig, value: 'Changed elsewhere' });

		form.model.enabled = false;
		await form.submit();

		expect(mockEdit).toHaveBeenLastCalledWith({ data: { type: 'test-module', enabled: false, value: undefined } });
		expect(form.model.value).toBe('Changed elsewhere');

		form.model.value = 'Updated';
		await form.submit();

		expect(mockEdit.mock.lastCall?.[0].data.value).toBe('Updated');
	});

	it('clears form result after timeout', async () => {
		vi.useFakeTimers();
		const form = useConfigModuleEditForm<ITestConfigModuleEditForm>({ config: mockConfig });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(true),
		} as unknown as FormInstance;

		mockEdit.mockResolvedValue(mockConfig);

		await form.submit();

		expect(form.formResult.value).toBe(FormResult.OK);

		vi.advanceTimersByTime(2000);

		expect(form.formResult.value).toBe(FormResult.NONE);

		vi.useRealTimers();
	});
});

