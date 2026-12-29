import { ElSelect } from 'element-plus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, shallowMount } from '@vue/test-utils';

import { SpaceType } from '../../../modules/spaces/spaces.constants';
import type { ISpace } from '../../../modules/spaces/store';

import SpaceParentZoneSection from './space-parent-zone-section.vue';

const ROOM = '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d';
const GROUND = '1b2c3d4e-8c7d-4d5a-9e2a-4dfdc3c8253d';
const ATTIC = '2b2c3d4e-8c7d-4d5a-9e2a-4dfdc3c8253d';

const mocks = vi.hoisted(() => ({
	editSpace: vi.fn(),
	flashSuccess: vi.fn(),
	flashError: vi.fn(),
}));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', () => ({
	useFlashMessage: () => ({ success: mocks.flashSuccess, error: mocks.flashError }),
}));

vi.mock('../../../modules/spaces/composables', async () => {
	const { ref } = await import('vue');

	return {
		useSpace: () => ({ editSpace: mocks.editSpace }),
		useSpaces: () => ({
			floorZoneSpaces: ref([
				{ id: '1b2c3d4e-8c7d-4d5a-9e2a-4dfdc3c8253d', name: 'Ground floor', icon: null },
				{ id: '2b2c3d4e-8c7d-4d5a-9e2a-4dfdc3c8253d', name: 'Attic', icon: null },
			]),
		}),
	};
});

const render = (parentId: string | null = GROUND) =>
	shallowMount(SpaceParentZoneSection, {
		props: { space: { id: ROOM, name: 'Living room', type: SpaceType.ROOM, parentId } as ISpace },
	});

const select = (wrapper: ReturnType<typeof render>) => wrapper.findComponent(ElSelect);

describe('SpaceParentZoneSection', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.editSpace.mockResolvedValue(undefined);
	});

	it('shows the zone of the room, and none without one or with one that is gone', () => {
		expect(select(render()).props('modelValue')).toBe(GROUND);
		expect(select(render(null)).props('modelValue')).toBe('');
		expect(select(render('3b2c3d4e-8c7d-4d5a-9e2a-4dfdc3c8253d')).props('modelValue')).toBe('');
	});

	it('saves the chosen zone at once', async () => {
		const wrapper = render();

		select(wrapper).vm.$emit('change', ATTIC);
		await wrapper.vm.$nextTick();

		expect(mocks.editSpace).toHaveBeenCalledWith({ name: 'Living room', parentId: ATTIC });
		expect(select(wrapper).props()).toMatchObject({ modelValue: ATTIC, disabled: true });

		await flushPromises();

		expect(mocks.flashSuccess).toHaveBeenCalledTimes(1);
	});

	it('takes the room out of its zone when cleared', async () => {
		select(render()).vm.$emit('change', undefined);
		await flushPromises();

		expect(mocks.editSpace).toHaveBeenCalledWith({ name: 'Living room', parentId: null });
	});

	it('goes back to the saved zone when the save is refused', async () => {
		mocks.editSpace.mockRejectedValue(new Error('refused'));

		const wrapper = render();

		select(wrapper).vm.$emit('change', ATTIC);
		await flushPromises();

		expect(mocks.flashError).toHaveBeenCalledTimes(1);
		expect(select(wrapper).props()).toMatchObject({ modelValue: GROUND, disabled: false });
	});
});
