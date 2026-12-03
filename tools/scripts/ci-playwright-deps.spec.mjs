import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const script = join(import.meta.dirname, 'ci-playwright-deps.sh');
const created = [];

after(() => created.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const tool = (dir, name, body) => {
  writeFileSync(join(dir, name), `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(join(dir, name), 0o755);
};

const setup = ({ cached = [], dpkgFails = false } = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'pw-deps-'));
  created.push(dir);
  const bin = join(dir, 'bin');
  const archives = join(dir, 'archives');
  const debs = join(dir, 'debs');
  const calls = join(dir, 'calls');
  [bin, archives].forEach((path) => mkdirSync(path));
  writeFileSync(calls, '');
  if (cached.length) {
    mkdirSync(debs);
    cached.forEach((name) => writeFileSync(join(debs, name), ''));
    writeFileSync(join(debs, 'complete'), '');
  }
  tool(bin, 'sudo', `[ "$1" = rm ] && exit 0\nexec "$@"`);
  tool(bin, 'apt-get', `echo "apt-get $*" >> "${calls}"`);
  tool(bin, 'dpkg', `echo "dpkg $*" >> "${calls}"\nexit ${dpkgFails ? 1 : 0}`);
  tool(
    bin,
    'yarn',
    `echo "yarn $*" >> "${calls}"\nif [[ " $* " == *" --with-deps "* ]]; then touch "${archives}/libnss3.deb"; fi`,
  );
  writeFileSync(join(archives, 'stale.deb'), '');

  const run = () => {
    const result = spawnSync('bash', [script, debs, 'chromium'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        ETHLETE_APT_ARCHIVES: archives,
        ETHLETE_APT_CONF_DIR: dir,
        ETHLETE_APT_RETRY_DELAY: '0',
      },
    });
    return { result, calls: readFileSync(calls, 'utf8').split('\n').filter(Boolean) };
  };
  return { run, debs, dir };
};

test('a cold cache installs through apt and keeps only the packages this install downloaded', () => {
  const { run, debs, dir } = setup();
  const { result, calls } = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(calls.includes('yarn playwright install --with-deps chromium'), calls.join('\n'));
  assert.deepEqual(readdirSync(debs).sort(), ['complete', 'libnss3.deb']);
  assert.match(readFileSync(join(dir, '81-ci-keep-debs'), 'utf8'), /Keep-Downloaded-Packages "true"/);
});

test('a warm cache installs the packages with dpkg and never calls apt', () => {
  const { run, debs } = setup({ cached: ['libnss3.deb'] });
  const { result, calls } = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(calls, [
    `dpkg -i --auto-deconfigure ${join(debs, 'libnss3.deb')}`,
    'yarn playwright install chromium',
  ]);
});

test('a warm cache that needed no packages skips dpkg and apt', () => {
  const { run, debs } = setup({ cached: [] });
  mkdirSync(debs);
  writeFileSync(join(debs, 'complete'), '');
  const { result, calls } = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(calls, ['yarn playwright install chromium']);
});

test('a dpkg failure on the cached packages falls back to apt', () => {
  const { run, debs } = setup({ cached: ['libold.deb'], dpkgFails: true });
  const { result, calls } = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(calls.includes('yarn playwright install --with-deps chromium'), calls.join('\n'));
  assert.ok(!existsSync(join(debs, 'libold.deb')));
  assert.deepEqual(readdirSync(debs).sort(), ['complete', 'libnss3.deb']);
});

test('a dpkg failure repairs the half-configured packages before the apt fallback', () => {
  const { run } = setup({ cached: ['libold.deb'], dpkgFails: true });
  const { result, calls } = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const repair = calls.indexOf('dpkg --configure -a');
  const fix = calls.indexOf('apt-get -f install -y');
  const fallback = calls.indexOf('yarn playwright install --with-deps chromium');
  assert.ok(repair >= 0 && fix > repair && fallback > fix, calls.join('\n'));
});
