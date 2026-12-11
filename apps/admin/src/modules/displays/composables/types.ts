import type { ComputedRef, Reactive, Ref } from 'vue';

import type { FormInstance } from 'element-plus';
import { z } from 'zod';

import type { NumberFormatSetting } from '../../../common/utils/number.utils';
import type { FormResultType } from '../displays.constants';
import type { IDisplay, IDisplayToken } from '../store/displays.store.types';

import { DisplaysFilterSchema } from './schemas';

export type IDisplaysFilter = z.infer<typeof DisplaysFilterSchema>;

export interface IUseDisplay {
	display: ComputedRef<IDisplay | null>;
	tokens: Ref<IDisplayToken[]>;
	isLoading: ComputedRef<boolean>;
	/** Whether this display's removal is on its way: the store drops it until the request settles */
	isRemoving: ComputedRef<boolean>;
	/** Whether this display went missing by a removal made here that was first reported as failed. Not reactive */
	wasRemovedHere: () => boolean;
	fetchDisplay: () => Promise<void>;
	fetchTokens: () => Promise<void>;
	revokeToken: () => Promise<boolean>;
}

export interface IUseDisplays {
	displays: ComputedRef<IDisplay[]>;
	isLoading: ComputedRef<boolean>;
	isLoaded: ComputedRef<boolean>;
	fetchDisplays: () => Promise<void>;
	options: ComputedRef<{ value: IDisplay['id']; label: string }[]>;
}

export interface IUseDisplaysDataSource {
	displays: ComputedRef<IDisplay[]>;
	displaysPaginated: ComputedRef<IDisplay[]>;
	totalRows: ComputedRef<number>;
	areLoading: ComputedRef<boolean>;
	loaded: ComputedRef<boolean>;
	fetchDisplays: () => Promise<void>;
	filters: Ref<IDisplaysFilter>;
	filtersActive: ComputedRef<boolean>;
	paginateSize: Ref<number>;
	paginatePage: Ref<number>;
	sortBy: Ref<'name' | 'version' | 'screenWidth' | 'status' | undefined>;
	sortDir: Ref<'asc' | 'desc' | null>;
	resetFilter: () => void;
}

export interface IUseDisplaysActions {
	// onConfirmed runs once the user confirms, right before the display leaves the store
	remove: (id: IDisplay['id'], options?: { onConfirmed?: () => void }) => Promise<boolean>;
	bulkRemove: (displays: IDisplay[]) => Promise<void>;
}

export type HomeMode = 'auto_space' | 'explicit';


export type TemperatureUnit = 'celsius' | 'fahrenheit';
export type WindSpeedUnit = 'ms' | 'kmh' | 'mph' | 'knots';
export type PressureUnit = 'hpa' | 'mbar' | 'inhg' | 'mmhg';
export type PrecipitationUnit = 'mm' | 'inches';
export type DistanceUnit = 'km' | 'miles' | 'meters' | 'feet';

export interface IDisplayEditForm {
	id: string;
	name: string | null;
	// Space assignment (the space's type decides what the panel renders)
	spaceId: string | null;
	unitSize: number;
	rows: number;
	cols: number;
	brightness: number;
	screenLockDuration: number;
	darkMode: boolean;
	screenSaver: boolean;
	screenPowerOff: boolean;
	// Audio settings
	speaker: boolean;
	speakerVolume: number;
	microphone: boolean;
	microphoneVolume: number;
	// Home page configuration
	homeMode: HomeMode;
	homePageId: string | null;
	// Unit overrides ('' = use system default; mapped to null on submit)
	numberFormat: NumberFormatSetting | '';
	temperatureUnit: TemperatureUnit | '';
	windSpeedUnit: WindSpeedUnit | '';
	pressureUnit: PressureUnit | '';
	precipitationUnit: PrecipitationUnit | '';
	distanceUnit: DistanceUnit | '';
	// Weather location override (null = use primary from weather config)
	weatherLocationId: string | null;
}

export interface IUseDisplayEditForm {
	model: Reactive<IDisplayEditForm>;
	formEl: Ref<FormInstance | undefined>;
	formChanged: Ref<boolean>;
	submit: () => Promise<'saved'>;
	clear: () => void;
	formResult: Ref<FormResultType>;
}
