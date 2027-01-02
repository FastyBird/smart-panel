import { ref } from 'vue';

import { ElSwitch } from 'element-plus';
import { describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import { DisplaySchema } from '../store/displays.store.schemas';

import DisplayEditForm from './display-edit-form.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async () => ({
	...(await vi.importActual<Record<string, unknown>>('../../../common')),
	injectStoresManager: () => ({ getStore: () => ({ edit: vi.fn() }) }),
	useFlashMessage: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));

vi.mock('../composables/useDisplayHardware', () => ({
	useDisplayHardware: () => ({ snapshot: ref(null) }),
}));

vi.mock('../../dashboard/composables/composables', () => ({
	usePages: () => ({ pages: ref([]), fetchPages: vi.fn().mockResolvedValue(undefined) }),
}));

vi.mock('../../spaces/components/components', () => ({
	SpaceSelect: { name: 'SpaceSelect', template: '<div />' },
}));

vi.mock('../../spaces/composables', () => ({
	useSpaces: () => ({ fetchSpaces: vi.fn().mockResolvedValue(undefined), firstLoadFinished: ref(true) }),
}));

vi.mock('../../weather/composables/composables', () => ({
	useLocations: () => ({ locations: ref([]), fetchLocations: vi.fn().mockResolvedValue(undefined) }),
}));

describe('DisplayEditForm', () => {
	it('has a switch for doorbell rings that shows the stored value and changes the form', async () => {
		const wrapper = mount(DisplayEditForm, {
			props: {
				display: DisplaySchema.parse({
					id: '00000000-0000-4000-8000-00000000d001',
					macAddress: 'aa:bb:cc:dd:ee:ff',
					version: '1.0.0',
					createdAt: '2026-12-01T10:00:00Z',
				}),
			},
		});

		await flushPromises();

		const doorbell = wrapper.findAllComponents(ElSwitch).find((item) => item.props('name') === 'doorbellOverlay');

		expect(doorbell?.props('modelValue')).toBe(true);
		expect(wrapper.text()).toContain('displaysModule.fields.displays.doorbellOverlay.description');

		await doorbell?.find('input').setValue(false);

		expect(doorbell?.props('modelValue')).toBe(false);
		expect(wrapper.emitted('update:remote-form-changed')).toEqual([[true]]);

		wrapper.unmount();
	});
});
