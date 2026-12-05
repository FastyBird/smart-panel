import { Inject, Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';

import { createExtensionLogger } from '../../../common/logger';
import { getEnvValue } from '../../../common/utils/config.utils';
import { ConfigService } from '../../../modules/config/services/config.service';
import { SystemConfigModel } from '../../../modules/system/models/config.model';
import { SYSTEM_MODULE_NAME } from '../../../modules/system/system.constants';
import { DEVICES_UNIFI_PROTECT_PLUGIN_NAME } from '../devices-unifi-protect.constants';

import {
	PROTECT_STARTUP_DISCOVERY_DELAY_MS,
	PROTECT_STARTUP_DISCOVERY_OPTIONS,
	ProtectDiscoveryStatus,
} from './protect-discovery.constants';
import { ProtectDiscoveryService } from './protect-discovery.service';

export interface ProtectStartupDiscoveryOptions {
	enabled: boolean;
	delayMs: number;
}

/** The startup scan is off in the CLI and under Jest, so those runtimes stay free of sockets. */
export const createProtectStartupDiscoveryOptions = (
	nestConfig: NestConfigService,
): ProtectStartupDiscoveryOptions => ({
	enabled:
		getEnvValue<string | null>(nestConfig, 'FB_CLI', null) !== 'on' &&
		getEnvValue<string | null>(nestConfig, 'NODE_ENV', null) !== 'test',
	delayMs: PROTECT_STARTUP_DISCOVERY_DELAY_MS,
});

const errorName = (error: unknown): string => (error instanceof Error ? error.name : 'unknown');

/**
 * Runs one background discovery scan shortly after startup while onboarding is pending, so the onboarding step can
 * pre-tick UniFi Protect. Startup never waits for the scan. Logs carry only counts, failure codes and error classes.
 */
@Injectable()
export class ProtectStartupDiscoveryService implements OnApplicationBootstrap, OnModuleDestroy {
	private readonly logger = createExtensionLogger(DEVICES_UNIFI_PROTECT_PLUGIN_NAME, 'ProtectStartupDiscoveryService');
	private timer: NodeJS.Timeout | null = null;
	private destroyed = false;

	constructor(
		@Inject(PROTECT_STARTUP_DISCOVERY_OPTIONS) private readonly options: ProtectStartupDiscoveryOptions,
		private readonly discovery: ProtectDiscoveryService,
		private readonly configService: ConfigService,
	) {}

	onApplicationBootstrap(): void {
		if (!this.options.enabled || this.destroyed || this.timer !== null) {
			if (!this.options.enabled) {
				this.logger.debug('UniFi Protect startup discovery is disabled in this runtime');
			}

			return;
		}

		try {
			const config = this.configService.getModuleConfig<SystemConfigModel>(SYSTEM_MODULE_NAME);

			if (config.onboardingCompleted) {
				this.logger.debug('UniFi Protect startup discovery skipped: onboarding is completed');

				return;
			}
		} catch (error) {
			this.logger.warn(`UniFi Protect startup discovery could not read the onboarding state: ${errorName(error)}`);

			return;
		}

		this.timer = setTimeout(() => void this.runScan(), this.options.delayMs);
	}

	onModuleDestroy(): void {
		this.destroyed = true;

		if (this.timer !== null) {
			clearTimeout(this.timer);
			this.timer = null;
		}
	}

	private async runScan(): Promise<void> {
		this.timer = null;

		if (this.destroyed) {
			return;
		}

		try {
			if (!this.discovery.hasUsableInterface()) {
				this.logger.debug('UniFi Protect startup discovery skipped: no usable network interface');

				return;
			}

			const scan = await this.discovery.scan();

			if (this.destroyed) {
				return;
			}

			if (scan.status === ProtectDiscoveryStatus.COMPLETED) {
				this.logger.log(`UniFi Protect startup discovery completed: ${scan.consoles.length} console(s)`);
			} else if (scan.status === ProtectDiscoveryStatus.FAILED) {
				this.logger.warn(`UniFi Protect startup discovery failed: ${scan.failureReason ?? 'unknown'}`);
			}
		} catch (error) {
			if (!this.destroyed) {
				this.logger.warn(`UniFi Protect startup discovery failed unexpectedly: ${errorName(error)}`);
			}
		}
	}
}
