import type { ComputedRef, Reactive, Ref, WritableComputedRef } from 'vue';

import type { FormInstance } from 'element-plus';

import type { IPlugin, IPluginElement } from '../../../common';
import type { FormResultType } from '../spaces.constants';
import type { ISpacePluginRoutes, ISpacePluginsComponents, ISpacePluginsSchemas } from '../spaces.types';
import type { ISpacesZoneGroup } from '../spaces.utils';
import type { ISpace, ISpaceEditData } from '../store/spaces.store.types';

import type { SpaceAddFormSchemaType, SpaceEditFormSchemaType } from './schemas';

export interface ISpacesFilter {
	search?: string | undefined;
	types: string[];
}

export type SpacesViewMode = 'zones' | 'flat';

export interface IUseSpacesDataSource {
	spaces: ComputedRef<ISpace[]>;
	spacesPaginated: ComputedRef<ISpace[]>;
	// The number of list pages when By zone cuts them between groups; null in the flat view, where the size decides
	spacesPageCount: ComputedRef<number | null>;
	// The By zone groups of the listed spaces; empty in the flat view
	spaceGroups: ComputedRef<ISpacesZoneGroup[]>;
	viewMode: WritableComputedRef<SpacesViewMode>;
	totalRows: ComputedRef<number>;
	areLoading: ComputedRef<boolean>;
	loaded: ComputedRef<boolean>;
	fetchSpaces: () => Promise<void>;
	filters: Ref<ISpacesFilter>;
	filtersActive: ComputedRef<boolean>;
	paginateSize: Ref<number>;
	paginatePage: Ref<number>;
	sortBy: Ref<'name' | 'type' | 'displayOrder' | undefined>;
	sortDir: Ref<'asc' | 'desc' | null>;
	resetFilter: () => void;
}

export interface IUseSpace {
	space: ComputedRef<ISpace | null>;
	fetching: ComputedRef<boolean>;
	fetchSpace: () => Promise<ISpace | null>;
	editSpace: (data: ISpaceEditData) => Promise<ISpace>;
	removeSpace: () => Promise<void>;
}

export interface IUseSpaces {
	spaces: ComputedRef<ISpace[]>;
	roomSpaces: ComputedRef<ISpace[]>;
	zoneSpaces: ComputedRef<ISpace[]>;
	floorZoneSpaces: ComputedRef<ISpace[]>;
	fetching: ComputedRef<boolean>;
	// Only the read of the whole collection, not of a single space
	fetchingSpaces: ComputedRef<boolean>;
	firstLoadFinished: ComputedRef<boolean>;
	fetchSpaces: () => Promise<ISpace[]>;
	findById: (id: ISpace['id']) => ISpace | null;
}

export interface IUseSpacesActions {
	remove: (id: ISpace['id']) => Promise<boolean>;
	bulkRemove: (spaces: ISpace[]) => Promise<void>;
}

export type ISpaceAddForm = SpaceAddFormSchemaType;

export type ISpaceEditForm = SpaceEditFormSchemaType;

export interface IUseSpaceAddForm<TForm extends ISpaceAddForm = ISpaceAddForm> {
	model: Reactive<TForm>;
	formEl: Ref<FormInstance | undefined>;
	formChanged: Ref<boolean>;
	submit: () => Promise<'added'>;
	clear: () => void;
	formResult: Ref<FormResultType>;
	createdSpace: Ref<ISpace | null>;
}

export interface IUseSpaceEditForm<TForm extends ISpaceEditForm = ISpaceEditForm> {
	model: Reactive<TForm>;
	formEl: Ref<FormInstance | undefined>;
	formChanged: Ref<boolean>;
	submit: () => Promise<'saved'>;
	clear: () => void;
	formResult: Ref<FormResultType>;
}

export interface IUseSpacesPlugins {
	plugins: ComputedRef<IPlugin<ISpacePluginsComponents, ISpacePluginsSchemas, ISpacePluginRoutes>[]>;
	options: ComputedRef<{ value: IPluginElement['type']; label: string; disabled: boolean }[]>;
	wizardOptions: ComputedRef<{ value: IPlugin['type']; label: string; description: string; disabled: boolean }[]>;
	getByPluginType: (type: IPlugin['type']) => IPlugin<ISpacePluginsComponents, ISpacePluginsSchemas, ISpacePluginRoutes> | undefined;
	getByType: (type: IPluginElement['type']) => IPlugin<ISpacePluginsComponents, ISpacePluginsSchemas, ISpacePluginRoutes> | undefined;
	getElement: (type: IPluginElement['type']) => IPluginElement<ISpacePluginsComponents, ISpacePluginsSchemas> | undefined;
}

export interface IUseSpacesPlugin {
	plugin: ComputedRef<IPlugin<ISpacePluginsComponents, ISpacePluginsSchemas, ISpacePluginRoutes> | undefined>;
	element: ComputedRef<IPluginElement<ISpacePluginsComponents, ISpacePluginsSchemas> | undefined>;
}

export interface IUseSpacesListCounts {
	// Devices in the space, or null while the devices are loading or when the space type has no device placement
	deviceCount: (space: ISpace) => number | null;
	// Displays assigned to the space, or null while the displays are loading
	displayCount: (space: ISpace) => number | null;
	fetchCounts: () => Promise<void>;
}
