import { type App, computed, ref, watch } from 'vue';
import type { RouteLocationRaw, RouteRecordRaw } from 'vue-router';

import { defaultsDeep } from 'lodash';

import { RouteNames as AppRouteNames } from '../../app.constants';
import type { IAppUser, IModuleOptions } from '../../app.types';
import {
	type IModule,
	type ModuleInjectionKey,
	createConnectionRecovery,
	ensureSocketConnection,
	injectBackendClient,
	injectDataRefreshRegistry,
	injectEventBus,
	injectLogger,
	injectModulesManager,
	injectRouterGuard,
	injectSockets,
	injectStoresManager,
	provideAccountManager,
	useFlashMessage,
} from '../../common';
import { LANGUAGE_CHANGED_EVENT, applyLocale, clearStoredLocale, detectBrowserLocale, setHtmlLang } from '../../common/composables/useLanguage';
import i18n from '../../locales';
import type { AppLocale } from '../../locales';
import { LOCALE_LANGUAGE_MAP } from '../../locales';
import type { IUser } from '../users';

import { AUTH_MODULE_NAME, RouteNames } from './auth.constants';
import { createSessionMiddleware } from './auth.middleware';
import { locales } from './locales';
import {
	ModuleAccountRoutes,
	ModuleAnonymousRoutes,
	ModuleLockRoutes,
	anonymousGuard,
	authenticatedGuard,
	lockedGuard,
	profileGuard,
	sessionGuard,
} from './router';
import { pageRequiresSession } from './router/guards/authenticated.guard';
import { sessionStoreKey } from './store/keys';
import { registerSessionStore } from './store/session.store';
import { clearSessionPreferences, readLockScreenState, writeLockScreenState } from './utils/lock-screen';

const authAdminModuleKey: ModuleInjectionKey<IModule> = Symbol('FB-Module-Auth');

