import { useI18n } from 'vue-i18n';

import { useFlashMessage } from '../../../common';
import type { IChannelProperty } from '../store/channels.properties.store.types';

import type { IPropertyCommandResult } from './types';
import { useChannelPropertyLabel } from './useChannelPropertyLabel';

export interface IUsePropertyCommandReport {
	reportResult: (property: IChannelProperty, result: IPropertyCommandResult) => void;
}

/** Tells the user why a command did not change the property; one that did, or was replaced by a newer one, says nothing */
export const usePropertyCommandReport = (): IUsePropertyCommandReport => {
	const { t } = useI18n();
	const { propertyLabel } = useChannelPropertyLabel();
	const flashMessage = useFlashMessage();

	const reportResult = (property: IChannelProperty, { status, reason }: IPropertyCommandResult): void => {
		const label = propertyLabel(property);

		switch (status) {
			case 'offline':
				flashMessage.error(t('devicesModule.messages.channelsProperties.commandDeviceOffline', { property: label }));
				break;

			case 'disconnected':
				flashMessage.error(t('devicesModule.messages.channelsProperties.commandDisconnected', { property: label }));
				break;

			case 'superseded':
				flashMessage.info(t('devicesModule.messages.channelsProperties.commandSuperseded', { property: label }));
				break;

			case 'unconfirmed':
				flashMessage.warning(t('devicesModule.messages.channelsProperties.commandNotConfirmed', { property: label }));
				break;

			case 'failed':
				flashMessage.error(
					reason
						? t('devicesModule.messages.channelsProperties.commandFailedReason', { property: label, reason })
						: t('devicesModule.messages.channelsProperties.commandFailed', { property: label })
				);
				break;
		}
	};

	return { reportResult };
};
