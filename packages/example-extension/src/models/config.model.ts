import { Expose } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, IsUrl, Matches, ValidateIf } from 'class-validator';

import { ApiProperty, ApiSchema } from '@nestjs/swagger';

import { PluginConfigModel } from '@fastybird/smart-panel-backend';

import { EXAMPLE_EXTENSION_PLUGIN_NAME } from '../example-extension.constants.js';

@ApiSchema({ name: 'ExampleExtensionPluginDataConfig' })
export class ExampleExtensionConfigModel extends PluginConfigModel {
	@ApiProperty({
		description: 'Plugin type',
		type: 'string',
		example: EXAMPLE_EXTENSION_PLUGIN_NAME,
	})
	@Expose()
	@IsString()
	type: string = EXAMPLE_EXTENSION_PLUGIN_NAME;

	@ApiProperty({
		description: 'Whether the plugin is enabled',
		type: 'boolean',
		example: true,
	})
	@Expose()
	@IsBoolean()
	enabled: boolean = false;

	@ApiProperty({
		description: 'Address of the service the example connects to',
		type: 'string',
		nullable: true,
		example: 'https://example.com/api',
	})
	@Expose()
	@IsOptional()
	@IsUrl({ require_tld: false })
	endpoint: string | null = null;

	@ApiProperty({
		description: 'Example API token. This value is accepted on write and never returned.',
		writeOnly: true,
		nullable: true,
		name: 'api_token',
	})
	@Expose({ name: 'api_token' })
	@ValidateIf((config: ExampleExtensionConfigModel) => config.apiToken !== null)
	@IsNotEmpty()
	@IsString()
	@Matches(/\S/)
	apiToken: string | null = null;

	@ApiProperty({
		description: 'Whether an example API token is configured',
		name: 'api_token_configured',
	})
	@Expose({ name: 'api_token_configured' })
	@IsOptional()
	@IsBoolean()
	apiTokenConfigured?: boolean;
}
