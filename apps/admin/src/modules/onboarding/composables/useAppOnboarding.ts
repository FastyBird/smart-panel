import { computed, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { MODULES_PREFIX } from '../../../app.constants';
import { injectStoresManager, useBackend, useFlashMessage } from '../../../common';
import { DevicesModuleDevicesHiddenFilter } from '../../../openapi.constants';
import { sessionStoreKey } from '../../auth/store/keys';
import { CONFIG_MODULE_PREFIX } from '../../config/config.constants';
import { DEVICES_MODULE_PREFIX } from '../../devices/devices.constants';
import { SPACES_MODULE_PREFIX, SpaceType } from '../../spaces/spaces.constants';
import { spacesStoreKey } from '../../spaces/store/keys';
import { WEATHER_MODULE_PREFIX } from '../../weather/weather.constants';
import { OnboardingStep } from '../onboarding.constants';

import { useOnboardingStatus } from './useOnboardingStatus';

export interface IAccountData {
	username: string;
	password: string;
	confirmPassword: string;
	email: string;
	firstName: string;
	lastName: string;
}

export interface ILocationData {
	city: string;
	latitude: number | null;
	longitude: number | null;
	timezone: string;
}

export interface ISpaceToCreate {
	name: string;
	category: string | null;
	icon: string | null;
}

export interface IDeviceInfo {
	id: string;
	name: string;
	type: string;
	category: string;
	description: string | null;
	roomId: string | null;
}

export interface IRoomDefinition {
	searchToken: string;
	category: string | null;
	icon: string;
	i18nKey: string | null;
}

/**
 * Single source of truth for room definitions used by both the heuristic
 * suggestion logic and the quick-add category buttons in the UI.
 *
 * - searchToken: English name used to match against device names
 * - category: quick-add category key (null = no quick-add button)
 * - icon: Iconify icon identifier
 * - i18nKey: translation key under onboardingModule.spaces.categories (null = use searchToken)
 */
export const ROOM_DEFINITIONS: IRoomDefinition[] = [
	{ searchToken: 'Living Room', category: 'living_room', icon: 'mdi:sofa-outline', i18nKey: 'livingRoom' },
	{ searchToken: 'Bedroom', category: 'bedroom', icon: 'mdi:bed-outline', i18nKey: 'bedroom' },
	{ searchToken: 'Kitchen', category: 'kitchen', icon: 'mdi:countertop-outline', i18nKey: 'kitchen' },
	{ searchToken: 'Bathroom', category: 'bathroom', icon: 'mdi:shower', i18nKey: 'bathroom' },
	{ searchToken: 'Toilet', category: 'toilet', icon: 'mdi:toilet', i18nKey: 'toilet' },
	{ searchToken: 'Office', category: 'office', icon: 'mdi:desk', i18nKey: 'office' },
	{ searchToken: 'Garage', category: 'garage', icon: 'mdi:garage', i18nKey: 'garage' },
	{ searchToken: 'Hallway', category: 'hallway', icon: 'mdi:door-open', i18nKey: 'hallway' },
	{ searchToken: 'Entryway', category: 'entryway', icon: 'mdi:door-sliding', i18nKey: 'entryway' },
	{ searchToken: 'Dining Room', category: 'dining_room', icon: 'mdi:silverware-fork-knife', i18nKey: 'diningRoom' },
	{ searchToken: 'Laundry', category: 'laundry', icon: 'mdi:washing-machine', i18nKey: 'laundry' },
	{ searchToken: 'Nursery', category: 'nursery', icon: 'mdi:baby-carriage', i18nKey: 'nursery' },
	{ searchToken: 'Guest Room', category: 'guest_room', icon: 'mdi:bed-outline', i18nKey: 'guestRoom' },
	{ searchToken: 'Storage', category: 'storage', icon: 'mdi:package-variant-closed', i18nKey: 'storage' },
	{ searchToken: 'Workshop', category: 'workshop', icon: 'mdi:hammer-wrench', i18nKey: 'workshop' },
];

const currentStep = ref<OnboardingStep>(OnboardingStep.WELCOME);
const isLoading = ref(false);
const accountRegistered = ref(false);
// The credentials the account was registered with, kept until the sign-in after it succeeds: a retry after a failed
// sign-in must sign in as the account that exists, whatever the fields say by then
let registeredCredentials: { username: string; password: string } | null = null;
const accountCreated = ref(false);
const locationConfigured = ref(false);
const savedSpacesCount = ref(0);

const accountData = reactive<IAccountData>({
	username: '',
	password: '',
	confirmPassword: '',
	email: '',
	firstName: '',
	lastName: '',
});

const locationData = reactive<ILocationData>({
	city: '',
	latitude: null,
	longitude: null,
	timezone: '',
});

const spacesToCreate = reactive<ISpaceToCreate[]>([]);
const dismissedSpaces = reactive<Set<string>>(new Set());
const discoveredDevices = reactive<IDeviceInfo[]>([]);
const deviceAssignments = reactive<Record<string, string | null>>({});
const createdSpaceNameToId: Record<string, string> = {};
let createdLocationId: string | null = null;
let createdLocationCoords: { latitude: number; longitude: number } | null = null;

export const useAppOnboarding = () => {
	const { t } = useI18n();
	const backend = useBackend();
	const flashMessage = useFlashMessage();
	const storesManager = injectStoresManager();
	const sessionStore = storesManager.getStore(sessionStoreKey);
	const spacesStore = storesManager.getStore(spacesStoreKey);
	const { invalidate, markComplete } = useOnboardingStatus();

	const isLastStep = computed(() => currentStep.value === OnboardingStep.COMPLETE);

	const nextStep = (): void => {
		if (currentStep.value < OnboardingStep.COMPLETE) {
			currentStep.value = currentStep.value + 1;
		}
	};

	const prevStep = (): void => {
		if (currentStep.value > OnboardingStep.WELCOME) {
			currentStep.value = currentStep.value - 1;
		}
	};

	const createAccount = async (): Promise<boolean> => {
		if (accountCreated.value) return true;

		// Registration and the sign-in after it use the credentials as submitted, even if the fields change meanwhile
		const credentials = registeredCredentials ?? { username: accountData.username, password: accountData.password };

		isLoading.value = true;

		try {
			// Register the account (skip if already registered from a previous partial attempt)
			if (!accountRegistered.value) {
				await sessionStore.register({
					data: {
						username: credentials.username,
						password: credentials.password,
						firstName: accountData.firstName,
						lastName: accountData.lastName,
						email: accountData.email || undefined,
					},
				});

				accountRegistered.value = true;
				registeredCredentials = credentials;
			}

			// Auto-login after registration
			await sessionStore.create({
				data: {
					username: credentials.username,
					password: credentials.password,
				},
			});

			accountCreated.value = true;
			registeredCredentials = null;

			// Clear passwords from memory — no longer needed after auto-login
			accountData.password = '';
			accountData.confirmPassword = '';

			// Invalidate onboarding status cache since owner now exists
			invalidate();

			return true;
		} catch {
			flashMessage.error(t('onboardingModule.account.messages.error'));
			return false;
		} finally {
			isLoading.value = false;
		}
	};

	const hasLocationData = computed(() => locationData.latitude !== null && locationData.longitude !== null);

	const saveLocation = async (): Promise<boolean> => {
		if (locationConfigured.value) return true;

		if (locationData.latitude === null || locationData.longitude === null) {
			return true;
		}

		try {
			// The house location: sunrise and sunset are computed from it, whatever weather service is used
			// type is required by the base config update schema; latitude/longitude are system-module-specific
			const { error: houseError } = await backend.client.PATCH(`/${MODULES_PREFIX}/${CONFIG_MODULE_PREFIX}/config/module/{module}`, {
				params: { path: { module: 'system-module' } },
				body: {
					data: { type: 'system-module', latitude: locationData.latitude, longitude: locationData.longitude } as {
						type: string;
						[k: string]: unknown;
					},
				},
			});

			if (houseError) {
				return false;
			}

			// Invalidate cached location if user changed coordinates
			if (
				createdLocationId &&
				createdLocationCoords &&
				(createdLocationCoords.latitude !== locationData.latitude || createdLocationCoords.longitude !== locationData.longitude)
			) {
				createdLocationId = null;
				createdLocationCoords = null;
			}

			// Only create the location if we haven't already (avoids duplicates on retry)
			if (!createdLocationId) {
				const locationBody = {
					type: 'weather-open-meteo',
					name: locationData.city || 'Home',
					latitude: locationData.latitude,
					longitude: locationData.longitude,
				};

				// latitude/longitude are plugin-specific fields not in the base generated type
				const { data, error } = await backend.client.POST(`/${MODULES_PREFIX}/${WEATHER_MODULE_PREFIX}/locations`, {
					body: { data: locationBody as typeof locationBody & { type: string; name: string } },
				});

				if (error) {
					return false;
				}

				createdLocationId = (data as { data?: { id?: string } })?.data?.id ?? null;

				if (!createdLocationId) {
					return false;
				}

				createdLocationCoords = { latitude: locationData.latitude, longitude: locationData.longitude };
			}

			// Set the newly created location as the primary weather location
			// type is required by the base config update schema; primary_location_id is weather-module-specific
			const { error: configError } = await backend.client.PATCH(`/${MODULES_PREFIX}/${CONFIG_MODULE_PREFIX}/config/module/{module}`, {
				params: { path: { module: 'weather-module' } },
				body: { data: { type: 'weather-module', primary_location_id: createdLocationId } as { type: string; [k: string]: unknown } },
			});

			if (configError) {
				return false;
			}

			locationConfigured.value = true;

			return true;
		} catch {
			return false;
		}
	};

	const fetchDevices = async (): Promise<boolean> => {
		try {
			// A hidden device can never receive a placement change — the backend refuses the entire
			// assignment batch in saveDeviceAssignments() below if even one targeted device is hidden.
			// Excluding hidden devices here, at the source, means one can never be suggested a room or
			// swept into that batch in the first place.
			const { data, error } = await backend.client.GET(`/${MODULES_PREFIX}/${DEVICES_MODULE_PREFIX}/devices`, {
				params: { query: { hidden: DevicesModuleDevicesHiddenFilter.false } },
			});

			if (error || !data) return false;

			const items = (
				data as { data: { id: string; name: string; type: string; category: string; description: string | null; room_id: string | null }[] }
			).data;

			discoveredDevices.splice(0, discoveredDevices.length);

			for (const d of items) {
				discoveredDevices.push({
					id: d.id,
					name: d.name,
					type: d.type,
					category: d.category ?? 'generic',
					description: d.description ?? null,
					roomId: d.room_id ?? null,
				});
			}

			return true;
		} catch {
			return false;
		}
	};

	const resolveRoomLabel = (room: IRoomDefinition): string => {
		return room.i18nKey ? t(`onboardingModule.spaces.categories.${room.i18nKey}`) : room.searchToken;
	};

	const suggestRoom = (deviceName: string): IRoomDefinition | null => {
		const lower = deviceName.toLowerCase();
		return ROOM_DEFINITIONS.find((room) => lower.includes(room.searchToken.toLowerCase())) ?? null;
	};

	const suggestSpacesFromDevices = (): void => {
		const existingNames = new Set(spacesToCreate.map((s) => s.name.toLowerCase()));

		for (const device of discoveredDevices) {
			const suggested = suggestRoom(device.name);

			if (!suggested) continue;

			const label = resolveRoomLabel(suggested);

			// Add the suggested space if not already in the list and not
			// previously dismissed by the user
			if (!existingNames.has(label.toLowerCase()) && !dismissedSpaces.has(label.toLowerCase())) {
				spacesToCreate.push({
					name: label,
					category: suggested.category,
					icon: suggested.icon,
				});
				existingNames.add(label.toLowerCase());
			}

			// Auto-assign only devices we haven't seen before (not in the map at all)
			// and only if the target space exists (not dismissed by the user).
			if (!(device.id in deviceAssignments) && !dismissedSpaces.has(label.toLowerCase())) {
				deviceAssignments[device.id] = label;
			}
		}
	};

	const saveSpaces = async (): Promise<boolean> => {
		if (spacesToCreate.length === 0) {
			return true;
		}

		try {
			while (spacesToCreate.length > 0) {
				const space = spacesToCreate[0];

				const created = await spacesStore.add({
					data: {
						name: space.name,
						type: SpaceType.ROOM,
						// ISpaceToCreate.category is string | null but store expects SpaceRoomCategory | SpaceZoneCategory | null
						category: space.category as never,
						icon: space.icon,
					},
				});

				// Track name→id mapping for device assignment
				createdSpaceNameToId[space.name] = created.id;

				// Track saved count for summary display, then remove to prevent duplicates on retry
				savedSpacesCount.value++;
				spacesToCreate.splice(0, 1);
			}

			return true;
		} catch {
			return false;
		}
	};

	const saveDeviceAssignments = async (): Promise<boolean> => {
		// Group device IDs by target space ID
		const spaceDevices: Record<string, string[]> = {};

		for (const [deviceId, spaceName] of Object.entries(deviceAssignments)) {
			if (!spaceName) continue;

			const spaceId = createdSpaceNameToId[spaceName];
			if (!spaceId) continue;

			if (!spaceDevices[spaceId]) {
				spaceDevices[spaceId] = [];
			}
			spaceDevices[spaceId].push(deviceId);
		}

		for (const [spaceId, deviceIds] of Object.entries(spaceDevices)) {
			const { error } = await backend.client.POST(`/${MODULES_PREFIX}/${SPACES_MODULE_PREFIX}/spaces/{id}/assign`, {
				params: { path: { id: spaceId } },
				body: {
					data: {
						device_ids: deviceIds,
						display_ids: [],
					},
				},
			});

			if (error) return false;
		}

		return true;
	};

	const completeOnboarding = async (): Promise<boolean> => {
		isLoading.value = true;

		try {
			// Save location if coordinates are set
			if (locationData.latitude !== null && locationData.longitude !== null) {
				const locationSaved = await saveLocation();

				if (!locationSaved) {
					flashMessage.error(t('onboardingModule.location.messages.error'));
					return false;
				}
			}

			// Save spaces if any were added
			if (spacesToCreate.length > 0) {
				const spacesSaved = await saveSpaces();

				if (!spacesSaved) {
					flashMessage.error(t('onboardingModule.spaces.messages.error'));
					return false;
				}
			}

			// Save device-to-space assignments if any exist
			const hasAssignments = Object.values(deviceAssignments).some((v) => v !== null);

			if (hasAssignments) {
				const assignmentsSaved = await saveDeviceAssignments();

				if (!assignmentsSaved) {
					flashMessage.error(t('onboardingModule.spaces.messages.assignmentError'));
					return false;
				}
			}

			// Mark onboarding as complete
			const success = await markComplete();

			if (!success) {
				flashMessage.error(t('onboardingModule.complete.messages.error'));
				return false;
			}

			return true;
		} catch {
			flashMessage.error(t('onboardingModule.complete.messages.error'));
			return false;
		} finally {
			isLoading.value = false;
		}
	};

	const reset = (): void => {
		currentStep.value = OnboardingStep.WELCOME;
		accountRegistered.value = false;
		registeredCredentials = null;
		accountCreated.value = false;
		locationConfigured.value = false;
		savedSpacesCount.value = 0;
		accountData.username = '';
		accountData.password = '';
		accountData.confirmPassword = '';
		accountData.email = '';
		accountData.firstName = '';
		accountData.lastName = '';
		locationData.city = '';
		locationData.latitude = null;
		locationData.longitude = null;
		locationData.timezone = '';
		spacesToCreate.splice(0);
		dismissedSpaces.clear();
		discoveredDevices.splice(0);
		Object.keys(deviceAssignments).forEach((key) => delete deviceAssignments[key]);
		Object.keys(createdSpaceNameToId).forEach((key) => delete createdSpaceNameToId[key]);
		createdLocationId = null;
		createdLocationCoords = null;
	};

	return {
		currentStep,
		isLoading,
		accountRegistered,
		accountCreated,
		hasLocationData,
		accountData,
		locationData,
		spacesToCreate,
		dismissedSpaces,
		discoveredDevices,
		deviceAssignments,
		savedSpacesCount,
		isLastStep,
		nextStep,
		prevStep,
		createAccount,
		saveLocation,
		saveSpaces,
		fetchDevices,
		suggestSpacesFromDevices,
		completeOnboarding,
		reset,
	};
};
