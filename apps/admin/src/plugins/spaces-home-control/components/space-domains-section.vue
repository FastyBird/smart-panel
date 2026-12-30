<template>
	<section
		id="domains"
		aria-labelledby="domains-title"
		class="flex flex-col gap-2.5 scroll-mt-4"
		data-test-id="space-domains"
	>
		<div class="flex flex-wrap items-baseline gap-x-4">
			<h2
				id="domains-title"
				class="flex-1 m-0 text-section"
			>
				{{ t('spacesModule.detail.domains.title') }}
			</h2>
			<span class="text-help">{{ t('spacesHomeControlPlugin.configure.domainsHint') }}</span>
		</div>

		<div class="grid grid-cols-1 tp:grid-cols-2 dt:grid-cols-3 gap-4">
			<space-domain-card
				v-for="card in cards"
				:key="card.domain"
				v-bind="card"
				@action="onAction(card.domain)"
				@retry="onRetry(card.domain)"
			/>
		</div>
	</section>

	<space-media-activities-section
		:endpoints="endpoints"
		:bindings="bindings"
		:loading="mediaLoading"
		:failed="mediaFailed"
		@edit="onEditActivity"
		@retry="loadMedia"
	/>

	<space-lighting-roles-dialog
		v-model:visible="dialogs.lights"
		:space="props.space"
		@roles-changed="load('lighting')"
	/>
	<space-climate-roles-dialog
		v-model:visible="dialogs.climate"
		:space="props.space"
		@roles-changed="load('climate')"
	/>
	<space-covers-roles-dialog
		v-model:visible="dialogs.covers"
		:space="props.space"
		@roles-changed="load('covers')"
	/>
	<space-sensor-roles-dialog
		v-model:visible="dialogs.sensors"
		:space="props.space"
		@roles-changed="load('sensor')"
	/>
	<space-media-activities-dialog
		v-model:visible="dialogs.media"
		:space="props.space"
		:activity="editedActivity"
		@bindings-changed="loadMedia"
	/>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

import type { Domain } from '../../../common';
import { RouteNames as CamerasRouteNames } from '../../../modules/cameras/cameras.constants';
import { isCameraCategory } from '../../../modules/cameras/cameras.utils';
import { useSpaceDevices, useSpacesRefreshSignals } from '../../../modules/spaces/composables';
import { ClimateRole, CoversRole, LightingRole, SENSOR_ROLE_ORDER, SensorRole } from '../../../modules/spaces/spaces.constants';
import { useMediaLabels } from '../composables/useMediaLabels';
import { type MediaActivityKey, MediaEndpointType, useSpaceMedia } from '../composables/useSpaceMedia';
import { type SpaceRoleDomain, useSpaceRoleTargets } from '../composables/useSpaceRoleTargets';

import SpaceClimateRolesDialog from './space-climate-roles-dialog.vue';
import SpaceCoversRolesDialog from './space-covers-roles-dialog.vue';
import type { ISpaceDomainCardProps, ISpaceDomainRow } from './space-domain-card.types';
import SpaceDomainCard from './space-domain-card.vue';
import type { ISpaceDomainsSectionProps } from './space-domains-section.types';
import SpaceLightingRolesDialog from './space-lighting-roles-dialog.vue';
import SpaceMediaActivitiesDialog from './space-media-activities-dialog.vue';
import SpaceMediaActivitiesSection from './space-media-activities-section.vue';
import SpaceSensorRolesDialog from './space-sensor-roles-dialog.vue';

defineOptions({
	name: 'SpaceDomainsSection',
});

const props = defineProps<ISpaceDomainsSectionProps>();

const emit = defineEmits<{
	/** Whether a domain has devices without a role, for the page's nav */
	(e: 'needs-roles', needed: boolean): void;
}>();

const { t } = useI18n();
const router = useRouter();

const spaceId = computed<string>((): string => props.space.id);
const spaceType = computed(() => props.space.type);

