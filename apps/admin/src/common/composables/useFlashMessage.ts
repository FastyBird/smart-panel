import { h } from 'vue';

import { ElButton, ElNotification } from 'element-plus';

import type { IFlashMessageOptions, IUseFlashMessage } from './types';

type Notify = typeof ElNotification.success;

const notify = (show: Notify, message: string, options?: IFlashMessageOptions): void => {
	const action = options?.action;

	if (!action) {
		show({
			message,
			duration: options?.duration,
		});

		return;
	}

	const handle = show({
		message: h('div', { class: 'flex flex-col items-start gap-1' }, [
			h('span', message),
			h(
				ElButton,
				{
					link: true,
					type: 'primary',
					onClick: (): void => {
						handle?.close();

						action.onClick();
					},
				},
				(): string => action.label
			),
		]),
		duration: options?.duration ?? 0,
	});
};

export const useFlashMessage = (): IUseFlashMessage => {
	const success = (message: string, options?: IFlashMessageOptions): void => {
		notify(ElNotification.success, message, options);
	};

	const info = (message: string, options?: IFlashMessageOptions): void => {
		notify(ElNotification.info, message, options);
	};

	const warning = (message: string, options?: IFlashMessageOptions): void => {
		notify(ElNotification.warning, message, options);
	};

	const error = (message: string, options?: IFlashMessageOptions): void => {
		notify(ElNotification.error, message, options);
	};

	const exception = (errorMessage: string, options?: IFlashMessageOptions): void => {
		notify(ElNotification.error, errorMessage, options);
	};

	return {
		success,
		info,
		warning,
		error,
		exception,
	};
};
