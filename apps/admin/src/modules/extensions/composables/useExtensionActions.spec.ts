import { reactive } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestTimeoutError } from '../../../common';
import { EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS } from '../extensions.constants';
import { ExtensionsApiException } from '../extensions.exceptions';

import { useExtensionActions } from './useExtensionActions';

const mockExtensionsStore = reactive({
	update: vi.fn(),
	get: vi.fn().mockResolvedValue(undefined),
	data: {} as Record<string, { enabled: boolean } | undefined>,
	semaphore: { updating: [] as string[] },
	applyEnabled: (payload: { type: string; enabled: boolean }): void => {
		const entry = mockExtensionsStore.data[payload.type];

		if (entry) {
			entry.enabled = payload.enabled;
		}
	},
	findByType: (type: string): { enabled: boolean } | null => mockExtensionsStore.data[type] ?? null,
});

const mockServicesStore = {
	fetch: vi.fn().mockResolvedValue(undefined),
	findAll: vi.fn().mockReturnValue([]),
};

const mockFlashMessage = {
	success: vi.fn(),
	error: vi.fn(),
	info: vi.fn(),
	warning: vi.fn(),
};

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: vi.fn(() => ({
		t: (key: string) => key,
	})),
}));

vi.mock('../store/keys', () => ({
	extensionsStoreKey: 'extensions',
	servicesStoreKey: 'services',
}));

vi.mock('../../../common', async () => ({
	...(await vi.importActual('../../../common')),
	injectStoresManager: vi.fn(() => ({
		getStore: vi.fn((key: string) => {
			if (key === 'services') {
				return mockServicesStore;
			}

			return mockExtensionsStore;
		}),
	})),
	useFlashMessage: vi.fn(() => mockFlashMessage),
}));

