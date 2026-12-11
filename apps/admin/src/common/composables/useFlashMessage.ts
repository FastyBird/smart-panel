import { h } from 'vue';

import { ElButton, ElNotification } from 'element-plus';

import type { IFlashMessageHandle, IFlashMessageOptions, IUseFlashMessage } from './types';

type Notify = typeof ElNotification.success;

const notify = (show: Notify, message: string, options?: IFlashMessageOptions): IFlashMessageHandle => {
	const action = options?.action;

	if (!action) {
		const handle = show({
			message,
			duration: options?.duration,
		});

		return { close: (): void => handle?.close() };
	}

	let closed = false;

	// Once the message is closed its action does nothing, so a caller that is gone (a view unmounted) is not called
	const close = (): void => {
		closed = true;

		handle?.close();
	};

	const handle = show({
		message: h('div', { class: 'flex flex-col items-start gap-1' }, [
			h('span', message),
			h(
				ElButton,
				{
					link: true,
					type: 'primary',
					onClick: (): void => {
						if (closed) {
							return;
						}

						close();

						action.onClick();
					},
				},
				(): string => action.label
			),
		]),
		duration: options?.duration ?? 0,
		onClose: (): void => {
			closed = true;
		},
	});

	return { close };
};

export const useFlashMessage = (): IUseFlashMessage => {
	const success = (message: string, options?: IFlashMessageOptions): IFlashMessageHandle => notify(ElNotification.success, message, options);

	const info = (message: string, options?: IFlashMessageOptions): IFlashMessageHandle => notify(ElNotification.info, message, options);

	const warning = (message: string, options?: IFlashMessageOptions): IFlashMessageHandle => notify(ElNotification.warning, message, options);

	const error = (message: string, options?: IFlashMessageOptions): IFlashMessageHandle => notify(ElNotification.error, message, options);

	const exception = (errorMessage: string, options?: IFlashMessageOptions): IFlashMessageHandle =>
		notify(ElNotification.error, errorMessage, options);

	return {
		success,
		info,
		warning,
		error,
		exception,
	};
};
