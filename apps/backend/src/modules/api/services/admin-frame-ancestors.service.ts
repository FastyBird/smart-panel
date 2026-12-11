import { Injectable } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';

import { createExtensionLogger } from '../../../common/logger';
import { getEnvValue } from '../../../common/utils/config.utils';
import { ADMIN_FRAME_ANCESTORS_ENV_KEY, API_MODULE_NAME } from '../api.constants';
import { normalizeOrigin } from '../utils/origin.utils';

/** CSP source for "the admin's own origin". */
const SELF_SOURCE = "'self'";

/**
 * A normalised origin that is also a safe CSP source expression: lower-case DNS name or bracketed IPv6 literal and
 * an optional port. `normalizeOrigin` alone admits hosts such as `example.com;script-src`, harmless for exact
 * origin matching but a directive injection inside a header value.
 */
const CSP_SOURCE_ORIGIN = /^https?:\/\/(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:.]+\])(?::\d{1,5})?$/;

/**
 * Which pages may frame the admin (`FB_ADMIN_FRAME_ANCESTORS`), the clickjacking control that replaces
 * `X-Frame-Options`. Embedding is off by default: with the setting empty only the admin itself may frame it, exactly
 * what `X-Frame-Options: SAMEORIGIN` did before. Each entry must be a bare `http(s)://host[:port]` origin; anything
 * else (`*`, `null`, paths, wildcards) is ignored with a warning, so no input can widen the policy or reach the
 * header unnormalised.
 */
@Injectable()
export class AdminFrameAncestorsService {
	private readonly logger = createExtensionLogger(API_MODULE_NAME, 'AdminFrameAncestorsService');

	private ancestors: string[] | null = null;

	constructor(private readonly nestConfigService: NestConfigService) {}

	/** The normalised origins allowed to frame the admin, besides the admin itself. */
	getAncestors(): string[] {
		if (this.ancestors === null) {
			this.ancestors = this.readAncestors();
		}

		return [...this.ancestors];
	}

	/** `true` when at least one other origin may frame the admin. */
	isEmbeddingEnabled(): boolean {
		return this.getAncestors().length > 0;
	}

	/**
	 * The `frame-ancestors` directive for a response: the allowlist for the admin's HTML, `'self'` for everything
	 * else (API responses, the OAuth callback and other HTML the backend renders itself).
	 */
	frameAncestorsDirective(adminHtml: boolean): string {
		const sources = adminHtml ? [SELF_SOURCE, ...this.getAncestors()] : [SELF_SOURCE];

		return `frame-ancestors ${sources.join(' ')}`;
	}

	private readAncestors(): string[] {
		const raw = getEnvValue<string>(this.nestConfigService, ADMIN_FRAME_ANCESTORS_ENV_KEY, '');
		const ancestors = new Set<string>();

		for (const entry of raw.split(/[\s,]+/)) {
			if (entry === '') {
				continue;
			}

			const origin = normalizeOrigin(entry);

			if (origin === null || !CSP_SOURCE_ORIGIN.test(origin)) {
				this.logger.warn(
					`Ignoring malformed ${ADMIN_FRAME_ANCESTORS_ENV_KEY} entry (expected scheme://host[:port]): "${entry}"`,
				);

				continue;
			}

			ancestors.add(origin);
		}

		if (ancestors.size > 0) {
			this.logger.log(`The admin may be framed by: ${[...ancestors].join(', ')}`);
		}

		return [...ancestors];
	}
}
