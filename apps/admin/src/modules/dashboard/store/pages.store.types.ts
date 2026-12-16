import type { Ref } from 'vue';

import type { Store } from 'pinia';

import { z } from 'zod';

import {
	PageCreateReqSchema,
	PageResSchema,
	PageSchema,
	PageUpdateReqSchema,
	PagesAddActionPayloadSchema,
	PagesBulkRemoveActionPayloadSchema,
	PagesBulkResultSchema,
	PagesEditActionPayloadSchema,
	PagesGetActionPayloadSchema,
	PagesOnSetActionPayloadSchema,
	PagesRemoveActionPayloadSchema,
	PagesSaveActionPayloadSchema,
	PagesSetActionPayloadSchema,
	PagesReorderActionPayloadSchema,
	PagesStateSemaphoreSchema,
	PagesUnsetActionPayloadSchema,
} from './pages.store.schemas';

// STORE STATE
// ===========

export type IPage = z.infer<typeof PageSchema>;

export type IPagesStateSemaphore = z.infer<typeof PagesStateSemaphoreSchema>;

// STORE ACTIONS
// =============

export type IPagesOnEventActionPayload = z.infer<typeof PagesOnSetActionPayloadSchema>;

export type IPagesSetActionPayload = z.infer<typeof PagesSetActionPayloadSchema>;

export type IPagesUnsetActionPayload = z.infer<typeof PagesUnsetActionPayloadSchema>;

export type IPagesGetActionPayload = z.infer<typeof PagesGetActionPayloadSchema>;

// `fresh`: send a list read of its own rather than share one already on its way (sent before the caller's changes)
export interface IPagesFetchActionPayload {
	fresh?: boolean;
}

export type IPagesAddActionPayload = z.infer<typeof PagesAddActionPayloadSchema>;

export type IPagesEditActionPayload = z.infer<typeof PagesEditActionPayloadSchema>;

export type IPagesReorderActionPayload = z.infer<typeof PagesReorderActionPayloadSchema>;

export type IPagesSaveActionPayload = z.infer<typeof PagesSaveActionPayloadSchema>;

export type IPagesRemoveActionPayload = z.infer<typeof PagesRemoveActionPayloadSchema>;

export type IPagesBulkRemoveActionPayload = z.infer<typeof PagesBulkRemoveActionPayloadSchema>;

export type IPagesBulkResult = z.infer<typeof PagesBulkResultSchema>;

// STORE
// =====

export interface IPagesStoreState {
	data: Ref<{ [key: IPage['id']]: IPage }>;
	semaphore: Ref<IPagesStateSemaphore>;
	firstLoad: Ref<boolean>;
}

export interface IPagesStoreActions {
	// Getters
	firstLoadFinished: () => boolean;
	getting: (id: IPage['id']) => boolean;
	fetching: () => boolean;
	// Whether a create, edit, order change or removal of the page is on its way (the read after a failed one included)
	saving: (id: IPage['id']) => boolean;
	findById: (id: IPage['id']) => IPage | null;
	findAll: () => IPage[];
	// Actions
	onEvent: (payload: IPagesOnEventActionPayload) => IPage | null;
	set: (payload: IPagesSetActionPayload) => IPage;
	unset: (payload: IPagesUnsetActionPayload) => void;
	get: (payload: IPagesGetActionPayload) => Promise<IPage>;
	fetch: (payload?: IPagesFetchActionPayload) => Promise<IPage[]>;
	add: (payload: IPagesAddActionPayload) => Promise<IPage>;
	edit: (payload: IPagesEditActionPayload) => Promise<IPage>;
	// Saves the order of several pages at once: the backend saves all of them or none
	reorder: (payload: IPagesReorderActionPayload) => Promise<IPage[]>;
	save: (payload: IPagesSaveActionPayload) => Promise<IPage>;
	remove: (payload: IPagesRemoveActionPayload) => Promise<boolean>;
	bulkRemove: (payload: IPagesBulkRemoveActionPayload) => Promise<IPagesBulkResult>;
	isLoaded: () => boolean;
	refresh: () => Promise<unknown>;
}

export type PagesStoreSetup = IPagesStoreState & IPagesStoreActions;

// BACKEND API
// ===========

export type IPageCreateReq = z.infer<typeof PageCreateReqSchema>;

export type IPageUpdateReq = z.infer<typeof PageUpdateReqSchema>;

export type IPageRes = z.infer<typeof PageResSchema>;

// STORE
export type PagesStore = Store<string, IPagesStoreState, object, IPagesStoreActions>;
