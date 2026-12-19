import { ChannelCategory, DeviceCategory, PropertyCategory } from '../../../modules/devices/devices.constants';
import { CreateDeviceChannelDto } from '../../../modules/devices/dto/create-device-channel.dto';

import { DeviceGeneratorService } from './device-generator.service';

describe('DeviceGeneratorService cameras', () => {
	const service = new DeviceGeneratorService();

	const channelOf = (channels: CreateDeviceChannelDto[], category: ChannelCategory) =>
		channels.filter((channel) => channel.category === category);

	const propertyOf = (channel: CreateDeviceChannelDto, category: PropertyCategory) =>
		channel.properties.find((property) => property.category === category);

	it.each([DeviceCategory.CAMERA, DeviceCategory.DOORBELL])(
		'generates a %s with one available camera, device information and motion',
		(category) => {
			const { channels } = service.generateDevice({ category, name: 'Front door' });

			const cameras = channelOf(channels, ChannelCategory.CAMERA);

			expect(cameras).toHaveLength(1);
			expect(propertyOf(cameras[0], PropertyCategory.STATUS)?.value).toBe('available');
			expect(channelOf(channels, ChannelCategory.DEVICE_INFORMATION)).toHaveLength(1);

			const [motion] = channelOf(channels, ChannelCategory.MOTION);

			expect(propertyOf(motion, PropertyCategory.DETECTED)?.value).toBe(false);
		},
	);

	it('generates a doorbell that can be rung', () => {
		const { channels } = service.generateDevice({ category: DeviceCategory.DOORBELL, name: 'Front door' });

		const [doorbell] = channelOf(channels, ChannelCategory.DOORBELL);
		const event = propertyOf(doorbell, PropertyCategory.EVENT);

		// `simulate-occurrence` finds this property by its category and accepts the events of its format.
		expect(event?.format).toContain('single_press');
	});

	it('keeps the camera of a camera, but not of a doorbell, when only required channels are generated', () => {
		const generate = (category: DeviceCategory) =>
			service.generateDevice({ category, name: 'Front door', required_channels_only: true }).channels;

		expect(channelOf(generate(DeviceCategory.CAMERA), ChannelCategory.CAMERA)).toHaveLength(1);
		expect(channelOf(generate(DeviceCategory.DOORBELL), ChannelCategory.CAMERA)).toHaveLength(0);
	});
});
