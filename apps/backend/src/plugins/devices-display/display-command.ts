import { ChannelCategory, PermissionType, PropertyCategory } from '../../modules/devices/devices.constants';
import { IDevicePropertyData } from '../../modules/devices/platforms/device.platform';
import { validatePropertyCommandValue } from '../../modules/devices/utils/property-command-value.utils';
import { UpdateDisplayDto } from '../../modules/displays/dto/update-display.dto';
import { DisplayEntity } from '../../modules/displays/entities/displays.entity';

import { DEVICES_DISPLAY_TYPE } from './devices-display.constants';

export const READY_EVENT = 'DisplaysModule.DisplayCommand.Ready';
export const EXECUTE_EVENT = 'DisplaysModule.DisplayCommand.Execute';
export const RESULT_EVENT = 'DisplaysModule.DisplayCommand.Result';
export const COMMAND_TIMEOUT_MS = 5000;

export const outcomes = ['applied', 'rejected', 'unconfirmed', 'timed_out', 'superseded'] as const;
export type DisplayCommandStatus = (typeof outcomes)[number];

export interface DisplayCommandHeader {
	version: 1;
	display_id: string;
	session_id: string;
	capability_sequence: number;
}

export interface DisplayCommandResult extends DisplayCommandHeader {
	command_id: string;
	status: DisplayCommandStatus;
}

export function validHeader(
	value: unknown,
	displayId: string,
	socketId: string,
	result: boolean,
): value is DisplayCommandHeader {
	if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false;
	const header = value as Partial<DisplayCommandHeader>;
	return (
		Object.keys(value).length === (result ? 6 : 4) &&
		header.version === 1 &&
		header.display_id === displayId &&
		header.session_id === socketId &&
		Number.isSafeInteger(header.capability_sequence) &&
		header.capability_sequence > 0 &&
		header.capability_sequence <= 2147483647
	);
}

export function validResult(value: DisplayCommandHeader): value is DisplayCommandResult {
	const result = value as Partial<DisplayCommandResult>;
	return typeof result.command_id === 'string' && result.command_id.length === 36 && outcomes.includes(result.status);
}

export const preferences = [
	{ channel: ChannelCategory.SCREEN, property: PropertyCategory.BRIGHTNESS, field: 'brightness', column: 'brightness' },
	{ channel: ChannelCategory.SPEAKER, property: PropertyCategory.ACTIVE, field: 'speaker', column: 'speaker' },
	{
		channel: ChannelCategory.SPEAKER,
		property: PropertyCategory.VOLUME,
		field: 'speaker_volume',
		column: 'speakerVolume',
	},
	{ channel: ChannelCategory.MICROPHONE, property: PropertyCategory.ACTIVE, field: 'microphone', column: 'microphone' },
	{
		channel: ChannelCategory.MICROPHONE,
		property: PropertyCategory.VOLUME,
		field: 'microphone_volume',
		column: 'microphoneVolume',
	},
] as const satisfies readonly {
	channel: ChannelCategory;
	property: PropertyCategory;
	field: keyof UpdateDisplayDto;
	column: keyof DisplayEntity;
}[];

export interface DisplayAction {
	channel: string;
	property: PropertyCategory;
	value: IDevicePropertyData['value'];
	field?: (typeof preferences)[number]['field'];
}

export function isWritable(property: IDevicePropertyData['property']): boolean {
	return property.permissions.some((mode) => mode === PermissionType.READ_WRITE || mode === PermissionType.WRITE_ONLY);
}

export function actionFor(update: IDevicePropertyData, settings: boolean): DisplayAction | null {
	const { device, channel, property, value } = update;
	if (
		!device.enabled ||
		[device, channel, property].some((item) => item.type !== DEVICES_DISPLAY_TYPE) ||
		(typeof channel.device === 'string' ? channel.device : channel.device?.id) !== device.id ||
		(typeof property.channel === 'string' ? property.channel : property.channel?.id) !== channel.id ||
		!isWritable(property) ||
		validatePropertyCommandValue(property, value).value !== value
	)
		return null;

	const action = { channel: channel.identifier, property: property.category, value };
	if (channel.category === ChannelCategory.INDICATOR) {
		if (!/^indicator:[a-z][a-z0-9_-]{0,23}$/.test(channel.identifier)) return null;
		switch (property.category) {
			case PropertyCategory.ON:
				return typeof value === 'boolean' ? action : null;
			case PropertyCategory.BRIGHTNESS:
				return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 255 ? action : null;
			case PropertyCategory.COLOR_RED:
				return typeof value === 'string' && ['red', 'green', 'blue', 'yellow', 'white', 'off'].includes(value)
					? action
					: null;
			default:
				return null;
		}
	}
	if (channel.identifier !== String(channel.category)) return null;
	if (channel.category === ChannelCategory.SCREEN) {
		if (property.category === PropertyCategory.ON && typeof value === 'boolean') return action;
		if (property.category === PropertyCategory.COMMAND && (value === 'wake' || value === 'sleep')) return action;
	}
	if (channel.category === ChannelCategory.MICROPHONE && !settings) return null;
	const preference = preferences.find(
		(item) => item.channel === channel.category && item.property === property.category,
	);
	if (!preference) return null;
	const valid =
		property.category === PropertyCategory.ACTIVE
			? typeof value === 'boolean'
			: typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
	return valid ? { ...action, field: preference.field } : null;
}

/** Physical power and logical wake/sleep compete, without changing the persistent lock policy. */
export function actionKey(action: DisplayAction): string {
	if (
		action.channel === String(ChannelCategory.SCREEN) &&
		[PropertyCategory.ON, PropertyCategory.COMMAND].includes(action.property)
	)
		return 'screen.power';
	return action.channel + '.' + action.property;
}
