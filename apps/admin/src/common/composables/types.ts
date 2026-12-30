import type { ComputedRef, Ref } from 'vue';

import type { LogObject } from 'consola';
import type { Emitter, Handler } from 'mitt';
import type { Client } from 'openapi-fetch';
import type { Socket } from 'socket.io-client';

import type { OpenApiPaths } from '../../openapi.constants';
import type { Events } from '../services/event-bus';
import type { ISortEntry } from '../store/list.query.store.types';
import type { NumberFormatSetting } from '../utils/number.utils';

export interface IUseBackend<Paths extends object = OpenApiPaths> {
	pendingRequests: Ref<number>;
	client: Client<Paths>;
}

export interface IUseBreakpoints {
	isXSDevice: ComputedRef<boolean>;
	isSMDevice: ComputedRef<boolean>;
	isMDDevice: ComputedRef<boolean>;
	isLGDevice: ComputedRef<boolean>;
	isXLDevice: ComputedRef<boolean>;
	isXXLDevice: ComputedRef<boolean>;
}

export type SizeClass = 'phone' | 'tp' | 'tl' | 'dt' | 'wd';

export interface IUseSizeClass {
	sizeClass: ComputedRef<SizeClass>;
	isPhone: ComputedRef<boolean>;
	isTabletPortrait: ComputedRef<boolean>;
	isTabletLandscape: ComputedRef<boolean>;
	/** Desktop or wide: the full sidebar */
	isDesktop: ComputedRef<boolean>;
	isTouch: ComputedRef<boolean>;
}

/** `auto` follows the device */
export type AppTheme = 'auto' | 'light' | 'dark';

export interface IUseDarkMode {
	theme: Ref<AppTheme>;
	isDark: ComputedRef<boolean>;
	toggleDark: (mode?: boolean) => boolean;
}

export interface IUseEventBus {
	eventBus: Emitter<Events>;
	register: <Key extends keyof Events>(event: Key, listener: Handler<Events[Key]>) => void;
	unregister: <Key extends keyof Events>(event: Key, listener: Handler<Events[Key]>) => void;
	emit: <Key extends keyof Events>(event: Key, payload: Events[Key]) => void;
}

export interface IFlashMessageOptions {
	duration?: number; // Duration in milliseconds. 0 means it won't close automatically
	// A button under the message; pressing it closes the message and runs `onClick`. Such a message stays until closed
	// unless a duration is given
	action?: {
		label: string;
		onClick: () => void;
	};
}

// Closes the message it was returned for; closing one already closed does nothing
export interface IFlashMessageHandle {
	close: () => void;
}

export interface IUseFlashMessage {
	success: (message: string, options?: IFlashMessageOptions) => IFlashMessageHandle;
	info: (message: string, options?: IFlashMessageOptions) => IFlashMessageHandle;
	error: (message: string, options?: IFlashMessageOptions) => IFlashMessageHandle;
	warning: (message: string, options?: IFlashMessageOptions) => IFlashMessageHandle;
	exception: (errorMessage: string, options?: IFlashMessageOptions) => IFlashMessageHandle;
}

export interface IUseListQuery<F, V extends string = string> {
	filters: Ref<F>;
	sort: Ref<ISortEntry[]>;
	pagination: Ref<{ page?: number; size?: number }>;
	viewMode: Ref<V | undefined>;
	reset: () => void;
}

export interface IUseLogger {
	log(message: string, ...meta: ReadonlyArray<unknown>): void;
	info(message: string, ...meta: ReadonlyArray<unknown>): void;
	warn(message: string, ...meta: ReadonlyArray<unknown>): void;
	error(error: Error, ...meta: ReadonlyArray<unknown>): void;
	error(message: string, ...meta: ReadonlyArray<unknown>): void;
	error(object: LogObject): void;
	fatal(error: Error, ...meta: ReadonlyArray<unknown>): void;
	fatal(message: string, ...meta: ReadonlyArray<unknown>): void;
	fatal(object: LogObject): void;
}

export interface IUseSockets {
	sockets: Socket;
	connected: Ref<boolean>;
	active: Ref<boolean>;
	/**
	 * Resolves `true`, or why the server did not carry the command out. Rejects with `SocketDisconnectedError` when the
	 * command was not sent, and with another error when it is not known whether the command was carried out: no answer came
	 * in time, the connection was lost meanwhile, or the answer says nothing about the handler.
	 * `onData` gets what the handler reported with its success, before the promise resolves.
	 */
	sendCommand: <Payload extends object>(
		event: string,
		payload: Payload | null,
		handler: string,
		timeout?: number,
		onData?: (data: unknown) => void
	) => Promise<true | string>;
}

export interface IUseLanguage {
	currentLocale: import('vue').WritableComputedRef<import('../../locales').AppLocale>;
	supportedLocales: import('vue').Ref<{ value: import('../../locales').AppLocale; label: string; flag: string }[]>;
}

export interface IUseNumberFormat {
	numberFormat: ComputedRef<NumberFormatSetting | undefined>;
	format: (value: number, options?: Intl.NumberFormatOptions) => string;
	formatPct: (value?: number | null, fractionDigits?: number) => string;
}

export interface IUseUuid {
	generate: () => string;
	validate: (uuid: string) => boolean;
}

export interface IUseKeyboardOffset {
	offset: Ref<number>;
}

export interface IUseClipboard {
	copy: (text: string) => Promise<boolean>;
}

export interface IUseDayTime {
	/** "Today 09:12", or the date with the time for any other day */
	formatDayTime: (date: Date) => string;
	/** For the lines of a log: "09:12:55.880", with the short date before it for any other day */
	formatExactTime: (date: Date) => string;
	/** The time only, "09:12" */
	formatTime: (date: Date) => string;
	/** Changes at midnight on a page that stays open */
	isToday: (date: Date) => boolean;
}
