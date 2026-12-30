import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Socket } from 'socket.io';

import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';

import { ClientAddressService } from '../src/modules/api/services/client-address.service';
import { TrustedProxyRegistryService } from '../src/modules/api/services/trusted-proxy-registry.service';
import { TokenOwnerType } from '../src/modules/auth/auth.constants';
import { EventType as Dashboard } from '../src/modules/dashboard/dashboard.constants';
import { EventType as Devices } from '../src/modules/devices/devices.constants';
import { EventType as Scenes } from '../src/modules/scenes/scenes.constants';
import { EventType as System } from '../src/modules/system/system.constants';
import { UserRole } from '../src/modules/users/users.constants';
import { WebsocketGateway } from '../src/modules/websocket/gateway/websocket.gateway';
import { WsEventType } from '../src/modules/websocket/websocket.constants';

import { DisplayHome, Panel, buildDisplayHome, displays, rooms, timestamp } from './fixtures/display-scope/home';

const panels = ['kitchen', 'hall'] as const;
type Message = { event: string; payload: { id?: string }; metadata: { timestamp: string } };

// Substitute only the transport after admission. The gateway chooses every room, including on reconnect.
function client(panel: Panel, session: number) {
	const rooms = new Set<string>();
	const inbox: Message[] = [];
	const socket = {
		id: `socket-${panel}-${session}`,
		handshake: { address: '127.0.0.1', headers: {} },
		data: { user: { type: 'token', ownerType: TokenOwnerType.DISPLAY, role: UserRole.USER, id: displays[panel].id } },
		join: (room: string) => rooms.add(room),
	} as unknown as Socket;

	return { socket, rooms, inbox };
}

async function capture(home: DisplayHome, moved: DisplayHome) {
	const bus = new EventEmitter2();
	const module = await Test.createTestingModule({
		providers: [
			WebsocketGateway,
			{ provide: EventEmitter2, useValue: bus },
			ClientAddressService,
			TrustedProxyRegistryService,
		],
	})
		.useMocker(() => ({ attachSocket: jest.fn(), recordSocketClose: jest.fn() }))
		.compile();
	const gateway = module.get(WebsocketGateway);
	const clients = { kitchen: client('kitchen', 1), hall: client('hall', 1) };
	const server = {
		to: (room: string) => ({
			emit(channel: string, message: Message) {
				expect(channel).toBe('event');
				for (const { rooms, inbox } of Object.values(clients)) {
					if (rooms.has(room)) inbox.push(message);
				}
			},
		}),
	};
	Object.assign(gateway, { server });
	gateway.enable();

	const trace: Record<string, Record<Panel, Message[]>> = {};
	try {
		for (const phase of ['cold', 'refresh', 'reconnect']) {
			if (phase === 'reconnect') {
				for (const panel of panels) {
					const { rooms, socket, inbox } = clients[panel];
					rooms.clear();
					gateway.handleDisconnect(socket);
					// Keep any pre-disconnect deliveries in the same display's phase.
					clients[panel] = { ...client(panel, 2), inbox };
				}
			}
			if (phase !== 'refresh') {
				for (const { socket } of Object.values(clients)) await gateway.handleConnection(socket);
			}

			for (const device of home.devices) {
				bus.emit(Devices.DEVICE_UPDATED, { ...device, name: `${device.name} ${phase}` });
			}
			for (const page of home.pages) bus.emit(Dashboard.PAGE_UPDATED, page);
			bus.emit(Scenes.SCENE_UPDATED, { ...home.scene, name: `Lights off ${phase}` });
			bus.emit(Devices.CHANNEL_INPUT_OCCURRENCE, {
				id: `ring-${phase}`,
				deviceId: home.bell.id,
				channelId: home.bell.channels[0].id,
				channelCategory: 'doorbell',
				event: 'single_press',
				timestamp,
			});
			// A targeted event must reach only its owner. Internal and exchange-only events must reach neither.
			bus.emit(System.DISPLAY_REBOOT_SET, { display_id: displays.hall.id });
			bus.emit(Devices.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, {});
			bus.emit(System.SYSTEM_UPDATE_PROGRESS, {});

			trace[phase] = { kitchen: clients.kitchen.inbox.splice(0), hall: clients.hall.inbox.splice(0) };
		}
		bus.emit(Dashboard.PAGE_UPDATED, moved.pages[1]);
		trace.move = { kitchen: clients.kitchen.inbox, hall: clients.hall.inbox };
		return trace;
	} finally {
		await module.close();
	}
}

