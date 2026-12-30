import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useSpaceRoleTargets } from './useSpaceRoleTargets';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../../../common', () => ({ useBackend: () => ({ client: { GET: mocks.get } }) }));

const target = (role?: string) => ({ device_id: 'device', device_name: 'Lamp', role });

describe('useSpaceRoleTargets', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('reads the targets of a domain, one without a role as unassigned', async () => {
		mocks.get.mockResolvedValue({ data: { data: [target('main'), target()] } });

		const { states, load } = useSpaceRoleTargets(ref('space'));
		await load('lighting');

		expect(mocks.get).toHaveBeenCalledWith('/modules/spaces/spaces/{id}/lighting/targets', { params: { path: { id: 'space' } } });
		expect(states.lighting).toEqual({
			targets: [
				{ deviceId: 'device', deviceName: 'Lamp', role: 'main' },
				{ deviceId: 'device', deviceName: 'Lamp', role: null },
			],
			loading: false,
			failed: false,
		});
	});

	it.each([
		['an error answer', () => Promise.resolve({ error: {} })],
		['no answer', () => Promise.reject(new Error('offline'))],
	])('keeps the targets read before and tells about %s', async (_, answer) => {
		mocks.get.mockResolvedValueOnce({ data: { data: [target('primary')] } });

		const { states, load } = useSpaceRoleTargets(ref('space'));
		await load('covers');

		mocks.get.mockImplementationOnce(answer);
		await load('covers');

		expect(states.covers.failed).toBe(true);
		expect(states.covers.loading).toBe(false);
		expect(states.covers.targets).toHaveLength(1);
	});

	it('takes only the answer of the last read', async () => {
		let answerFirst: (value: unknown) => void = () => undefined;
		mocks.get.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)));
		mocks.get.mockResolvedValueOnce({ data: { data: [target('heating_only')] } });

		const { states, load } = useSpaceRoleTargets(ref('space'));
		const first = load('climate');
		await load('climate');
		answerFirst({ data: { data: [] } });
		await first;

		expect(states.climate.targets).toHaveLength(1);
	});
});
