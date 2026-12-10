export const SUBMIT_FORM_SM = 'fb-form-sm-submit';
export const SUBMIT_FORM_MD = 'fb-form-md-submit';

/**
 * The five size classes of the design (docs/admin-ui-design-spec.md, section 6): phone below 720 px, then tablet
 * portrait, tablet landscape, desktop and wide. They match the `tp:`, `tl:`, `dt:` and `wd:` UnoCSS prefixes.
 */
export const SIZE_CLASS_BREAKPOINTS = {
	tp: 720,
	tl: 1024,
	dt: 1280,
	wd: 1600,
} as const;

/**
 * Default limit for one backend request made through the admin's API client. A request that has not answered by then is
 * aborted with an ApiRequestTimeoutError. A call that is known to run longer opts in with `requestTimeoutMs`.
 */
export const API_REQUEST_TIMEOUT_MS = 30_000;

/** Upper bound for a per-request `requestTimeoutMs`, so that every request stays bounded. */
export const API_REQUEST_TIMEOUT_MAX_MS = 900_000;

export const API_REQUEST_TIMEOUT_ERROR_CODE = 'request_timeout';

/** The locale key of the message shown to the user when a backend request timed out. */
export const API_REQUEST_TIMEOUT_MESSAGE_KEY = 'application.messages.requestTimedOut';

/**
 * Limit for a plugin's device discovery, probe or adoption request that has no deadline of its own. These calls await
 * device or network work, so the 30 s default would cut some of them short.
 */
export const DEVICE_OPERATION_REQUEST_TIMEOUT_MS = 120_000;
