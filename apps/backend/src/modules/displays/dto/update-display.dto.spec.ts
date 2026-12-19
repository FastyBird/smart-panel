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
