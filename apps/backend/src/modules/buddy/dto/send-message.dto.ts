import { Expose, Transform, Type } from 'class-transformer';
import {
	IsDefined,
	IsNotEmpty,
	IsObject,
	IsString,
	IsUUID,
	MaxLength,
	ValidateIf,
	ValidateNested,
} from 'class-validator';

import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';

@ApiSchema({ name: 'BuddyModuleSendMessage' })
export class SendMessageDto {
	@ApiProperty({
		description: 'The message content to send to the buddy',
		type: 'string',
		example: "What's the temperature in the bedroom?",
	})
	@Expose()
	@Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
	@IsNotEmpty({ message: '[{"field":"content","reason":"Message content cannot be empty."}]' })
	@IsString({ message: '[{"field":"content","reason":"Message content must be a valid string."}]' })
	@MaxLength(10000, { message: '[{"field":"content","reason":"Message content must not exceed 10000 characters."}]' })
	content: string;

	@ApiPropertyOptional({
		name: 'idempotency_key',
		description:
			'Client-generated UUID v4. A repeated send with the same key returns the stored reply, 409 while the first send is still running, or the status of its failure. Keys expire after 24 hours.',
		type: 'string',
		format: 'uuid',
	})
	@Expose({ name: 'idempotency_key' })
	// Only a missing key is optional: IsOptional would let null through to the ledger's primary key
	@ValidateIf((_, value) => value !== undefined)
	@IsUUID('4', { message: '[{"field":"idempotency_key","reason":"Idempotency key must be a valid UUID v4."}]' })
	idempotencyKey?: string;
}

@ApiSchema({ name: 'BuddyModuleReqSendMessage' })
export class ReqSendMessageDto {
	@ApiProperty({ description: 'Message data', type: () => SendMessageDto })
	@Expose()
	@IsDefined({ message: '[{"field":"data","reason":"Message data is required."}]' })
	@IsObject({ message: '[{"field":"data","reason":"Message data must be an object."}]' })
	@ValidateNested()
	@Type(() => SendMessageDto)
	data: SendMessageDto;
}
