import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { orderBy } from 'natural-orderby';

import { injectStoresManager, logger, useFlashMessage } from '../../../common';
import { RouteNames as ConfigRouteNames } from '../../../modules/config';
import { devicesStoreKey } from '../../../modules/devices';
import type {
	IDeviceWizardAdapter,
	IWizardAdoptSelection,
	IWizardAdoptionProgress,
	IWizardControl,
	IWizardResult,
	IWizardRow,
} from '../../../modules/devices';
import { SpaceType } from '../../../modules/spaces/spaces.constants';
import { spacesStoreKey } from '../../../modules/spaces/store/keys';
import {
	DevicesUnifiProtectPluginAdoptionFailureCode,
	DevicesUnifiProtectPluginAdoptionStatus,
	DevicesUnifiProtectPluginModelKey,
} from '../../../openapi.constants';
import { DEVICES_UNIFI_PROTECT_PLUGIN_NAME, PROTECT_PREVIEW_CONCURRENCY, PROTECT_SPACES_DEADLINE_MS } from '../devices-unifi-protect.constants';
import { ProtectApiException, ProtectTimeoutException } from '../devices-unifi-protect.exceptions';
import { protectInventoryStoreKey } from '../store/keys';
import { startProtectDeadline } from '../store/protect.deadline';
import type { IProtectAdoptItem, IProtectAdoptionResult, IProtectInventoryDevice } from '../store/protect.types';

import {
	type IProtectCurrentRoom,
	type IProtectPreviewState,
	type IProtectRoom,
	buildProtectAdoptItem,
	buildProtectResult,
	buildProtectRow,
	protectRequestErrorMessage,
	protectRowStatus,
} from './protect-wizard.mappers';

const NS = 'devicesUnifiProtectPlugin.';

