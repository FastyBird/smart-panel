import { type Ref, nextTick } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, shallowMount } from '@vue/test-utils';

import { SpaceType } from '../../../modules/spaces/spaces.constants';
import type { ISpace } from '../../../modules/spaces/store';
import type { IRoleTarget, IRoleTargetsState, SpaceRoleDomain } from '../composables/useSpaceRoleTargets';

import type { ISpaceDomainCardProps } from './space-domain-card.types';
import SpaceDomainsSection from './space-domains-section.vue';

enableAutoUnmount(afterEach);

const mocks = vi.hoisted(() => ({
	states: {} as Record<SpaceRoleDomain, IRoleTargetsState>,
	load: vi.fn(),
	push: vi.fn(),
	fetchEndpoints: vi.fn(),
	fetchBindings: vi.fn(),
	fetchDevices: vi.fn(),
	devices: null as Ref<{ id: string; name: string; category: string }[]> | null,
	devicesLoaded: null as Ref<boolean> | null,
	endpoints: [] as object[],
	bindings: [] as object[],
	signal: null as Ref<number> | null,
}));

vi.mock('vue-i18n', async (importOriginal) => ({
	...(await importOriginal<typeof import('vue-i18n')>()),
	useI18n: () => ({
		t: (key: string, params?: { count?: number }) => {
			const text = key.replace(/^spacesHomeControlPlugin\.(configure\.)?/, '');

			return params?.count !== undefined ? `${text}:${params.count}` : text;
		},
	}),
}));

vi.mock('vue-router', async (importOriginal) => ({
	...(await importOriginal<typeof import('vue-router')>()),
	useRouter: () => ({ push: mocks.push }),
}));

vi.mock('../../../modules/spaces/composables', async () => {
	const { ref } = await import('vue');

	mocks.signal = ref(0);
	mocks.devices = ref([]);
	mocks.devicesLoaded = ref(true);

	return {
		useSpaceDevices: () => ({
			devices: mocks.devices,
			loading: ref(false),
			firstLoadFinished: mocks.devicesLoaded,
			fetchDevices: mocks.fetchDevices,
		}),
		useSpacesRefreshSignals: () => ({ lightingSignal: mocks.signal, climateSignal: ref(0), coversSignal: ref(0), sensorSignal: ref(0) }),
	};
});

vi.mock('../composables/useSpaceRoleTargets', () => ({
	useSpaceRoleTargets: () => ({ states: mocks.states, load: mocks.load }),
}));

vi.mock('../composables/useSpaceMedia', async () => {
	const { ref } = await import('vue');

	return {
		MediaActivityKey: { watch: 'watch', listen: 'listen', gaming: 'gaming', background: 'background' },
		MediaEndpointType: { display: 'display', audio_output: 'audio_output', source: 'source', remote_target: 'remote_target' },
		useSpaceMedia: () => ({
			endpoints: ref(mocks.endpoints),
			bindings: ref(mocks.bindings),
			fetchingEndpoints: ref(false),
			fetchingBindings: ref(false),
			endpointsError: ref(null),
			bindingsError: ref(null),
			fetchEndpoints: mocks.fetchEndpoints,
			fetchBindings: mocks.fetchBindings,
		}),
	};
});

const target = (deviceName: string, role: string | null): IRoleTarget => ({ deviceId: `id-${deviceName}`, deviceName, role });

const render = () =>
	shallowMount(SpaceDomainsSection, {
		props: { space: { id: '7a1bafdc-8c7d-4d5a-9e2a-4dfdc3c8253d', name: 'Office', type: SpaceType.ROOM } as ISpace },
	});

const card = (wrapper: ReturnType<typeof render>, domain: string): ISpaceDomainCardProps =>
	wrapper
		.findAllComponents({ name: 'SpaceDomainCard' })
		.map((found) => found.props() as ISpaceDomainCardProps)
		.find((props) => props.domain === domain)!;

const rows = (props: ISpaceDomainCardProps) => props.rows.map((row) => [row.label, row.devices]);

