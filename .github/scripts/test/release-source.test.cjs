const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { parse } = require(
	require.resolve('yaml', {
		paths: [path.resolve(__dirname, '../../../apps/backend')],
	}),
);

const source = '${{ needs.sync-versions.outputs.source_sha }}';

for (const channel of ['alpha', 'beta', 'stable']) {
	const file = channel === 'stable' ? 'release.yml' : `${channel}-release.yml`;
	const workflow = parse(fs.readFileSync(path.resolve(__dirname, '../../workflows', file), 'utf8'));

	test(`${channel} builds and notifications can read the synchronized version outputs`, () => {
		const sync = workflow.jobs['sync-versions'];
		assert.equal(sync.outputs.version, '${{ steps.set-version.outputs.version }}');
		assert.equal(sync.outputs.buildNumber, '${{ steps.set-version.outputs.buildNumber }}');
		for (const job of ['build-display', 'build-linux-desktop', 'release-to-discord']) {
			assert.ok(workflow.jobs[job].needs.includes('sync-versions'), job);
		}
	});

	// Stable releases already have a tag. Prereleases must create one at the synchronized commit.
	if (channel === 'stable') continue;

	test(`every ${channel} publisher and builder consumes the immutable post-version-sync source`, () => {
		checkSources(workflow, channel);
	});
	test(`${channel} sync exports a published commit with and without version changes`, () => {
		checkSync(workflow);
	});
	test(`the ${channel} tag and version asset identify the same source as the payloads`, () => {
		checkRelease(workflow, channel);
	});
}

function checkSources(workflow, channel) {
	assert.equal(workflow.jobs['sync-versions'].outputs.source_sha, '${{ steps.version-commit.outputs.sha }}');
	const sync = workflow.jobs['sync-versions'].steps.find((step) => step.id === 'version-commit');
	assert.match(sync.run, /sha=\$\(git rev-parse HEAD\)/);
	const checkouts = [];
	for (const [name, job] of Object.entries(workflow.jobs)) {
		if (name === 'sync-versions') continue;
		for (const step of job.steps ?? []) {
			assert.doesNotMatch(step.run ?? '', /git pull/);
			if (step.uses?.startsWith('actions/checkout@')) {
				assert.equal(step.with.ref, source, name);
				checkouts.push(name);
			}
		}
	}
	for (const required of [
		'publish-extension-sdk',
		'publish-backend',
		'publish-admin',
		'publish-main-package',
		'build-display',
		'build-android',
		'build-linux-desktop',
		'build-application',
		`pre-release-${channel}`,
		...(channel === 'beta' ? ['build-docker'] : []),
		'release-to-discord',
	]) {
		assert.ok(checkouts.includes(required), required);
	}
}

function checkSync(workflow) {
	const sync = workflow.jobs['sync-versions'].steps.find((step) => step.id === 'version-commit');
	const originalSha = '1'.repeat(40);
	const versionSha = '2'.repeat(40);
	// Bash executes the original control flow; Git only updates local in-memory commit/publication state.
	const git = `
current="$ORIGINAL_SHA"
published="$ORIGINAL_SHA"
git() {
  case "$1" in
    config|add) ;;
    status)
      if [ "$VERSION_CHANGED" = 1 ]; then printf ' M package.json\\n'; fi
      ;;
    commit) current="$VERSION_SHA" ;;
    push) published="$current" ;;
    rev-parse)
      if [ "$current" != "$published" ]; then
        printf 'SHA capture precedes publication\\n' >&2
        return 1
      fi
      printf '%s\\n' "$current"
      ;;
    *) return 127 ;;
  esac
}
`;
	for (const changed of ['1', '0']) {
		const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'prerelease-source-'));
		const output = path.join(directory, 'output');
		try {
			const result = spawnSync('/bin/bash', ['--noprofile', '--norc', '-euo', 'pipefail', '-c', git + sync.run], {
				cwd: directory,
				encoding: 'utf8',
				timeout: 5_000,
				env: {
					PATH: directory,
					GITHUB_OUTPUT: output,
					ORIGINAL_SHA: originalSha,
					VERSION_SHA: versionSha,
					VERSION_CHANGED: changed,
				},
			});
			assert.ifError(result.error);
			assert.equal(result.status, 0, result.stderr);
			assert.equal(fs.readFileSync(output, 'utf8').trim(), `sha=${changed === '1' ? versionSha : originalSha}`);
		} finally {
			fs.rmSync(directory, { recursive: true, force: true });
		}
	}
}

function checkRelease(workflow, channel) {
	const steps = workflow.jobs[`pre-release-${channel}`].steps;
	const release = steps.find((step) => step.uses?.startsWith('softprops/action-gh-release@'));
	assert.equal(release.with.target_commitish, source);
	assert.equal(release.with.tag_name, 'v${{ needs.sync-versions.outputs.version }}');
	const metadata = steps.find((step) => step.name === 'Generate version.json');
	assert.equal(metadata.env.RELEASE_SOURCE_SHA, source);
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'release-metadata-'));
	const version = `1.2.3-${channel}.4`;
	const sha = 'a'.repeat(40);
	try {
		const script = metadata.run.replaceAll('${{ needs.sync-versions.outputs.version }}', version);
		const result = spawnSync('/bin/bash', ['--noprofile', '--norc', '-eu', '-c', script], {
			cwd: directory,
			encoding: 'utf8',
			timeout: 5_000,
			env: { PATH: '/bin:/usr/bin', RELEASE_SOURCE_SHA: sha, GITHUB_SHA: 'b'.repeat(40) },
		});
		assert.ifError(result.error);
		assert.equal(result.status, 0, result.stderr);
		const asset = JSON.parse(fs.readFileSync(path.join(directory, 'version.json'), 'utf8'));
		assert.equal(asset.commit, sha.slice(0, 7));
		assert.equal(asset.version, version);
		assert.equal(asset.channel, channel);
	} finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
}
