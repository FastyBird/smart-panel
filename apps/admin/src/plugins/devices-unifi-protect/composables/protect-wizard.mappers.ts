import type { ComposerTranslation } from 'vue-i18n';

import type {
	IWizardAdoptSelection,
	IWizardCell,
	IWizardResult,
	IWizardRow,
	IWizardRowOption,
	IWizardRowStatus,
	IWizardSelectOption,
} from '../../../modules/devices';
import {
	DevicesUnifiProtectPluginAdoptionStatus,
	DevicesUnifiProtectPluginModelKey,
	DevicesUnifiProtectPluginPreviewWarningSeverity,
	DevicesUnifiProtectPluginStreamOutcome,
	DevicesUnifiProtectPluginStreamQuality,
} from '../../../openapi.constants';
import type { DevicesModuleDeviceCategory } from '../../../openapi.constants';
import {
	PROTECT_SPACE_KEEP_VALUE,
	PROTECT_SPACE_OPTION,
	PROTECT_STREAM_ENABLED_OPTION,
	PROTECT_STREAM_QUALITY_OPTION,
} from '../devices-unifi-protect.constants';
import { ProtectApiException, ProtectTimeoutException } from '../devices-unifi-protect.exceptions';
import type { IProtectAdoptItem, IProtectAdoptionResult, IProtectInventoryDevice, IProtectMappingPreview } from '../store/protect.types';

/** null = not previewed yet; `unsupported` is a 422 from the preview, `error` any other failure. */
export type IProtectPreviewState = { preview: IProtectMappingPreview } | { failed: 'unsupported' | 'error' } | null;

const NS = 'devicesUnifiProtectPlugin.';

const QUALITIES = [
	DevicesUnifiProtectPluginStreamQuality.high,
	DevicesUnifiProtectPluginStreamQuality.medium,
	DevicesUnifiProtectPluginStreamQuality.low,
];

const isQuality = (value: unknown): value is DevicesUnifiProtectPluginStreamQuality => QUALITIES.some((quality) => quality === value);

const previewOf = (state: IProtectPreviewState): IProtectMappingPreview | null => (state !== null && 'preview' in state ? state.preview : null);

export const protectRowStatus = (
	device: IProtectInventoryDevice,
	state: IProtectPreviewState
): { status: IWizardRowStatus; statusLabelKey?: string; adoptable: boolean } => {
	if (!device.supported || (state !== null && 'failed' in state && state.failed === 'unsupported')) {
		return { status: 'unsupported', adoptable: false };
	}

	if (state === null) {
		return { status: 'checking', adoptable: false };
	}

	if ('failed' in state) {
		return { status: 'needs_attention', statusLabelKey: 'wizard.statuses.previewFailed', adoptable: false };
	}

	if (!state.preview.readyToAdopt) {
		return { status: 'needs_attention', statusLabelKey: 'wizard.statuses.notReady', adoptable: false };
	}

	if (device.adopted) {
		return { status: 'already_registered', adoptable: true };
	}

	if (!device.connected) {
		return { status: 'needs_attention', statusLabelKey: 'wizard.statuses.offline', adoptable: true };
	}

	return { status: 'ready', adoptable: true };
};

/** A room the adopted device can be placed in. */
export interface IProtectRoom {
	id: string;
	name: string;
}

/** An adopted device's room: the room when known, null when it has none, 'unresolved' when it has one whose name is not loaded. */
export type IProtectCurrentRoom = IProtectRoom | null | 'unresolved';

export const protectSpaceOption = (
	t: ComposerTranslation,
	rooms: IProtectRoom[],
	adopted: boolean,
	currentRoom: IProtectCurrentRoom
): IWizardSelectOption => {
	const keepLabel = !adopted
		? t(`${NS}wizard.options.spaceNone`)
		: currentRoom === 'unresolved'
			? t(`${NS}wizard.options.spaceKeepUnknown`)
			: currentRoom !== null
				? t(`${NS}wizard.options.spaceKeep`, { space: currentRoom.name })
				: t(`${NS}wizard.options.spaceKeepNone`);

	return {
		kind: 'select',
		key: PROTECT_SPACE_OPTION,
		label: t(`${NS}wizard.options.space`),
		filterable: true,
		default: PROTECT_SPACE_KEEP_VALUE,
		choices: [{ value: PROTECT_SPACE_KEEP_VALUE, label: keepLabel }, ...rooms.map((room) => ({ value: room.id, label: room.name }))],
	};
};

