import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { ChannelsService } from '../../../modules/devices/services/channels.service';
import { DeviceConnectivityService } from '../../../modules/devices/services/device-connectivity.service';
import { DeviceProvisionQueueService } from '../../../modules/devices/services/device-provision-queue.service';
import { DevicesService } from '../../../modules/devices/services/devices.service';
import { RETERMINAL_SYSFS, ReTerminalVariant } from '../devices-reterminal.constants';

import { ReTerminalDeviceMapperService } from './device-mapper.service';
import { ReTerminalSysfsService } from './reterminal-sysfs.service';

describe('ReTerminalDeviceMapperService output states', () => {
	const read = async (variant: ReTerminalVariant, levels: Record<string, number>): Promise<Record<string, unknown>> => {
		const stored: Record<string, unknown> = {};
		const mapper = new ReTerminalDeviceMapperService(
			{} as DevicesService,
			{
				findOneBy: (_field: string, identifier: string) => Promise.resolve({ id: identifier }),
			} as unknown as ChannelsService,
			{
				findOneBy: (_field: string, identifier: string, channel: string) =>
					Promise.resolve({ id: `${channel}.${identifier}` }),
				update: (id: string, { value }: { value: unknown }) => {
					stored[id] = value;

					return Promise.resolve();
				},
			} as unknown as ChannelsPropertiesService,
			{} as DeviceConnectivityService,
			{} as DeviceProvisionQueueService,
			{
				readLedBrightness: (path: string) => Promise.resolve(levels[path] ?? null),
			} as unknown as ReTerminalSysfsService,
		);

		await mapper.updateOutputStates('d', variant);

		return stored;
	};

	it('stores the LEDs and the buzzer of the reTerminal', async () => {
		await expect(
			read(ReTerminalVariant.RETERMINAL, {
				[RETERMINAL_SYSFS.USR_LED]: 255,
				[RETERMINAL_SYSFS.STA_LED_GREEN]: 0,
				[RETERMINAL_SYSFS.STA_LED_RED]: 255,
				[RETERMINAL_SYSFS.BUZZER]: 1,
			}),
		).resolves.toMatchObject({
			'usr_led.on': true,
			'usr_led.brightness': 255,
			'sta_led.on': true,
			'sta_led.color': 'red',
			'buzzer.on': true,
		});
	});

	it('stores only the status LED of the reTerminal DM', async () => {
		await expect(read(ReTerminalVariant.RETERMINAL_DM, { [RETERMINAL_SYSFS.STA_LED_DM]: 0 })).resolves.toEqual({
			'sta_led.on': false,
		});
	});
});
