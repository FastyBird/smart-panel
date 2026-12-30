import { useExtensions } from '../../extensions/composables/useExtensions';

export interface IUseNotificationSources {
	/** The name of the extension a notification comes from; its type until the extensions are loaded */
	sourceName: (source: string) => string;
	fetchSources: () => Promise<void>;
}

export const useNotificationSources = (): IUseNotificationSources => {
	const { extensions, fetchExtensions } = useExtensions();

	const sourceName = (source: string): string => extensions.value.find(({ type }): boolean => type === source)?.name ?? source;

	const fetchSources = async (): Promise<void> => {
		if (extensions.value.length === 0) {
			// Without the names the types are shown
			await fetchExtensions().catch((): void => {});
		}
	};

	return { sourceName, fetchSources };
};
