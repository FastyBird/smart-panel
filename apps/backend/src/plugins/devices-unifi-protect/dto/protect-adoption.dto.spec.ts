import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { ProtectAdoptDeviceDto } from './protect-adoption.dto';

const build = (extra: Record<string, unknown> = {}): ProtectAdoptDeviceDto =>
	plainToInstance(ProtectAdoptDeviceDto, { device_id: '600cefafd5f365d6f83c4ef3', model_key: 'sensor', ...extra });

describe('Protect adoption DTO', () => {
	it('accepts a request without space_id and with a v4 uuid', async () => {
		expect(await validate(build())).toEqual([]);

		const withSpace = build({ space_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' });

		expect(withSpace.spaceId).toBe('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
		expect(await validate(withSpace)).toEqual([]);
	});

	it('treats a null space_id as omitted', async () => {
		const withNull = build({ space_id: null });

		expect(withNull.spaceId).toBeUndefined();
		expect(await validate(withNull)).toEqual([]);
	});

	it('rejects a space_id that is not a uuid with the space_id field message', async () => {
		const errors = await validate(build({ space_id: 'not-a-uuid' }));

		expect(errors).toHaveLength(1);
		expect(JSON.stringify(errors)).toContain('Space id must be a valid UUID');
	});
});
