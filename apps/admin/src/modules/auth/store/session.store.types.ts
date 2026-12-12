import type { Ref } from 'vue';

import type { Store } from 'pinia';

import { z } from 'zod';

import { type IUser } from '../../users';

import {
	AuthTokenPairResSchema,
	SessionCreateActionPayloadSchema,
	SessionEditActionPayloadSchema,
	SessionLoginReqSchema,
	SessionRegisterActionPayloadSchema,
	SessionStateSemaphoreSchema,
	TokenPairSchema,
	TokenPayloadSchema,
} from './session.store.schemas';

export type ITokenPayload = z.infer<typeof TokenPayloadSchema>;

// STORE STATE
// ===========

export type ITokenPair = z.infer<typeof TokenPairSchema>;

export type ISessionStateSemaphore = z.infer<typeof SessionStateSemaphoreSchema>;

// STORE ACTIONS
// =============

export type ISessionCreateActionPayload = z.infer<typeof SessionCreateActionPayloadSchema>;

export type ISessionEditActionPayload = z.infer<typeof SessionEditActionPayloadSchema>;

export type ISessionRegisterActionPayload = z.infer<typeof SessionRegisterActionPayloadSchema>;

// STORE
// =====

export interface ISessionStoreState {
	/** Changes at authentication boundaries; token refresh keeps the same generation. */
	sessionGeneration: Ref<number>;
	profile: Ref<IUser | null>;
	tokenPair: Ref<ITokenPair | null>;
	semaphore: Ref<ISessionStateSemaphore>;
}

/**
 * How a refresh ended: `rejected` - there is no session to continue (no refresh token, the backend refused it, or a
 * sign-out is pending); `unavailable` - the backend answered with a server error, which says nothing about the session.
 */
export type SessionRefreshResult = 'refreshed' | 'rejected' | 'unavailable';

export interface ISessionStoreActions {
	// Getters
	accessToken: () => string | null;
	isSignedIn: () => boolean;
	isExpired: () => boolean;
	// Actions
	initialize: () => Promise<boolean>;
	get: () => Promise<IUser>;
	create: (payload: ISessionCreateActionPayload) => Promise<IUser>;
	edit: (payload: ISessionEditActionPayload) => Promise<boolean>;
	register: (payload: ISessionRegisterActionPayload) => Promise<boolean>;
	refresh: () => Promise<boolean>;
	/** As `refresh`, but tells a refused session apart from a backend that could not refresh it right now */
	refreshSession: () => Promise<SessionRefreshResult>;
	/** Ends the session locally and then on the backend; resolves whether the backend confirmed the sign-out */
	logout: () => Promise<boolean>;
	/** Ends the session locally: the in-memory tokens and, in the storage transport, the stored refresh token */
	clear: () => void;
}

export type SessionStoreSetup = ISessionStoreState & ISessionStoreActions;

// BACKEND API
// ===========

export type ISessionLoginReq = z.infer<typeof SessionLoginReqSchema>;

export type IAuthTokenPairRes = z.infer<typeof AuthTokenPairResSchema>;

// STORE
export type SessionStore = Store<string, ISessionStoreState, object, ISessionStoreActions>;
