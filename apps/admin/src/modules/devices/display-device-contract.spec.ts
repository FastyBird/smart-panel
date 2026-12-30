import { describe, expect, it } from 'vitest';

import fixtures from '../../../../../spec/devices/fixtures/registered-displays.json';
import { DevicesModuleChannelCategory, DevicesModuleChannelPropertyCategory, DevicesModuleDeviceCategory } from '../../openapi.constants';

import {
	channelChannelsPropertiesSpecificationMappers,
	deviceChannelsSpecificationMappers,
	deviceChannelsSpecificationOrder,
	getChannelPropertySpecification,
} from './devices.mapping';
import { locales } from './locales';

describe('registered display mappings', () => {
	it.each(fixtures)('resolves $name through the API enums and device specification', ({ category, channels }) => {
		expect(Object.values(DevicesModuleDeviceCategory)).toContain(category);
		const device = deviceChannelsSpecificationMappers[category];
		const categories = channels.map((channel) => channel.category);

		expect(categories).toEqual(expect.arrayContaining(device.required));

		for (const channel of channels) {
			const key = channel.category as DevicesModuleChannelCategory;

			expect(Object.values(DevicesModuleChannelCategory)).toContain(key);
			expect(deviceChannelsSpecificationOrder[category]).toContain(key);
			if (categories.indexOf(key) !== categories.lastIndexOf(key)) expect(device.multiple).toContain(key);

			const spec = channelChannelsPropertiesSpecificationMappers[key];
			expect(Object.keys(channel.properties)).toEqual(expect.arrayContaining(spec.required));

			for (const [property, mode] of Object.entries(channel.properties)) {
				const id = property as DevicesModuleChannelPropertyCategory;
				expect(Object.values(DevicesModuleChannelPropertyCategory)).toContain(id);
				const metadata = getChannelPropertySpecification(key, id);
				expect(metadata).toBeDefined();
				const permissions = category === 'display' ? device.propertyPermissions[key]?.[id] : metadata?.permissions;
				expect(permissions).toContain(mode);
			}
		}
	});

	it.each(Object.entries(locales))('names the new categories in %s', (_, messages) => {
		expect(messages).toHaveProperty('categories.devices.display');
		for (const category of ['screen', 'proximity', 'diagnostic_temperature']) {
			expect(messages).toHaveProperty(`categories.channels.${category}`);
			expect(messages).toHaveProperty(`texts.channels.description.${category}`);
		}
	});
});
