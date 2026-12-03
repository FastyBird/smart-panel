import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';

import { ConfigService, Roles, UserRole } from '@fastybird/smart-panel-backend';

import { testExampleConnection } from './connection-test.js';
import { ExampleExtensionTestConnectionRequestDto } from './dto/test-connection.dto.js';
import { EXAMPLE_EXTENSION_PLUGIN_NAME } from './example-extension.constants.js';
import type { ExampleExtensionConfigModel } from './models/config.model.js';
import { ExampleExtensionTestConnectionModel } from './models/test-connection.model.js';

@ApiExcludeController()
@Controller()
export class ExampleController {
	constructor(private readonly configService: ConfigService) {}

	@Get('status')
	getStatus() {
		return {
			name: 'Example Extension',
			ok: true,
			timestamp: new Date().toISOString(),
		};
	}

	// Backs the settings form's <test-connection>: it tests what the form shows, saved or not. Admins only, as it
	// makes a request from the server and can use the stored token
	@Post('test-connection')
	@HttpCode(200)
	@Roles(UserRole.OWNER, UserRole.ADMIN)
	async testConnection(@Body() body: ExampleExtensionTestConnectionRequestDto): Promise<ExampleExtensionTestConnectionModel> {
		const stored = this.configService.getPluginConfig<ExampleExtensionConfigModel>(EXAMPLE_EXTENSION_PLUGIN_NAME);

		const result = await testExampleConnection(
			{ endpoint: body.data.endpoint, apiToken: body.data.apiToken },
			{ endpoint: stored.endpoint, apiToken: stored.apiToken },
		);

		return Object.assign(new ExampleExtensionTestConnectionModel(), result);
	}
}
