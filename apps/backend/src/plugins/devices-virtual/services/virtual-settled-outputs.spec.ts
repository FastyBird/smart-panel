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
		outputs.capture(lease, { quality: 'good', now: new Date() }, () => true)(true);
		await expect(outputs.isSettled('output')).resolves.toBe(true);
	});

	it('evaluates again after a refused publication, although an earlier one has the same quality', async () => {
		const outputs = settled();
		outputs.capture(lease, { quality: 'good', now: new Date() }, () => true)(false);
		await expect(outputs.isSettled('output')).resolves.toBe(false);
	});

	it('evaluates again when the structure changed during the publication', async () => {
		const outputs = settled();
		let isSame = true;
		const record = outputs.capture(lease, { quality: 'good', now: new Date() }, () => isSame);
		isSame = false;
		record(true);
		await expect(outputs.isSettled('output')).resolves.toBe(false);
	});

	it('evaluates again once the structure it was made from is no longer the kept one', async () => {
		const outputs = settled();
		let isSame = true;
		outputs.capture(lease, { quality: 'good', now: new Date() }, () => isSame)(true);
		await expect(outputs.isSettled('output')).resolves.toBe(true);
		isSame = false;
		await expect(outputs.isSettled('output')).resolves.toBe(false);
	});
});
