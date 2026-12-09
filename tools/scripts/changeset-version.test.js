const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { versionWithRaisedPeers } = require('./changeset-version.js');

const bin = require.resolve('@changesets/cli/bin.js');

const writeJson = (file, value) => {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
};

const workspace = (context, coreLevel) => {
  const root = mkdtempSync(join(tmpdir(), 'changeset-version-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));

  writeJson(join(root, 'package.json'), { name: 'root', private: true, workspaces: ['libs/*'] });
  writeFileSync(join(root, 'yarn.lock'), '');
  writeJson(join(root, 'libs/core/package.json'), { name: '@ethlete/core', version: '5.0.0-next.10' });
  writeJson(join(root, 'libs/components/package.json'), {
    name: '@ethlete/components',
    version: '1.0.0-next.5',
    peerDependencies: { '@ethlete/core': '^5.0.0-beta.11', rxjs: '^7.8.0' },
  });
  writeJson(join(root, '.changeset/config.json'), {
    changelog: false,
    commit: false,
    access: 'public',
    baseBranch: 'main',
    updateInternalDependencies: 'minor',
    ___experimentalUnsafeOptions_WILL_CHANGE_IN_PATCH: { onlyUpdatePeerDependentsWhenOutOfRange: true },
  });
  writeJson(join(root, '.changeset/pre.json'), { mode: 'pre', tag: 'next' });
  writeFileSync(join(root, '.changeset/core-change.md'), `---\n'@ethlete/core': ${coreLevel}\n---\n\nA core change.\n`);

  return root;
};

const run = (root) =>
  versionWithRaisedPeers(root, () => execFileSync(process.execPath, [bin, 'version'], { cwd: root, stdio: 'ignore' }));

const manifestOf = (root, lib) => JSON.parse(readFileSync(join(root, 'libs', lib, 'package.json'), 'utf-8'));

test('a major core changeset raises the components peer to the new core version and releases components', async (context) => {
  const root = workspace(context, 'major');

  await run(root);

  const core = manifestOf(root, 'core');
  const components = manifestOf(root, 'components');
  assert.equal(components.peerDependencies['@ethlete/core'], `^${core.version}`);
  assert.equal(components.peerDependencies.rxjs, '^7.8.0');
  assert.notEqual(components.version, '1.0.0-next.5');
});

test('a patch core changeset leaves the components peer and version alone', async (context) => {
  const root = workspace(context, 'patch');

  await run(root);

  const components = manifestOf(root, 'components');
  assert.equal(components.peerDependencies['@ethlete/core'], '^5.0.0-beta.11');
  assert.equal(components.version, '1.0.0-next.5');
});
