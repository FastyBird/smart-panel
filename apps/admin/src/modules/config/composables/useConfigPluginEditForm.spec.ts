import { nextTick } from 'vue';

import type { FormInstance } from 'element-plus';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { CONFIG_MODULE_NAME, FormResult } from '../config.constants';
import { ConfigValidationException } from '../config.exceptions';
import { ConfigPluginEditFormSchema } from '../schemas/plugins.schemas';
import { ConfigPluginSchema } from '../store/config-plugins.store.schemas';

import { useConfigPluginEditForm } from './useConfigPluginEditForm';

const TestConfigPluginSchema = ConfigPluginSchema.extend({
	value: z.string(),
	// A redacted secret: never in a response, which is what the reconciliation below is about.
	apiKey: z.string().nullable().optional(),
	apiKeyConfigured: z.boolean().optional(),
});

type ITestConfigPluginSchema = z.infer<typeof TestConfigPluginSchema>;

const TestConfigPluginEditFormSchema = ConfigPluginEditFormSchema.extend({
	value: z.string(),
	apiKey: z.string().nullable().optional(),
	apiKeyConfigured: z.boolean().optional(),
});

type ITestConfigPluginEditForm = z.infer<typeof TestConfigPluginEditFormSchema>;

const mockConfig: ITestConfigPluginSchema = {
	type: 'test-plugin',
	value: 'test-value',
} as ITestConfigPluginSchema;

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

const mockPluginList = [
	{
		type: 'test-plugin',
		source: 'source',
		name: 'Test Plugin',
		description: 'Description',
		links: {
			documentation: '',
			devDocumentation: '',
			bugsTracking: '',
		},
		elements: [
			{
				type: 'test-plugin',
				schemas: {
					pluginConfigSchema: TestConfigPluginSchema,
					pluginConfigEditFormSchema: TestConfigPluginEditFormSchema,
				},
			},
		],
		isCore: false,
		modules: [CONFIG_MODULE_NAME],
	},
];

vi.mock('./usePlugins', () => ({
	usePlugins: () => ({
		getByName: (name: string) => mockPluginList.find((p) => p.type === name),
	}),
}));

describe('useConfigPluginEditForm', () => {
	const validatedForm = (): FormInstance =>
		({
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(true),
		}) as unknown as FormInstance;

	beforeEach(() => {
		mockEdit.mockClear();
		mockEdit.mockResolvedValue({ type: 'test-plugin', value: 'test-value' });
		mockSuccess.mockClear();
		mockError.mockClear();
	});

	it('initializes model with plugin config data', () => {
		const form = useConfigPluginEditForm<ITestConfigPluginEditForm>({ config: mockConfig });

		expect(form.model.type).toBe(mockConfig.type);
		expect(form.model.value).toBe(mockConfig.value);
	});

	it('sets formChanged to true if field is edited', async () => {
		const form = useConfigPluginEditForm<ITestConfigPluginEditForm>({ config: mockConfig });

		form.model.value = 'Updated';
		await nextTick();

		expect(form.formChanged.value).toBe(true);
	});

	it('throws validation error if form is invalid', async () => {
		const form = useConfigPluginEditForm<ITestConfigPluginEditForm>({ config: mockConfig });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(false),
		} as unknown as FormInstance;

		await expect(form.submit()).rejects.toThrow(ConfigValidationException);
	});

	it('counts as saving from the press on, also while the fields validate, and no more when they are not valid', async () => {
		const form = useConfigPluginEditForm({ config: { ...mockConfig } });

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

	it('submits and edits if plugin config', async () => {
		const config = { ...mockConfig, draft: false };
		const form = useConfigPluginEditForm<ITestConfigPluginEditForm>({ config });

		form.formEl.value = validatedForm();

		await form.submit();

		expect(mockEdit).toHaveBeenCalled();
		expect(mockSuccess).toHaveBeenCalled();
		expect(form.formResult.value).toBe(FormResult.OK);
	});

	it('leaves the stored answer alone when a nested value is edited after a save', async () => {
		const form = useConfigPluginEditForm<ITestConfigPluginEditForm>({ config: { ...mockConfig } });
		const saved = { type: 'test-plugin', value: 'test-value', mqtt: { host: 'saved' } };

		form.formEl.value = validatedForm();
		mockEdit.mockResolvedValueOnce(saved);

		await form.submit();

		(form.model as unknown as typeof saved).mqtt.host = 'edited';

		expect(saved.mqtt.host).toBe('saved');
	});

	it('keeps a second save running when the timer of the first one would have ended it', async () => {
		vi.useFakeTimers();

		try {
			const form = useConfigPluginEditForm<ITestConfigPluginEditForm>({ config: { ...mockConfig } });

			form.formEl.value = validatedForm();

			await form.submit();

			mockEdit.mockReturnValueOnce(new Promise(() => {}));

			void form.submit();
			await vi.advanceTimersByTimeAsync(2000);

			expect(mockEdit).toHaveBeenCalledTimes(2);
			expect(form.formResult.value).toBe(FormResult.WORKING);
		} finally {
			vi.useRealTimers();
		}
	});

	// The model is the object that was submitted, not what the backend answered with, and a
	// redacted secret is never in an answer. Reconciling the two is what keeps the form honest
	// about a credential once it has been saved.
	describe('after a save', () => {
		it('drops a stored secret and takes the configured flag from the response', async () => {
			const config = { ...mockConfig, apiKeyConfigured: false } as ITestConfigPluginSchema;
			const form = useConfigPluginEditForm<ITestConfigPluginEditForm>({ config });

			form.formEl.value = validatedForm();
			form.model.apiKey = 'sk-typed-by-the-operator';

			mockEdit.mockResolvedValueOnce({ type: 'test-plugin', value: 'test-value', apiKeyConfigured: true });

			await form.submit();

			// Left in place it would be sent again on the next save, and the field would still
			// offer no way to remove the key it had just stored.
			expect(form.model.apiKey).toBeUndefined();
			expect(form.model.apiKeyConfigured).toBe(true);
		});

		it('clears a staged removal the backend has already carried out', async () => {
			const config = { ...mockConfig, apiKeyConfigured: true } as ITestConfigPluginSchema;
			const form = useConfigPluginEditForm<ITestConfigPluginEditForm>({ config });

			form.formEl.value = validatedForm();
			// What the remove control stages: null is the one value that asks for a removal.
			form.model.apiKey = null;

			mockEdit.mockResolvedValueOnce({ type: 'test-plugin', value: 'test-value', apiKeyConfigured: false });

			await form.submit();
			await nextTick();

			expect(form.model.apiKey).toBeUndefined();
			expect(form.model.apiKeyConfigured).toBe(false);
			expect(form.formChanged.value).toBe(false);
		});

		it('leaves an ordinary field holding what the backend confirmed', async () => {
			const config = { ...mockConfig } as ITestConfigPluginSchema;
			const form = useConfigPluginEditForm<ITestConfigPluginEditForm>({ config });

			form.formEl.value = validatedForm();
			form.model.value = 'Updated';

			mockEdit.mockResolvedValueOnce({ type: 'test-plugin', value: 'Updated' });

			await form.submit();

			expect(form.model.value).toBe('Updated');
		});
	});
});
