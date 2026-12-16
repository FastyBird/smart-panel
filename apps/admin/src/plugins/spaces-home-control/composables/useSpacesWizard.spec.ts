import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestTimeoutError } from '../../../common';
import { SpaceType } from '../../../modules/spaces/spaces.constants';
import { DevicesModuleDevicesHiddenFilter } from '../../../openapi.constants';

import { useSpacesWizard } from './useSpacesWizard';

const mockGet = vi.fn();
const mockPost = vi.fn();

const TIMEOUT_TEXT = 'application.messages.requestTimedOut';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		injectBackendClient: () => ({
			GET: mockGet,
			POST: mockPost,
		}),
	};
});

describe('useSpacesWizard', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGet.mockResolvedValue({ data: { data: [] }, error: undefined });
	});

	it('requests only non-hidden devices, so a hidden device can never enter the assignment batch', async () => {
		// applyAssignments() POSTs device_ids gathered from state.deviceAssignments, which is seeded
		// from this fetchDevices() result. The backend refuses the *entire* /spaces/:id/assign batch
		// if any targeted device is hidden, so excluding hidden devices here — at the source — is
		// what keeps one from ever being able to sink the whole wizard's assignment step.
		const { fetchDevices } = useSpacesWizard();

		await fetchDevices();

		expect(mockGet).toHaveBeenCalledWith('/modules/devices/devices', {
			params: { query: { hidden: DevicesModuleDevicesHiddenFilter.false } },
		});
	});

	const failingActions: [string, (wizard: ReturnType<typeof useSpacesWizard>) => Promise<unknown>][] = [
		['fetchProposedSpaces', (wizard) => wizard.fetchProposedSpaces()],
		['fetchDevices', (wizard) => wizard.fetchDevices()],
		['fetchDisplays', (wizard) => wizard.fetchDisplays()],
		['fetchExistingSpaces', (wizard) => wizard.fetchExistingSpaces()],
		[
			'createSpace',
			(wizard) =>
				wizard.createSpace({
					name: 'Kitchen',
					description: null,
					type: SpaceType.ROOM,
					category: null,
					icon: null,
					displayOrder: 0,
				} as never),
		],
		[
			'createSpacesFromProposals',
			(wizard) => {
				wizard.addManualSpace('Kitchen');
				wizard.createDraftSpacesFromProposals();

				return wizard.createSpacesFromProposals();
			},
		],
		[
			'applyAssignments',
			(wizard) => {
				wizard.setDeviceAssignment('device-1', 'space-1');

				return wizard.applyAssignments();
			},
		],
	];

	it.each(failingActions)('sets state.error to the translated timeout message when %s times out', async (_name, run) => {
		const timeout = new ApiRequestTimeoutError(30_000);

		mockGet.mockRejectedValue(timeout);
		mockPost.mockRejectedValue(timeout);

		const wizard = useSpacesWizard();

		await expect(run(wizard)).rejects.toBe(timeout);

		expect(wizard.error.value).toBe(TIMEOUT_TEXT);
	});

	it.each(failingActions)('sets state.error to the translated unknown error when %s fails without a message', async (_name, run) => {
		const failure = new Error('');

		mockGet.mockRejectedValue(failure);
		mockPost.mockRejectedValue(failure);

		const wizard = useSpacesWizard();

		await expect(run(wizard)).rejects.toBe(failure);

		expect(wizard.error.value).toBe('spacesHomeControlPlugin.messages.unknownError');
	});

	it('keeps the error text of other failures', async () => {
		mockGet.mockRejectedValue(new Error('boom'));

		const wizard = useSpacesWizard();

		await expect(wizard.fetchDevices()).rejects.toThrow('boom');

		expect(wizard.error.value).toBe('boom');
	});
});
