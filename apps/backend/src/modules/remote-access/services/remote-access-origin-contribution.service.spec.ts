/*
eslint-disable @typescript-eslint/unbound-method
*/
/*
Reason: asserting on jest mocks read off a mocked service object.
*/
import { AllowedOriginService } from '../../api/services/allowed-origin.service';

import { RemoteAccessOriginContributionService } from './remote-access-origin-contribution.service';
import { RemoteAccessUrlService } from './remote-access-url.service';

describe('RemoteAccessOriginContributionService', () => {
	const allowedOriginService = { register: jest.fn(), unregister: jest.fn() } as unknown as AllowedOriginService;

	it('registers and unregisters its source', () => {
		const service = new RemoteAccessOriginContributionService(allowedOriginService, {} as RemoteAccessUrlService);

		service.onModuleInit();
		expect(allowedOriginService.register).toHaveBeenCalledWith(expect.objectContaining({ id: 'remote-access-module' }));

		service.onModuleDestroy();
		expect(allowedOriginService.unregister).toHaveBeenCalledWith('remote-access-module');
	});

	it('contributes the internal URL and every external endpoint', () => {
		const urlService = {
			getUrls: () => ({
				internal: 'http://192.168.1.100:3000',
				external: [{ url: 'https://panel.example.com' }, { url: 'https://panel.tailnet.ts.net' }],
			}),
		} as unknown as RemoteAccessUrlService;

		expect(new RemoteAccessOriginContributionService(allowedOriginService, urlService).origins()).toEqual([
			'http://192.168.1.100:3000',
			'https://panel.example.com',
			'https://panel.tailnet.ts.net',
		]);
	});

	it('contributes nothing when the URLs cannot be read', () => {
		const urlService = {
			getUrls: () => {
				throw new Error('config unavailable');
			},
		} as unknown as RemoteAccessUrlService;

		expect(new RemoteAccessOriginContributionService(allowedOriginService, urlService).origins()).toEqual([]);
	});
});
