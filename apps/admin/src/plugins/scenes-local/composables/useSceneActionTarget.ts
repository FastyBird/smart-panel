import { type ComputedRef, computed } from 'vue';

import type { IChannel, IChannelProperty, IDevice } from '../../../modules/devices';
import { useDisplayTargets } from '../../../modules/devices/composables/useDisplayTargets';
import { isManagedDisplay } from '../../../modules/devices/managed-display';
import { DevicesModuleChannelPropertyDataType } from '../../../openapi.constants';
import { useGroupSceneControls } from '../../devices-virtual/composables/useGroupSceneControls';
import type { ILocalSceneActionEditForm } from '../schemas/actions.types';

export const useSceneActionTarget = (
	model: Pick<ILocalSceneActionEditForm, 'deviceId' | 'propertyId' | 'value'>,
	devices: ComputedRef<IDevice[]>,
	channels: ComputedRef<IChannel[]>,
	properties: ComputedRef<IChannelProperty[]>
) => {
	const device = computed(() => devices.value.find((item) => item.id === model.deviceId));
	const groupControls = useGroupSceneControls(device, channels);
	const targets = useDisplayTargets();
	const selectedProperty = computed(() => {
		const property = properties.value.find((item) => item.id === model.propertyId);
		return property && targets.project(device.value, property, 'writable');
	});
	const unavailable = computed(() => isManagedDisplay(device.value) && !!model.propertyId && !selectedProperty.value);
	const isPropertyWritable = (property: IChannelProperty): boolean => groupControls.allowed(property);
	const isValueAllowed = (value: unknown): boolean => {
		const property = selectedProperty.value;
		if (unavailable.value) return false;
		if (!property) return true;
		if (isManagedDisplay(device.value) && property.dataType === DevicesModuleChannelPropertyDataType.enum)
			return typeof value === 'string' && property.format?.includes(value) === true;
		return groupControls.allowed(property, value);
	};
	return { groupControls, selectedProperty, unavailable, isPropertyWritable, isValueAllowed };
};
