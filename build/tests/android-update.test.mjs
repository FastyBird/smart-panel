import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../bin/smart-panel-service.js', import.meta.url), 'utf8');
const action = source.match(/\.command\('update-panel'\)[\s\S]*?\.action\((async \(options\) => \{[\s\S]*?\n\t\})\);/)[1];

test('the packaged updater routes Android directly to the shipped verifier and propagates failure', async () => {
	const calls = [];
	const process = {};
	const update = runInNewContext(`(${action})`, {
		__dirname: '/fixture/bin',
		join,
		process,
		spawnSync(command, args, options) {
			calls.push([command, ...args]);
			assert.equal(options.stdio, 'inherit');
			return { status: 1 };
		},
	});

	await update({ platform: 'android', serial: 'fixture-A', version: 'v1.1.0-alpha.75', yes: true });
	assert.deepEqual(calls, [[
		'python3', '-I',
		'/fixture/node_modules/@fastybird/smart-panel-backend/dist/modules/system/scripts/android_install.py',
		'--serial=fixture-A', '--version=v1.1.0-alpha.75', '--yes',
	]]);
	assert.equal(process.exitCode, 1);
});

test('serial without Android never invokes the host updater', async () => {
	const process = {};
	const update = runInNewContext(`(${action})`, { process, logger: { error() {} } });
	await update({ serial: 'fixture-A' });
	assert.equal(process.exitCode, 1);
});
