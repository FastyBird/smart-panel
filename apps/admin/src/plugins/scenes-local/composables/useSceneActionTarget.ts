import { type ComputedRef, computed } from 'vue';

import type { IChannel, IChannelProperty, IDevice } from '../../../modules/devices';
import { useDisplayTargets } from '../../../modules/devices/composables/useDisplayTargets';
import { displayPermission } from '../../../modules/devices/devices.mapping';
import { isManagedDisplay } from '../../../modules/devices/managed-display';
import { DevicesModuleChannelPropertyDataType } from '../../../openapi.constants';
import { useGroupSceneControls } from '../../devices-virtual/composables/useGroupSceneControls';
import type { ILocalSceneActionEditForm } from '../schemas/actions.types';

type SceneTarget = Pick<ILocalSceneActionEditForm, 'deviceId' | 'channelId' | 'propertyId' | 'value' | 'enabled'>;

const displayValueAllowed = (property: IChannelProperty, value: unknown): boolean => {
	if (property.dataType === DevicesModuleChannelPropertyDataType.enum) return typeof value === 'string' && property.format?.includes(value) === true;
	if (property.dataType === DevicesModuleChannelPropertyDataType.bool) return typeof value === 'boolean';

	// The remaining writable display controls are integer levels (volume and brightness).
	const [min, max] = property.format ?? [];
	return typeof value === 'number' && Number.isInteger(value) && typeof min === 'number' && typeof max === 'number' && value >= min && value <= max;
};

export const useSceneActionTarget = (
	model: SceneTarget,
	devices: ComputedRef<IDevice[]>,
	channels: ComputedRef<IChannel[]>,
	properties: ComputedRef<IChannelProperty[]>
) => {
	const device = computed(() => devices.value.find((item) => item.id === model.deviceId));
	const groupControls = useGroupSceneControls(device, channels);
	const targets = useDisplayTargets();
	const catalogueProperty = computed(() => properties.value.find((item) => item.id === model.propertyId && item.channel === model.channelId));
	const selectedProperty = computed(() => {
		const property = catalogueProperty.value;
		return property && targets.project(device.value, property, 'writable');
	});
	const unavailable = computed(() => isManagedDisplay(device.value) && !!model.propertyId && !selectedProperty.value);
	const isPropertyWritable = (property: IChannelProperty): boolean => groupControls.allowed(property);
	const isValueAllowed = (value: unknown): boolean => {
		const property = selectedProperty.value;
		if (!device.value || device.value.hidden || !property) return false;
		if (isManagedDisplay(device.value)) return displayValueAllowed(property, value);
		return groupControls.allowed(property, value);
	};

	// Retaining an existing write is an edit-only exception. Never offer it in the picker or use it to enable an action.
	const canKeepSavedTarget = (saved: SceneTarget): boolean => {
		const disabling = saved.enabled && !model.enabled && isManagedDisplay(device.value);
		if (
			(!unavailable.value && !disabling) ||
			model.deviceId !== saved.deviceId ||
			model.channelId !== saved.channelId ||
			model.propertyId !== saved.propertyId ||
			model.value !== saved.value ||
			(model.enabled && !saved.enabled)
		)
			return false;

		const display = device.value;
		if (!display?.enabled || display.hidden || !display.identifier) return false;
		const hardware = targets.snapshots.get(display.identifier);
		if (hardware && (hardware.device_id !== display.id || hardware.state === 'revoked' || hardware.state === 'legacy')) return false;

		const channel = channels.value.find((item) => item.id === model.channelId && item.device === display.id);
		const property = catalogueProperty.value;
		if (!channel || !property || !['screen', 'speaker', 'indicator'].includes(channel.category)) return false;
		const mode = displayPermission(channel.category, property.category, property.permissions);
		return (mode === 'wo' || mode === 'rw') && displayValueAllowed(property, model.value);
	};
	return { groupControls, selectedProperty, unavailable, isPropertyWritable, isValueAllowed, canKeepSavedTarget };
};