const { states, load } = useSpaceRoleTargets(spaceId);
const { devices, loading: devicesLoading, firstLoadFinished: devicesLoaded, fetchDevices } = useSpaceDevices(spaceId, spaceType);
const { endpoints, bindings, fetchingEndpoints, fetchingBindings, endpointsError, bindingsError, fetchEndpoints, fetchBindings } =
	useSpaceMedia(spaceId);
const { endpointName } = useMediaLabels();
const { lightingSignal, climateSignal, coversSignal, sensorSignal } = useSpacesRefreshSignals();

interface IRoleDomain {
	key: SpaceRoleDomain;
	domain: 'lights' | 'climate' | 'covers' | 'sensors';
	/** The texts of the roles, `spacesHomeControlPlugin.<roles>.<role>` */
	roles: string;
	/** The order the roles are listed in */
	order: string[];
	/** Roles worth telling about while nobody has them */
	expected: string[];
	/** Roles that alone don't put the domain on the wall display (the panel's own rule, `deck_service.dart`) */
	offDisplay: string[];
	/** Counts devices instead of targets: a climate device is a target per role it can have */
	countDevices?: boolean;
}

const ROLE_DOMAINS: IRoleDomain[] = [
	{
		key: 'lighting',
		domain: 'lights',
		roles: 'lightingRoles',
		order: [
			LightingRole.main,
			LightingRole.task,
			LightingRole.ambient,
			LightingRole.accent,
			LightingRole.night,
			LightingRole.other,
			LightingRole.hidden,
		],
		expected: [LightingRole.main, LightingRole.ambient, LightingRole.accent],
		offDisplay: [LightingRole.other, LightingRole.hidden],
	},
	{
		key: 'climate',
		domain: 'climate',
		roles: 'climateRoles',
		order: [ClimateRole.heating_only, ClimateRole.cooling_only, ClimateRole.auto, ClimateRole.auxiliary, ClimateRole.sensor, ClimateRole.hidden],
		expected: [ClimateRole.heating_only, ClimateRole.cooling_only, ClimateRole.sensor],
		offDisplay: [ClimateRole.sensor, ClimateRole.hidden],
		countDevices: true,
	},
	{
		key: 'covers',
		domain: 'covers',
		roles: 'coversRoles',
		order: [CoversRole.primary, CoversRole.blackout, CoversRole.sheer, CoversRole.outdoor, CoversRole.hidden],
		expected: [CoversRole.primary, CoversRole.blackout],
		offDisplay: [CoversRole.hidden],
	},
	{
		key: 'sensor',
		domain: 'sensors',
		roles: 'sensorRoles',
		order: SENSOR_ROLE_ORDER,
		expected: [],
		offDisplay: [SensorRole.HIDDEN],
	},
];

// The rows a card has room for beside its neighbours; roles nobody has fill it up to here
const FILLED_ROWS = 3;

const unique = (names: string[]): string[] => [...new Set(names)];

const summary = (...parts: string[]): string => parts.join(' · ');

const unassigned = (key: SpaceRoleDomain): number => states[key].targets.filter((target) => target.role === null).length;

const roleRows = (domain: IRoleDomain): ISpaceDomainRow[] => {
	const { targets } = states[domain.key];

	if (targets.length === 0) {
		return [];
	}

	const byRole = (role: string | null): string[] => unique(targets.filter((target) => target.role === role).map((target) => target.deviceName));

	const used = domain.order.filter((role) => targets.some((target) => target.role === role));
	const free = FILLED_ROWS - used.length - (unassigned(domain.key) > 0 ? 1 : 0);
	// A device that heats and cools leaves nothing to assign for either
	const missing = used.includes(ClimateRole.auto) ? [] : domain.expected.filter((role) => !used.includes(role)).slice(0, Math.max(0, free));

	const rows = domain.order
		.filter((role) => used.includes(role) || missing.includes(role))
		.map((role) => ({ key: role, label: t(`spacesHomeControlPlugin.${domain.roles}.${role}`), devices: byRole(role) }));

	return unassigned(domain.key) > 0
		? [...rows, { key: 'unassigned', label: t('spacesHomeControlPlugin.configure.unassigned'), devices: byRole(null) }]
		: rows;
};

