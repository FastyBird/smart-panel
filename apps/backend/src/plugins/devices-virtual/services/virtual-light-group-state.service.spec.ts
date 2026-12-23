import { DataSource } from 'typeorm';

import { EventEmitter2 } from '@nestjs/event-emitter';

import { DeviceCommandGraphService } from '../../../modules/devices/services/device-command-graph.service';
import { DeviceStructureLockService } from '../../../modules/devices/services/device-structure-lock.service';
import { PropertyProducerRegistryService } from '../../../modules/devices/services/property-producer.registry.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { VirtualLightGroupProfile } from '../entities/virtual-producer.entity';

import { VirtualDependencyGraphService } from './virtual-dependency-graph.service';
import { LIGHT_GROUP_REPORTED_STATE_CHANGED, VirtualLightGroupStateService } from './virtual-light-group-state.service';

/** The parts of the service that a structure change during an evaluation goes through. */
type Internals = {
	structures: { isCurrent: () => boolean; read: () => Promise<unknown>; clear: () => void };
	isOnline: () => Promise<boolean>;
	publishOutput: () => Promise<boolean>;
	run: () => Promise<void>;
	allDirty: boolean;
	running: Promise<void> | null;
};

describe('VirtualLightGroupStateService', () => {
	/** One light group with one member and one derived output. */
	const arrange = () => {
		const metadata = { category: 'on', dataType: 'bool', format: null, unit: null, permissions: ['rw'] };
		const channel = { id: 'member-channel', category: 'light', device: { id: 'member', enabled: true } };
		const output = { ...metadata, id: 'output', isDerived: true, channel: { id: 'group', device: { enabled: true } } };
		const group = {
			config: { groupChannelId: 'group', profile: VirtualLightGroupProfile.LIGHT, revision: 1 },
			members: [{ id: 'm', sourceChannelId: channel.id, sourceChannelIdentity: 'm' }],
			bindings: [
				{
					memberId: 'm',
					quantity: 'on',
					outputPropertyId: 'output',
					sourceProperty: { ...metadata, id: 'source', channel },
				},
			],
			outputs: [output],
			coverReasons: new Map(),
		};
		const lock = new DeviceStructureLockService();
		const runShared = jest.spyOn(lock, 'runShared');
		const events = new EventEmitter2();
		const service = new VirtualLightGroupStateService(
			{} as DataSource,
			{ readQualifiedSample: (): null => null } as unknown as PropertyValueService,
			new PropertyProducerRegistryService(new EventEmitter2()),
			{} as DeviceCommandGraphService,
			{ isValidated: () => true, isQuarantined: () => false } as unknown as VirtualDependencyGraphService,
			events,
			lock,
		);
		const internals = service as unknown as Internals;
		const structure = { current: true };
		internals.structures = {
			isCurrent: () => structure.current,
			read: () => Promise.resolve({ groups: new Map([['group', group]]), dependents: new Map() }),
			clear: () => undefined,
		};
		internals.allDirty = true;

		return { service, internals, structure, events, runShared };
	};

	it('publishes nothing of a structure that changed while it read the connectivity', async () => {
		const { service, internals, structure, runShared } = arrange();
		internals.isOnline = jest.fn(() => {
			structure.current = false;
			return Promise.resolve(true);
		});
		internals.publishOutput = jest.fn(() => Promise.resolve(true));

		await internals.run();

		expect(internals.isOnline).toHaveBeenCalledTimes(1);
		expect(internals.publishOutput).not.toHaveBeenCalled();
		expect(runShared).not.toHaveBeenCalled();
		expect(internals.allDirty).toBe(true);

		// The next run reads the new structure under the lock and publishes it.
		await internals.run();
		expect(runShared).toHaveBeenCalledTimes(1);
		expect(internals.publishOutput).toHaveBeenCalledTimes(1);
		service.onModuleDestroy();
	});

	it('reports no state of a structure that changed while it published the output', async () => {
		const { service, internals, structure, events } = arrange();
		const reported = jest.fn();
		events.on(LIGHT_GROUP_REPORTED_STATE_CHANGED, reported);
		internals.isOnline = jest.fn(() => Promise.resolve(true));
		internals.publishOutput = jest.fn(() => {
			structure.current = false;
			return Promise.resolve(false);
		});

		await internals.run();
		expect(reported).not.toHaveBeenCalled();
		expect(internals.allDirty).toBe(true);

		structure.current = true;
		internals.publishOutput = jest.fn(() => Promise.resolve(true));
		await internals.run();
		expect(internals.publishOutput).toHaveBeenCalledTimes(1);
		expect(reported).toHaveBeenCalledTimes(1);
		service.onModuleDestroy();
	});
});
