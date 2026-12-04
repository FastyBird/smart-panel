import { Expose, Type } from 'class-transformer';
import { IsDefined, IsObject, IsOptional, IsString, IsUrl, Matches, ValidateNested } from 'class-validator';

import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';

@ApiSchema({ name: 'ExampleExtensionTestConnection' })
export class ExampleExtensionTestConnectionDto {
	@ApiProperty({
		description: 'Endpoint to test, as the form shows it (saved or not)',
		type: 'string',
		example: 'https://example.com/api',
	})
	@Expose()
	@IsDefined({ message: '[{"field":"endpoint","reason":"Endpoint is required."}]' })
	@IsUrl({ require_tld: false }, { message: '[{"field":"endpoint","reason":"Endpoint must be a valid URL."}]' })
	endpoint: string;

	@ApiPropertyOptional({
		description:
			'Token typed in the form. Omit it to use the stored token, which is sent only to the stored endpoint; null tests without a token.',
		writeOnly: true,
		nullable: true,
		name: 'api_token',
	})
	@Expose({ name: 'api_token' })
	@IsOptional()
	@IsString({ message: '[{"field":"api_token","reason":"API token must be a valid string."}]' })
	@Matches(/\S/, { message: '[{"field":"api_token","reason":"API token must contain a non-whitespace character."}]' })
	apiToken?: string | null;
}

@ApiSchema({ name: 'ExampleExtensionReqTestConnection' })
export class ExampleExtensionTestConnectionRequestDto {
	@ApiProperty({ description: 'Connection to test', type: () => ExampleExtensionTestConnectionDto })
	@Expose()
	@IsDefined({ message: '[{"field":"data","reason":"Connection test data is required."}]' })
	@IsObject({ message: '[{"field":"data","reason":"Connection test data must be an object."}]' })
	@ValidateNested()
	@Type(() => ExampleExtensionTestConnectionDto)
	data: ExampleExtensionTestConnectionDto;
}