export const protectStreamOptions = (t: ComposerTranslation, preview: IProtectMappingPreview): IWizardRowOption[] => {
	if (preview.stream === null) {
		return [];
	}

	return [
		{
			kind: 'switch',
			key: PROTECT_STREAM_ENABLED_OPTION,
			label: t(`${NS}wizard.options.streamEnabled`),
			default: true,
			offHint: t(`${NS}wizard.options.streamUnchanged`),
		},
		{
			kind: 'select',
			key: PROTECT_STREAM_QUALITY_OPTION,
			label: t(`${NS}wizard.options.streamQuality`),
			default: preview.stream.defaultQuality,
			choices: QUALITIES.map((quality) => ({ value: quality, label: t(`${NS}config.defaultStreamQuality.${quality}`) })),
			visibleWhen: { key: PROTECT_STREAM_ENABLED_OPTION, equals: true },
		},
	];
};

const mappingCell = (t: ComposerTranslation, preview: IProtectMappingPreview): IWizardCell => {
	const severities = preview.warnings.map((warning) => warning.severity);
	const variant = severities.includes(DevicesUnifiProtectPluginPreviewWarningSeverity.error)
		? 'danger'
		: severities.includes(DevicesUnifiProtectPluginPreviewWarningSeverity.warning)
			? 'warning'
			: severities.length > 0
				? 'info'
				: 'success';
	const count = preview.warnings.length;

	return {
		render: 'tag',
		variant,
		value: t(`${NS}wizard.values.warnings`, { count }, count),
		...(count > 0 ? { tooltip: preview.warnings.map((warning) => t(`${NS}wizard.warnings.${warning.code}`)).join('\n') } : {}),
	};
};

const streamQualityLabel = (t: ComposerTranslation, quality: string): string => {
	if (isQuality(quality)) {
		return t(`${NS}config.defaultStreamQuality.${quality}`);
	}

	return quality === 'package' ? t(`${NS}wizard.values.packageStream`) : quality;
};

const streamsCell = (t: ComposerTranslation, stream: NonNullable<IProtectMappingPreview['stream']>): IWizardCell => {
	if (stream.enabledQualities === null) {
		return { render: 'text', value: t(`${NS}wizard.values.streamsUnknown`), muted: true };
	}

	return {
		render: 'text',
		value:
			stream.enabledQualities.length === 0
				? t(`${NS}wizard.values.streamsNone`)
				: stream.enabledQualities.map((quality) => streamQualityLabel(t, quality)).join(', '),
	};
};

export const buildProtectRow = (
	t: ComposerTranslation,
	device: IProtectInventoryDevice,
	state: IProtectPreviewState,
	panelName: string | null,
	rooms: IProtectRoom[],
	currentRoom: IProtectCurrentRoom
): IWizardRow => {
	const preview = previewOf(state);
	const { status, statusLabelKey, adoptable } = protectRowStatus(device, state);
	const category = (preview?.category ?? device.suggestedCategory ?? null) as DevicesModuleDeviceCategory | null;

	const cells: Record<string, IWizardCell> = {
		kind: { render: 'text', value: t(`${NS}wizard.kinds.${device.modelKey}`) },
	};

	if (preview !== null) {
		cells.mapping = mappingCell(t, preview);

		if (preview.stream !== null) {
			cells.streams = streamsCell(t, preview.stream);
		}
	}

	return {
		key: device.id,
		identifier: device.id,
		label: device.name,
		subLabel: [device.model, device.mac].filter(Boolean).join(' · ') || null,
		status,
		...(statusLabelKey ? { statusLabel: t(`${NS}${statusLabelKey}`) } : {}),
		adoptable,
		willUpdate: device.adopted,
		suggestedName: panelName ?? device.name,
		suggestedCategory: category,
		categoryOptions: category ? [{ value: category, label: t(`devicesModule.categories.devices.${category}`) }] : [],
		cells,
		...(preview !== null
			? {
					options: [
						protectSpaceOption(t, rooms, device.adopted, currentRoom),
						...(device.modelKey === DevicesUnifiProtectPluginModelKey.camera ? protectStreamOptions(t, preview) : []),
					],
				}
			: {}),
	};
};

