import { StorageService } from '../../storage/services/storage.service';

import { DisplaysService } from './displays.service';
import { DisplaysModuleResetService } from './module-reset.service';

describe('DisplaysModuleResetService', () => {
	it.each([['one', 'two'], []].map((ids) => ({ ids })))(
		'removes each registration through its owner ($ids)',
		async ({ ids }) => {
			const displays = { findAll: jest.fn().mockResolvedValue(ids.map((id) => ({ id }))), remove: jest.fn() };
			const storage = { dropMeasurement: jest.fn() };
			await new DisplaysModuleResetService(
				displays as unknown as DisplaysService,
				storage as unknown as StorageService,
			).reset();
			expect(displays.remove.mock.calls).toEqual(ids.map((id) => [id]));
			expect(storage.dropMeasurement).toHaveBeenCalledWith('display_status');
		},
	);
});
