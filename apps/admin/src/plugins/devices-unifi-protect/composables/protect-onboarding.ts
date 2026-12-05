import type { IPluginOnboardingSuggestion } from '../../../common/services/types';
import { DevicesUnifiProtectPluginDiscoveryStatus, DevicesUnifiProtectPluginProbeProtect } from '../../../openapi.constants';
import type { IProtectDiscoveredConsole, IProtectDiscovery } from '../store/protect.types';

/** The first console of a finished scan whose probe confirmed Protect; nothing while the scan is not finished. */
export const findProtectOnboardingConsole = (discovery: IProtectDiscovery): IProtectDiscoveredConsole | null => {
	if (discovery.status !== DevicesUnifiProtectPluginDiscoveryStatus.completed) {
		return null;
	}

	return discovery.consoles.find((console) => console.probe.protect === DevicesUnifiProtectPluginProbeProtect.present) ?? null;
};

/**
 * Suggests the plugin in onboarding when the cached discovery holds a console running Protect. Only the address leaves
 * this function: no name, model, MAC or firmware. Any failure, including the client deadline, suggests nothing.
 */
export const suggestProtectInOnboarding = async (peek: () => Promise<IProtectDiscovery>): Promise<IPluginOnboardingSuggestion | null> => {
	try {
		const found = findProtectOnboardingConsole(await peek());

		if (found === null) {
			return null;
		}

		return {
			reasonKey: 'devicesUnifiProtectPlugin.onboarding.consoleFound',
			reasonParams: { host: found.probe.preferredHost ?? found.host },
		};
	} catch {
		return null;
	}
};
