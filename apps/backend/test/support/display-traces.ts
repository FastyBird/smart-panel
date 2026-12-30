import { DEVICE_BUTTON_PRESSED_NODE_TYPE } from '../../src/modules/automations/nodes/device-button-pressed.node-type';
import { DEVICE_PROPERTY_CHANGED_NODE_TYPE } from '../../src/modules/automations/nodes/device-property-changed.node-type';
import { DEVICE_PROPERTY_COMPARE_NODE_TYPE } from '../../src/modules/automations/nodes/device-property-compare.node-type';
import { DEVICE_PROPERTY_SET_NODE_TYPE } from '../../src/modules/automations/nodes/device-property-set.node-type';

import type { Inventory } from './display-hardware.fixture';
import type { Observation } from './simulated-display';

export const lux = (value: number): Observation => ({
	channel: 'illuminance',
	property: 'illuminance',
	value,
	unit: 'lx',
});
export const near = (value: boolean): Observation => ({
	channel: 'proximity',
	property: 'detected',
	value,
	unit: null,
});
export const press = (key: string, id: number): Observation => ({
	channel: 'button:' + key,
	property: 'event',
	value: 'press',
	unit: null,
	occurrence_id: String(id),
});

export function diagnostics(percentage: number, status: 'ok' | 'low' | 'charging', cpu: number): Observation[] {
	return [
		{ channel: 'battery', property: 'percentage', value: percentage, unit: '%' },
		{ channel: 'battery', property: 'status', value: status, unit: null },
		{ channel: 'diagnostic_temperature:cpu', property: 'value', value: cpu, unit: '°C' },
	];
}

export function hallAutomation(
	hall: Inventory,
	light?: { device_id: string; channel_id: string; property_id: string },
) {
	const target = (channel: string, property: string) => ({
		device_id: hall.device,
		channel_id: hall.channels[channel],
		property_id: hall.properties[channel + '.' + property],
	});
	const output = light ?? target('indicator:left', 'on');
	const node = (id: string, type: string, x: number, y: number, config: Record<string, unknown>) => ({
		id,
		type,
		position: { x, y },
		config,
	});
	const edge = (source: string, source_port: string, target: string) => ({
		id: source + '-' + target,
		source,
		source_port,
		target,
		target_port: 'in',
	});

	return {
		name: light ? 'Hall light' : 'Hall indicator',
		space_id: hall.room,
		enabled: true,
		graph: {
			version: 1,
			nodes: [
				node('near', DEVICE_PROPERTY_CHANGED_NODE_TYPE, 0, 0, { ...target('proximity', 'detected'), to: true }),
				node('dark', DEVICE_PROPERTY_COMPARE_NODE_TYPE, 260, 0, {
					...target('illuminance', 'illuminance'),
					operator: 'lt',
					value: 50,
				}),
				node('on', DEVICE_PROPERTY_SET_NODE_TYPE, 520, 0, { writes: [{ ...output, value: true }] }),
				node('press', DEVICE_BUTTON_PRESSED_NODE_TYPE, 0, 200, {
					...target('button:left', 'event'),
					events: ['press'],
				}),
				node('off', DEVICE_PROPERTY_SET_NODE_TYPE, 260, 200, { writes: [{ ...output, value: false }] }),
			],
			edges: [edge('near', 'out', 'dark'), edge('dark', 'yes', 'on'), edge('press', 'out', 'off')],
		},
	};
}