export const buildProtectAdoptItem = (selection: IWizardAdoptSelection, device: IProtectInventoryDevice): IProtectAdoptItem => {
	const space = selection.options?.[PROTECT_SPACE_OPTION];
	const item: IProtectAdoptItem = {
		deviceId: device.id,
		modelKey: device.modelKey,
		...(typeof space === 'string' && space !== PROTECT_SPACE_KEEP_VALUE ? { spaceId: space } : {}),
	};

	if (device.modelKey !== DevicesUnifiProtectPluginModelKey.camera) {
		return item;
	}

	// A camera is never sent without a stream block: an omitted block would let the backend enable the console streams.
	// Streams are enabled only on an explicit switch-on; absent options or a switched-off option send enabled false.
	if (selection.options?.[PROTECT_STREAM_ENABLED_OPTION] !== true) {
		return { ...item, stream: { enabled: false } };
	}

	const quality = selection.options[PROTECT_STREAM_QUALITY_OPTION];

	return { ...item, stream: { enabled: true, quality: isQuality(quality) ? quality : DevicesUnifiProtectPluginStreamQuality.medium } };
};

const streamOutcomeCell = (t: ComposerTranslation, stream: NonNullable<IProtectAdoptionResult['stream']>): IWizardCell => {
	switch (stream.status) {
		case DevicesUnifiProtectPluginStreamOutcome.enabled:
			return {
				render: 'tag',
				variant: 'success',
				value: t(`${NS}wizard.streamOutcomes.enabled`, { quality: stream.quality ? t(`${NS}config.defaultStreamQuality.${stream.quality}`) : '-' }),
			};
		case DevicesUnifiProtectPluginStreamOutcome.already_enabled:
			return { render: 'tag', variant: 'info', value: t(`${NS}wizard.streamOutcomes.already_enabled`) };
		case DevicesUnifiProtectPluginStreamOutcome.not_requested:
			return { render: 'text', value: t(`${NS}wizard.streamOutcomes.not_requested`), muted: true };
		default:
			return {
				render: 'tag',
				variant: 'warning',
				value: t(`${NS}wizard.streamOutcomes.failed`),
				...(stream.failureCategory ? { tooltip: t(`${NS}errorCategories.${stream.failureCategory}`) } : {}),
			};
	}
};

/** The backend `message` is never used: it can carry console URLs and tokens. */
export const buildProtectResult = (t: ComposerTranslation, result: IProtectAdoptionResult, name: string): IWizardResult => {
	const cells: Record<string, IWizardCell> = {};

	if (result.stream) {
		cells.stream = streamOutcomeCell(t, result.stream);
	}

	if (result.warnings.length > 0) {
		cells.notes = {
			render: 'tag',
			variant: 'warning',
			value: t(`${NS}wizard.values.incomplete`),
			tooltip: result.warnings.map((warning) => t(`${NS}wizard.adoptionWarnings.${warning}`)).join('\n'),
		};
	}

	return {
		key: result.deviceId,
		name,
		identifier: result.deviceId,
		status: result.status,
		error: result.status === DevicesUnifiProtectPluginAdoptionStatus.failed ? t(`${NS}wizard.failures.${result.failureCode ?? 'unknown'}`) : null,
		cells,
	};
};

/** Never returns `error.message`: it can carry console details. `fallbackKey` is relative to the plugin namespace. */
export const protectRequestErrorMessage = (t: ComposerTranslation, error: unknown, fallbackKey: string): string => {
	if (error instanceof ProtectTimeoutException) {
		return t(`${NS}wizard.errors.timeout`);
	}

	if (error instanceof ProtectApiException && error.code === 503) {
		return t(`${NS}wizard.errors.consoleUnavailable`);
	}

	return t(`${NS}${fallbackKey}`);
};
