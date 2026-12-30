import { Injectable } from '@nestjs/common';

import { ConfigException } from '../../config/config.exceptions';
import { ConfigService } from '../../config/services/config.service';

import { DisplaySpaceContributor } from './display-space-scope';

@Injectable()
export class DisplaySpaceScopeRegistryService {
	private readonly contributors = new Map<string, { plugin: string; contributor: DisplaySpaceContributor }>();

	constructor(private readonly config: ConfigService) {}

	register(type: string, plugin: string, contributor: DisplaySpaceContributor): void {
		this.contributors.set(type, { plugin, contributor });
	}

	getEnabled(type: string): DisplaySpaceContributor | undefined {
		const registration = this.contributors.get(type);
		if (!registration) return undefined;

		// Registration survives a runtime plugin toggle. Check the current owner on each read.
		try {
			return this.config.getPluginConfig(registration.plugin).enabled ? registration.contributor : undefined;
		} catch (error) {
			if (error instanceof ConfigException) return undefined;
			throw error;
		}
	}
}