const roleCard = (domain: IRoleDomain): ISpaceDomainCardProps => {
	const { targets, loading, failed } = states[domain.key];
	const missing = unassigned(domain.key);
	const roles = unique(targets.flatMap((target) => (target.role !== null ? [target.role] : [])));
	// Hidden is listed too, but it is no role on the display
	const shown = roles.filter((role) => role !== 'hidden').length;
	const onDisplay = roles.some((role) => !domain.offDisplay.includes(role));
	const count = domain.countDevices ? unique(targets.map((target) => target.deviceId)).length : targets.length;

	const status = (): ISpaceDomainCardProps['status'] => {
		if (targets.length === 0) {
			return undefined;
		}

		if (missing > 0) {
			return { status: 'warn', label: t('spacesHomeControlPlugin.configure.status.needsRoles') };
		}

		return onDisplay
			? { status: 'ok', label: t('spacesHomeControlPlugin.configure.status.onDisplay') }
			: { status: 'info', label: t('spacesHomeControlPlugin.configure.status.notOnDisplay') };
	};

	return {
		domain: domain.domain,
		title: t(`spacesHomeControlPlugin.detail.domains.${domain.key}.title`),
		summary:
			targets.length > 0
				? summary(
						t(`spacesHomeControlPlugin.configure.counts.${domain.domain}`, { count }, count),
						t('spacesHomeControlPlugin.configure.counts.roles', { count: shown }, shown)
					)
				: undefined,
		status: status(),
		rows: roleRows(domain),
		emptyText: t(`spacesHomeControlPlugin.configure.empty.${domain.domain}`),
		note: missing > 0 ? t('spacesHomeControlPlugin.configure.withoutRole', { count: missing }, missing) : undefined,
		noteWarn: missing > 0,
		actionLabel: t('spacesHomeControlPlugin.configure.assignRoles'),
		loading,
		failed,
	};
};

// The first read of the devices failed; later ones keep the devices known before
const devicesFailed = ref<boolean>(false);

const camerasCard = computed<ISpaceDomainCardProps>((): ISpaceDomainCardProps => {
	const cameras = devices.value.filter((device) => isCameraCategory(device.category));

	return {
		domain: 'cameras',
		title: t('spacesHomeControlPlugin.configure.cameras.title'),
		summary: cameras.length > 0 ? t('spacesHomeControlPlugin.configure.counts.cameras', { count: cameras.length }, cameras.length) : undefined,
		status: cameras.length > 0 ? { status: 'ok', label: t('spacesHomeControlPlugin.configure.status.assigned') } : undefined,
		rows: unique(cameras.map((camera) => camera.category)).map((category) => ({
			key: category,
			label: t(`devicesModule.categories.devices.${category}`),
			devices: cameras.filter((camera) => camera.category === category).map((camera) => camera.name),
		})),
		emptyText: t('spacesHomeControlPlugin.configure.empty.cameras'),
		actionLabel: t('spacesHomeControlPlugin.configure.cameras.open'),
		loading: devicesLoading.value,
		failed: devicesFailed.value && !devicesLoaded.value,
	};
});

const mediaLoading = computed<boolean>((): boolean => fetchingEndpoints.value || fetchingBindings.value);
const mediaFailed = computed<boolean>((): boolean => endpointsError.value !== null || bindingsError.value !== null);

