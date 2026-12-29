import { afterEach, describe, expect, it, vi } from 'vitest';

import { downloadTextFile } from './download.utils';

describe('downloadTextFile', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('offers the text under its name and lets the object URL go afterwards', async () => {
		vi.useFakeTimers();

		const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:text');
		const revokeObjectURL = vi.fn();

		Object.assign(URL, { createObjectURL, revokeObjectURL });

		const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

		downloadTextFile('a: 1', 'a.yaml', 'application/yaml');

		expect((click.mock.instances[0] as unknown as HTMLAnchorElement).download).toBe('a.yaml');
		expect(await createObjectURL.mock.calls[0][0].text()).toBe('a: 1');
		expect(revokeObjectURL).not.toHaveBeenCalled();

		vi.runAllTimers();

		expect(revokeObjectURL).toHaveBeenCalledWith('blob:text');
	});
});
