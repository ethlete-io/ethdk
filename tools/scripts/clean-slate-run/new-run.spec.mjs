import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, test } from 'node:test';
import { copyWorkingTree, createTestRun, testRunArgsOf } from './new-run.mjs';

const roots = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const write = (root, path, content = '') => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

const git = (cwd, ...args) => {
  const result = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args], {
    cwd,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
};

const fixtureBase = ({ sampleData }) => {
  const root = mkdtempSync(join(tmpdir(), 'new-run-'));
  roots.push(root);
  const base = join(root, 'base');
  write(base, '.gitignore', 'node_modules/\n.ethlete/logs/\n');
  write(
    base,
    '.ethlete/design/config.json',
    JSON.stringify({
      port: 4413,
      products: { shop: { tokens: ['foundations/colors', 'foundations/tokens'], themes: { color: ['accent'] } } },
    }),
  );
  write(base, '.mcp.json', '{}');
  write(base, '.agents/skills/ethlete-design-exploration/SKILL.md', 'old');
  write(base, 'AGENTS.md', 'rules');
  write(base, '.ethlete/design/shop/foundations/colors/direction.component.ts', 'colors');
  write(base, '.ethlete/design/shop/components/card/direction.component.ts', 'card');
  write(base, '.ethlete/design/shop/pages/home/direction.component.ts', 'home');
  write(base, '.ethlete/design/shop/sketches/pages-cart/sketch.json', '{}');
  write(base, '.ethlete/design/shop/flows/checkout.json', '{}');
  write(base, '.ethlete/design/shop/comments/c1.json', '{}');
  write(base, '.ethlete/design/shop/assets/fonts/body.woff2', 'font');
  write(base, '.ethlete/design/shop/merged.json', '{}');
  git(base, 'init', '-q');
  git(base, 'add', '--all');
  git(base, 'commit', '-q', '-m', 'base');
  write(base, 'node_modules/dep/index.js', 'module.exports = 1;');
  write(base, '.ethlete/logs/old.log', 'stale');
  if (sampleData) {
    write(base, '.ethlete/design/shop/sample-data/titles.ts', 'export const titles = [];');
    write(base, '.ethlete/design/shop/sample-data/media/poster.webp', 'webp');
  }
  return { root, base, run: join(root, 'run'), sdk: join(root, 'run-sdk'), session: 'studio-v2-run' };
};

const fakeTools = () => {
  const calls = { scratch: [], tmux: [] };
  return {
    calls,
    tools: {
      copy: copyWorkingTree,
      scratchCheckout: (dir) => {
        calls.scratch.push(dir);
        mkdirSync(dir);
        return { status: 0, stderr: '' };
      },
      tmuxHasSession: () => false,
      tmuxNewSession: (session, cwd, command) => {
        calls.tmux.push({ session, cwd, command });
        return { status: 0, stderr: '' };
      },
      portTaken: async (port) => port === 4510,
    },
  };
};

test('a run from a base with untracked sample data holds the sample data, its history and node_modules', async () => {
  const fixture = fixtureBase({ sampleData: true });
  const { calls, tools } = fakeTools();
  const result = await createTestRun(fixture, tools);

  assert.equal(result.error, undefined);
  assert.equal(
    readFileSync(join(fixture.run, '.ethlete/design/shop/sample-data/titles.ts'), 'utf8'),
    'export const titles = [];',
  );
  assert.ok(existsSync(join(fixture.run, '.ethlete/design/shop/sample-data/media/poster.webp')));
  assert.deepEqual(readdirSync(join(fixture.run, '.ethlete/design/shop')), ['sample-data']);
  const runConfig = JSON.parse(readFileSync(join(fixture.run, '.ethlete/design/config.json'), 'utf8'));
  assert.deepEqual(runConfig.products.shop.tokens, []);
  assert.deepEqual(runConfig.products.shop.themes, { color: ['accent'] });
  assert.equal(runConfig.port, 4413);
  assert.deepEqual(
    JSON.parse(readFileSync(join(fixture.base, '.ethlete/design/config.json'), 'utf8')).products.shop.tokens,
    ['foundations/colors', 'foundations/tokens'],
  );
  assert.ok(existsSync(join(fixture.base, '.ethlete/design/shop/merged.json')));
  assert.ok(existsSync(join(fixture.run, '.git')));
  assert.ok(existsSync(join(fixture.run, 'node_modules/dep/index.js')));
  assert.ok(!existsSync(join(fixture.run, '.ethlete/logs')));
  assert.ok(!existsSync(join(fixture.run, '.mcp.json')));
  assert.ok(!existsSync(join(fixture.run, '.agents/skills/ethlete-design-exploration')));
  assert.ok(existsSync(join(fixture.base, '.mcp.json')));
  assert.deepEqual(calls.scratch, [fixture.sdk]);
  assert.equal(result.port, 4511);
  assert.deepEqual(calls.tmux, [
    {
      session: 'studio-v2-run',
      cwd: fixture.sdk,
      command: `STUDIO_V2_PROJECT=${fixture.run} STUDIO_V2_SDK=${fixture.sdk} STUDIO_V2_PORT=4511 npx nx run studio-v2:app; exec "$SHELL"`,
    },
  ]);
});

test('a base without sample data aborts before anything is created', async () => {
  const fixture = fixtureBase({ sampleData: false });
  const { calls, tools } = fakeTools();
  const result = await createTestRun(fixture, tools);

  assert.match(result.error, /sample-data is missing or empty/);
  assert.ok(!existsSync(fixture.run));
  assert.deepEqual(calls, { scratch: [], tmux: [] });
});

test('a base with an empty sample data folder aborts too', async () => {
  const fixture = fixtureBase({ sampleData: false });
  mkdirSync(join(fixture.base, '.ethlete/design/shop/sample-data'), { recursive: true });
  const { calls, tools } = fakeTools();
  const result = await createTestRun(fixture, tools);

  assert.match(result.error, /missing or empty/);
  assert.ok(!existsSync(fixture.run));
  assert.deepEqual(calls, { scratch: [], tmux: [] });
});

test('the run name gives the SDK dir and the tmux session', () => {
  assert.deepEqual(testRunArgsOf(['/b', '/x/shop-1', '--port', '4600', '--headless']), {
    base: '/b',
    run: '/x/shop-1',
    sdk: '/x/shop-1-sdk',
    session: 'studio-v2-shop-1',
    port: 4600,
    headless: true,
  });
  assert.equal(testRunArgsOf(['/b']).code, 2);
  assert.equal(testRunArgsOf(['/b', '/r', '--port', 'x']).code, 2);
});
