import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { canvasProductOf, launchCanvasApp, openCanvas, paintedCanvasOf, waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { openPrototype } from './fixtures/prototype.mjs';
import { startHeadlessElectron } from './headless-electron.mjs';

const run = fileURLToPath(new URL('./fixtures/round-fresh-run.mjs', import.meta.url));
const project = fileURLToPath(new URL('./fixtures/b1979-ref-startseite', import.meta.url));
const LOOKS = 20;
const ORDERS = [['html', 'css'], ['css', 'html'], ['css']];

const pictureRunOf = async (t, looks) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-round-fresh-'));
  await cp(project, dir, { recursive: true });
  const spec = join(dir, 'spec.json');
  await writeFile(spec, JSON.stringify({ looks, ids: ['eins', 'zwei'] }));
  const { child, server } = await startHeadlessElectron(
    [run, join(dir, '.ethlete/design/tomflix'), join(dir, 'shots'), spec],
    { env: { STUDIO_V3_PORT: String(await freePort()), XDG_CONFIG_HOME: join(dir, 'config') } },
  );
  const closed = once(child, 'close');
  t.after(async () => {
    child.kill('SIGKILL');
    server.kill();
    await closed;
    await rm(dir, { recursive: true, force: true });
  });
  let out = '';
  child.stdout.on('data', (chunk) => (out += chunk));
  await closed;
  const line = out.split('\n').find((text) => text.startsWith('RESULT '));
  assert.ok(line, `the run reports a result: ${out}`);
  const result = JSON.parse(line.slice('RESULT '.length));
  assert.equal(result.error, undefined);

  return result;
};

test(
  'every picture of a round shows the markup and the css as they were last written',
  { timeout: 180_000 },
  async (t) => {
    const looks = Array.from({ length: LOOKS }, (_, index) => ({
      order: ORDERS[index % ORDERS.length],
      gap: [0, 30, 300][Math.floor(index / 2) % 3],
      wait: index % 4 === 3 ? 400 : 0,
    }));
    const results = await pictureRunOf(t, looks);
    assert.equal(results.length, LOOKS);
    const written = {};
    const wrong = [];
    for (const { version, id, order, seen } of results) {
      written[id] = { html: 0, css: 0, ...written[id] };
      for (const ext of order.split('+')) written[id][ext] = version;
      assert.ok(seen.length >= 2, 'a desktop and a phone picture');
      for (const picture of seen) {
        if (picture.html !== written[id].html || picture.css !== written[id].css)
          wrong.push({ version, id, order, written: { ...written[id] }, picture });
      }
    }
    const times = results.map(({ ms }) => ms).sort((a, b) => a - b);
    t.diagnostic(`look time: median ${times[LOOKS / 2]} ms, max ${times.at(-1)} ms`);
    assert.deepEqual(wrong, []);
  },
);

test('the canvas shows css that was written while its page was not open', { timeout: 180_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-canvas-fresh-'));
  const { project: opened, roundDir } = await canvasProductOf(dir);
  const { page } = await launchCanvasApp(t, { dir, project: opened });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await openCanvas(page);
  const file = join(roundDir, 'variante-a.css');
  const css = await readFile(file, 'utf8');
  const colorIn = async () => {
    const frame = await paintedCanvasOf(page);

    return frame
      ?.locator('[data-design-host="r1:variante-a:desktop"] .marke')
      .evaluate((element) => getComputedStyle(element).outlineColor);
  };
  const write = (shade) => writeFile(file, `${css}\n.marke { outline: 3px solid rgb(0, ${shade}, 0); }`);

  await write(10);
  await waitFor(async () => (await colorIn()) === 'rgb(0, 10, 0)', 'the open page shows the new css', 20_000);
  await page.getByText('Logo', { exact: true }).first().click();
  await waitFor(async () => !(await paintedCanvasOf(page)), 'the page is not open', 20_000);
  await write(20);
  await page.getByText('Startseite', { exact: true }).first().click();
  await waitFor(async () => (await colorIn()) === 'rgb(0, 20, 0)', 'the page opened again shows the new css', 20_000);

  await writeFile(
    file,
    `${css}\n@keyframes steigt { to { translate: 0 -8px; } }\n.marke { animation: steigt 3s infinite; transition: opacity 2s; }`,
  );
  const canvas = await paintedCanvasOf(page);
  const motionIn = (host) =>
    host.locator('.marke').evaluate((element) => ({
      plays: element.getAnimations().map(({ playState }) => playState),
      transition: getComputedStyle(element).transitionDuration,
    }));
  const motionIs = (host, expected, what) =>
    waitFor(async () => isDeepStrictEqual(await motionIn(host), expected), what, 20_000);
  await motionIs(
    canvas.locator('[data-design-host="r1:variante-a:desktop"]'),
    { plays: ['paused'], transition: '2s' },
    'the animation of the css rests on the canvas',
  );
  const screen = await openPrototype({ page, canvas });
  await motionIs(screen, { plays: ['running'], transition: '2s' }, 'the animation of the css runs in the prototype');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await motionIs(
    screen,
    { plays: [], transition: '1e-05s' },
    'nothing moves on in the prototype for a person who wants less motion',
  );
});
