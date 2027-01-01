import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../../../../../..');

describe('Android installer', () => {
	it('pins the same helper in the standalone script and ships it with the backend', () => {
		const helper = readFileSync(join(__dirname, 'android_install.py'));
		const hash = createHash('sha256').update(helper).digest('hex');
		const script = readFileSync(join(root, 'scripts/install-display.sh'), 'utf8');
		const nest = readFileSync(join(root, 'apps/backend/nest-cli.json'), 'utf8');

		expect(script).toContain(`local expected="${hash}"`);
		expect(nest).toContain('modules/system/scripts/android_install.py');
	});

	it('checks release selection, upgrade safety and post-install evidence with offline fixtures', () => {
		execFileSync('python3', ['-IB', join(root, 'scripts/test_android_install.py')], {
			timeout: 30_000,
			stdio: 'pipe',
		});
	});
});
