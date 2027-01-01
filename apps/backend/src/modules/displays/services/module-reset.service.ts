import { Injectable } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger';
import { StorageService } from '../../storage/services/storage.service';
import { DISPLAYS_MODULE_NAME } from '../displays.constants';

import { DisplaysService } from './displays.service';

@Injectable()
export class DisplaysModuleResetService {
	private readonly logger = createExtensionLogger(DISPLAYS_MODULE_NAME, 'DisplaysModuleResetService');

	constructor(
		private readonly displays: DisplaysService,
		private readonly storageService: StorageService,
	) {}

	async reset(): Promise<void> {
		// Use the ownership path even when only Displays is being reset.
		for (const { id } of await this.displays.findAll()) {
			await this.displays.remove(id);
		}

		// Clear display status data from storage
		try {
			await this.storageService.dropMeasurement('display_status');
		} catch (error) {
			const err = error as Error;
			this.logger.warn(`Failed to clear display status data from storage: ${err.message}`, err.stack);
		}
	}
}
