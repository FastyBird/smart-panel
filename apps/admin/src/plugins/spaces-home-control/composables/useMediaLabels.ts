import { useI18n } from 'vue-i18n';

import type { IDerivedMediaEndpoint } from './useSpaceMedia';

interface IUseMediaLabels {
	endpointName: (endpoint: IDerivedMediaEndpoint) => string;
	inputName: (input: string | number) => string;
}

/** How media endpoints and their inputs are named in the media activities. */
export const useMediaLabels = (): IUseMediaLabels => {
	const { t } = useI18n();

	const inputName = (input: string | number): string => {
		const key = `spacesHomeControlPlugin.media.activities.mediaInputSources.${input}`;
		const translated = t(key);

		return translated !== key ? translated : String(input);
	};

	// The backend appends the type, which the column or the field already says
	const endpointName = (endpoint: IDerivedMediaEndpoint): string => {
		const suffix = ` (${t(`spacesHomeControlPlugin.media.endpointTypes.${endpoint.type}`)})`;

		return endpoint.name.endsWith(suffix) ? endpoint.name.slice(0, -suffix.length) : endpoint.name;
	};

	return { endpointName, inputName };
};
