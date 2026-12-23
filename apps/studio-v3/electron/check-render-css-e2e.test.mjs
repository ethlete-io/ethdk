import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from './fixtures/free-port.mjs';
import { startHeadlessElectron } from './headless-electron.mjs';

const script = fileURLToPath(new URL('./fixtures/check-render-run.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/video-logo-project/', import.meta.url));
const keptShots = process.env.STUDIO_V3_CHECK_RENDER_SHOT;

test(
  'a project that gets its design folder after it was opened has its Tailwind css, in the canvas and in the check render',
  { timeout: 120_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-check-render-'));
    const source = join(dir, 'source');
    const project = join(dir, 'project');
    await cp(fixture, source, { recursive: true });
    await rm(join(source, '.ethlete', 'design', 'product-a', 'pages'), { recursive: true, force: true });
    await mkdir(project);
    const shotDir = keptShots ?? join(dir, 'shots');
    await mkdir(shotDir, { recursive: true });
    const { child, server } = await startHeadlessElectron([script, source, project, shotDir], {
      env: {
        STUDIO_V3_PORT: String(await freePort()),
        XDG_CONFIG_HOME: join(dir, 'config'),
        STUDIO_V3_PROJECT: undefined,
      },
    });
    t.after(async () => {
      child.kill('SIGKILL');
      server.kill('SIGTERM');
      await rm(dir, { recursive: true, force: true });
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    await new Promise((resolve) => child.once('exit', resolve));
    const line = output.split('\n').find((candidate) => candidate.startsWith('RESULT '));
    assert.ok(line, output);
    const { checks, error } = JSON.parse(line.slice('RESULT '.length));
    assert.equal(error, undefined, error);
    console.log(
      checks.map((check) => `${check.id} ${check.ms} ms ${JSON.stringify([check.look, check.canvas])}`).join('\n'),
    );

    assert.deepEqual(
      checks.map(({ id, look, sheet, canvas }) => ({ id, look, sheet, canvas })),
      [
        ['werkbank', '37px'],
        ['schaufenster', '41px'],
        ['schaufenster', '41px'],
        ['hinterhof', '43px'],
      ].map(([id, gap]) => ({
        id,
        look: { display: 'grid', gap, padding: '31px' },
        sheet: { rules: true, gap },
        canvas: { rules: true, gap },
      })),
    );
  },
);
