/**
 * Runs `changeset version`, then raises each internal peer lower bound to the new version of a dependency with a
 * major changeset: `onlyUpdatePeerDependentsWhenOutOfRange` keeps `^5.0.0-beta.11` for a breaking `5.0.0-next.N`.
 * A dependent without a changeset of its own gets a patch one, so the raised peer ships in a new version.
 *
 * Usage: node tools/scripts/changeset-version.js (from the workspace root)
 */

const { execFileSync } = require('child_process');
const { existsSync, readdirSync, readFileSync, writeFileSync } = require('fs');
const { join } = require('path');
const semver = require('semver');
const { default: readChangesets } = require('@changesets/read');

const RAISE_CHANGESET_PREFIX = 'raise-peer-';

const publicLibsOf = (root) => {
  const libsRoot = join(root, 'libs');

  return readdirSync(libsRoot, { withFileTypes: true }).flatMap((entry) => {
    const file = join(libsRoot, entry.name, 'package.json');
    if (!entry.isDirectory() || !existsSync(file)) return [];

    const manifest = JSON.parse(readFileSync(file, 'utf-8'));

    return manifest.private ? [] : [{ file, manifest }];
  });
};

const breakingPackagesOf = (changesets) =>
  new Set(
    changesets.flatMap(({ releases }) => releases.filter(({ type }) => type === 'major').map(({ name }) => name)),
  );

const dependentsOf = (libs, breaking) =>
  libs.flatMap(({ file, manifest }) =>
    Object.keys(manifest.peerDependencies ?? {})
      .filter((name) => breaking.has(name))
      .map((dependency) => ({ file, name: manifest.name, dependency })),
  );

const writeRaiseChangesets = (root, dependents, changesets) => {
  const released = new Set(changesets.flatMap(({ releases }) => releases.map(({ name }) => name)));
  const unreleased = [...new Set(dependents.map(({ name }) => name))].filter((name) => !released.has(name));

  for (const name of unreleased) {
    const peers = dependents
      .filter((dependent) => dependent.name === name)
      .map(({ dependency }) => `\`${dependency}\``)
      .join(', ');
    writeFileSync(
      join(root, '.changeset', `${RAISE_CHANGESET_PREFIX}${name.replace(/[@/]/g, '-')}.md`),
      `---\n'${name}': patch\n---\n\nRequires the ${peers} release published with it, which has breaking changes.\n`,
    );
  }
};

const raisePeers = (root, dependents) => {
  const versions = new Map(publicLibsOf(root).map(({ manifest }) => [manifest.name, manifest.version]));

  for (const file of new Set(dependents.map((dependent) => dependent.file))) {
    const manifest = JSON.parse(readFileSync(file, 'utf-8'));
    const raised = dependents
      .filter((dependent) => dependent.file === file)
      .filter(({ dependency }) => {
        const version = versions.get(dependency);
        const floor = semver.minVersion(manifest.peerDependencies[dependency]);

        return version && (!floor || semver.lt(floor, version));
      });
    if (!raised.length) continue;

    for (const { dependency } of raised) manifest.peerDependencies[dependency] = `^${versions.get(dependency)}`;
    writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  }
};

const versionWithRaisedPeers = async (root, runVersion) => {
  const changesets = (await readChangesets(root)).filter(({ id }) => !id.startsWith('pre/'));
  const dependents = dependentsOf(publicLibsOf(root), breakingPackagesOf(changesets));

  writeRaiseChangesets(root, dependents, changesets);
  runVersion();
  raisePeers(root, dependents);
};

module.exports = { versionWithRaisedPeers };

if (require.main === module) {
  const root = process.cwd();
  const bin = require.resolve('@changesets/cli/bin.js');

  versionWithRaisedPeers(root, () =>
    execFileSync(process.execPath, [bin, 'version'], { cwd: root, stdio: 'inherit' }),
  ).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
