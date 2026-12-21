import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from './fixtures/free-port.mjs';
import { startXvfb } from './xvfb-display.mjs';

const electronBin = fileURLToPath(new URL('../../../node_modules/.bin/electron', import.meta.url));
const script = fileURLToPath(new URL('./fixtures/rendered-look-run.mjs', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/b1979-ref-startseite/', import.meta.url));
const perBreakpoint = fileURLToPath(new URL('./fixtures/b1989-per-breakpoint/', import.meta.url));

const lookOf = async (t, page = null) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-rendered-look-'));
  await cp(fixture, dir, { recursive: true });
  const product = join(dir, '.ethlete', 'design', 'tomflix');
  for (const name of page ? ['page.html', 'page.css'] : [])
    await cp(join(page, name), join(product, 'pages', 'start', name));
  const { display, server } = await startXvfb();
  const env = {
    ...process.env,
    DISPLAY: display,
    ELECTRON_OZONE_PLATFORM_HINT: 'x11',
    STUDIO_V3_PORT: String(await freePort()),
    XDG_CONFIG_HOME: join(dir, 'config'),
  };
  delete env.WAYLAND_DISPLAY;
  delete env.XAUTHORITY;
  const child = spawn(electronBin, [script, '--ozone-platform=x11', product], {
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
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
  const result = JSON.parse(line.slice('RESULT '.length));
  assert.equal(result.error, undefined, result.error);

  return result;
};

test(
  "Tom's start page with its posters and translucent badges looks the same against itself on desktop and phone",
  { timeout: 120_000 },
  async (t) => {
    const result = await lookOf(t);
    assert.deepEqual(
      result.frames.map(({ device, same, size }) => ({ device, same, size })),
      [
        { device: 'desktop', same: true, size: [1280, result.frames[0].size[1]] },
        { device: 'phone', same: true, size: [390, result.frames[1].size[1]] },
      ],
    );
    assert.ok(
      result.frames.every(({ size }) => size[1] > 1200),
      'both frames are taller than the window',
    );
  },
);

test(
  'a page with phone-only and desktop-only nodes looks the same against itself on both devices',
  { timeout: 120_000 },
  async (t) => {
    const result = await lookOf(t, perBreakpoint);
    assert.deepEqual(
      result.frames.map(({ device, same, size }) => ({ device, same, width: size?.[0] })),
      [
        { device: 'desktop', same: true, width: 1280 },
        { device: 'phone', same: true, width: 390 },
      ],
    );
  },
);
