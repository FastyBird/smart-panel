import { ExtensionLoggerService, createExtensionLogger } from '../../../common/logger';
import { ConfigService } from '../../config/services/config.service';
import { LogEntryType } from '../system.constants';

import { SystemLoggerService } from './system-logger.service';

describe('SystemLoggerService', () => {
	afterEach(() => ExtensionLoggerService.setDebugEnabled(true));

	it('tells the extension loggers whether it keeps debug entries', () => {
		const system = new SystemLoggerService({} as ConfigService);
		const logger = createExtensionLogger('devices-test-plugin', 'TestService');

		system.setAllowedTypes([LogEntryType.INFO, LogEntryType.ERROR]);
		expect(logger.isDebugEnabled()).toBe(false);

		system.setAllowedTypes([LogEntryType.INFO, LogEntryType.DEBUG]);
		expect(logger.isDebugEnabled()).toBe(true);
	});
});
