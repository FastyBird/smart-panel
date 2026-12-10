import { EXTENSIONS_MODULE_EVENT_PREFIX, EventType } from '../extensions.constants';

interface IExtensionChangeEvent {
	event: string;
	payload: Record<string, unknown>;
}

interface IExtensionChangeTargets {
	extensionsStore: { applyEnabled: (payload: { type: string; enabled: boolean }) => unknown };
	logger: { warn: (message: string, ...args: unknown[]) => void };
}

/**
 * Applies the enabled state the backend announces for a module or plugin.
 *
 * The payload is `{ type, kind, enabled }` and nothing else. It is never logged: a warning names the event only.
 */
export const handleExtensionChangeEvent = (data: IExtensionChangeEvent, targets: IExtensionChangeTargets): void => {
	const { extensionsStore, logger } = targets;

	if (!data?.event?.startsWith(EXTENSIONS_MODULE_EVENT_PREFIX)) {
		return;
	}

	switch (data.event) {
		case EventType.EXTENSION_UPDATED: {
			const payload = data.payload;

			if (
				payload === null ||
				typeof payload !== 'object' ||
				typeof payload.type !== 'string' ||
				payload.type === '' ||
				typeof payload.enabled !== 'boolean'
			) {
				logger.warn('Extension event carried a malformed payload:', data.event);

				break;
			}

			extensionsStore.applyEnabled({ type: payload.type, enabled: payload.enabled });

			break;
		}

		default:
			logger.warn('Unhandled extensions module event:', data.event);
	}
};
