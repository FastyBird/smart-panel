import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { API_PREFIX, MODULES_PREFIX } from '../../../app.constants';
import { AllowedOriginContext, AllowedOriginService } from '../../api/services/allowed-origin.service';
import { ConfigService } from '../../config/services/config.service';
import { MCP_MODULE_NAME, MCP_MODULE_PREFIX } from '../mcp.constants';
import { McpConfigModel } from '../models/config.model';

const MCP_ENDPOINT_PATH = `/${API_PREFIX}/v1/${MODULES_PREFIX}/${MCP_MODULE_PREFIX}`;

/**
 * Lets the browser origins the MCP module already admits (`allowed_origins`
 * and the `oauth_public_base_url` origin, see `McpPolicyService`) read MCP
 * endpoint responses cross-origin. Scoped to the MCP endpoint path only, so
 * these origins gain nothing on the rest of the API. Contributes nothing
 * while the endpoint is disabled or the config cannot be read.
 */
@Injectable()
export class McpAllowedOriginContributionService implements OnModuleInit, OnModuleDestroy {
	constructor(
		private readonly allowedOriginService: AllowedOriginService,
		private readonly configService: ConfigService,
	) {}

	onModuleInit(): void {
		this.allowedOriginService.register({
			id: MCP_MODULE_NAME,
			origins: (context) => this.origins(context),
		});
	}

	onModuleDestroy(): void {
		this.allowedOriginService.unregister(MCP_MODULE_NAME);
	}

	origins(context: AllowedOriginContext): string[] {
		if (context.path !== MCP_ENDPOINT_PATH && context.path !== `${MCP_ENDPOINT_PATH}/`) {
			return [];
		}

		let config: McpConfigModel;

		try {
			config = this.configService.getModuleConfig<McpConfigModel>(MCP_MODULE_NAME);
		} catch {
			return [];
		}

		if (!config.enabled) {
			return [];
		}

		const origins = [...config.allowedOrigins];

		if (config.oauthPublicBaseUrl) {
			try {
				origins.push(new URL(config.oauthPublicBaseUrl).origin);
			} catch {
				// An unparsable base URL contributes nothing.
			}
		}

		return origins;
	}
}
