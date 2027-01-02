import { effectScope, nextTick, shallowRef } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { RouteNames } from '../devices.constants';
import type { IChannel } from '../store/channels.store.types';
import type { IDevice } from '../store/devices.store.types';

import { useManagedDisplayRedirect } from './useManagedDisplayRedirect';

const replace = vi.fn();
vi.mock('vue-router', () => ({ useRouter: () => ({ replace }) }));

describe('managed display drawer routes', () => {
	it('redirects direct edit and control bookmarks as soon as the owner loads', async () => {
		const scope = effectScope();
		const record = shallowRef<IDevice | IChannel | null>(null);
		const managed = scope.run(() => useManagedDisplayRedirect(() => record.value));
		record.value = { type: 'ordinary', id: 'a' } as IDevice;
		await nextTick();
		expect(managed?.value).toBe(false);
		expect(replace).not.toHaveBeenCalled();
		record.value = { type: 'devices-display', id: 'channel', device: 'panel' } as IChannel;
		await nextTick();
		expect(managed?.value).toBe(true);
		expect(replace).toHaveBeenCalledWith({ name: RouteNames.DEVICE, params: { id: 'panel' } });
		scope.run(() => useManagedDisplayRedirect(() => ({ type: 'devices-display', id: 'second' }) as IDevice));
		expect(replace).toHaveBeenLastCalledWith({ name: RouteNames.DEVICE, params: { id: 'second' } });
		scope.stop();
	});
});
