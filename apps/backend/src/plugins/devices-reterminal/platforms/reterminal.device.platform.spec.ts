import { ChannelEntity, ChannelPropertyEntity } from '../../../modules/devices/entities/devices.entity';
import { RETERMINAL_SYSFS, ReTerminalVariant } from '../devices-reterminal.constants';
import { ReTerminalDeviceEntity } from '../entities/devices-reterminal.entity';
import { ReTerminalDeviceMapperService } from '../services/device-mapper.service';
import { ReTerminalSysfsService } from '../services/reterminal-sysfs.service';

import { ReTerminalDevicePlatform } from './reterminal.device.platform';

describe('ReTerminalDevicePlatform', () => {
	const device = Object.assign(new ReTerminalDeviceEntity(), { id: 'd', variant: ReTerminalVariant.RETERMINAL });
	const update = (channel: string, property: string, value: string | number | boolean) => ({
		device,
		channel: { identifier: channel } as ChannelEntity,
		property: { identifier: property } as ChannelPropertyEntity,
		value,
	});

	let writeFile: jest.Mock<Promise<void>, [string, string]>;
	let updateOutputStates: jest.Mock<Promise<void>, [string, ReTerminalVariant]>;
	let platform: ReTerminalDevicePlatform;

	beforeEach(() => {
		writeFile = jest.fn<Promise<void>, [string, string]>(() => Promise.resolve());
		updateOutputStates = jest.fn<Promise<void>, [string, ReTerminalVariant]>(() => Promise.resolve());
		platform = new ReTerminalDevicePlatform(
			{ writeFile } as unknown as ReTerminalSysfsService,
			{ updateOutputStates } as unknown as ReTerminalDeviceMapperService,
		);
	});

	it('writes and refreshes the stored state without waiting for the refresh', async () => {
		updateOutputStates.mockReturnValue(new Promise(() => undefined));

		await expect(platform.processBatch([update('usr_led', 'on', true)])).resolves.toBe(true);

		expect(writeFile).toHaveBeenCalledWith(RETERMINAL_SYSFS.USR_LED, '255');
		expect(updateOutputStates).toHaveBeenCalledWith('d', ReTerminalVariant.RETERMINAL);
		expect(writeFile.mock.invocationCallOrder[0]).toBeLessThan(updateOutputStates.mock.invocationCallOrder[0]);
	});

	it('refreshes once per batch and keeps the result when the refresh fails', async () => {
		updateOutputStates.mockRejectedValue(new Error('database is locked'));

		await expect(platform.processBatch([update('usr_led', 'on', true), update('buzzer', 'on', false)])).resolves.toBe(
			true,
		);

		expect(updateOutputStates).toHaveBeenCalledTimes(1);
	});

	it.each([
		['channel', 'unknown', 'on', true],
		['LED property', 'usr_led', 'unknown', true],
		['status LED property', 'sta_led', 'unknown', true],
		['status LED colour', 'sta_led', 'color', 'blue'],
		['buzzer property', 'buzzer', 'unknown', true],
	])('reports failure for an unknown %s', async (_label, channel, property, value) => {
		await expect(platform.processBatch([update(channel, property, value)])).resolves.toBe(false);

		expect(writeFile).not.toHaveBeenCalled();
		expect(updateOutputStates).not.toHaveBeenCalled();
	});

	it('reports failure when the write fails', async () => {
		writeFile.mockRejectedValue(new Error('permission denied'));

		await expect(platform.processBatch([update('usr_led', 'on', true)])).resolves.toBe(false);
	});

	it('refreshes the stored state when only one file of the status LED was written', async () => {
		writeFile.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('input/output error'));

		await expect(platform.processBatch([update('sta_led', 'color', 'red')])).resolves.toBe(false);

		expect(writeFile).toHaveBeenCalledTimes(2);
		expect(updateOutputStates).toHaveBeenCalledWith('d', ReTerminalVariant.RETERMINAL);
	});
});
