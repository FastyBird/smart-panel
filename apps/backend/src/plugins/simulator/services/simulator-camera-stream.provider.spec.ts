import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

import { CameraOfflineException, CameraProfileUnavailableException } from '../../../modules/cameras/cameras.exceptions';
import { CameraSnapshotService } from '../../../modules/cameras/services/camera-snapshot.service';
import { CamerasService } from '../../../modules/cameras/services/cameras.service';
import { ConfigService } from '../../../modules/config/services/config.service';
import { ChannelCategory, ConnectionState, DeviceCategory } from '../../../modules/devices/devices.constants';
import { SimulatorDeviceEntity } from '../entities/simulator.entity';
import {
	SIMULATOR_CAMERA_FRAME_COUNT,
	SIMULATOR_CAMERA_FRAME_INTERVAL_MS,
	SIMULATOR_PLUGIN_NAME,
	SIMULATOR_TYPE,
} from '../simulator.constants';

import { SimulatorCameraStreamProvider } from './simulator-camera-stream.provider';

const FRAMES_DIR = join(__dirname, '../frames');
const CAMERA_CHANNEL = '22222222-2222-4222-8222-222222222222';
const MOTION_CHANNEL = '33333333-3333-4333-8333-333333333333';

const frame = (index: number): Buffer => readFileSync(join(FRAMES_DIR, `frame-${index + 1}.jpg`));

const device = (
	state: ConnectionState = ConnectionState.CONNECTED,
	channels: { id: string; category: ChannelCategory }[] = [
		{ id: MOTION_CHANNEL, category: ChannelCategory.MOTION },
		{ id: CAMERA_CHANNEL, category: ChannelCategory.CAMERA },
	],
): SimulatorDeviceEntity =>
	Object.assign(new SimulatorDeviceEntity(), {
		id: '11111111-1111-4111-8111-111111111111',
		category: DeviceCategory.CAMERA,
		channels,
		status: { online: state === ConnectionState.CONNECTED, status: state, lastChanged: null },
	});

