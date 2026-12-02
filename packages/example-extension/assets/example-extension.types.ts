/** The example extension's config as the admin holds it: camel case, the API token only as `apiTokenConfigured` */
export interface IExampleExtensionConfig {
	type: string;
	enabled: boolean;
	endpoint: string | null;
	apiTokenConfigured?: boolean;
}
