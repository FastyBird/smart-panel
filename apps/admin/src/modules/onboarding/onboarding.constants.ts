export const ONBOARDING_MODULE_NAME = 'onboarding-module';

export const ONBOARDING_MODULE_PREFIX = 'onboarding';

export const RouteNames = {
	ONBOARDING: 'onboarding_module-onboarding',
};

export enum OnboardingStep {
	WELCOME = 0,
	ACCOUNT = 1,
	LOCATION = 2,
	INTEGRATIONS = 3,
	SPACES = 4,
	COMPLETE = 5,
}

// Longest the integrations step holds Next for a plugin's suggestion lookup, so a hung hook or read cannot block the wizard
export const ONBOARDING_SUGGESTION_DEADLINE_MS = 5_000;

// Longest the integrations step waits for one enable request before Next gives up on it; the request is aborted at the deadline and the plugin's state is read again
export const ONBOARDING_ENABLE_DEADLINE_MS = 15_000;
