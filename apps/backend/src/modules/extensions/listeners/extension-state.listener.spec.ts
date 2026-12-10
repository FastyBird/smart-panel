import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';

import { EventType as ConfigEventType } from '../../config/config.constants';
import { EventType, ExtensionKind } from '../extensions.constants';
import { ExtensionNotFoundException } from '../extensions.exceptions';
import { ExtensionsService } from '../services/extensions.service';

import { ExtensionStateListener } from './extension-state.listener';

describe('ExtensionStateListener', () => {
	let eventEmitter: EventEmitter2;
	let emitSpy: jest.SpyInstance;
	let findOne: jest.Mock;
	let close: () => Promise<void>;

	const extensionEmits = (): unknown[] =>
		(emitSpy.mock.calls as [string, unknown][])
			.filter(([name]) => name === (EventType.EXTENSION_UPDATED as string))
			.map(([, payload]) => payload);

	beforeEach(async () => {
		findOne = jest.fn();

		const moduleRef = await Test.createTestingModule({
			imports: [EventEmitterModule.forRoot()],
			providers: [ExtensionStateListener, { provide: ExtensionsService, useValue: { findOne } }],
		}).compile();

		const app = moduleRef.createNestApplication();
		await app.init();

		eventEmitter = app.get(EventEmitter2);
		emitSpy = jest.spyOn(eventEmitter, 'emit');
		close = () => app.close();
	});

	afterEach(async () => {
		await close();
	});

	it('emits ExtensionsModule.Extension.Updated with only type, kind and enabled for a toggleable plugin', () => {
		findOne.mockReturnValue({
			type: 'devices-shelly-ng-plugin',
			kind: ExtensionKind.PLUGIN,
			enabled: false,
			canToggleEnabled: true,
			name: 'Shelly',
			links: { documentation: 'https://example.com' },
		});

		eventEmitter.emit(ConfigEventType.CONFIG_UPDATED, { source: 'devices-shelly-ng-plugin', type: 'plugin' });

		expect(findOne).toHaveBeenCalledWith('devices-shelly-ng-plugin');
		expect(extensionEmits()).toHaveLength(1);
		expect(emitSpy).toHaveBeenCalledWith(EventType.EXTENSION_UPDATED, expect.anything());
		expect(extensionEmits()[0]).toStrictEqual({
			type: 'devices-shelly-ng-plugin',
			kind: 'plugin',
			enabled: false,
		});
	});

	it('emits for a toggleable module', () => {
		findOne.mockReturnValue({
			type: 'module',
			kind: ExtensionKind.MODULE,
			enabled: true,
			canToggleEnabled: true,
		});

		eventEmitter.emit(ConfigEventType.CONFIG_UPDATED, { source: 'module', type: 'module' });

		expect(extensionEmits()).toHaveLength(1);
		expect(extensionEmits()[0]).toStrictEqual({ type: 'module', kind: 'module', enabled: true });
	});

	it('emits even when the flag did not change', () => {
		findOne.mockReturnValue({
			type: 'some-plugin',
			kind: ExtensionKind.PLUGIN,
			enabled: true,
			canToggleEnabled: true,
		});

		eventEmitter.emit(ConfigEventType.CONFIG_UPDATED, { source: 'some-plugin', type: 'plugin' });
		eventEmitter.emit(ConfigEventType.CONFIG_UPDATED, { source: 'some-plugin', type: 'plugin' });

		expect(extensionEmits()).toHaveLength(2);
	});

	it('emits nothing for an extension that cannot be toggled', () => {
		findOne.mockReturnValue({
			type: 'system-module',
			kind: ExtensionKind.MODULE,
			enabled: true,
			canToggleEnabled: false,
		});

		eventEmitter.emit(ConfigEventType.CONFIG_UPDATED, { source: 'system-module', type: 'module' });

		expect(findOne).toHaveBeenCalledWith('system-module');
		expect(extensionEmits()).toHaveLength(0);
	});

	it('emits nothing for a config type with no registered extension', () => {
		findOne.mockImplementation(() => {
			throw new ExtensionNotFoundException('unknown');
		});

		expect(() =>
			eventEmitter.emit(ConfigEventType.CONFIG_UPDATED, { source: 'unknown', type: 'plugin' }),
		).not.toThrow();
		expect(extensionEmits()).toHaveLength(0);
	});

	it.each([undefined, { source: 'x', type: 'section' }, { type: 'plugin' }, { source: '', type: 'plugin' }])(
		'ignores the config event %p',
		(event) => {
			eventEmitter.emit(ConfigEventType.CONFIG_UPDATED, event);

			expect(findOne).not.toHaveBeenCalled();
			expect(extensionEmits()).toHaveLength(0);
		},
	);

	it('never throws into the config write when building the extension fails', () => {
		findOne.mockImplementation(() => {
			throw new Error('boom');
		});

		expect(() =>
			eventEmitter.emit(ConfigEventType.CONFIG_UPDATED, { source: 'some-plugin', type: 'plugin' }),
		).not.toThrow();
		expect(extensionEmits()).toHaveLength(0);
	});
});