function checkScope(home: DisplayHome, panel: Panel) {
	const { present, absent } = home.expected[panel];
	const { id, space_id: space } = home.displays[panel];
	const pages = home.pages.filter((page) => page.displays.length === 0 || page.displays.includes(id));
	const required = new Set([
		...home.devices.filter((item) => item.room_id === space && !item.hidden).map((item) => item.id),
		...pages.flatMap((page) => [page.id, page.device]),
		home.bell.id,
		...(home.scene.primary_space_id === space ? [home.scene.id] : []),
	]);
	const all = [...home.devices, ...home.pages, home.scene].map((item) => item.id);
	expect([...required].sort()).toEqual([...present].sort());
	expect(all.filter((item) => !required.has(item)).sort()).toEqual([...absent].sort());
}

describe('DDS-1 display data baseline', () => {
	afterEach(() => {
		jest.useRealTimers();
	});

	it('rejects a missing shared dependency and an unrelated item', () => {
		const home = buildDisplayHome();
		home.expected.hall.present = home.expected.hall.present.filter((item) => item !== home.pages[0].device);
		expect(() => checkScope(home, 'hall')).toThrow();
		home.expected.kitchen.present.push(home.devices.find((item) => item.room_id === rooms.study).id);
		expect(() => checkScope(home, 'kitchen')).toThrow();
	});

	it.each([false, true])('captures both display sessions (scaled=%s)', async (scaled) => {
		jest.useFakeTimers({ now: Date.parse(timestamp) });
		const home = buildDisplayHome(scaled);
		const moved = buildDisplayHome(scaled, 'hall');
		const visible = home.devices.filter((item) => !item.hidden);
		expect(visible).toHaveLength(scaled ? 50 : 6);
		expect(visible.flatMap((item) => item.channels)).toHaveLength(scaled ? 150 : 18);
		const source = home.devices.find((item) => item.hidden);
		const replacement = visible.find((item) => item.type === 'virtual');
		expect(replacement.channels.map((channel) => channel.properties[0].source_property)).toEqual(
			source.channels.map((channel) => channel.properties[0].id),
		);
		expect(home.scene.actions.map((action) => visible.find((item) => item.id === action.device_id).room_id)).toEqual([
			rooms.kitchen,
			rooms.hall,
		]);

		const trace = await capture(home, moved);
		for (const panel of panels) {
			checkScope(home, panel);
			checkScope(moved, panel);
			const [from, to] = panel === 'kitchen' ? [home, moved] : [moved, home];
			expect(from.expected[panel].present.filter((item) => !to.expected[panel].present.includes(item))).toEqual([
				home.pages[1].id,
				home.pages[1].device,
			]);
			expect(trace.move[panel].map((message) => message.payload)).toEqual([moved.pages[1]]);
			for (const phase of ['cold', 'refresh', 'reconnect']) {
				const messages = trace[phase][panel];
				const lifecycle = phase === 'refresh' ? [] : [WsEventType.CLIENT_CONNECTED];
				if (panel === 'kitchen' && phase !== 'refresh') lifecycle.push(WsEventType.CLIENT_CONNECTED);
				if (panel === 'hall' && phase === 'reconnect') lifecycle.unshift(WsEventType.CLIENT_DISCONNECTED);
				expect(messages.map((message) => message.event)).toEqual([
					...lifecycle,
					...home.devices.map(() => Devices.DEVICE_UPDATED),
					Dashboard.PAGE_UPDATED,
					Dashboard.PAGE_UPDATED,
					Scenes.SCENE_UPDATED,
					Devices.CHANNEL_INPUT_OCCURRENCE,
					...(panel === 'hall' ? [System.DISPLAY_REBOOT_SET] : []),
				]);
				const ids = messages.map((message) => message.payload.id);
				const { present, absent } = home.expected[panel];
				expect(ids).toEqual(expect.arrayContaining(present));
				expect(ids.filter((item) => absent.includes(item)).sort()).toEqual([...absent].sort());
			}
		}

		// The optional cross-language runner consumes only this synthetic fixture and gateway output.
		if (process.env.FB_DDS_TRACE_DIR) {
			writeFileSync(
				join(process.env.FB_DDS_TRACE_DIR, scaled ? 'scaled.json' : 'small.json'),
				JSON.stringify({ home, timestamp, trace, reassigned: moved.expected }),
				{ flag: 'wx' },
			);
		}
	});
});