describe('SimulatorCameraStreamProvider', () => {
	const configService = { getPluginConfig: jest.fn() };
	const provider = new SimulatorCameraStreamProvider(configService as unknown as ConfigService);

	beforeEach(() => {
		configService.getPluginConfig.mockReset().mockReturnValue({ enabled: true });
		// Only the clock is faked: reading a frame needs the real event loop.
		jest.useFakeTimers({ now: 0, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('serves the simulator device type', () => {
		expect(provider.getType()).toBe(SIMULATOR_TYPE);
	});

	describe('frames', () => {
		it('bundles every frame of the loop as a JPEG, a few hundred kilobytes in total', () => {
			const files = readdirSync(FRAMES_DIR).filter((name) => name.endsWith('.jpg'));

			expect(files).toHaveLength(SIMULATOR_CAMERA_FRAME_COUNT);

			const frames = files.map((_, index) => frame(index));

			for (const data of frames) {
				expect(data.subarray(0, 3).toString('hex')).toBe('ffd8ff');
			}

			expect(new Set(frames.map((data) => data.toString('base64'))).size).toBe(files.length);
			expect(frames.reduce((sum, data) => sum + data.length, 0)).toBeLessThan(400_000);
		});

		it('moves on by one frame per interval and starts again after the last one', async () => {
			for (let step = 0; step <= SIMULATOR_CAMERA_FRAME_COUNT; step++) {
				const snapshot = await provider.getSnapshot(device(), {});

				expect(snapshot.contentType).toBe('image/jpeg');
				expect(snapshot.data.equals(frame(step % SIMULATOR_CAMERA_FRAME_COUNT))).toBe(true);

				jest.advanceTimersByTime(SIMULATOR_CAMERA_FRAME_INTERVAL_MS);
			}
		});

		it('keeps the frame within an interval, so every viewer sees the same one', async () => {
			jest.setSystemTime(3 * SIMULATOR_CAMERA_FRAME_INTERVAL_MS);
			const first = await provider.getSnapshot(device(), {});

			jest.advanceTimersByTime(SIMULATOR_CAMERA_FRAME_INTERVAL_MS - 1);
			const second = await provider.getSnapshot(device(), { channelId: CAMERA_CHANNEL, highQuality: true });

			expect(first.data.equals(frame(3))).toBe(true);
			expect(second.data.equals(first.data)).toBe(true);
		});

		it('shows a new picture to the usual refresh intervals of the admin and the panel', () => {
			for (const refreshMs of [2_000, 5_000, 10_000, 30_000, 60_000]) {
				const steps = Math.floor(refreshMs / SIMULATOR_CAMERA_FRAME_INTERVAL_MS);

				expect(steps % SIMULATOR_CAMERA_FRAME_COUNT).not.toBe(0);
			}
		});

		it('changes through the snapshot cache after one minimum interval', async () => {
			const camera = device();
			const snapshots = new CameraSnapshotService({
				getProviderOrThrow: jest.fn().mockResolvedValue({ device: camera, provider }),
			} as unknown as CamerasService);

			const first = await snapshots.getSnapshot(camera.id, {});
			jest.advanceTimersByTime(provider.getSnapshotMinIntervalMs());
			const second = await snapshots.getSnapshot(camera.id, {});

			expect(first.data.equals(frame(0))).toBe(true);
			expect(second.data.equals(frame(1))).toBe(true);
		});
	});

	describe('listProfiles', () => {
		it('lists one profile that has snapshots only', async () => {
			await expect(provider.listProfiles(device())).resolves.toEqual([
				{ id: 'main', channelId: CAMERA_CHANNEL, available: false, unavailableReason: 'snapshots_only' },
			]);
		});

		it('lists nothing for a device without a camera channel', async () => {
			const doorbell = device(ConnectionState.CONNECTED, [{ id: MOTION_CHANNEL, category: ChannelCategory.MOTION }]);

			await expect(provider.listProfiles(doorbell)).resolves.toEqual([]);
		});
	});

	it('never resolves a stream source', async () => {
		await expect(provider.resolveSource()).rejects.toBeInstanceOf(CameraProfileUnavailableException);
	});

	describe('getSnapshot', () => {
		it('has no picture for a device without a camera channel', async () => {
			await expect(provider.getSnapshot(device(ConnectionState.CONNECTED, []), {})).rejects.toBeInstanceOf(
				CameraProfileUnavailableException,
			);
		});

		it('refuses a channel that is not the camera channel', async () => {
			await expect(provider.getSnapshot(device(), { channelId: MOTION_CHANNEL })).rejects.toBeInstanceOf(
				CameraProfileUnavailableException,
			);
		});

		it.each([ConnectionState.DISCONNECTED, ConnectionState.LOST, ConnectionState.STOPPED, ConnectionState.ALERT])(
			'is offline while the device is %s',
			async (state) => {
				await expect(provider.getSnapshot(device(state), {})).rejects.toBeInstanceOf(CameraOfflineException);
			},
		);

		it('has a picture while the connection state is not known', async () => {
			await expect(provider.getSnapshot(device(ConnectionState.UNKNOWN), {})).resolves.toMatchObject({
				contentType: 'image/jpeg',
			});
		});

		it('is offline while the plugin is disabled', async () => {
			configService.getPluginConfig.mockReturnValue({ enabled: false });

			await expect(provider.getSnapshot(device(), {})).rejects.toBeInstanceOf(CameraOfflineException);
			expect(configService.getPluginConfig).toHaveBeenCalledWith(SIMULATOR_PLUGIN_NAME);
		});

		it('is offline when the plugin configuration cannot be read', async () => {
			configService.getPluginConfig.mockImplementation(() => {
				throw new Error('no configuration');
			});

			await expect(provider.getSnapshot(device(), {})).rejects.toBeInstanceOf(CameraOfflineException);
		});

		it('stops when the caller has given up', async () => {
			const controller = new AbortController();
			controller.abort();

			await expect(provider.getSnapshot(device(), { signal: controller.signal })).rejects.toMatchObject({
				name: 'AbortError',
			});
		});
	});
});