describe('useExtensionActions', () => {
	beforeEach(() => {
		vi.clearAllMocks();

		mockExtensionsStore.data = {};
	});

	describe('toggleEnabled', () => {
		it('should enable extension successfully', async () => {
			mockExtensionsStore.update.mockResolvedValue({ type: 'test-module', enabled: true });

			const { toggleEnabled } = useExtensionActions();

			const result = await toggleEnabled('test-module', true);

			expect(result).toBe(true);
			expect(mockExtensionsStore.update).toHaveBeenCalledWith({
				type: 'test-module',
				data: { enabled: true },
			});
			expect(mockFlashMessage.success).toHaveBeenCalledWith('extensionsModule.messages.extensionEnabled');
		});

		it('does not check the services of an extension that another client disabled again meanwhile', async () => {
			vi.useFakeTimers();

			try {
				mockExtensionsStore.update.mockResolvedValue({ type: 'test-module', enabled: false });

				const { toggleEnabled } = useExtensionActions();

				expect(await toggleEnabled('test-module', true)).toBe(true);

				await vi.advanceTimersByTimeAsync(1_500);

				expect(mockServicesStore.fetch).not.toHaveBeenCalled();
			} finally {
				vi.useRealTimers();
			}
		});

		it('should disable extension successfully', async () => {
			mockExtensionsStore.update.mockResolvedValue({ type: 'test-module', enabled: false });

			const { toggleEnabled } = useExtensionActions();

			const result = await toggleEnabled('test-module', false);

			expect(result).toBe(true);
			expect(mockExtensionsStore.update).toHaveBeenCalledWith({
				type: 'test-module',
				data: { enabled: false },
			});
			expect(mockFlashMessage.success).toHaveBeenCalledWith('extensionsModule.messages.extensionDisabled');
		});

		it('should show error message on API error with code 400', async () => {
			mockExtensionsStore.update.mockRejectedValue(new ExtensionsApiException('Not configurable', 400));

			const { toggleEnabled } = useExtensionActions();

			const result = await toggleEnabled('test-module', true);

			expect(result).toBe(false);
			expect(mockFlashMessage.error).toHaveBeenCalledWith('extensionsModule.messages.notConfigurableError');
		});

		it('should show generic error message on other API errors', async () => {
			mockExtensionsStore.update.mockRejectedValue(new ExtensionsApiException('Server error', 500));

			const { toggleEnabled } = useExtensionActions();

			const result = await toggleEnabled('test-module', true);

			expect(result).toBe(false);
			expect(mockFlashMessage.error).toHaveBeenCalledWith('extensionsModule.messages.updateError');
		});

		it('should show generic error message on unknown errors', async () => {
			mockExtensionsStore.update.mockRejectedValue(new Error('Unknown error'));

			const { toggleEnabled } = useExtensionActions();

			const result = await toggleEnabled('test-module', true);

			expect(result).toBe(false);
			expect(mockFlashMessage.error).toHaveBeenCalledWith('extensionsModule.messages.updateError');
		});

		it('shows the translated timeout message when enabling a plugin times out', async () => {
			mockExtensionsStore.update.mockRejectedValue(new ApiRequestTimeoutError(30_000));
			mockExtensionsStore.get.mockImplementation(async ({ type }: { type: string }) => {
				mockExtensionsStore.data[type] = { enabled: true };
			});

			const { toggleEnabled } = useExtensionActions();

			const result = await toggleEnabled('test-module', true);

			expect(result).toBe(false);
			expect(mockFlashMessage.error).toHaveBeenCalledTimes(1);
			expect(mockFlashMessage.error).toHaveBeenCalledWith('application.messages.requestTimedOut');
		});

		describe('after a timeout', () => {
			beforeEach(() => {
				vi.useFakeTimers();
			});

			afterEach(() => {
				vi.useRealTimers();
			});

			it('after a timeout reads the extension once and returns without waiting for a delay', async () => {
				mockExtensionsStore.update.mockRejectedValue(new ApiRequestTimeoutError(30_000));
				mockExtensionsStore.data['test-module'] = { enabled: false };

				const { toggleEnabled } = useExtensionActions();

				expect(await toggleEnabled('test-module', true)).toBe(false);
				expect(mockExtensionsStore.get).toHaveBeenCalledTimes(1);
				expect(mockExtensionsStore.get).toHaveBeenCalledWith({ type: 'test-module' });
				expect(mockFlashMessage.error).toHaveBeenCalledWith('application.messages.requestTimedOut');
			});

			it('after a timeout a later event shows the change in the store without another read', async () => {
				mockExtensionsStore.update.mockRejectedValue(new ApiRequestTimeoutError(30_000));
				mockExtensionsStore.data['test-module'] = { enabled: false };

				const { toggleEnabled } = useExtensionActions();

				expect(await toggleEnabled('test-module', true)).toBe(false);

				mockExtensionsStore.applyEnabled({ type: 'test-module', enabled: true });

				expect(mockExtensionsStore.findByType('test-module')?.enabled).toBe(true);
				expect(mockExtensionsStore.get).toHaveBeenCalledTimes(1);
			});

			it('survives failing re-reads', async () => {
				mockExtensionsStore.update.mockRejectedValue(new ApiRequestTimeoutError(30_000));
				mockExtensionsStore.get.mockRejectedValue(new Error('still down'));

				const { toggleEnabled } = useExtensionActions();

				const toggling = toggleEnabled('test-module', true);

				expect(await toggling).toBe(false);

				await vi.advanceTimersByTimeAsync(EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS);
			});
		});

		it('keeps the generic update error for other failures', async () => {
			mockExtensionsStore.update.mockRejectedValue(new Error('Plain failure'));

			const { toggleEnabled } = useExtensionActions();

			const result = await toggleEnabled('test-module', true);

			expect(result).toBe(false);
			expect(mockFlashMessage.error).toHaveBeenCalledWith('extensionsModule.messages.updateError');
			expect(mockFlashMessage.error).not.toHaveBeenCalledWith('application.messages.requestTimedOut');
			expect(mockExtensionsStore.get).not.toHaveBeenCalled();
		});
	});
});
