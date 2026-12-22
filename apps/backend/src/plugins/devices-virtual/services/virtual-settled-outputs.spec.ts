import { DeviceConnectionStateService } from '../../../modules/devices/services/device-connection-state.service';
import {
	PropertyProducerLease,
	PropertyProducerRegistryService,
} from '../../../modules/devices/services/property-producer.registry.service';

import { VirtualSettledOutputs } from './virtual-settled-outputs';

describe('VirtualSettledOutputs', () => {
	const lease = { propertyId: 'output', revision: 1 } as PropertyProducerLease;
	// An earlier publication of the same quality is what the producer still reports.
	const settled = () =>
		new VirtualSettledOutputs(
			{
				readDiagnosticState: () => ({ producer: { quality: 'good' } }),
				version: () => 1,
				isAvailable: () => true,
			} as unknown as PropertyProducerRegistryService,
			{} as DeviceConnectionStateService,
		);

	it('settles an accepted publication', async () => {
		const outputs = settled();
		outputs.capture(lease, { quality: 'good', now: new Date() })(true);
		await expect(outputs.isSettled('output')).resolves.toBe(true);
	});

	it('evaluates again after a refused publication, although an earlier one has the same quality', async () => {
		const outputs = settled();
		outputs.capture(lease, { quality: 'good', now: new Date() })(false);
		await expect(outputs.isSettled('output')).resolves.toBe(false);
	});
});
