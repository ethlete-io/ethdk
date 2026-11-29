import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { DESIGN_RUNTIME_ENTRY, designEnvOf, designToolOf, STUDIO_DESIGN_ENV } from './design-tool.mjs';

const sandbox = join(import.meta.dirname, '../scripts/clean-slate-run/sandbox.sh');

describe('designToolOf', () => {
  it('names the Studio design runtime of the scratch SDK build', () => {
    assert.equal(
      designToolOf('/scratch/client-run-sdk', () => true),
      '/scratch/client-run-sdk/dist/apps/ethlete-studio/cli-runtime/src/bin.js',
    );
  });

  it('refuses an SDK build without the runtime instead of falling back to an installed Studio', () => {
    assert.throws(() => designToolOf('/scratch/client-run-sdk', () => false), /cli-runtime\/src\/bin\.js is missing/);
  });
});

describe('designEnvOf', () => {
  it('points `et design` of the cli at the given tool, as run 2026-11-29-0100 needed', () => {
    const env = designEnvOf('/sdk/tool/src/bin.js', { PATH: '/usr/bin' });
    assert.deepEqual(env, { PATH: '/usr/bin', ETHLETE_STUDIO_DESIGN: '/sdk/tool/src/bin.js' });
  });
});

describe('sandbox.sh', () => {
  const root = mkdtempSync(join(tmpdir(), 'client-run-sandbox-'));
  after(() => rmSync(root, { recursive: true, force: true }));

  const sandboxArgs = (env) => {
    const home = join(root, 'home');
    const bin = join(root, 'bin');
    const target = join(root, 'runs', 'tomflix');
    const out = join(root, 'bwrap-args');
    mkdirSync(join(home, '.claude'), { recursive: true });
    mkdirSync(join(home, '.cache/node/corepack'), { recursive: true });
    mkdirSync(join(target, 'node_modules'), { recursive: true });
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(home, '.claude/.credentials.json'), '{}');
    writeFileSync(join(bin, 'claude'), '');
    writeFileSync(join(bin, 'bwrap'), `#!/usr/bin/env bash\nprintf '%s\\n' "$@" > ${JSON.stringify(out)}\n`);
    chmodSync(join(bin, 'bwrap'), 0o755);

    const result = spawnSync('bash', [sandbox, target, '--', 'claude'], {
      encoding: 'utf8',
      env: {
        PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
        HOME: home,
        CLAUDE_BIN: join(bin, 'claude'),
        ...env,
      },
    });
    assert.equal(result.status, 0, result.stderr);
    return readFileSync(out, 'utf8').split('\n');
  };

  it('hands the scratch design tool to the agent and mounts its runtime read-only', () => {
    const sdk = join(root, 'sdk');
    const entry = join(sdk, DESIGN_RUNTIME_ENTRY);
    mkdirSync(dirname(entry), { recursive: true });
    writeFileSync(entry, '');
    const runtime = dirname(dirname(realpathSync(entry)));

    const args = sandboxArgs({ [STUDIO_DESIGN_ENV]: entry });
    const setenv = args.findIndex((arg, i) => arg === '--setenv' && args[i + 1] === STUDIO_DESIGN_ENV);
    const bind = args.findIndex((arg, i) => arg === '--ro-bind' && args[i + 1] === runtime);

    assert.ok(setenv > args.indexOf('--clearenv'), 'ETHLETE_STUDIO_DESIGN is set after --clearenv');
    assert.equal(args[setenv + 2], realpathSync(entry));
    assert.equal(args[bind + 2], runtime);
  });

  it('sets no design tool when the run names none', () => {
    assert.ok(!sandboxArgs({}).includes(STUDIO_DESIGN_ENV));
  });

  it('mounts the credentials of the host config dir, so a second-account session lends its login', () => {
    const config = join(root, 'second-config');
    mkdirSync(config, { recursive: true });
    writeFileSync(join(config, '.credentials.json'), '{}');

    const args = sandboxArgs({ CLAUDE_CONFIG_DIR: config });
    const bind = args.findIndex((arg, i) => arg === '--bind' && args[i + 2]?.endsWith('/.claude/.credentials.json'));

    assert.equal(args[bind + 1], join(config, '.credentials.json'));
  });

  it('mounts the credentials of ~/.claude when no config dir is set', () => {
    const args = sandboxArgs({});
    const bind = args.findIndex((arg, i) => arg === '--bind' && args[i + 2]?.endsWith('/.claude/.credentials.json'));

    assert.equal(args[bind + 1], join(root, 'home/.claude/.credentials.json'));
  });
});
