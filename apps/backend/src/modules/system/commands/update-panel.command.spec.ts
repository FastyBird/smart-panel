import { execFileSync, spawnSync } from 'child_process';
import inquirer from 'inquirer';
import { join } from 'path';

import { UpdateService } from '../services/update.service';

import { UpdatePanelCommand } from './update-panel.command';

jest.mock('child_process', () => ({
	...jest.requireActual<typeof import('child_process')>('child_process'),
	execFileSync: jest.fn(),
	spawnSync: jest.fn(),
}));

jest.mock('../services/update.service', () => ({ UpdateService: class {} }));

describe('system:update:panel', () => {
	const service = { fetchPanelRelease: jest.fn(), checkPanelUpdate: jest.fn() };
	const command = new UpdatePanelCommand(service as unknown as UpdateService);
	const helper = join(__dirname, '../scripts/android_install.py');
	const previousExitCode = process.exitCode;

	beforeEach(() => {
		jest.clearAllMocks();
		jest.spyOn(console, 'log').mockImplementation(() => undefined);
		jest.mocked(spawnSync).mockReturnValue({ status: 0, stdout: '', stderr: '', output: [], pid: 1, signal: null });
	});

	afterEach(() => {
		process.exitCode = previousExitCode;
		jest.restoreAllMocks();
	});

	it.each([
		[{ version: 'v1.1.0-alpha.75', yes: true }, ['--version=v1.1.0-alpha.75', '--yes']],
		[{ beta: true }, ['--beta']],
		[{ alpha: true }, ['--alpha']],
		[{}, []],
	] as const)('uses the verified Android path for %j', async (options, flags) => {
		await command.run([], { platform: 'android', serial: 'fixture-A', ...options });

		expect(spawnSync).toHaveBeenCalledWith('python3', ['-I', helper, '--serial=fixture-A', ...flags], {
			stdio: 'inherit',
		});
		expect(execFileSync).not.toHaveBeenCalled();
		expect(service.checkPanelUpdate).not.toHaveBeenCalled();
		expect(service.fetchPanelRelease).not.toHaveBeenCalled();
		expect(console.log).not.toHaveBeenCalledWith(expect.stringContaining('updated to version'));
	});

	it('propagates Android verification failure without retrying, logging the serial or claiming success', async () => {
		jest.mocked(spawnSync).mockReturnValue({ status: 1, stdout: '', stderr: '', output: [], pid: 1, signal: null });

		await command.run([], { platform: 'android', serial: 'private-unit' });

		expect(process.exitCode).toBe(1);
		expect(spawnSync).toHaveBeenCalledTimes(1);
		expect(execFileSync).not.toHaveBeenCalled();
		expect(console.log).not.toHaveBeenCalledWith(expect.stringMatching(/private-unit|updated to version/));
	});

	it('does not silently select the last serial or fall back to a host update', async () => {
		expect(command.parseSerial('fixture-A')).toBe('fixture-A');
		expect(command.parseSerial('fixture-B', 'fixture-A')).toBe('');

		await command.run([], { serial: 'fixture-B', yes: true });

		expect(process.exitCode).toBe(1);
		expect(spawnSync).not.toHaveBeenCalled();
		expect(service.checkPanelUpdate).not.toHaveBeenCalled();
	});

	it.each([
		['linux', 'smart-panel-display-linux-1.1.0-x64.tar.gz'],
		['flutter-pi-arm64', 'smart-panel-display-flutterpi-1.1.0-arm64.tar.gz'],
	])('retains the %s release selection and confirmation', async (platform, name) => {
		const release = { latest: '1.1.0', assets: [{ name, size: 100 }] };
		service.fetchPanelRelease.mockResolvedValue(release);
		service.checkPanelUpdate.mockResolvedValue(release);
		jest.mocked(inquirer.prompt).mockResolvedValue({ proceed: false });

		await command.run([], { platform, version: '1.1.0' });
		await command.run([], { platform, beta: true });

		expect(service.fetchPanelRelease).toHaveBeenCalledWith('1.1.0');
		expect(service.checkPanelUpdate).toHaveBeenCalledWith(true);
		expect(inquirer.prompt).toHaveBeenCalledTimes(2);
		expect(spawnSync).not.toHaveBeenCalled();
		expect(execFileSync).not.toHaveBeenCalled();
	});
});
