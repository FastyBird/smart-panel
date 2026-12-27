import { createPinia, setActivePinia } from 'pinia';

import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

import { injectStoresManager } from '../../../common';
import { DevicesModuleChannelCategory } from '../../../openapi.constants';

import { useChannelIcon } from './useChannelIcon';

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		injectStoresManager: vi.fn(),
	};
});

describe('useChannelIcon', () => {
	const channelId = 'channel-1';

	let findById: Mock;
	let mockStore: {
		$id: string;
		findById: Mock;
	};

	beforeEach(() => {
		setActivePinia(createPinia());

		findById = vi.fn();

		mockStore = {
			$id: 'channels',
			findById,
		};

		(injectStoresManager as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
			getStore: () => mockStore,
		});
	});

	it('returns default icon if no category is found', () => {
		findById.mockReturnValue({ id: channelId });

		const { icon } = useChannelIcon({ id: channelId });

		expect(icon.value).toBe('mdi:chip');
	});

	it('returns default icon if channel is null', () => {
		findById.mockReturnValue(null);

		const { icon } = useChannelIcon({ id: channelId });

		expect(icon.value).toBe('mdi:chip');
	});

	it('returns default icon for unknown category', () => {
		findById.mockReturnValue({ id: channelId, category: 'unknown' });

		const { icon } = useChannelIcon({ id: channelId });

		expect(icon.value).toBe('mdi:chip');
	});

	it('returns gesture-tap-button icon for button', () => {
		findById.mockReturnValue({ id: channelId, category: DevicesModuleChannelCategory.button });

		const { icon } = useChannelIcon({ id: channelId });

		expect(icon.value).toBe('mdi:gesture-tap-button');
	});

	it('returns toggle-switch icon for binary_input', () => {
		findById.mockReturnValue({ id: channelId, category: DevicesModuleChannelCategory.binary_input });

		const { icon } = useChannelIcon({ id: channelId });

		expect(icon.value).toBe('mdi:toggle-switch-outline');
	});

	it('returns tune-vertical icon for analog_input', () => {
		findById.mockReturnValue({ id: channelId, category: DevicesModuleChannelCategory.analog_input });

		const { icon } = useChannelIcon({ id: channelId });

		expect(icon.value).toBe('mdi:tune-vertical');
	});
});
