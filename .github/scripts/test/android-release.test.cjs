const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { parse } = require(require.resolve('yaml', { paths: [path.resolve(__dirname, '../../../apps/backend')] }));

function workflow(name) {
	return parse(fs.readFileSync(path.resolve(__dirname, '../../workflows', name), 'utf8'));
}

const script = 'python3 .github/scripts/android_release.py';
const pin = '${{ vars.FB_PANEL_ANDROID_CERT_SHA256 }}';

for (const [file, publisher] of [
	['alpha-release.yml', 'pre-release-alpha'],
	['beta-release.yml', 'pre-release-beta'],
	['release.yml', 'attach-artifacts'],
]) {
	test(`${file} only publishes a verified APK after the common signing job`, () => {
		const { jobs, concurrency } = workflow(file);
		assert.equal(concurrency.group, 'release-publish');
		assert.equal(concurrency['cancel-in-progress'], false);
		const build = jobs['build-android'];
		const signer = jobs['sign-android'];
		assert.deepEqual(build.permissions, { contents: 'read' });
		assert.deepEqual(signer.permissions, { contents: 'read' });
		assert.equal(build.steps.find((step) => step.id === 'apk').run, `${script} build`);
		assert.equal(build.outputs.code, '${{ steps.apk.outputs.code }}');
		assert.equal(build.steps.at(-1).with.name, 'unsigned-panel-android');
		assert.equal(signer.uses, './.github/workflows/sign-android.yml');
		assert.equal(signer.secrets, undefined);
		assert.equal(signer.with.code, '${{ needs.build-android.outputs.code }}');
		assert.equal(signer.with.version, '${{ needs.sync-versions.outputs.version }}');
		assert.doesNotMatch(JSON.stringify(jobs), /ANDROID_KEYSTORE/);

		const publish = jobs[publisher];
		assert.ok(publish.needs.includes('sign-android'));
		assert.deepEqual(publish.permissions, { contents: 'write' });
		const index = publish.steps.findIndex((step) => step.uses?.startsWith('softprops/action-gh-release@'));
		const verify = publish.steps[index - 1];
		assert.equal(verify.run, `${script} verify`);
		assert.equal(verify.env.FB_PANEL_APP_BUILD, signer.with.code);
		assert.equal(verify.env.FB_PANEL_APP_VERSION, signer.with.version);
		assert.equal(verify.env.FB_PANEL_ANDROID_CERT_SHA256, pin);
		assert.ok(publish.steps.slice(0, index).some((step) => step.with?.name === 'display-panel-android'));
		assert.ok(publish.steps[index].with.files.includes(`smart-panel-display-android-${signer.with.version}.apk`));
	});
}

test('only the signing step on a protected runner receives the keystore', () => {
	const signing = workflow('sign-android.yml');
	assert.deepEqual(Object.keys(signing.on), ['workflow_call']);
	assert.deepEqual(signing.permissions, { contents: 'read' });
	const job = signing.jobs.sign;
	assert.equal(job.environment, 'android-release');
	assert.equal(job.env.FB_PANEL_ANDROID_CERT_SHA256, pin);
	assert.doesNotMatch(JSON.stringify(job.env), /secrets/);
	assert.match(job.if, /github\.repository == 'FastyBird\/smart-panel'/);
	assert.equal(job.steps[0].with['persist-credentials'], false);
	assert.ok(job.steps.some((step) => step.run === `${script} history`));
	const withKeys = job.steps.filter((step) => JSON.stringify(step).includes('secrets.'));
	assert.deepEqual(
		withKeys.map((step) => step.run),
		[`${script} sign`],
	);
	assert.deepEqual(Object.keys(withKeys[0].env).sort(), [
		'FB_PANEL_ANDROID_KEYSTORE_BASE64',
		'FB_PANEL_ANDROID_KEYSTORE_PASSWORD',
	]);
	assert.doesNotMatch(JSON.stringify(job), /cache@|setup-flutter|setup-node|gradle|melos/);
	assert.equal(job.steps.at(-1).with.name, 'display-panel-android');
	assert.deepEqual(job.steps.at(-1).with.path.trim().split('\n'), [
		'smart-panel-display-android-${{ inputs.version }}.apk',
		'smart-panel-display-android-${{ inputs.version }}.apk.sha256',
	]);
	assert.doesNotMatch(
		JSON.stringify(workflow('ci-tests.yaml')),
		/ANDROID_KEYSTORE|sign-android\.yml|"environment":"android-release"/,
	);
});
