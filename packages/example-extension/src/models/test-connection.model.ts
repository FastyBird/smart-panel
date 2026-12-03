import { Expose } from 'class-transformer';

import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';

import type { ExampleConnectionTestFailure } from '../connection-test.js';

@ApiSchema({ name: 'ExampleExtensionDataTestConnection' })
export class ExampleExtensionTestConnectionModel {
	@ApiProperty({ description: 'Whether the endpoint answered with a success status' })
	@Expose()
	ok: boolean;

	@ApiPropertyOptional({
		description: 'Why the test failed',
		enum: ['no_endpoint', 'token_required', 'insecure', 'blocked', 'unreachable', 'rejected'],
	})
	@Expose()
	reason?: ExampleConnectionTestFailure;

	@ApiPropertyOptional({ description: "The endpoint's HTTP status, when it answered" })
	@Expose()
	status?: number;
}
