import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { CASES, productOf, studioOf } from './fixtures/further-studio.mjs';
import { inMain } from './fixtures/in-main.mjs';

const shotDir = process.env.STUDIO_V3_FLOW_SHOTS;
const VARIANT = 'pages/start/layouts-round-1/seite.html';

const marked = async (product, text) => {
  const file = join(product, VARIANT);
  const html = await readFile(file, 'utf8');
  await writeFile(file, html.replace(/(<h1[^>]*>)(?:Stand \d+ )?/u, `$1${text} `));
};

test(
  'the canvas draws two unlike products from their copies, an edit shows, and a switched project draws from its own',
  { timeout: 600_000 },
  async (t) => {
    const inspect = await freePort();
    const [one, two] = CASES;
    const studio = await studioOf(t, one, { args: [`--inspect=${inspect}`] });
    const { page, project, product, shot } = studio;
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-shown-window-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const other = await productOf(dir, two);
    const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
    let requested = [];
    page.on('request', (request) => requested.push(decodeURIComponent(new URL(request.url()).pathname)));
    const shows = (text) =>
      waitFor(
        async () => (await canvas()?.locator('h1').filter({ hasText: text }).count()) > 0,
        `the canvas shows ${text}`,
        90_000,
      );
    const edit = async (folder, text) => {
      const started = performance.now();
      await marked(folder, text);
      await shows(text);

      return Math.round(performance.now() - started);
    };
    const drawsFromCopy = (root) => {
      const drawn = requested.filter((path) => path.includes('/.ethlete/design/') && path.endsWith('.ts'));
      assert.ok(drawn.length > 0);
      assert.deepEqual(
        drawn.filter((path) => path.includes(root)),
        [],
      );
    };
    const open = async () => {
      const started = performance.now();
      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page
        .locator('et-select-option')
        .filter({ hasText: /Produkt A/u })
        .first()
        .click();
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      await shows('');

      return Math.round(performance.now() - started);
    };

    await page.reload();
    t.diagnostic(`opening to frame: ${await open()} ms`);
    const edits = [];
    for (const count of [1, 2, 3, 4, 5]) edits.push(await edit(product, `Stand ${count}`));
    t.diagnostic(`edit to frame: ${edits.join(', ')} ms`);
    drawsFromCopy(project);
    await shot('shown-copy');

    await inMain(
      inspect,
      `require('electron').dialog.showOpenDialog = async () => (${JSON.stringify({ canceled: false, filePaths: [other.project] })})`,
    );
    requested = [];
    await studio.button('Wechseln').click();
    t.diagnostic(`first look after the switch: ${await open()} ms`);
    t.diagnostic(`edit to frame after the switch: ${await edit(other.product, 'Stand 7')} ms`);
    drawsFromCopy(other.project);
    await studio.fit();
    if (shotDir) await page.screenshot({ path: join(shotDir, 'shown-copy-switched.png') });
  },
);
