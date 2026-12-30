import { ref } from 'vue';

import { ElSelect, ElSlider, ElSwitch } from 'element-plus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import { DisplaySchema } from '../store/displays.store.schemas';
import type { IDisplay } from '../store/displays.store.types';

import DisplayOverview from './display-overview.vue';

const save = vi.fn();

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key, locale: ref('en-US') }),
}));

vi.mock('../../../common', () => ({
	KvGrid: { name: 'KvGrid', props: ['items'], template: '<div />' },
}));

vi.mock('./display-hardware.vue', () => ({ default: { template: '<div />' } }));
vi.mock('../composables/useDisplayHardware', () => ({
	useDisplayHardware: () => ({ snapshot: ref({ state: 'legacy', functions: [] }), refresh: vi.fn() }),
}));

vi.mock('../composables/composables', () => ({
	useDisplayLiveSettings: (display: () => IDisplay) => ({
		settings: {
			get value() {
				return display();
			},
			__v_isRef: true,
		},
		save,
		pending: ref([]),
		failed: ref([]),
	}),
}));

const mountOverview = (overrides: Record<string, unknown> = {}, props: { disabled?: boolean } = {}) =>
	mount(DisplayOverview, {
		props: {
			display: DisplaySchema.parse({
				id: '00000000-0000-4000-8000-00000000d001',
				macAddress: 'aa:bb:cc:dd:ee:ff',
				version: '1.0.0',
				online: true,
				createdAt: '2026-12-01T10:00:00Z',
				...overrides,
			}),
			...props,
		},
	});

const setting = (wrapper: ReturnType<typeof mountOverview>, key: string) => wrapper.get(`[data-test-id="display-setting-${key}"]`);

describe('DisplayOverview', () => {
	beforeEach(() => save.mockReset().mockResolvedValue(undefined));

	it('shows the stored settings and saves a switch and the lock delay as they change', async () => {
		const wrapper = mountOverview({ doorbellOverlay: false });
		const doorbell = setting(wrapper, 'doorbellOverlay').getComponent(ElSwitch);

		expect(doorbell.props('modelValue')).toBe(false);

		doorbell.vm.$emit('change', true);
		wrapper.getComponent(ElSelect).vm.$emit('change', 120);

		expect(save.mock.calls).toEqual([[{ doorbellOverlay: true }], [{ screenLockDuration: 120 }]]);
	});

	it('follows the handle while it moves and saves the level once, when it is let go', async () => {
		const wrapper = mountOverview({ brightness: 50 });
		const brightness = setting(wrapper, 'brightness');
		const slider = brightness.getComponent(ElSlider);

		slider.vm.$emit('update:modelValue', 60);
		slider.vm.$emit('update:modelValue', 70);
		await wrapper.vm.$nextTick();

		expect(brightness.text()).toContain('70 %');
		expect(save).not.toHaveBeenCalled();

		slider.vm.$emit('change', 70);

		expect(save.mock.calls).toEqual([[{ brightness: 70 }]]);
	});

	it('lists only the peripherals the display has', () => {
		expect(mountOverview().find('[data-test-id="display-overview-peripherals"]').exists()).toBe(false);

		const wrapper = mountOverview({ audioOutputSupported: true, speaker: false });

		expect(setting(wrapper, 'speakerVolume').getComponent(ElSlider).props('disabled')).toBe(true);
		expect(wrapper.find('[data-test-id="display-setting-microphone"]').exists()).toBe(false);
	});

	it('is locked while the edit form is open', () => {
		const wrapper = mountOverview({}, { disabled: true });

		expect(wrapper.findAllComponents(ElSwitch).every((item) => item.props('disabled'))).toBe(true);
		expect(wrapper.getComponent(ElSlider).props('disabled')).toBe(true);
		expect(wrapper.getComponent(ElSelect).props('disabled')).toBe(true);
	});
});
