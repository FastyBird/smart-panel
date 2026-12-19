import { CameraStreamProviderRegistryService } from '../../modules/cameras/services/camera-stream-provider.registry.service';

import { SimulatorCameraStreamProvider } from './services/simulator-camera-stream.provider';
import { SIMULATOR_TYPE } from './simulator.constants';
import { SimulatorPlugin } from './simulator.plugin';

describe('SimulatorPlugin', () => {
	const build = (registry: CameraStreamProviderRegistryService) => {
		const mapper = () => ({ registerMapping: jest.fn() }) as never;
		const registrar = () => ({ register: jest.fn() }) as never;
		const extensions = { registerPluginMetadata: jest.fn() };
		const provider = new SimulatorCameraStreamProvider({} as never);
		const plugin = new SimulatorPlugin(
			mapper(),
			mapper(),
			mapper(),
			mapper(),
			registrar(),
			{} as never,
			registrar(),
			registrar(),
			extensions as never,
			registrar(),
			{} as never,
			{ registerBehavior: jest.fn() } as never,
			registry,
			provider,
		);

		return { plugin, provider, extensions };
	};

	it('serves the camera provider from the registry until destroy', () => {
		const registry = new CameraStreamProviderRegistryService();
		const { plugin, provider } = build(registry);

		plugin.onModuleInit();

		expect(registry.get({ type: SIMULATOR_TYPE })).toBe(provider);

		plugin.onModuleDestroy();

		expect(registry.get({ type: SIMULATOR_TYPE })).toBeNull();
	});

	it('starts and stops when the provider type is already taken', () => {
		const registry = new CameraStreamProviderRegistryService();
		const first = build(registry);
		const second = build(registry);

		first.plugin.onModuleInit();
		second.plugin.onModuleInit();
		second.plugin.onModuleDestroy();

		expect(registry.get({ type: SIMULATOR_TYPE })).toBe(first.provider);
	});

	it('describes the cameras in its readme', () => {
		const { plugin, extensions } = build(new CameraStreamProviderRegistryService());

		plugin.onModuleInit();

		const [[metadata]] = extensions.registerPluginMetadata.mock.calls as [[{ readme: string }]];

		expect(metadata.readme).toContain('## Cameras and doorbells');
		expect(metadata.readme).toContain('simulate-occurrence');
	});
});
