import { DeviceCategory } from '../../../modules/devices/devices.constants';

import { SensorSimulator } from './sensor.simulator';

/**
 * Simulator for cameras: the motion and other sensor channels of the camera behave like those of a sensor device.
 * The pictures come from `SimulatorCameraStreamProvider`.
 */
export class CameraSimulator extends SensorSimulator {
	getSupportedCategory(): DeviceCategory {
		return DeviceCategory.CAMERA;
	}
}
