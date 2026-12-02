import { Expose } from 'class-transformer';
import { IsOptional, IsString, IsUrl, Matches } from 'class-validator';

import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';

import { UpdatePluginConfigDto } from '@fastybird/smart-panel-backend';

import { EXAMPLE_EXTENSION_PLUGIN_NAME } from '../example-extension.constants.js';

@ApiSchema({ name: 'ExampleExtensionPluginDataUpdateConfig' })
export class ExampleExtensionUpdateConfigDto extends UpdatePluginConfigDto {
	@ApiProperty({
		description: 'Plugin type',
		type: 'string',
		example: EXAMPLE_EXTENSION_PLUGIN_NAME,
	})
	@Expose()
	@IsString({ message: '[{"field":"type","reason":"Type must be a valid string."}]' })
	declare type: typeof EXAMPLE_EXTENSION_PLUGIN_NAME;

	@ApiPropertyOptional({
		description: 'Address of the service the example connects to. Send null to clear it.',
		type: 'string',
		nullable: true,
		example: 'https://example.com/api',
	})
	@Expose()
	@IsOptional()
	@IsUrl({ require_tld: false }, { message: '[{"field":"endpoint","reason":"Endpoint must be a valid URL."}]' })
	endpoint?: string | null;

	@ApiPropertyOptional({
		description: 'Replacement example API token. Omit to preserve the stored token or send null to clear it.',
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
