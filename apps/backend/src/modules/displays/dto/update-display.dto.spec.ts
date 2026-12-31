import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { ReqUpdateDisplayDto } from './update-display.dto';

// Same options as the global pipe registered in main.ts.
const pipe = new ValidationPipe({
	transform: true,
	whitelist: true,
	forbidNonWhitelisted: true,
	transformOptions: { enableImplicitConversion: true },
});

const transformRequest = (data: unknown): Promise<ReqUpdateDisplayDto> =>
	pipe.transform({ data }, { type: 'body', metatype: ReqUpdateDisplayDto });

describe('ReqUpdateDisplayDto', () => {
	describe.each(['brightness', 'speaker_volume', 'microphone_volume'] as const)('%s', (field) => {
		it('rounds legacy percentages only within the supported range', async () => {
			for (const value of [0, 0.1, 21.49, 37.5, 99.9, 100]) {
				expect((await transformRequest({ [field]: value })).data[field]).toBe(Math.round(value));
			}
			expect((await transformRequest({ [field]: null })).data[field]).toBeUndefined();
			expect((await transformRequest({})).data[field]).toBeUndefined();
		});

		it.each([-0.01, 100.01, '45', false, NaN, Infinity])('refuses %p before rounding', async (value) => {
			await expect(transformRequest({ [field]: value })).rejects.toThrow(BadRequestException);
		});
	});

	describe('doorbell_overlay', () => {
		it.each([true, false])('accepts %s', async (value) => {
			const request = await transformRequest({ doorbell_overlay: value });

			expect(request.data.doorbell_overlay).toBe(value);
		});

		it.each(['false', 'true', 0, 1])('refuses %p, which is not a boolean', async (value) => {
			await expect(transformRequest({ doorbell_overlay: value })).rejects.toThrow(BadRequestException);
		});

		it.each([{ doorbell_overlay: null }, {}])('counts %p as not sent', async (data) => {
			const request = await transformRequest(data);

			expect(request.data.doorbell_overlay).toBeUndefined();
		});
	});
});
