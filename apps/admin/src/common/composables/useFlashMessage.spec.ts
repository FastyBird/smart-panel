import { type VNode } from 'vue';

import { ElNotification } from 'element-plus';
import { describe, expect, it, vi } from 'vitest';

import { useFlashMessage } from './useFlashMessage';

vi.mock('element-plus', async () => {
	const actual = await vi.importActual('element-plus');

	return {
		...actual,
		ElNotification: {
			success: vi.fn(),
			info: vi.fn(),
			warning: vi.fn(),
			error: vi.fn(),
		},
	};
});

describe('useFlashMessage', () => {
	it('calls success notification with the correct message', () => {
		const { success } = useFlashMessage();
		success('Operation successful');

		expect(ElNotification.success).toHaveBeenCalledWith({
			message: 'Operation successful',
			duration: undefined,
		});
	});

	it('calls info notification with the correct message', () => {
		const { info } = useFlashMessage();
		info('Information message');

		expect(ElNotification.info).toHaveBeenCalledWith({
			message: 'Information message',
			duration: undefined,
		});
	});

	it('calls error notification with the correct message', () => {
		const { error } = useFlashMessage();
		error('An error occurred');

		expect(ElNotification.error).toHaveBeenCalledWith({
			message: 'An error occurred',
			duration: undefined,
		});
	});

	it('calls exception notification with the correct message', () => {
		const { exception } = useFlashMessage();
		exception('Unexpected error');

		expect(ElNotification.error).toHaveBeenCalledWith({
			message: 'Unexpected error',
			duration: undefined,
		});
	});

	it('passes duration option when provided', () => {
		const { success } = useFlashMessage();
		success('Operation successful', { duration: 5000 });

		expect(ElNotification.success).toHaveBeenCalledWith({
			message: 'Operation successful',
			duration: 5000,
		});
	});

	it('passes duration 0 to prevent auto-close', () => {
		const { warning } = useFlashMessage();
		warning('Warning message', { duration: 0 });

		expect(ElNotification.warning).toHaveBeenCalledWith({
			message: 'Warning message',
			duration: 0,
		});
	});

	it('shows an action under the message that closes it and runs the action', () => {
		const close = vi.fn();
		const onClick = vi.fn();

		(ElNotification.error as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce({ close });

		const { error } = useFlashMessage();
		error('Failed to load', { action: { label: 'Try again', onClick } });

		const options = (ElNotification.error as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0] as { message: VNode; duration: number };

		// It stays until closed
		expect(options.duration).toBe(0);

		const [text, button] = options.message.children as VNode[];

		expect(text!.children).toBe('Failed to load');
		expect((button!.children as { default: () => string }).default()).toBe('Try again');

		(button!.props as { onClick: () => void }).onClick();

		expect(close).toHaveBeenCalled();
		expect(onClick).toHaveBeenCalled();
	});
	it('returns a handle that closes the message', () => {
		const close = vi.fn();

		(ElNotification.info as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce({ close });

		const { info } = useFlashMessage();
		const handle = info('Saved');

		handle.close();

		expect(close).toHaveBeenCalled();
	});

	it('closes a message with an action through its handle, after which the action does nothing', () => {
		const close = vi.fn();
		const onClick = vi.fn();

		(ElNotification.error as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce({ close });

		const { error } = useFlashMessage();
		const handle = error('Failed to load', { action: { label: 'Try again', onClick } });

		handle.close();

		expect(close).toHaveBeenCalledTimes(1);

		const options = (ElNotification.error as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0] as { message: VNode };
		const [, button] = options.message.children as VNode[];

		(button!.props as { onClick: () => void }).onClick();

		expect(onClick).not.toHaveBeenCalled();
	});
});
