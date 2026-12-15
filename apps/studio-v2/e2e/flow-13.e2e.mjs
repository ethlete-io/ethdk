import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const workspace = fileURLToPath(new URL('../../..', import.meta.url));
const fixture = fileURLToPath(new URL('./fixture-hoerbar-sub-sketch', import.meta.url));
const config = fileURLToPath(new URL('../vite.config.mts', import.meta.url));
const agentScript = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'studio-v2-flow13-'));
const project = join(root, 'hoerbar');
const sdk = mkdtempSync(join(tmpdir(), 'studio-v2-flow13-sdk-'));
const shot = process.argv[2];
const port = await new Promise((done) => {
  const probe = createServer();
  probe.listen(0, '127.0.0.1', () => {
    const { port: free } = probe.address();
    probe.close(() => done(free));
  });
});
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, STUDIO_V2_SDK: sdk, STUDIO_V2_PROJECT: project, STUDIO_V2_PORT: String(port) };

const ringPixelsOf = (page, file, points) =>
  page.evaluate(
    async ({ data, points }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);

      return {
        size: [image.width, image.height],
        pixels: points.map(([x, y]) =>
          x < image.width && y < image.height ? [...context.getImageData(x, y, 1, 1).data.slice(0, 3)] : null,
        ),
      };
    },
    { data: readFileSync(file).toString('base64'), points },
  );

let server;
let browser;
try {
  cpSync(fixture, project, { recursive: true });
  const configFile = join(project, '.ethlete/design/config.json');
  writeFileSync(configFile, JSON.stringify({ ...JSON.parse(readFileSync(configFile, 'utf8')), port }));
  server = spawn(
    join(workspace, 'node_modules/.bin/vite'),
    ['--config', config, '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: workspace, env: { ...env, STUDIO_V2_WATCH: 'project' }, stdio: 'ignore', detached: true },
  );
  for (let started = Date.now(); ; await new Promise((done) => setTimeout(done, 200))) {
    if (
      await fetch(`${base}/api/design`).then(
        (res) => res.ok,
        () => false,
      )
    )
      break;
    assert.ok(Date.now() - started < 90_000, `Studio answers on :${port}`);
  }

  const ready = spawnSync(
    process.execPath,
    [
      agentScript,
      'ready',
      '--project',
      project,
      '--product',
      'hoerbar',
      '--sketch',
      'components-series-card',
      '--verbose',
    ],
    { encoding: 'utf8', env },
  );
  assert.equal(ready.status, 0, `ready passes: ${ready.stdout}${ready.stderr}`);
  const named = /Picture of cell a [^:]*: (\S+\.png)/u.exec(ready.stdout)?.[1];
  const picture = named?.replace(/-part-\d+\.png$/u, '.png');
  assert.ok(picture, `ready names the picture of cell a: ${ready.stdout}`);
  if (shot) cpSync(picture, shot);

  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 2400, height: 1600 }, locale: 'de-DE' });
  await page.goto(`${base}/#${encodeURIComponent('hoerbar/components-series-card')}`);
  const cell = page.locator('et-direction-cell[data-direction="a"][data-width="phone"]');
  await cell.locator('[data-own-part]').first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(2_000);
  const boxes = await cell.locator('[data-own-part]').evaluateAll((rings) =>
    rings.map((ring) => ({
      x: ring.offsetLeft,
      y: ring.offsetTop,
      width: ring.offsetWidth,
      height: ring.offsetHeight,
    })),
  );
  const ringColour = await cell
    .locator('[data-screen-end]')
    .evaluate((line) => getComputedStyle(line).borderTopColor.match(/\d+/gu).slice(0, 3).map(Number));
  const screenHeight = await cell.locator('[data-screen-end]').evaluate((line) => line.offsetTop);
  const below = boxes.filter((box) => box.y + box.height > screenHeight);
  assert.ok(below.length, `the series tiles reach below the phone screen end at ${screenHeight} px`);

  const frameWidth = await cell.locator('[data-sk-frame]').evaluate((frame) => frame.clientWidth);
  const points = boxes
    .filter((box) => box.x + box.width / 2 < frameWidth)
    .flatMap((box) => [
      [Math.round(box.x + box.width / 2), box.y - 1],
      [Math.round(box.x + box.width / 2), box.y + box.height + 1],
    ]);
  const { size, pixels } = await ringPixelsOf(page, picture, points);
  const missing = points.filter((_, index) => {
    const pixel = pixels[index];
    return !pixel || pixel.some((value, channel) => Math.abs(value - ringColour[channel]) > 40);
  });
  assert.deepEqual(
    missing,
    [],
    `the ready picture (${size.join('x')}) shows the ring of every series tile, also below ${screenHeight} px; ` +
      `ring ${ringColour}, pixels ${JSON.stringify(pixels)}`,
  );
  const phoneScreenEnd = await cell.locator('[data-screen-end]').evaluate((line) => line.offsetTop);
  const rowPoints = (y) => Array.from({ length: 390 }, (_, x) => [x, y]);
  const onRow = async (y) => {
    const row = await ringPixelsOf(page, picture, rowPoints(y));
    return row.pixels.filter(
      (pixel) => pixel && pixel.every((value, channel) => Math.abs(value - ringColour[channel]) <= 40),
    ).length;
  };
  assert.ok(
    (await onRow(phoneScreenEnd)) > 10,
    `the phone picture draws its screen end line at the phone height ${phoneScreenEnd} px`,
  );
  assert.equal(await onRow(900), 0, 'the phone picture shows no screen end line of the 900 px desktop cell');
  console.log('flow-13 ok');
} finally {
  await browser?.close();
  if (server && server.exitCode === null) process.kill(-server.pid, 'SIGTERM');
  rmSync(root, { recursive: true, force: true });
  rmSync(sdk, { recursive: true, force: true });
}