const mediaCard = computed<ISpaceDomainCardProps>((): ISpaceDomainCardProps => {
	const names = (type: MediaEndpointType): string[] => unique(endpoints.value.filter((endpoint) => endpoint.type === type).map(endpointName));

	const slots: [string, MediaEndpointType][] = [
		['display', MediaEndpointType.display],
		['audio', MediaEndpointType.audio_output],
		['source', MediaEndpointType.source],
		['remote', MediaEndpointType.remote_target],
	];

	const count = unique(endpoints.value.map((endpoint) => endpoint.deviceId)).length;
	const activities = bindings.value.length;

	return {
		domain: 'media',
		title: t('spacesHomeControlPlugin.detail.domains.media.title'),
		summary:
			count > 0
				? summary(
						t('spacesHomeControlPlugin.configure.counts.media', { count }, count),
						t('spacesHomeControlPlugin.configure.counts.activities', { count: activities }, activities)
					)
				: undefined,
		// The panel shows media once the space has an activity set
		status:
			count === 0
				? undefined
				: activities > 0
					? { status: 'ok', label: t('spacesHomeControlPlugin.configure.status.onDisplay') }
					: { status: 'info', label: t('spacesHomeControlPlugin.configure.status.notOnDisplay') },
		rows: slots
			.map(([slot, type]) => ({ key: slot, label: t(`spacesHomeControlPlugin.media.activities.activePanel.${slot}`), devices: names(type) }))
			.filter((row) => row.devices.length > 0),
		emptyText: t('spacesHomeControlPlugin.configure.empty.media'),
		note: t('spacesHomeControlPlugin.configure.activitiesBelow'),
		actionLabel: t('spacesHomeControlPlugin.configure.editActivities'),
		loading: mediaLoading.value,
		failed: mediaFailed.value,
	};
});

const cards = computed<ISpaceDomainCardProps[]>((): ISpaceDomainCardProps[] => [...ROLE_DOMAINS.map(roleCard), camerasCard.value, mediaCard.value]);

const needsRoles = computed<boolean>((): boolean => ROLE_DOMAINS.some((domain) => unassigned(domain.key) > 0));

const dialogs = reactive({ lights: false, climate: false, covers: false, sensors: false, media: false });

const editedActivity = ref<MediaActivityKey | null>(null);

const onEditActivity = (activity: MediaActivityKey | null): void => {
	editedActivity.value = activity;
	dialogs.media = true;
};

const onAction = (domain: Domain): void => {
	if (domain === 'cameras') {
		void router.push({ name: CamerasRouteNames.CAMERAS });
	} else if (domain === 'media') {
		onEditActivity(null);
	} else if (domain !== 'energy' && domain !== 'security') {
		dialogs[domain] = true;
	}
};

const loadMedia = async (): Promise<void> => {
	await Promise.all([fetchEndpoints(), fetchBindings()]);
};

const loadDevices = async (): Promise<void> => {
	devicesFailed.value = false;

	try {
		await fetchDevices();
	} catch {
		devicesFailed.value = true;
	}
};

const onRetry = (domain: Domain): void => {
	if (domain === 'cameras') {
		void loadDevices();

		return;
	}

	const roles = ROLE_DOMAINS.find((row) => row.domain === domain);

	void (roles ? load(roles.key) : loadMedia());
};

const loadAll = (): void => {
	ROLE_DOMAINS.forEach((domain) => void load(domain.key));

	void loadMedia();
};

watch(
	(): number | undefined => lightingSignal?.value,
	(): void => void load('lighting')
);
watch(
	(): number | undefined => climateSignal?.value,
	(): void => void load('climate')
);
watch(
	(): number | undefined => coversSignal?.value,
	(): void => void load('covers')
);
watch(
	(): number | undefined => sensorSignal?.value,
	(): void => void load('sensor')
);

// A device that joins or leaves the space changes what its domains have, which no signal tells about. The first arrival of
// the devices counts too: one may have joined after the domains were read
watch(
	(): string => devices.value.map((device) => device.id).join(),
	(): void => loadAll()
);

watch(needsRoles, (needed: boolean): void => emit('needs-roles', needed), { immediate: true });

onMounted((): void => {
	loadAll();

	if (!devicesLoaded.value) {
		void loadDevices();
	}
});

defineExpose({
	reload: loadAll,
});
</script>
