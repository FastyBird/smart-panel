import { describe, expect, it } from 'vitest';

import type { IDisplayRes } from './displays.store.types';
import { transformDisplayResponse, transformDisplayUpdateRequest } from './displays.transformers';

const response = (data: Record<string, unknown> = {}): IDisplayRes =>
	({
		id: '00000000-0000-4000-8000-00000000d001',
		mac_address: 'aa:bb:cc:dd:ee:ff',
		version: '1.0.0',
		created_at: '2026-12-01T10:00:00Z',
		...data,
	}) as unknown as IDisplayRes;

describe('Displays transformers', () => {
	describe('doorbell overlay', () => {
		it.each([true, false])('reads %s from the response', (value) => {
			expect(transformDisplayResponse(response({ doorbell_overlay: value })).doorbellOverlay).toBe(value);
		});

		it('counts a missing value as on, for a backend that does not know the setting', () => {
			expect(transformDisplayResponse(response()).doorbellOverlay).toBe(true);
		});

		it.each([true, false])('sends %s in the update request', (value) => {
			expect(transformDisplayUpdateRequest({ doorbellOverlay: value }).doorbell_overlay).toBe(value);
		});

		it('leaves the setting out of an update that does not change it', () => {
			expect(transformDisplayUpdateRequest({ name: 'Kitchen' }).doorbell_overlay).toBeUndefined();
		});
	});
});
