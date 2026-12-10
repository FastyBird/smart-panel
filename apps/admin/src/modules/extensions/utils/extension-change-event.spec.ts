import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

import { EventType } from '../extensions.constants';

import { handleExtensionChangeEvent } from './extension-change-event';

describe('handleExtensionChangeEvent', (): void => {
	let extensionsStore: { applyEnabled: Mock<(payload: { type: string; enabled: boolean }) => unknown> };
	let logger: { warn: Mock<(message: string, ...args: unknown[]) => void> };

	const targets = () => ({ extensionsStore, logger });

	beforeEach((): void => {
		extensionsStore = { applyEnabled: vi.fn<(payload: { type: string; enabled: boolean }) => unknown>() };
		logger = { warn: vi.fn<(message: string, ...args: unknown[]) => void>() };
	});

	it('applies the enabled state of an ExtensionsModule.Extension.Updated event', (): void => {
		handleExtensionChangeEvent(
			{ event: EventType.EXTENSION_UPDATED, payload: { type: 'devices-shelly-ng-plugin', kind: 'plugin', enabled: false } },
			targets()
		);

		expect(extensionsStore.applyEnabled).toHaveBeenCalledWith({ type: 'devices-shelly-ng-plugin', enabled: false });
		expect(logger.warn).not.toHaveBeenCalled();
	});

	it('ignores events of other modules', (): void => {
		handleExtensionChangeEvent({ event: 'ConfigModule.Configuration.Changed', payload: { source: 'x', type: 'plugin' } }, targets());

		expect(extensionsStore.applyEnabled).not.toHaveBeenCalled();
		expect(logger.warn).not.toHaveBeenCalled();
	});

	it.each([null, {}, { type: '', enabled: true }, { type: 'x' }, { type: 'x', enabled: 'false' }])(
		'ignores and warns for the malformed payload %p',
		(payload): void => {
			handleExtensionChangeEvent({ event: EventType.EXTENSION_UPDATED, payload: payload as unknown as Record<string, unknown> }, targets());

			expect(extensionsStore.applyEnabled).not.toHaveBeenCalled();
			expect(logger.warn).toHaveBeenCalledTimes(1);
			expect(logger.warn.mock.calls[0]).toEqual([expect.any(String), EventType.EXTENSION_UPDATED]);
		}
	);

	it('warns about an unknown ExtensionsModule event', (): void => {
		handleExtensionChangeEvent({ event: 'ExtensionsModule.Extension.Mystery', payload: { type: 'x', enabled: true } }, targets());

		expect(extensionsStore.applyEnabled).not.toHaveBeenCalled();
		expect(logger.warn).toHaveBeenCalledTimes(1);
		expect(logger.warn.mock.calls[0]).toEqual([expect.any(String), 'ExtensionsModule.Extension.Mystery']);
	});
});
