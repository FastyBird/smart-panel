import { DataSource } from 'typeorm';

import { NestFastifyApplication } from '@nestjs/platform-fastify';

import { DisplayEntity } from '../../../src/modules/displays/entities/displays.entity';
import { DisplayTokenService, IssuedDisplayToken } from '../../../src/modules/displays/services/display-token.service';
import { SceneEntity } from '../../../src/modules/scenes/entities/scenes.entity';
import { SceneCategory } from '../../../src/modules/scenes/scenes.constants';
import { DeviceDetailPageEntity } from '../../../src/plugins/pages-device-detail/entities/pages-device-detail.entity';
import { LocalSceneActionEntity } from '../../../src/plugins/scenes-local/entities/scenes-local.entity';
import { RoomSpaceEntity } from '../../../src/plugins/spaces-home-control/entities/room-space.entity';

import { DisplayHome, Panel } from './home';
import { addDevices } from './sqlite';

// In the fixed DDS-1 catalogue both panels are clients. Provisioning devices for them on
// connect, room reassignment or restart would change the expected inventory mid-test.
export const fixedHomeConfig = JSON.stringify({
	plugins: {
		'influx-v1-plugin': { enabled: false },
		'devices-display-plugin': { enabled: false },
	},
	modules: {},
});

export async function seedDisplayHome(app: NestFastifyApplication, home: DisplayHome) {
	const db = app.get(DataSource);
	const { rooms, displays, scene } = home;
	const tokens = {} as Record<Panel, IssuedDisplayToken>;
	for (const [name, id] of Object.entries(rooms)) await db.getRepository(RoomSpaceEntity).insert({ id, name });
	await addDevices(db, home.devices);
	for (const panel of ['kitchen', 'hall'] as const) {
		const d = displays[panel];
		const display = await db.getRepository(DisplayEntity).save({
			id: d.id,
			spaceId: d.space_id,
			macAddress: d.mac_address,
			doorbellOverlay: d.doorbell_overlay,
			version: '1.0.0',
			screenWidth: 1280,
			screenHeight: 800,
			pixelRatio: 2,
		});
		tokens[panel] = await app.get(DisplayTokenService).issue(display);
	}
	for (const page of home.pages) {
		await db.getRepository(DeviceDetailPageEntity).save({
			id: page.id,
			title: page.title,
			order: page.order,
			device: page.device,
			displays: page.displays.map((id) => ({ id })),
		});
	}
	await db
		.getRepository(SceneEntity)
		.insert({ id: scene.id, name: scene.name, category: SceneCategory.LIGHTING, primarySpaceId: rooms.kitchen });
	await db.getRepository(LocalSceneActionEntity).insert(
		scene.actions.map((action) => ({
			id: action.id,
			scene: scene.id,
			order: action.order,
			deviceId: action.device_id,
			channelId: action.channel_id,
			propertyId: action.property_id,
			value: action.value,
		})),
	);
	return tokens;
}
