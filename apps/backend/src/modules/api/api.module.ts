import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService as NestConfigService } from '@nestjs/config';
import { APP_INTERCEPTOR } from '@nestjs/core';

import { createExtensionLogger } from '../../common/logger';
import { getEnvValue } from '../../common/utils/config.utils';
import { StatsRegistryService } from '../stats/services/stats-registry.service';
import { StatsModule } from '../stats/stats.module';
import { StorageService } from '../storage/services/storage.service';
import { StorageModule } from '../storage/storage.module';
import { SwaggerModelsRegistryService } from '../swagger/services/swagger-models-registry.service';

import {
	API_MODULE_NAME,
	ApiStatsStorageSchema,
	ENV_TRUSTED_PROXY_SOURCE_ID,
	TRUSTED_PROXIES_ENV_KEY,
} from './api.constants';
import { API_SWAGGER_EXTRA_MODELS } from './api.openapi';
import { ApiMetricsInterceptor } from './interceptors/api-metrics.interceptor';
import { LocationReplaceInterceptor } from './interceptors/location-replace.interceptor';
import { OpenApiResponseInterceptor } from './interceptors/open-api-response.interceptor';
import { TransformResponseInterceptor } from './interceptors/transform-response.interceptor';
import { ApiStatsProvider } from './providers/api-stats.provider';
import { AdminFrameAncestorsService } from './services/admin-frame-ancestors.service';
import { AllowedOriginService } from './services/allowed-origin.service';
import { ApiMetricsService } from './services/api-metrics.service';
import { ClientAddressService } from './services/client-address.service';
import { TrustedProxyRegistryService } from './services/trusted-proxy-registry.service';
import { isValidTrustedProxyEntry } from './utils/ip-match.utils';

@Module({
	imports: [ConfigModule, StatsModule, StorageModule],
	providers: [
		ApiStatsProvider,
		ApiMetricsService,
		TrustedProxyRegistryService,
		ClientAddressService,
		AllowedOriginService,
		AdminFrameAncestorsService,
		{ provide: APP_INTERCEPTOR, useClass: OpenApiResponseInterceptor },
		{ provide: APP_INTERCEPTOR, useClass: TransformResponseInterceptor },
		{ provide: APP_INTERCEPTOR, useClass: LocationReplaceInterceptor },
		{ provide: APP_INTERCEPTOR, useClass: ApiMetricsInterceptor },
	],
	exports: [TrustedProxyRegistryService, ClientAddressService, AllowedOriginService, AdminFrameAncestorsService],
})
export class ApiModule {
	private readonly logger = createExtensionLogger(API_MODULE_NAME, 'ApiModule');

	// `readEnvTrustedProxies` runs on every `isTrusted()` check (the source
	// is registered with a live `addresses()` getter, not a one-time
	// snapshot), so track which malformed values have already been warned
	// about to log each one once rather than once per request.
	private readonly warnedInvalidTrustedProxies = new Set<string>();

	constructor(
		private readonly apiStatsProvider: ApiStatsProvider,
		private readonly statsRegistryService: StatsRegistryService,
		private readonly storageService: StorageService,
		private readonly swaggerRegistry: SwaggerModelsRegistryService,
		private readonly trustedProxyRegistry: TrustedProxyRegistryService,
		private readonly nestConfigService: NestConfigService,
		private readonly allowedOriginService: AllowedOriginService,
		private readonly adminFrameAncestorsService: AdminFrameAncestorsService,
	) {}

	onModuleInit() {
		this.storageService.registerSchema(ApiStatsStorageSchema);

		this.statsRegistryService.register(API_MODULE_NAME, this.apiStatsProvider);

		for (const model of API_SWAGGER_EXTRA_MODELS) {
			this.swaggerRegistry.register(model);
		}

		// Operators behind an existing reverse proxy can opt in before RA-2
		// (the `remote-access` module) contributes providers' own proxy
		// addresses through the same registry.
		this.trustedProxyRegistry.register({
			id: ENV_TRUSTED_PROXY_SOURCE_ID,
			addresses: () => this.readEnvTrustedProxies(),
		});

		// Evaluate once, eagerly, right here: `readEnvTrustedProxies` neither
		// throws nor touches the database, and doing this now means a
		// malformed entry is warned about at startup instead of silently
		// waiting for the first request to trigger the registered source's
		// lazy `addresses()` getter above. `warnedInvalidTrustedProxies`
		// still guards against a second warning when that getter is later
		// called per-request.
		this.readEnvTrustedProxies();

		// Parse `FB_CORS_ORIGIN` now so malformed entries are warned about at
		// startup rather than on the first cross-origin request.
		this.allowedOriginService.getConfiguredOrigins();

		// Same for `FB_ADMIN_FRAME_ANCESTORS`.
		this.adminFrameAncestorsService.getAncestors();
	}

	private readEnvTrustedProxies(): string[] {
		const configured = getEnvValue<string>(this.nestConfigService, TRUSTED_PROXIES_ENV_KEY, '');

		const entries = configured
			.split(',')
			.map((value) => value.trim())
			.filter((value) => value.length > 0);

		const valid: string[] = [];

		for (const entry of entries) {
			if (isValidTrustedProxyEntry(entry)) {
				valid.push(entry);

				continue;
			}

			if (!this.warnedInvalidTrustedProxies.has(entry)) {
				this.warnedInvalidTrustedProxies.add(entry);
				this.logger.warn(`Ignoring malformed ${TRUSTED_PROXIES_ENV_KEY} entry (not a valid IP or CIDR): "${entry}"`);
			}
		}

		return valid;
	}
}
