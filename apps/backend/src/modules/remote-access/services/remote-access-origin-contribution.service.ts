import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger';
import { AllowedOriginService } from '../../api/services/allowed-origin.service';
import { REMOTE_ACCESS_MODULE_NAME } from '../remote-access.constants';

import { RemoteAccessUrlService } from './remote-access-url.service';

/**
 * Contributes this installation's own URLs (the internal URL and every
 * external endpoint of the URL registry: the manual `external_url` and each
 * connected provider's endpoints) to `AllowedOriginService`, so the admin
 * opened through any of them may call the API and websocket even when the
 * tunnel or proxy in between does not preserve `Host` (or is not trusted
 * for `X-Forwarded-Host`), which the same-origin check alone would need.
 *
 * Read live through `RemoteAccessUrlService.getUrls()`, which is synchronous
 * and only consulted for requests that are not already same-origin or listed
 * in `FB_CORS_ORIGIN`. A failing read contributes nothing (fail closed).
 */
@Injectable()
export class RemoteAccessOriginContributionService implements OnModuleInit, OnModuleDestroy {
	private readonly logger = createExtensionLogger(REMOTE_ACCESS_MODULE_NAME, 'RemoteAccessOriginContributionService');

	private lastErrorMessage: string | null = null;

	constructor(
		private readonly allowedOriginService: AllowedOriginService,
		private readonly urlService: RemoteAccessUrlService,
	) {}

	onModuleInit(): void {
		this.allowedOriginService.register({
			id: REMOTE_ACCESS_MODULE_NAME,
			origins: () => this.origins(),
		});
	}

	onModuleDestroy(): void {
		this.allowedOriginService.unregister(REMOTE_ACCESS_MODULE_NAME);
	}

	origins(): string[] {
		try {
			const urls = this.urlService.getUrls();

			this.lastErrorMessage = null;

			return [urls.internal, ...urls.external.map((endpoint) => endpoint.url)];
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);

			if (message !== this.lastErrorMessage) {
				this.lastErrorMessage = message;
				this.logger.warn(`Remote access URLs unavailable for the CORS allowlist: ${message}`);
			}

			return [];
		}
	}
}