export const useDevicesWizard = (): IDeviceWizardAdapter => {
	const { t } = useI18n();
	const flashMessage = useFlashMessage();
	const storesManager = injectStoresManager();
	const devicesStore = storesManager.getStore(devicesStoreKey);
	const inventory = storesManager.getStore(protectInventoryStoreKey);
	const spacesStore = storesManager.getStore(spacesStoreKey);

	const loading = ref(false);
	const adopting = ref(false);
	const previewsReady = ref(false);
	const loadFailed = ref(false);
	const loadError = ref<unknown>(null);
	// Rooms are offered only once this session's own lookup has succeeded: a cached list can be stale, and choices offered while the
	// lookup runs could vanish after one was picked. A failed lookup leaves keep-only selects; the rest of the wizard keeps working.
	const roomsLoaded = ref(false);
	const previewStates = ref<Record<string, IProtectPreviewState>>({});
	const results = ref<IWizardResult[]>([]);
	const sessionGeneration = ref(0);
	// The devices of the adoption in flight, in the order the store sends them; null while none runs
	const adoptingItems = ref<{ key: string; name: string }[] | null>(null);
	let loadController: AbortController | null = null;
	let spacesController: AbortController | null = null;
	const adoptionControllers = new Set<AbortController>();
	let disposed = false;

	const stateOf = (device: IProtectInventoryDevice): IProtectPreviewState => previewStates.value[device.id] ?? null;

	const rows = computed<IWizardRow[]>(() => {
		if (!previewsReady.value) return [];

		const ordered = orderBy(
			inventory.findAll(),
			[(device) => protectRowStatus(device, stateOf(device)).status, (device) => device.name],
			['asc', 'asc']
		);

		const rooms: IProtectRoom[] = !roomsLoaded.value
			? []
			: spacesStore
					.findAll()
					.filter((space) => space.type === SpaceType.ROOM)
					.map((space) => ({ id: space.id, name: space.name }));

		return ordered.map((device) => {
			const panelDevice = device.adoptedDeviceId ? devicesStore.findById(device.adoptedDeviceId) : null;
			const currentSpace = panelDevice?.roomId ? spacesStore.findById(panelDevice.roomId) : null;
			// A room whose name is not loaded is still a room: the keep label must not call it absent.
			const currentRoom: IProtectCurrentRoom = currentSpace
				? { id: currentSpace.id, name: currentSpace.name }
				: panelDevice?.roomId
					? 'unresolved'
					: null;

			// A hidden device's placement is locked, so it is offered no rooms to move to.
			const offeredRooms = panelDevice?.hidden === true ? [] : rooms;

			return buildProtectRow(t, device, stateOf(device), panelDevice?.name ?? null, offeredRooms, currentRoom);
		});
	});

	const controls = computed<IWizardControl[]>(() => {
		const refresh: IWizardControl = {
			type: 'action',
			id: 'refresh',
			label: t(`${NS}wizard.actions.refresh`),
			icon: 'mdi:refresh',
			loading: loading.value || inventory.fetching,
			disabled: loading.value || adopting.value || inventory.fetching || inventory.adopting,
			handler: restart,
		};

		if (!loadFailed.value) return [refresh];

		const inventoryTitle = t(`${NS}wizard.errors.inventory`);
		const inventoryMessage = protectRequestErrorMessage(t, loadError.value, 'wizard.errors.inventory');

		return [
			{
				type: 'banner',
				id: 'inventory-error',
				severity: 'warning',
				title: inventoryTitle,
				...(inventoryMessage !== inventoryTitle ? { message: inventoryMessage } : {}),
				link: {
					label: t(`${NS}wizard.actions.openConfig`),
					to: { name: ConfigRouteNames.CONFIG_PLUGIN_EDIT, params: { plugin: DEVICES_UNIFI_PROTECT_PLUGIN_NAME } },
				},
			},
			refresh,
		];
	});

	const previewAll = async (devices: IProtectInventoryDevice[], signal: AbortSignal): Promise<Record<string, IProtectPreviewState>> => {
		const states: Record<string, IProtectPreviewState> = {};
		let next = 0;

		const worker = async (): Promise<void> => {
			while (next < devices.length) {
				const device = devices[next++];
				if (device === undefined) return;

				try {
					states[device.id] = { preview: await inventory.preview(device, signal) };
				} catch (caught: unknown) {
					signal.throwIfAborted();
					states[device.id] = { failed: caught instanceof ProtectApiException && caught.code === 422 ? 'unsupported' : 'error' };
				}
			}
		};

		await Promise.all(Array.from({ length: Math.min(PROTECT_PREVIEW_CONCURRENCY, devices.length) }, () => worker()));

		return states;
	};

	/** Resolves once no spaces fetch is running, or when the signal aborts. */
	const whenSpacesIdle = (signal: AbortSignal): Promise<void> =>
		new Promise((resolve) => {
			if (!spacesStore.fetching() || signal.aborted) {
				resolve();

				return;
			}

			const done = (): void => {
				stop();
				signal.removeEventListener('abort', done);
				resolve();
			};
			const stop = watch(
				() => spacesStore.fetching(),
				(busy) => {
					if (!busy) done();
				}
			);

			signal.addEventListener('abort', done, { once: true });
		});

	/** A fresh read of the spaces. The store answers from its cache while another fetch runs, so that one is waited out first. */
	const fetchSpaces = async (signal: AbortSignal): Promise<void> => {
		while (spacesStore.fetching()) {
			await whenSpacesIdle(signal);
			signal.throwIfAborted();
		}

		await spacesStore.fetch();
	};

	/** Never rejects. A failure or an expired deadline warns once and leaves keep-only choices; an abort stops quietly. */
	async function loadSpaces(loadSignal: AbortSignal): Promise<void> {
		// The lookup outlives the load that started it, so dispose and a newer lookup abort it through its own controller.
		spacesController?.abort();
		const controller = new AbortController();
		const { signal } = controller;
		spacesController = controller;
		loadSignal.addEventListener('abort', () => controller.abort(), { once: true });

		roomsLoaded.value = false;

		const deadline = startProtectDeadline(PROTECT_SPACES_DEADLINE_MS, signal);

		try {
			await Promise.race([
				fetchSpaces(deadline.signal),
				new Promise<never>((_resolve, reject) => deadline.signal.addEventListener('abort', () => reject(deadline.signal.reason), { once: true })),
			]);

			if (signal.aborted) return;

			roomsLoaded.value = true;
		} catch {
			if (signal.aborted) return;

			flashMessage.warning(t(`${NS}wizard.errors.roomsUnavailable`));
		} finally {
			deadline.clear();
			if (spacesController === controller) spacesController = null;
		}
	}

	/** Starts a new load. The previous one and its in-flight previews are aborted, so only the latest load publishes rows. */
	async function load(): Promise<void> {
		if (disposed) return;

		loadController?.abort();
		const controller = new AbortController();
		const { signal } = controller;
		loadController = controller;

		loading.value = true;
		loadFailed.value = false;
		loadError.value = null;
		previewsReady.value = false;
		previewStates.value = {};
		results.value = [];
		inventory.adoptionResults = [];

		// The panel devices only name the rows that are already adopted, so they load beside the inventory instead of
		// ahead of it, and a failure leaves those rows on their Protect name rather than failing discovery
		const panelDevices = devicesStore.fetch().then(
			() => undefined,
			(caught: unknown) => logger.warn('UniFi Protect wizard could not load the panel devices', caught)
		);

		try {
			// The room lookup runs beside the inventory; rows gain their rooms when it lands and never wait for it past its deadline.
			void loadSpaces(signal);
			const devices = await inventory.fetch(signal);
			const [states] = await Promise.all([
				previewAll(
					devices.filter((device) => device.supported),
					signal
				),
				panelDevices,
			]);
			signal.throwIfAborted();

			previewStates.value = states;
			previewsReady.value = true;
			sessionGeneration.value += 1;
		} catch (caught: unknown) {
			if (!signal.aborted) {
				loadFailed.value = true;
				loadError.value = caught;
			}
		} finally {
			if (loadController === controller) {
				loadController = null;
				loading.value = false;
			}
		}
	}

	async function restart(): Promise<void> {
		await load();
	}

	async function dispose(): Promise<void> {
		disposed = true;
		loadController?.abort();
		spacesController?.abort();
		for (const controller of adoptionControllers) controller.abort();
	}

	const adopt = async (selection: IWizardAdoptSelection[]): Promise<IWizardResult[]> => {
		if (disposed) return [];

		const controller = new AbortController();
		adoptionControllers.add(controller);
		adopting.value = true;
		const names = Object.fromEntries(selection.map((item) => [item.key, item.name]));
		const nameOf = (key: string): string => names[key] ?? inventory.findById(key)?.name ?? key;

		const toResults = (received: IProtectAdoptionResult[], unansweredError: string | null): IWizardResult[] =>
			selection.flatMap((item) => {
				const result = received.find((candidate) => candidate.deviceId === item.key);

				if (result !== undefined) return [buildProtectResult(t, result, nameOf(item.key))];
				if (unansweredError === null) return [];

				return [{ key: item.key, name: nameOf(item.key), identifier: item.key, status: 'failed' as const, error: unansweredError }];
			});

		try {
			const items: IProtectAdoptItem[] = [];
			const missing: IProtectAdoptionResult[] = [];

			for (const item of selection) {
				const device = inventory.findById(item.key);

				if (device === null) {
					missing.push({
						deviceId: item.key,
						modelKey: DevicesUnifiProtectPluginModelKey.camera,
						status: DevicesUnifiProtectPluginAdoptionStatus.failed,
						panelDeviceId: null,
						failureCode: DevicesUnifiProtectPluginAdoptionFailureCode.device_not_found,
						message: null,
						warnings: [],
						stream: null,
					});
				} else {
					items.push(buildProtectAdoptItem(item, device));
				}
			}

			adoptingItems.value = items.map((item) => ({ key: item.deviceId, name: nameOf(item.deviceId) }));

			const adoption = items.length > 0 ? await inventory.adoptBatch(items, controller.signal) : [];
			controller.signal.throwIfAborted();

			results.value = toResults([...adoption, ...missing], null);

			return results.value;
		} catch (caught: unknown) {
			if (controller.signal.aborted) return [];

			// Only a definite refusal before any adoption may reject so the shell keeps Confirm: a 4xx, or 503 (console not connected,
			// which the backend refuses up front) with nothing answered yet. Every other failure after a chunk was sent (timeout,
			// unparseable response, 5xx, network error) may have adopted devices already, so its outcome is unknown and is reported
			// per device instead.
			const received = [...inventory.adoptionResults];
			const refused =
				caught instanceof ProtectApiException && caught.code !== undefined && ((caught.code >= 400 && caught.code < 500) || caught.code === 503);

			const mapped = protectRequestErrorMessage(t, caught, 'wizard.errors.adoption');

			if (refused && received.length === 0) {
				flashMessage.error(mapped);

				throw caught;
			}

			// A refusal of a later chunk is definite for the unanswered devices, so its mapped message stays accurate.
			const message = refused ? mapped : t(`${NS}wizard.errors.${caught instanceof ProtectTimeoutException ? 'adoptionTimeout' : 'adoptionUnknown'}`);

			flashMessage.error(message);

			results.value = toResults(received, message);

			return results.value;
		} finally {
			adoptionControllers.delete(controller);
			adopting.value = false;
			adoptingItems.value = null;
		}
	};

	// The store publishes its results after every request, one device each, so the count of results is the count of
	// devices done and the next item in line is the one being added
	const adoptionProgress = computed<IWizardAdoptionProgress | null>(() => {
		const items = adoptingItems.value;

		if (items === null || items.length === 0) return null;

		const completed = Math.min(inventory.adoptionResults.length, items.length);

		return { total: items.length, completed, current: items[completed]?.name ?? null };
	});

	return {
		title: t(`${NS}wizard.title`),
		subtitle: t(`${NS}wizard.subtitle`),
		breadcrumbLabel: t(`${NS}wizard.breadcrumb`),
		pluginType: DEVICES_UNIFI_PROTECT_PLUGIN_NAME,
		identifierLabel: t(`${NS}wizard.columns.identifier`),
		identifierPriority: 'low',
		confirmationMode: 'selection-only',
		rows,
		results: computed(() => results.value),
		columns: [
			{ key: 'kind', label: t(`${NS}wizard.columns.kind`), steps: ['discover', 'select'], width: 120, priority: 'low' },
			{ key: 'mapping', label: t(`${NS}wizard.columns.mapping`), steps: ['select'], minWidth: 140 },
			{ key: 'streams', label: t(`${NS}wizard.columns.streams`), steps: ['select'], minWidth: 160 },
			{ key: 'stream', label: t(`${NS}wizard.columns.stream`), steps: ['results'], minWidth: 160 },
			{ key: 'notes', label: t(`${NS}wizard.columns.notes`), steps: ['results'], minWidth: 140 },
		],
		controls,
		adoptionProgress,
		sessionKey: computed(() => (sessionGeneration.value === 0 ? null : `protect-session-${sessionGeneration.value}`)),
		ready: computed(() => previewsReady.value || loadFailed.value),
		busy: computed(() => loading.value || adopting.value || inventory.fetching || inventory.adopting),
		capabilities: { addMore: true },
		start: load,
		adopt,
		restart,
		dispose,
	};
};
