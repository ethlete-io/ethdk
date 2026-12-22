import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_V3_NAMES_SHOTS'];

const CASES = [
  {
    id: 'lagerleitstand',
    section: { id: 'kennzahlen', name: 'Kennzahlen', next: 'Heute im Lager' },
    component: { id: 'kennzahl', name: 'Kennzahl', next: 'Tageswert' },
  },
  {
    id: 'tischlerei',
    section: { id: 'fragen', name: 'Fragen', next: 'Gut zu wissen' },
    component: { id: 'frage', name: 'Frage', next: 'Häufige Frage' },
  },
];

const productOf = async (dir, id) => {
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete', 'design', 'produkt-a');
  const base = join(checkedInCase, '.ethlete/design/tomflix');
  await rm(product, { recursive: true });
  await cp(join(PAGES, id), product, { recursive: true });
  await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
  await rm(join(product, 'start/adopted.json'), { force: true });
  await rm(join(product, 'start/agent-sessions.json'), { force: true });
  await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
  await writeFile(join(product, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  await addRound(product, 1, ['seite', 'zweite']);

  return { project, product };
};

/** Writes round `number` of the start page: the page of the case once per id. */
const addRound = async (product, number, ids) => {
  const from = join(product, 'pages/start/layouts-round-1');
  const to = join(product, `pages/start/layouts-round-${number}`);
  const why = JSON.parse(await readFile(join(from, 'seite.json'), 'utf8'));
  await mkdir(to, { recursive: true });
  for (const [index, id] of ids.entries()) {
    if (from === to && id === 'seite') continue;
    for (const type of ['html', 'css', 'component.ts'])
      await cp(join(from, `seite.${type}`), join(to, `${id}.${type}`));
    await writeFile(join(to, `${id}.json`), JSON.stringify({ ...why, name: id, recommended: index === 0 }));
  }
};

const agentOf = async (t, { dir, project, section, component }) => {
  const bin = join(dir, 'bin');
  const gate = join(dir, 'answer-names');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: project,
    FAKE_AGENT_NAMES_GATE: gate,
    FAKE_AGENT_NAMES: JSON.stringify({
      names: { [`components/${component.id}`]: component.next, [`elements/${section.id}`]: section.next },
      same: [],
    }),
    STUDIO_V3_RECORD: '',
  });
  t.after(() => (process.env = previous));

  return { answerNames: () => writeFile(gate, '') };
};

const studioOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-names-pick-'));
  const { project, product } = await productOf(dir, one.id);
  const agent = await agentOf(t, { ...one, dir, project });
  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('et-select').first().click({ timeout: 90_000 });
  await page
    .locator('et-select-option')
    .filter({ hasText: /Produkt A/u })
    .first()
    .click();
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const canvas = await waitFor(
    async () => page.frames().find((frame) => frame.url().includes('canvas.html')),
    'the canvas',
  );
  const tree = page.locator('et-tree').filter({ hasText: 'Startseite' });
  const row = (name) => tree.locator('.et-tree-node-label').filter({ has: page.locator(`[title="${name}"]`) });
  const frame = (id) => canvas.locator(`[data-frame-id="${id}"][data-ready]`);

  return {
    ...agent,
    page,
    product,
    canvas,
    row,
    frame,
    read: (path) => readFile(join(product, path), 'utf8'),
    shot: async (name) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `${one.id}-${name}.png`) });
    },
    open: async () => {
      for (const name of ['Startseite', 'Bausteine']) {
        const node = tree.locator('[role="treeitem"]').filter({ hasText: name }).first();
        if ((await node.count()) && (await node.getAttribute('aria-expanded')) === 'false')
          await node.locator('et-tree-marker').first().click();
      }
    },
    pickVariant: async (id) => {
      await waitFor(() => frame(`${id}:desktop`).count(), `${id} paints`);
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1_000);
      const box = await canvas.locator(`[data-frame-box="${id}:desktop"]`).boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + Math.min(box.height / 2, 200));
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await waitFor(() => frame('page:desktop').count(), 'the picked page paints');
    },
  };
};

for (const one of CASES) {
  const { id, section, component } = one;

  test(
    `${id}: a picked page shows Studio's names at once and the better ones later, on the same canvas`,
    { timeout: 300_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, canvas, row, shot } = studio;
      await studio.pickVariant('r1:seite');
      await studio.open();
      for (const { name } of [section, component]) await row(name).first().waitFor({ timeout: 30_000 });
      for (const { next } of [section, component]) assert.equal(await row(next).count(), 0);
      await shot('1-studio-names');

      const loads = [];
      page.on('framenavigated', (frame) => loads.push(frame.url()));
      await canvas.evaluate(() => (window.keptByTheNames = true));
      await studio.answerNames();
      for (const { next } of [section, component]) await row(next).first().waitFor({ timeout: 30_000 });
      await waitFor(() => studio.frame('page:desktop').count(), 'the page paints with its better names');
      for (const { name } of [section, component]) assert.equal(await row(name).count(), 0, `${name} is gone`);
      await page.waitForTimeout(2_000);
      await shot('2-better-names');
      assert.deepEqual(loads, [], 'neither the window nor the canvas loads again');
      assert.equal(await canvas.evaluate(() => window.keptByTheNames), true);
      assert.ok(!(await studio.read('pages/start/page.html')).includes(`studio-element-${section.id}>`));
    },
  );
}
