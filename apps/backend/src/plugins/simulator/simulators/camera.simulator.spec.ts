import { ChannelCategory, DeviceCategory, PropertyCategory } from '../../../modules/devices/devices.constants';
import { SimulatorDeviceEntity } from '../entities/simulator.entity';

import { CameraSimulator } from './camera.simulator';
import { createSimulationContext } from './simulation-context';

describe('CameraSimulator', () => {
	it('simulates motion and leaves the state of the camera alone', () => {
		const simulator = new CameraSimulator();
		const device = Object.assign(new SimulatorDeviceEntity(), {
			id: '11111111-1111-4111-8111-111111111111',
			category: DeviceCategory.CAMERA,
			channels: [ChannelCategory.CAMERA, ChannelCategory.DEVICE_INFORMATION, ChannelCategory.MOTION].map(
				(category) => ({ category }),
			),
		});

		expect(simulator.getSupportedCategory()).toBe(DeviceCategory.CAMERA);
		expect(simulator.simulate(device, createSimulationContext({ latitude: 50 }))).toEqual([
			{
				channelCategory: ChannelCategory.MOTION,
				propertyCategory: PropertyCategory.DETECTED,
				value: expect.any(Boolean) as boolean,
			},
		]);
	});
});