describe('SpaceDomainsSection', () => {
	beforeEach(() => {
		vi.clearAllMocks();

		for (const domain of ['lighting', 'climate', 'covers', 'sensor'] as const) {
			mocks.states[domain] = { targets: [], loading: false, failed: false };
		}

		mocks.devices!.value = [];
		mocks.devicesLoaded!.value = true;
		mocks.fetchDevices.mockResolvedValue(undefined);
		mocks.endpoints = [];
		mocks.bindings = [];
	});

	it('reads every domain, and one again when the server says it changed', async () => {
		render();

		expect(mocks.load.mock.calls.map(([domain]) => domain)).toEqual(['lighting', 'climate', 'covers', 'sensor']);
		expect(mocks.fetchBindings).toHaveBeenCalledTimes(1);

		mocks.signal!.value++;
		await nextTick();

		expect(mocks.load).toHaveBeenCalledTimes(5);
		expect(mocks.load).toHaveBeenLastCalledWith('lighting');
	});

	it('reads the domains again when a device joins or leaves the space, and when the devices first arrive', async () => {
		mocks.devicesLoaded!.value = false;

		render();

		expect(mocks.fetchDevices).toHaveBeenCalledTimes(1);

		mocks.devices!.value = [{ id: 'lamp', name: 'Lamp', category: 'lighting' }];
		mocks.devicesLoaded!.value = true;
		await nextTick();

		// One of them may have joined after the first read of the domains
		expect(mocks.load).toHaveBeenCalledTimes(8);

		mocks.devices!.value = [...mocks.devices!.value, { id: 'strip', name: 'Strip', category: 'lighting' }];
		await nextTick();

		expect(mocks.load).toHaveBeenCalledTimes(12);
		expect(mocks.fetchEndpoints).toHaveBeenCalledTimes(3);
	});

	it('offers another try when the devices could not be read', async () => {
		mocks.devicesLoaded!.value = false;
		mocks.fetchDevices.mockRejectedValueOnce(new Error('offline'));

		const wrapper = render();

		await flushPromises();

		expect(card(wrapper, 'cameras').failed).toBe(true);

		wrapper.findAllComponents({ name: 'SpaceDomainCard' })[4].vm.$emit('retry');
		await flushPromises();

		expect(mocks.fetchDevices).toHaveBeenCalledTimes(2);
		expect(card(wrapper, 'cameras').failed).toBe(false);
	});

	it('asks for roles while a device has none, and tells the page', () => {
		mocks.states.lighting.targets = [target('Ceiling', 'main'), target('Lamp', null), target('Strip', null)];

		const wrapper = render();
		const lights = card(wrapper, 'lights');

		expect(lights).toMatchObject({ summary: 'counts.lights:3 · counts.roles:1', status: { status: 'warn' }, note: 'withoutRole:2', noteWarn: true });
		expect(rows(lights)).toEqual([
			['lightingRoles.main', ['Ceiling']],
			['lightingRoles.ambient', []],
			['unassigned', ['Lamp', 'Strip']],
		]);
		expect(wrapper.emitted('needs-roles')?.at(-1)).toEqual([true]);
	});

	it('says a domain is on the display once a role shows it there', () => {
		mocks.states.lighting.targets = [target('Ceiling', 'main'), target('Sign', 'hidden')];
		mocks.states.covers.targets = [target('Shed', 'hidden')];
		// A sensor alone gives the display nothing to control
		mocks.states.climate.targets = [target('Thermometer', 'sensor')];

		const wrapper = render();

		expect(card(wrapper, 'lights')).toMatchObject({ summary: 'counts.lights:2 · counts.roles:1', status: { status: 'ok' } });
		expect(card(wrapper, 'covers')).toMatchObject({ summary: 'counts.covers:1 · counts.roles:0', status: { label: 'status.notOnDisplay' } });
		expect(card(wrapper, 'climate').status?.label).toBe('status.notOnDisplay');
		expect(wrapper.emitted('needs-roles')?.at(-1)).toEqual([false]);
	});

	it('counts a climate device once, and misses no heating or cooling beside one that does both', () => {
		mocks.states.climate.targets = [target('Air conditioner', 'auto'), target('Air conditioner', 'sensor')];

		const climate = card(render(), 'climate');

		expect(climate.summary).toBe('counts.climate:1 · counts.roles:2');
		expect(rows(climate)).toEqual([
			['climateRoles.auto', ['Air conditioner']],
			['climateRoles.sensor', ['Air conditioner']],
		]);
	});

	it('has nothing to assign for a domain without devices', () => {
		expect(card(render(), 'covers')).toMatchObject({ rows: [], status: undefined, summary: undefined, emptyText: 'empty.covers' });
	});

	it('puts media on the display with the first activity', () => {
		mocks.endpoints = [
			{ endpointId: 'a', deviceId: 'tv', type: 'display', name: 'Television' },
			{ endpointId: 'b', deviceId: 'tv', type: 'audio_output', name: 'Television' },
		];

		expect(card(render(), 'media')).toMatchObject({ summary: 'counts.media:1 · counts.activities:0', status: { label: 'status.notOnDisplay' } });

		mocks.bindings = [{ id: 'binding', activityKey: 'watch' }];

		expect(card(render(), 'media').status?.label).toBe('status.onDisplay');
	});

	it('leads from a card to where its domain is set', async () => {
		const wrapper = render();
		const cards = wrapper.findAllComponents({ name: 'SpaceDomainCard' });

		cards[2].vm.$emit('action');
		await nextTick();

		expect(wrapper.findComponent({ name: 'SpaceCoversRolesDialog' }).props('visible')).toBe(true);

		cards[4].vm.$emit('action');

		expect(mocks.push).toHaveBeenCalledTimes(1);

		wrapper.findComponent({ name: 'SpaceMediaActivitiesSection' }).vm.$emit('edit', 'listen');
		await flushPromises();

		expect(wrapper.findComponent({ name: 'SpaceMediaActivitiesDialog' }).props()).toMatchObject({ visible: true, activity: 'listen' });
	});
});
