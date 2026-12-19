import { readFile } from 'fs/promises';
import { join } from 'path';

import { Injectable } from '@nestjs/common';

import { CameraOfflineException, CameraProfileUnavailableException } from '../../../modules/cameras/cameras.exceptions';
import {
	CameraSnapshot,
	CameraStreamProfile,
	CameraStreamSource,
	ICameraStreamProvider,
} from '../../../modules/cameras/platforms/camera-stream.provider';
import { ConfigService } from '../../../modules/config/services/config.service';
import { ChannelCategory, ConnectionState, OnlineDeviceState } from '../../../modules/devices/devices.constants';
import { DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { SimulatorConfigModel } from '../models/config.model';
import {
	SIMULATOR_CAMERA_FRAME_COUNT,
	SIMULATOR_CAMERA_FRAME_INTERVAL_MS,
	SIMULATOR_PLUGIN_NAME,
	SIMULATOR_TYPE,
} from '../simulator.constants';

/** The same place under `src` and, copied by `nest-cli.json`, under `dist`. */
const FRAMES_DIR = join(__dirname, '../frames');

/** Pictures for simulated cameras and doorbells: a loop of bundled frames, and no live video. */
@Injectable()
export class SimulatorCameraStreamProvider implements ICameraStreamProvider {
	constructor(private readonly configService: ConfigService) {}

	getType(): string {
		return SIMULATOR_TYPE;
	}

	listProfiles(device: DeviceEntity): Promise<CameraStreamProfile[]> {
		const channelId = this.cameraChannelId(device);

		return Promise.resolve(
			channelId === undefined ? [] : [{ id: 'main', channelId, available: false, unavailableReason: 'snapshots_only' }],
		);
	}

	resolveSource(): Promise<CameraStreamSource> {
		return Promise.reject(new CameraProfileUnavailableException('Stream profile is not available'));
	}

	async getSnapshot(
		device: DeviceEntity,
		options: { channelId?: string; highQuality?: boolean; signal?: AbortSignal },
	): Promise<CameraSnapshot> {
		const channelId = this.cameraChannelId(device);

		if (channelId === undefined || (options.channelId !== undefined && options.channelId !== channelId)) {
			throw new CameraProfileUnavailableException('Stream profile is not available');
		}

		if (!this.isPluginEnabled() || this.isOffline(device)) {
			throw new CameraOfflineException('Camera is offline');
		}

		// The clock picks the frame, so every viewer sees the same one.
		const frame = (Math.floor(Date.now() / SIMULATOR_CAMERA_FRAME_INTERVAL_MS) % SIMULATOR_CAMERA_FRAME_COUNT) + 1;

		return {
			contentType: 'image/jpeg',
			data: await readFile(join(FRAMES_DIR, `frame-${frame}.jpg`), { signal: options.signal }),
		};
	}

	getSnapshotMinIntervalMs(): number {
		return SIMULATOR_CAMERA_FRAME_INTERVAL_MS;
	}

	private cameraChannelId(device: DeviceEntity): string | undefined {
		return device.channels?.find((channel) => channel.category === ChannelCategory.CAMERA)?.id;
	}

	/** A state that is not known, for example after a restart, does not count as offline. */
	private isOffline(device: DeviceEntity): boolean {
		const state = device.status.status;

		return state !== ConnectionState.UNKNOWN && !OnlineDeviceState.includes(state);
	}

	private isPluginEnabled(): boolean {
		try {
			return this.configService.getPluginConfig<SimulatorConfigModel>(SIMULATOR_PLUGIN_NAME).enabled;
		} catch {
			return false;
		}
	}
}
