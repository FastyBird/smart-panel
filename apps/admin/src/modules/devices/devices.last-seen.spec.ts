import { describe, expect, it } from 'vitest';

import { DevicesModuleDeviceConnectionStatus } from '../../openapi.constants';

import { deviceLastSeen } from './devices.last-seen';

describe('deviceLastSeen', () => {
	const changed = new Date('2026-12-08T10:00:00Z');

	it('is now while the device is online', () => {
		expect(deviceLastSeen({ enabled: true, status: { online: true, status: DevicesModuleDeviceConnectionStatus.connected, lastChanged: changed } })).toBe(
			'now'
		);
	});

	it('is the last state change while the device is offline', () => {
		expect(deviceLastSeen({ enabled: true, status: { online: false, status: DevicesModuleDeviceConnectionStatus.lost, lastChanged: changed } })).toBe(
			changed
		);
	});

	it('is unknown when the state never changed', () => {
		expect(
			deviceLastSeen({ enabled: true, status: { online: false, status: DevicesModuleDeviceConnectionStatus.unknown, lastChanged: null } })
		).toBeNull();
	});

	it('is unknown for a disabled device', () => {
		expect(deviceLastSeen({ enabled: false, status: { online: true, status: DevicesModuleDeviceConnectionStatus.connected, lastChanged: changed } })).toBeNull();
	});
});
