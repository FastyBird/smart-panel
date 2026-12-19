import { ChannelCategory, DeviceCategory } from '../../../modules/devices/devices.constants';

import { ScenarioLoaderService } from './scenario-loader.service';

describe('ScenarioLoaderService', () => {
	it('loads a small house with a camera and a doorbell that has a camera', () => {
		const loader = new ScenarioLoaderService();
		loader.onModuleInit();

		const result = loader.loadScenarioByName('small-house');

		expect(result.errors).toBeUndefined();
		expect(result.warnings).toBeUndefined();
		expect(result.success).toBe(true);

		const channelsOf = (category: DeviceCategory): string[][] =>
			(result.config?.devices ?? [])
				.filter((device) => device.category === (category as string))
				.map((device) => device.channels.map((channel) => channel.category));

		expect(channelsOf(DeviceCategory.CAMERA)).toEqual([
			[ChannelCategory.CAMERA, ChannelCategory.MOTION, ChannelCategory.DEVICE_INFORMATION],
		]);
		expect(channelsOf(DeviceCategory.DOORBELL)).toEqual([
			[ChannelCategory.DOORBELL, ChannelCategory.CAMERA, ChannelCategory.MOTION, ChannelCategory.DEVICE_INFORMATION],
		]);
	});
});
