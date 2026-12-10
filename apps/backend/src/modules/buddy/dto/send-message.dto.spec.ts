import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { SendMessageDto } from './send-message.dto';

describe('SendMessageDto', () => {
	function toDto(content: unknown): SendMessageDto {
		return plainToInstance(
			SendMessageDto,
			{ content },
			{ enableImplicitConversion: false, excludeExtraneousValues: true },
		);
	}

	it('should accept a normal message', async () => {
		const dto = toDto('Turn on the lights');
		const errors = await validate(dto, { whitelist: true });

		expect(errors).toHaveLength(0);
		expect(dto.content).toBe('Turn on the lights');
	});

	it('should trim whitespace from message content', async () => {
		const dto = toDto('  hello  ');
		const errors = await validate(dto, { whitelist: true });

		expect(errors).toHaveLength(0);
		expect(dto.content).toBe('hello');
	});

	it('should reject whitespace-only message', async () => {
		const dto = toDto('   ');
		const errors = await validate(dto, { whitelist: true });

		expect(errors.length).toBeGreaterThan(0);
		expect(errors[0].property).toBe('content');
	});

	it('should reject empty string', async () => {
		const dto = toDto('');
		const errors = await validate(dto, { whitelist: true });

		expect(errors.length).toBeGreaterThan(0);
	});

	it('should reject missing content', async () => {
		const dto = toDto(undefined);
		const errors = await validate(dto, { whitelist: true });

		expect(errors.length).toBeGreaterThan(0);
	});

	describe('idempotency key', () => {
		const key = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

		function toKeyedDto(idempotencyKey: unknown): SendMessageDto {
			return plainToInstance(
				SendMessageDto,
				{ content: 'hi', idempotency_key: idempotencyKey },
				{ enableImplicitConversion: false, excludeExtraneousValues: true },
			);
		}

		it('accepts a message without an idempotency key', async () => {
			const dto = toDto('hi');
			const errors = await validate(dto, { whitelist: true });

			expect(errors).toHaveLength(0);
			expect(dto.idempotencyKey).toBeUndefined();
		});

		it('maps idempotency_key to idempotencyKey', async () => {
			const dto = toKeyedDto(key);
			const errors = await validate(dto, { whitelist: true });

			expect(errors).toHaveLength(0);
			expect(dto.idempotencyKey).toBe(key);
		});

		it('rejects an idempotency key that is not a UUID v4', async () => {
			const errors = await validate(toKeyedDto('abc'), { whitelist: true });

			expect(errors).toHaveLength(1);
			expect(errors[0].property).toBe('idempotencyKey');
		});

		it('rejects a null idempotency key', async () => {
			const errors = await validate(toKeyedDto(null), { whitelist: true });

			expect(errors).toHaveLength(1);
			expect(errors[0].property).toBe('idempotencyKey');
		});
	});
});