export default {
	install: (app: App, options: IModuleOptions): void => {
		const storesManager = injectStoresManager(app);
		const routerGuard = injectRouterGuard(app);
		const backendClient = injectBackendClient(app);
		const sockets = injectSockets(app);
		const logger = injectLogger(app);
		const modulesManager = injectModulesManager(app);
		const dataRefreshRegistry = injectDataRefreshRegistry(app);
		const flashMessage = useFlashMessage();

		for (const [locale, translations] of Object.entries(locales)) {
			const currentMessages = options.i18n.global.getLocaleMessage(locale);
			const mergedMessages = defaultsDeep(currentMessages, { authModule: translations });

			options.i18n.global.setLocaleMessage(locale, mergedMessages);
		}

		const sessionStore = registerSessionStore(options.store);

		backendClient.use(
			createSessionMiddleware(sessionStore, () => {
				flashMessage.error(i18n.global.t('authModule.messages.sessionExpired'));
			})
		);

		app.provide(sessionStoreKey, sessionStore);
		storesManager.addStore(sessionStoreKey, sessionStore);

		modulesManager.addModule(authAdminModuleKey, {
			type: AUTH_MODULE_NAME,
			name: 'Sign‑in & Security',
			description: 'Sign in, secure your account, and manage your personal profile.',
			elements: [],
		});

		// Register router guards
		options.router.beforeEach(async (to, from): Promise<boolean | RouteLocationRaw | undefined> => {
			return await sessionGuard(storesManager, logger, {
				to,
				from,
				onTimeout: (): void => {
					flashMessage.error(i18n.global.t('application.messages.requestTimedOut'));
				},
				onUnavailable: (): void => {
					flashMessage.error(i18n.global.t('application.messages.serverUnavailable'));
				},
			});
		});
		options.router.beforeEach((): boolean | { name: string } | undefined => {
			return profileGuard(storesManager);
		});
		// Sockets connections
		options.router.beforeEach((): boolean | { name: string } | undefined => {
			// Not awaited - navigation must not wait for the handshake.
			void ensureSocketConnection(sockets, sessionStore);

			return true;
		});

		const locked = ref<boolean>(readLockScreenState());

		// Bring the socket back after the machine wakes up, and reconcile what was missed.
		//
		// Without this the only thing that ever reconnects is the guard above, because a rejected
		// handshake makes socket.io stop reconnecting for good - so the panel would sit there
		// showing "disconnected" until the user navigated somewhere.
		createConnectionRecovery({
			socket: sockets,
			session: sessionStore,
			onReconnected: (): Promise<void> => dataRefreshRegistry.refreshAll(),
			onFailure: (): void => {
				flashMessage.error(i18n.global.t('application.messages.connectionRecoveryFailed'));
			},
			onSessionEnded: (): void => {
				sessionStore.clear();

				// There is nothing left to unlock, and the next session must not start locked
				locked.value = false;
				writeLockScreenState(false);

				flashMessage.error(i18n.global.t('authModule.messages.sessionExpired'));

				// Nothing else leaves the page: the guards run only on a navigation, and there may be none for hours
				if (pageRequiresSession(options.router.currentRoute.value)) {
					void options.router.push({ name: RouteNames.SIGN_IN });
				}
			},
		}).start();

		routerGuard.register((appUser: IAppUser | undefined, route: RouteRecordRaw) => {
			return anonymousGuard(storesManager, route);
		});
		routerGuard.register((appUser: IAppUser | undefined, route: RouteRecordRaw) => {
			return authenticatedGuard(storesManager, route);
		});

		ModuleAnonymousRoutes.forEach((route): void => {
			options.router.addRoute(route);
		});

		ModuleLockRoutes.forEach((route): void => {
			options.router.addRoute(route);
		});

		const rootRoute = options.router.getRoutes().find((route) => route.name === AppRouteNames.ROOT);

		if (rootRoute) {
			ModuleAccountRoutes.forEach((route): void => {
				options.router.addRoute(AppRouteNames.ROOT, route);
			});
		}

		const accountManager = {
			isSignedIn: computed<boolean>((): boolean => {
				return sessionStore.isSignedIn();
			}),
			isLocked: computed<boolean>((): boolean => {
				return locked.value;
			}),
			details: computed<IAppUser | null>((): IAppUser | null => {
				const profile: IUser | null = sessionStore.profile;

				if (profile === null) {
					return null;
				}

				return {
					id: profile.id,
					username: profile.username,
					name: profile.firstName || profile.lastName ? `${profile.firstName} ${profile.lastName}` : null,
					email: profile.email ?? null,
					role: profile.role,
				};
			}),
			signIn: async (credentials: { username: string; password: string }): Promise<boolean> => {
				try {
					await sessionStore.create({
						data: {
							username: credentials.username,
							password: credentials.password,
						},
					});

					// Clear lock state on fresh sign-in so expired sessions
					// don't redirect back to the lock screen
					locked.value = false;
					writeLockScreenState(false);

					return true;
				} catch {
					return false;
				}
			},
			signOut: async (): Promise<boolean> => {
				try {
					locked.value = false;
					// Never throws, so a blocked storage cannot keep the session from being ended below
					clearSessionPreferences();

					// Signed out here either way; the backend revokes the session once it can be reached again
					if (!(await sessionStore.logout())) {
						flashMessage.warning(i18n.global.t('authModule.messages.signOutNotConfirmed'));
					}

					return true;
				} catch {
					return false;
				}
			},
			lock: (): Promise<boolean> => {
				locked.value = true;
				writeLockScreenState(true);

				return Promise.resolve(true);
			},
			unlock: (): Promise<boolean> => {
				locked.value = false;
				writeLockScreenState(false);

				return Promise.resolve(true);
			},
			canAccess: (): Promise<boolean> => {
				return Promise.resolve(true);
			},
			routes: {
				edit: RouteNames.PROFILE_GENERAL,
				security: RouteNames.PROFILE_SECURITY,
				signIn: RouteNames.SIGN_IN,
				signUp: RouteNames.SIGN_UP,
				lock: RouteNames.LOCK_SCREEN,
			},
		};

		provideAccountManager(app, accountManager);

		// Apply user's preferred language when profile loads.
		// localStorage is cleared on sign-out, so this always applies the
		// server preference for the newly signed-in user.
		// When profile is null (sign-out) or has no language preference,
		// reset to browser-detected locale to avoid leaking the previous user's language.
		watch(
			() => sessionStore.profile,
			(profile: IUser | null) => {
				if (profile?.language) {
					const locale = LOCALE_LANGUAGE_MAP[profile.language];

					if (locale) {
						(options.i18n.global.locale as unknown as { value: string }).value = locale;
						applyLocale(locale);
					}
				} else if (profile && !profile.language) {
					const browserLocale = detectBrowserLocale();

					(options.i18n.global.locale as unknown as { value: string }).value = browserLocale;
					clearStoredLocale();
					setHtmlLang(browserLocale);
				}
			},
			{ immediate: true }
		);

		// Persist language preference to backend when user changes it via the UI
		const eventBus = injectEventBus(app);

		eventBus.on(LANGUAGE_CHANGED_EVENT, (locale: unknown) => {
			const profile = sessionStore.profile;

			if (profile && typeof locale === 'string') {
				sessionStore
					.edit({
						id: profile.id,
						data: {
							language: (locale as AppLocale).split('-')[0],
						},
					})
					.catch(() => {
						// Revert i18n locale, localStorage, and lang attr to server value
						if (profile.language) {
							const serverLocale = LOCALE_LANGUAGE_MAP[profile.language];

							if (serverLocale) {
								(options.i18n.global.locale as unknown as { value: string }).value = serverLocale;
								applyLocale(serverLocale);
							}
						} else {
							// User had no preference — revert to browser default
							const browserLocale = detectBrowserLocale();

							(options.i18n.global.locale as unknown as { value: string }).value = browserLocale;
							clearStoredLocale();
							setHtmlLang(browserLocale);
						}
					});
			}
		});

		routerGuard.register((_appUser: IAppUser | undefined, route: RouteRecordRaw) => {
			return lockedGuard(accountManager, route);
		});
	},
};
