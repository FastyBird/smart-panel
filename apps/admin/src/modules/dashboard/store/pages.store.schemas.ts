import { v4 as uuid } from 'uuid';
import { type ZodType, z } from 'zod';

import type {
	DashboardModuleCreatePageSchema,
	DashboardModuleUpdatePageSchema,
	DashboardModulePageSchema,
} from '../../../openapi.constants';

import { DataSourceResSchema } from './data-sources.store.schemas';
import { ItemIdSchema } from './types';

type ApiCreatePage = DashboardModuleCreatePageSchema;
type ApiUpdatePage = DashboardModuleUpdatePageSchema;
type ApiPage = DashboardModulePageSchema;

// STORE STATE
// ===========

export const PageSchema = z.object({
	id: ItemIdSchema,
	type: z.string().trim().nonempty(),
	draft: z.boolean().default(false),
	title: z.string().trim().nonempty(),
	icon: z.string().trim().nullable().default(null),
	order: z.number().default(0),
	// The backend's revision of the page, sent with a reorder so a page changed elsewhere refuses it. A draft has none yet
	revision: z.number().int().min(1).default(1),
	showTopBar: z.boolean().default(true),
	displays: z.array(z.string().uuid()).nullable().default(null),
	createdAt: z.union([z.string().datetime({ offset: true }), z.date()]).transform((date) => (date instanceof Date ? date : new Date(date))),
	updatedAt: z
		.union([z.string().datetime({ offset: true }), z.date()])
		.transform((date) => (date instanceof Date ? date : new Date(date)))
		.optional()
		.nullable()
		.default(null),
});

export const PagesStateSemaphoreSchema = z.object({
	fetching: z.object({
		items: z.boolean().default(false),
		item: z.array(ItemIdSchema),
	}),
	creating: z.array(ItemIdSchema),
	updating: z.array(ItemIdSchema),
	deleting: z.array(ItemIdSchema),
});

// STORE ACTIONS
// =============

export const PagesOnSetActionPayloadSchema = z.object({
	id: ItemIdSchema,
	type: z.string().trim().nonempty(),
	data: z.looseObject({}),
	// Set for an update event: one that arrives after the page was removed is ignored instead of bringing it back
	update: z.boolean().optional(),
});

export const PagesSetActionPayloadSchema = z.object({
	id: ItemIdSchema,
	data: z
		.object({
			type: z.string().trim().nonempty(),
			title: z.string().trim().nonempty(),
			icon: z
				.string()
				.trim()
				.transform((val) => (val === '' ? null : val))
				.nullable()
				.default(null)
				.optional(),
			order: z.number().default(0),
			showTopBar: z.boolean().default(true),
			displays: z.array(z.string().uuid()).nullable().default(null),
		})
		.catchall(z.unknown()),
});

export const PagesUnsetActionPayloadSchema = z.object({
	id: ItemIdSchema,
});

export const PagesGetActionPayloadSchema = z.object({
	id: ItemIdSchema,
});

export const PagesAddActionPayloadSchema = z.object({
	id: ItemIdSchema.optional().default(uuid()),
	draft: z.boolean().optional().default(false),
	data: z
		.object({
			type: z.string().trim().nonempty(),
			title: z.string().trim().nonempty(),
			icon: z
				.string()
				.trim()
				.transform((val) => (val === '' ? null : val))
				.nullable()
				.default(null)
				.optional(),
			order: z.number().default(0),
			showTopBar: z.boolean().default(true).optional(),
			displays: z.array(z.string().uuid()).nullable().optional(),
		})
		.catchall(z.unknown()),
});

export const PagesEditActionPayloadSchema = z.object({
	id: ItemIdSchema,
	data: z
		.object({
			type: z.string().trim().nonempty(),
			title: z.string().trim().optional(),
			icon: z
				.string()
				.trim()
				.transform((val) => (val === '' ? null : val))
				.nullable()
				.default(null)
				.optional(),
			order: z.number().optional(),
			showTopBar: z.boolean().optional(),
			displays: z.array(z.string().uuid()).nullable().optional(),
		})
		.catchall(z.unknown()),
});

export const PagesReorderActionPayloadSchema = z.object({
	items: z
		.array(
			z.object({
				id: ItemIdSchema,
				// Any finite number: the edit form saves negative orders too, and older installs may hold fractional ones
				order: z.number().finite(),
				// The revision the new order is based on: the one the page had when the move read it
				revision: z.number().int().min(1),
			})
		)
		.nonempty(),
});

export const PagesSaveActionPayloadSchema = z.object({
	id: ItemIdSchema,
});

export const PagesRemoveActionPayloadSchema = z.object({
	id: ItemIdSchema,
});

export const PagesBulkRemoveActionPayloadSchema = z.object({
	ids: z.array(ItemIdSchema).nonempty(),
});

export const PagesBulkResultSchema = z.object({
	succeeded: z.array(z.string()),
	failed: z.array(z.object({ id: z.string(), reason: z.string() })),
});

// BACKEND API
// ===========

export const PageCreateReqSchema: ZodType<ApiCreatePage> = z.object({
	id: z.string().uuid().optional(),
	type: z.string().trim().nonempty(),
	title: z.string().trim().nonempty(),
	icon: z
		.string()
		.trim()
		.transform((val) => (val === '' ? null : val))
		.nullable()
		.optional(),
	order: z.number(),
	show_top_bar: z.boolean().optional(),
	displays: z.array(z.string().uuid()).nullable().optional(),
});

export const PageUpdateReqSchema: ZodType<ApiUpdatePage> = z.object({
	type: z.string().trim().nonempty(),
	title: z.string().trim().nonempty().optional(),
	icon: z
		.string()
		.trim()
		.transform((val) => (val === '' ? null : val))
		.nullable()
		.optional(),
	order: z.number().optional(),
	show_top_bar: z.boolean().optional(),
	displays: z.array(z.string().uuid()).nullable().optional(),
});

export const PageResSchema: ZodType<ApiPage> = z.object({
	id: z.string().uuid(),
	type: z.string().trim().nonempty(),
	title: z.string().trim().nonempty(),
	icon: z.string().trim().nullable(),
	order: z.number(),
	revision: z.number(),
	show_top_bar: z.boolean(),
	data_source: z.array(DataSourceResSchema),
	displays: z.array(z.string().uuid()).nullable(),
	created_at: z.string().date(),
	updated_at: z.string().date().nullable(),
});
