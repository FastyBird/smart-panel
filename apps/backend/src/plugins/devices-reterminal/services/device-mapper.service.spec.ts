import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { ChannelsService } from '../../../modules/devices/services/channels.service';
import { DeviceConnectivityService } from '../../../modules/devices/services/device-connectivity.service';
import { DeviceProvisionQueueService } from '../../../modules/devices/services/device-provision-queue.service';
import { DevicesService } from '../../../modules/devices/services/devices.service';
import { RETERMINAL_SYSFS, ReTerminalVariant } from '../devices-reterminal.constants';

import { ReTerminalDeviceMapperService } from './device-mapper.service';
import { ReTerminalSysfsService } from './reterminal-sysfs.service';

describe('ReTerminalDeviceMapperService output states', () => {
	const arrange = (levels: Record<string, number>, beforeStore?: () => Promise<void>) => {
		const stored: Record<string, unknown> = {};
		const mapper = new ReTerminalDeviceMapperService(
			{} as DevicesService,
			{
				findOneBy: (_field: string, identifier: string) => Promise.resolve({ id: identifier }),
			} as unknown as ChannelsService,
			{
				findOneBy: (_field: string, identifier: string, channel: string) =>
					Promise.resolve({ id: `${channel}.${identifier}` }),
				update: async (id: string, { value }: { value: unknown }) => {
					await beforeStore?.();
					stored[id] = value;
				},
			} as unknown as ChannelsPropertiesService,
			{} as DeviceConnectivityService,
			{} as DeviceProvisionQueueService,
			{
				readLedBrightness: (path: string) => Promise.resolve(levels[path] ?? null),
			} as unknown as ReTerminalSysfsService,
		);

		return { mapper, stored };
	};
	const read = async (variant: ReTerminalVariant, levels: Record<string, number>): Promise<Record<string, unknown>> => {
		const { mapper, stored } = arrange(levels);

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

	it('stores the last level when another command arrives while a slower refresh is running', async () => {
		const levels = { [RETERMINAL_SYSFS.STA_LED_DM]: 255 };
		let release: () => void = () => undefined;
		const blocked = new Promise<void>((resolve) => (release = resolve));
		let stores = 0;
		// Only the first run is slow: it read the level before the second command.
		const { mapper, stored } = arrange(levels, () => (++stores === 1 ? blocked : Promise.resolve()));

		const first = mapper.updateOutputStates('d', ReTerminalVariant.RETERMINAL_DM);
		await new Promise((resolve) => setImmediate(resolve));
		levels[RETERMINAL_SYSFS.STA_LED_DM] = 0;
		const second = mapper.updateOutputStates('d', ReTerminalVariant.RETERMINAL_DM);
		const third = mapper.updateOutputStates('d', ReTerminalVariant.RETERMINAL_DM);
		await new Promise((resolve) => setImmediate(resolve));
		release();
		await Promise.all([first, second, third]);

		expect(stored).toEqual({ 'sta_led.on': false });
		// Both later calls shared the one run that followed.
		expect(stores).toBe(2);

		await mapper.updateOutputStates('d', ReTerminalVariant.RETERMINAL_DM);
		expect(stores).toBe(3);
	});
});
