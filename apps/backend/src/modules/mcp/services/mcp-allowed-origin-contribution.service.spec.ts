/*
eslint-disable @typescript-eslint/unbound-method
*/
/*
Reason: asserting on jest mocks read off a mocked service object.
*/
import { AllowedOriginService } from '../../api/services/allowed-origin.service';
import { ConfigService } from '../../config/services/config.service';
import { McpConfigModel } from '../models/config.model';

import { McpAllowedOriginContributionService } from './mcp-allowed-origin-contribution.service';

describe('McpAllowedOriginContributionService', () => {
	const allowedOriginService = { register: jest.fn(), unregister: jest.fn() } as unknown as AllowedOriginService;

	const build = (config: Partial<McpConfigModel> | Error) =>
		new McpAllowedOriginContributionService(allowedOriginService, {
			getModuleConfig: () => {
				if (config instanceof Error) {
					throw config;
				}

				return config;
			},
		} as unknown as ConfigService);

	const config: Partial<McpConfigModel> = {
		enabled: true,
		allowedOrigins: ['https://inspector.example'],
		oauthPublicBaseUrl: 'https://mcp.example.com/base',
	};

	it('contributes allowed_origins and the OAuth public origin on the MCP endpoint', () => {
		expect(build(config).origins({ path: '/api/v1/modules/mcp' })).toEqual([
			'https://inspector.example',
			'https://mcp.example.com',
		]);
		expect(build(config).origins({ path: '/api/v1/modules/mcp/' })).toHaveLength(2);
	});

	it('contributes nothing elsewhere in the API', () => {
		expect(build(config).origins({ path: '/api/v1/modules/devices/devices' })).toEqual([]);
		expect(build(config).origins({ path: '/api/v1/modules/mcp/clients' })).toEqual([]);
	});

	it('contributes nothing when the endpoint is disabled or the config is unreadable', () => {
		expect(build({ ...config, enabled: false }).origins({ path: '/api/v1/modules/mcp' })).toEqual([]);
		expect(build(new Error('missing')).origins({ path: '/api/v1/modules/mcp' })).toEqual([]);
	});

	it('registers its source', () => {
		build(config).onModuleInit();

		expect(allowedOriginService.register).toHaveBeenCalledWith(expect.objectContaining({ id: 'mcp-module' }));
	});
});
