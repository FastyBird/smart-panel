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

// How long a plugin configuration read may take before it counts as failed, because the store shares a hung request between callers
export const ONBOARDING_CONFIG_READ_DEADLINE_MS = 5_000;
