import { computed, defineComponent, onScopeDispose, reactive, shallowReactive, watch } from 'vue';

import { createSharedComposable } from '@vueuse/core';

import { DevicesModuleChannelPropertyDataType } from '../../../openapi.constants';
import { useDisplayHardware } from '../../displays/composables/useDisplayHardware';
import { type Hardware, type HardwareFunction, modeFor, writable } from '../../displays/display-hardware';
import { isManagedDisplay } from '../managed-display';
import type { IChannelProperty } from '../store/channels.properties.store.types';
import type { IDevice } from '../store/devices.store.types';

export type DisplayTargetAccess = 'readable' | 'writable' | 'event';

const eligible = (hardware: Hardware, item: HardwareFunction, access: DisplayTargetAccess): boolean => {
	if (!['screen', 'speaker', 'indicator', 'illuminance', 'proximity', 'battery', 'button'].includes(item.channel)) return false;
	const mode = modeFor(item);
	if (!mode || !item.property_id || !item.channel_id) return false;

	switch (access) {
		case 'event':
			return mode === 'ev' && item.channel === 'button' && item.property === 'event' && item.event === 'supported';
		case 'readable':
			return (mode === 'ro' || mode === 'rw') && item.read === 'supported';
		case 'writable':
			return writable(hardware, item);
	}
};

// The source is shared by rows of a multi-write card. Keep catalogue permissions and formats intact
// for saved references, even when the current session no longer has a grant.
export const useDisplayTargets = createSharedComposable(() => {
	const subscribers = reactive(new Map<string, Set<symbol>>());
	const snapshots = shallowReactive(new Map<string, Hardware>());

	const functions = (device: IDevice | undefined, access: DisplayTargetAccess) => {
		const hardware = device?.identifier && snapshots.get(device.identifier);
		if (!device?.enabled || device.hidden || !device.status.online || !hardware || hardware.device_id !== device.id || hardware.state !== 'connected')
			return [];
		return hardware.functions.filter((item) => eligible(hardware, item, access));
	};

	const project = (device: IDevice | undefined, property: IChannelProperty, access: DisplayTargetAccess): IChannelProperty | undefined => {
		if (!isManagedDisplay(device) && !isManagedDisplay(property)) return property;
		const item = functions(device, access).find(
			(candidate) => candidate.channel_id === property.channel && candidate.property_id === property.id && candidate.property === property.category
		);
		if (!item) return undefined;
		const format = property.dataType === DevicesModuleChannelPropertyDataType.enum ? item.choices : property.format;
		if (property.dataType === DevicesModuleChannelPropertyDataType.enum && !format?.length) return undefined;
		return { ...property, permissions: [...item.permissions], format };
	};

	return { subscribers, snapshots, functions, project };
});

// Keyed by registration. Only the first live picker for that registration polls, even when the
// same display is targeted many times. Losing the last subscriber discards the snapshot.
export const DisplayPickerSource = defineComponent({
	name: 'DisplayPickerSource',
	props: { registration: { type: String, required: true } },
	setup({ registration }) {
		const { subscribers, snapshots } = useDisplayTargets();
		const key = Symbol();
		if (!subscribers.has(registration)) subscribers.set(registration, new Set());
		const group = subscribers.get(registration)!;
		group.add(key);
		const active = computed(() => group.values().next().value === key);
		const { snapshot } = useDisplayHardware(
			() => registration,
			() => active.value
		);
		watch(
			snapshot,
			(hardware) => {
				if (!active.value) return;
				if (hardware) snapshots.set(registration, hardware);
				else snapshots.delete(registration);
			},
			{ immediate: true, flush: 'sync' }
		);
		onScopeDispose(() => {
			if (active.value) snapshots.delete(registration);
			group.delete(key);
			if (!group.size) subscribers.delete(registration);
		});
		return () => null;
	},
});
