import { nextTick, reactive } from 'vue';

import type { FormInstance } from 'element-plus';
import { v4 as uuid } from 'uuid';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DASHBOARD_MODULE_NAME, FormResult } from '../dashboard.constants';
import { DashboardValidationException } from '../dashboard.exceptions';
import type { IPageEditForm } from '../schemas/pages.types';
import { PageSchema } from '../store/pages.store.schemas';
import type { IPage } from '../store/pages.store.types';

import { usePageEditForm } from './usePageEditForm';

const mockPage: IPage = {
	id: uuid().toString(),
	type: 'test-type',
	title: 'Test Page',
	order: 99,
	showTopBar: true,
	draft: true,
} as IPage;

const mockEdit = vi.fn();
const mockSave = vi.fn();

const mockSuccess = vi.fn();
const mockError = vi.fn();
const mockInfo = vi.fn();

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string, params?: { page?: string }) => (params?.page !== undefined ? `${key} ${params.page}` : key),
	}),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		injectStoresManager: () => ({
			getStore: () => ({
				edit: mockEdit,
				save: mockSave,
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

const pageSchema = PageSchema;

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
				type: 'test-type',
				schemas: {
					pageSchema,
				},
			},
		],
		isCore: false,
		modules: [DASHBOARD_MODULE_NAME],
	},
];

vi.mock('./usePagesPlugins', () => ({
	usePagesPlugins: () => ({
		getByType: (type: string) => mockPluginList.find((p) => p.elements.find((el) => el.type === type)),
	}),
}));

describe('usePageEditForm', () => {
	beforeEach(() => {
		mockEdit.mockClear();
		mockSave.mockClear();
		mockSuccess.mockClear();
		mockError.mockClear();
	});

	it('initializes model with page data', () => {
		const form = usePageEditForm({ page: mockPage });

		expect(form.model.id).toBe(mockPage.id);
		expect(form.model.title).toBe(mockPage.title);
		expect(form.model.order).toBe(mockPage.order);
		expect(form.model.showTopBar).toBe(mockPage.showTopBar);
	});

	it('sets formChanged to true if title is edited', async () => {
		const form = usePageEditForm({ page: mockPage });

		form.model.title = 'Updated';
		await nextTick();

		expect(form.formChanged.value).toBe(true);
	});

	it('throws validation error if form is invalid', async () => {
		const form = usePageEditForm({ page: mockPage });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(false),
		} as unknown as FormInstance;

		await expect(form.submit()).rejects.toThrow(DashboardValidationException);
	});

	it('submits and saves if page is a draft', async () => {
		const form = usePageEditForm({ page: mockPage });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(true),
		} as unknown as FormInstance;

		await form.submit();

		expect(mockEdit).toHaveBeenCalledWith({
			id: mockPage.id,
			data: {
				id: mockPage.id,
				type: 'test-type',
				title: mockPage.title,
				order: mockPage.order,
				showTopBar: mockPage.showTopBar,
			},
		});
		expect(mockSave).toHaveBeenCalledWith({ id: mockPage.id });
		expect(mockSuccess).toHaveBeenCalled();
		expect(form.formResult.value).toBe(FormResult.OK);
	});

	it('submits and edits if page is not a draft', async () => {
		const page = { ...mockPage, draft: false };
		const form = usePageEditForm({ page });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(true),
		} as unknown as FormInstance;

		await form.submit();

		expect(mockEdit).toHaveBeenCalled();
		expect(mockSave).not.toHaveBeenCalled();
		expect(mockSuccess).toHaveBeenCalled();
		expect(form.formResult.value).toBe(FormResult.OK);
	});

	it('keeps a reorder made while the form is open when the order field is left as it was', async () => {
		const page = { ...mockPage, draft: false };
		const form = usePageEditForm({ page });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(true),
		} as unknown as FormInstance;

		form.model.title = 'Renamed';

		await form.submit();

		expect(mockEdit).toHaveBeenCalledWith({
			id: page.id,
			data: expect.objectContaining({ title: 'Renamed', order: undefined }),
		});
	});

	it('sends the order when it was changed in the form', async () => {
		const page = { ...mockPage, draft: false };
		const form = usePageEditForm({ page });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(true),
		} as unknown as FormInstance;

		form.model.order = 5;

		await form.submit();

		expect(mockEdit).toHaveBeenCalledWith({
			id: page.id,
			data: expect.objectContaining({ order: 5 }),
		});
	});

	it('keeps unsaved edits out of the store record', async () => {
		const displays = [uuid(), uuid()];
		const stored = reactive({ ...mockPage, draft: false, order: 3, displays: [...displays], grid: { rows: 2 } }) as unknown as IPage;
		const before = JSON.stringify(stored);

		const form = usePageEditForm<IPageEditForm & { grid: { rows: number } }>({ page: stored });

		form.model.title = 'Typed title';
		form.model.order = 42;
		form.model.showTopBar = false;
		form.model.displays!.pop();
		form.model.grid.rows = 8;

		await nextTick();

		expect(form.formChanged.value).toBe(true);
		expect(JSON.stringify(stored)).toBe(before);

		// Back to the opened values: nothing is left to save
		Object.assign(form.model, { title: stored.title, order: 3, showTopBar: true, displays: [...displays], grid: { rows: 2 } });

		await nextTick();

		expect(form.formChanged.value).toBe(false);
	});

	it('keeps edits made after a save out of the store record', async () => {
		const displays = [uuid(), uuid()];
		const stored = reactive({ ...mockPage, draft: false, displays: [...displays] }) as IPage;

		mockEdit.mockResolvedValueOnce(stored);

		const form = usePageEditForm({ page: { ...mockPage, draft: false } });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(true),
		} as unknown as FormInstance;

		await form.submit();

		expect(form.model.displays).toEqual(displays);

		form.model.displays!.pop();

		expect(stored.displays).toEqual(displays);
	});

	it('names the page by the submitted title in the success message', async () => {
		const form = usePageEditForm({ page: { ...mockPage, draft: false } });

		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(true),
		} as unknown as FormInstance;

		form.model.title = 'Renamed';

		await form.submit();

		expect(mockSuccess).toHaveBeenCalledWith('dashboardModule.messages.pages.edited Renamed');
	});
});
