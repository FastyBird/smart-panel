import type { SchemaDevicesDisplayPluginDataFunction, SchemaDevicesDisplayPluginDataHardware } from '../../openapi';
import { displayPermission } from '../devices/devices.mapping';
import { isManagedDisplay } from '../devices/managed-display';
import type { IDevice } from '../devices/store/devices.store.types';

import { RouteNames } from './displays.constants';
import type { IDisplay } from './store/displays.store.types';

export const displayRegistrationRoute = (device: IDevice) =>
	isManagedDisplay(device) && device.identifier ? { name: RouteNames.DISPLAY, params: { id: device.identifier } } : null;

export type Hardware = SchemaDevicesDisplayPluginDataHardware;
export type HardwareFunction = SchemaDevicesDisplayPluginDataFunction;

export const targets = {
	brightness: ['screen', 'brightness'],
	speaker: ['speaker', 'active'],
	speakerVolume: ['speaker', 'volume'],
	microphone: ['microphone', 'active'],
	microphoneVolume: ['microphone', 'volume'],
} as const;
export type HardwareSetting = keyof typeof targets;
export const hardwareSettings = Object.keys(targets) as HardwareSetting[];

export const settingFor = (item: HardwareFunction): HardwareSetting | undefined =>
	hardwareSettings.find((key) => targets[key][0] === item.channel && targets[key][1] === item.property);

export const modeFor = (item: HardwareFunction) => displayPermission(item.channel, item.property, item.permissions);

export const writable = (hardware: Hardware, item: HardwareFunction): boolean => {
	const mode = modeFor(item);
	return (
		hardware.state === 'connected' &&
		hardware.ready &&
		hardware.functions.includes(item) &&
		!!item.channel_id &&
		!!item.property_id &&
		(mode === 'wo' || mode === 'rw') &&
		item.write === 'supported'
	);
};

export const canSaveSetting = (hardware: Hardware | null, display: IDisplay, key: HardwareSetting): boolean => {
	if (!hardware || !display.online) return false;

	// Old clients only have the Displays preference path. Their flags never grant a Devices operation.
	if (hardware.state === 'legacy') {
		return key === 'brightness' || (key.startsWith('speaker') ? display.audioOutputSupported : display.audioInputSupported);
	}

	const item = hardware.functions.find((item) => settingFor(item) === key);
	return !!item && writable(hardware, item);
};
