export const timestamp = '2026-12-30T12:00:00.000Z';

// Seed 2052. Separate namespaces keep existing identities stable as the study grows.
const id = (kind: number, number: number) => `00002052-000${kind}-4000-8000-${String(number).padStart(12, '0')}`;
const entity = (kind: number, number: number) => ({ id: id(kind, number), created_at: timestamp });

export const rooms = { kitchen: id(1, 1), hall: id(1, 2), study: id(1, 3), outside: id(1, 4) };

export const displays = {
	kitchen: { id: id(2, 1), space_id: rooms.kitchen, mac_address: '02:00:00:00:20:51', doorbell_overlay: true },
	hall: { id: id(2, 2), space_id: rooms.hall, mac_address: '02:00:00:00:20:52', doorbell_overlay: true },
};

export type Panel = keyof typeof displays;

const properties = {
	light: { category: 'on', data_type: 'bool', permissions: ['rw'], value: { value: true } },
	doorbell: { category: 'event', data_type: 'string', permissions: ['ev'] },
	temperature: { category: 'temperature', data_type: 'float', permissions: ['ro'], unit: '°C', value: { value: 18.5 } },
	battery: { category: 'percentage', data_type: 'float', permissions: ['ro'], value: { value: 80 } },
	illuminance: { category: 'illuminance', data_type: 'float', permissions: ['ro'], value: { value: 200 } },
};

function device(number: number, name: string, room: string, category = 'sensor', source?: number) {
	const type = source ? 'virtual' : 'simulator';
	const main = category === 'lighting' ? 'light' : category === 'doorbell' ? 'doorbell' : 'temperature';
	const channels = ([main, 'battery', 'illuminance'] as const).map((channel, index) => {
		const key = number * 10 + index;
		return {
			...entity(4, key),
			type,
			device: id(3, number),
			name: channel,
			category: channel,
			controls: [{ ...entity(7, key), channel: id(4, key), name: 'refresh' }],
			properties: [
				{
					...entity(5, key),
					type,
					channel: id(4, key),
					...structuredClone(properties[channel]),
					...(source && { source_property: id(5, source * 10 + index), value_origin: 'source' }),
				},
			],
		};
	});

	return {
		...entity(3, number),
		name,
		type,
		category,
		room_id: room,
		zone_ids: [],
		enabled: true,
		hidden: false,
		status: { online: true, status: 'connected' },
		controls: [{ ...entity(6, number), device: id(3, number), name: 'identify' }],
		channels,
	};
}

export function buildDisplayHome(scaled = false, owner: Panel = 'kitchen') {
	const source = { ...device(1, 'Physical lamp', rooms.kitchen, 'lighting'), hidden: true, hidden_by: 'system' };
	const kitchen = device(2, 'Kitchen lamp', rooms.kitchen, 'lighting', 1);
	const hall = device(3, 'Hall lamp', rooms.hall, 'lighting');
	const outdoor = device(4, 'Outdoor temperature', rooms.outside);
	const bell = device(5, 'Doorbell', rooms.hall, 'doorbell');
	const porch = device(6, 'Porch temperature', rooms.outside);
	const study = Array.from({ length: scaled ? 45 : 1 }, (_, i) => device(7 + i, `Study ${i + 1}`, rooms.study));
	const devices = [source, kitchen, hall, outdoor, bell, porch, ...study];

	const page = (order: number, title: string, target: string, assigned: string[]) => ({
		...entity(8, order),
		order,
		title,
		type: 'pages-device-detail',
		device: target,
		displays: assigned,
		revision: 1,
		show_top_bar: true,
		data_source: [],
	});
	const shared = page(1, 'Outdoor', outdoor.id, []);
	const privatePage = page(2, 'Porch', porch.id, [displays[owner].id]);
	if (owner === 'hall') privatePage.revision++;
	const scene = {
		...entity(9, 1),
		name: 'Lights off',
		category: 'lighting',
		primary_space_id: rooms.kitchen,
		order: 1,
		enabled: true,
		triggerable: true,
		editable: false,
		actions: [kitchen, hall].map((target, order) => ({
			...entity(9, 2 + order),
			scene: id(9, 1),
			order,
			type: 'scenes-local',
			enabled: true,
			configuration: {},
			device_id: target.id,
			channel_id: target.channels[0].id,
			property_id: target.channels[0].properties[0].id,
			value: false,
		})),
	};

	// Future delivery contract, independent of the current HTTP and WebSocket responses.
	const common = [outdoor.id, shared.id, bell.id];
	const excluded = [source.id, ...study.map((item) => item.id)];
	const privateItems = [privatePage.id, porch.id];
	const expected = {
		kitchen: {
			present: [kitchen.id, scene.id, ...common, ...(owner === 'kitchen' ? privateItems : [])],
			absent: [hall.id, ...excluded, ...(owner === 'hall' ? privateItems : [])],
		},
		hall: {
			present: [hall.id, ...common, ...(owner === 'hall' ? privateItems : [])],
			absent: [kitchen.id, scene.id, ...excluded, ...(owner === 'kitchen' ? privateItems : [])],
		},
	};

	return {
		rooms: { ...rooms },
		displays: structuredClone(displays),
		devices,
		pages: [shared, privatePage],
		scene,
		bell,
		expected,
	};
}

export type DisplayHome = ReturnType<typeof buildDisplayHome>;
