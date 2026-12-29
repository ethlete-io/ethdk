import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { componentRowsIn, pageTreesIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { isUnnamed } from './split-components.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_V3_COMMENT_SHOTS'];

const CASES = [
  {
    id: 'lagerleitstand',
    section: { id: 'kennzahlen', name: 'Kennzahlen', next: 'Heute im Lager' },
    component: { id: 'kennzahl', next: 'Tageswert' },
  },
  {
    id: 'tischlerei',
    section: { id: 'fragen', name: 'Fragen', next: 'Gut zu wissen' },
    component: { id: 'frage', next: 'Häufige Frage' },
    scrolls: /<details class="frage"[^]*<\/details>/u,
  },
];

const productOf = async (dir, { id, scrolls }) => {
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
  if (scrolls) {
    const file = join(product, 'pages/start/layouts-round-1/seite.html');
    const html = await readFile(file, 'utf8');
    await writeFile(
      file,
      html.replace(scrolls, (items) => `<et-scrollable>${items}</et-scrollable>`),
    );
  }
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
  const turns = join(dir, 'turns.log');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: project,
    FAKE_AGENT_NAMES_GATE: gate,
    FAKE_AGENT_TURN_LOG: turns,
    FAKE_AGENT_NAMES: JSON.stringify({
      names: { [`components/${component.id}`]: component.next, [`elements/${section.id}`]: section.next },
      same: [],
    }),
    STUDIO_V3_RECORD: '',
  });
  t.after(() => (process.env = previous));

  return { answerNames: () => writeFile(gate, ''), turns: () => readFile(turns, 'utf8').catch(() => '') };
};

const studioOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-component-comment-'));
  const { project, product } = await productOf(dir, one);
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
  const tree = pageTreesIn(page);
  const row = (name) => tree.locator('.et-tree-node-label').filter({ has: page.locator(`[title="${name}"]`) });
  const sectionRow = (name) => sectionRowsIn(page, name);
  const componentRow = (name) => componentRowsIn(page, name);
  const frame = (id) => canvas.locator(`[data-frame-id="${id}"][data-ready]`);

  return {
    ...agent,
    page,
    product,
    canvas,
    row,
    sectionRow,
    componentRow,
    frame,
    read: (path) => readFile(join(product, path), 'utf8'),
    shot: async (name) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `${one.id}-${name}.png`) });
    },
    workingNameOf: async (componentId) => {
      const { name } = JSON.parse(
        await readFile(join(product, `components/${componentId}/${componentId}.json`), 'utf8'),
      );
      assert.ok(isUnnamed(name), `${componentId} has only its working name: ${name}`);

      return name;
    },
    open: async () => {
      for (const name of ['Startseite']) {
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

const TEXT = 'Bitte größer.';

/** Records every animation frame: the pins in Studio, and on the canvas the place and size of each frame that is shown. */
const recordFrames = async (page, canvas) => {
  const start = (target, look) =>
    target.evaluate((source) => {
      const lookNow = new Function(`return (${source})()`);
      const seen = [];
      const tick = () => {
        const now = JSON.stringify(lookNow());
        if (seen.at(-1) !== now) seen.push(now);
        window.__recording = requestAnimationFrame(tick);
      };
      window.__seen = seen;
      tick();
    }, String(look));
  const stop = (target) =>
    target.evaluate(() => {
      cancelAnimationFrame(window.__recording);

      return window.__seen.map((one) => JSON.parse(one));
    });
  await Promise.all([
    start(page, () => document.querySelectorAll('[data-pin]').length),
    start(canvas, () =>
      [...document.querySelectorAll('[data-frame-box]')].map((box) => {
        const { x, y, width, height } = box.getBoundingClientRect();

        return [x, y, width, height].map(Math.round);
      }),
    ),
  ]);

  return async () => {
    const [pins, boxes] = await Promise.all([stop(page), stop(canvas)]);

    return { pins, boxes };
  };
};

for (const one of CASES.slice(0, 1)) {
  const { id, section, component } = one;

  test(
    `${id}: a comment on a chosen component keeps to it over its better name, on the canvas and to the agent`,
    { timeout: 300_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, product, canvas, row, sectionRow, componentRow, read, shot } = studio;
      const pin = page.locator(`[data-pin][title="${TEXT}"]`);
      const stored = async () => {
        const files = await readdir(join(product, 'comments'));
        assert.equal(files.length, 1, 'one comment is stored');

        return JSON.parse(await read(`comments/${files[0]}`));
      };
      await studio.pickVariant('r1:seite');
      const workingName = await studio.workingNameOf(component.id);
      await studio.open();
      await componentRow(workingName).first().click({ timeout: 30_000 });
      const drawn = canvas.locator(`[data-frame-id^="drawing-${component.id}-"][data-ready]`).first();
      await waitFor(() => drawn.count(), 'the component stands alone');
      const drawingId = await drawn.getAttribute('data-frame-id');
      const box = canvas.locator(`[data-frame-box="${drawingId}"]`);
      await page.waitForTimeout(1_000);

      const at = await box.boundingBox();
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await page.mouse.click(at.x + at.width / 3, at.y + at.height / 2);
      const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
      await field.fill(TEXT);
      await field.press('Enter');
      await pin.waitFor();
      assert.equal((await stored()).componentId, component.id);
      await shot('1-pin-on-component');

      const rest = await box.boundingBox();
      await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
      await page.mouse.wheel(0, 60);
      await waitFor(async () => (await box.boundingBox()).y !== rest.y, 'the view is moved by hand');
      const recorded = await recordFrames(page, canvas);
      await studio.answerNames();
      await componentRow(component.next).first().waitFor({ timeout: 30_000 });
      await pin.waitFor();
      const renamed = await stored();
      assert.notEqual(renamed.componentId, component.id);
      await waitFor(
        () =>
          canvas
            .locator(`[data-frame-id="${drawingId}"][data-ready] [studio-component-${renamed.componentId}]`)
            .count(),
        'the renamed drawing stands',
      );
      await page.waitForTimeout(1_000);
      const { pins, boxes } = await recorded();
      assert.deepEqual(
        { pins, boxes },
        { pins: [1], boxes: boxes.slice(0, 1) },
        'the pin and the drawing keep their place and size in every frame of the rename',
      );
      assert.ok(await read(`components/${renamed.componentId}/${renamed.componentId}.html`));
      await shot('2-pin-after-names');

      await page.getByRole('button', { name: '1 Kommentar senden' }).click();
      const line = `, Komponente ${renamed.componentId}, Breite 1280, Bereich ${component.next}, Punkt`;
      await waitFor(async () => (await studio.turns()).includes(line), 'the agent is told the component');
      const drawnName = await page.locator(`[data-chip="${drawingId}"]`).innerText();
      await shot('3-sent');
      await page.getByText(`${drawnName.trim()} · ${component.next}`).first().waitFor();
      assert.equal(await pin.count(), 1);

      await row('Startseite').first().click();
      await waitFor(() => studio.frame('page:desktop').count(), 'the whole page paints');
      await page.waitForTimeout(1_000);
      assert.equal(await pin.count(), 0, 'no pin stands on the whole page');
      await shot('4-whole-page');

      await sectionRow(section.next).first().click();
      await page.waitForTimeout(500);
      assert.equal(await pin.count(), 0, 'no pin stands on a section');
      await componentRow(component.next).first().click();
      await pin.waitFor();
      assert.equal(await pin.count(), 1);
    },
  );
}

for (const one of CASES) {
  const { id, component } = one;

  test(
    `${id}: a comment pinned inside a component on the page belongs to that component`,
    { timeout: 300_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, product, canvas, componentRow, read, shot } = studio;
      const pin = page.locator(`[data-pin][title="${TEXT}"]`);
      const stored = async () => {
        const [file] = await readdir(join(product, 'comments'));

        return JSON.parse(await read(`comments/${file}`));
      };
      await studio.pickVariant('r1:seite');
      const workingName = await studio.workingNameOf(component.id);
      await studio.open();
      const place = canvas.locator(`[data-frame-id="page:desktop"] [studio-component-${component.id}]`).first();
      await place.waitFor({ timeout: 30_000 });
      if (one.scrolls)
        assert.equal(await place.evaluate((element) => !!element.closest('et-scrollable')), true, 'in an SDK part');
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1_000);

      const at = await place.boundingBox();
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
      const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
      await field.fill(TEXT);
      await page.getByText(`Desktop · ${workingName}`).first().waitFor();
      await shot('5-page-box');
      await field.press('Enter');
      await pin.waitFor();
      const comment = await stored();
      assert.equal(comment.componentId, component.id);
      assert.ok(comment.sectionId, 'the section stays stored');
      assert.equal(comment.section, workingName);
      await shot('6-page-pin');

      await studio.answerNames();
      await componentRow(component.next).first().waitFor({ timeout: 30_000 });
      const renamed = await waitFor(
        async () => {
          const after = await stored();

          return after.section === component.next && after;
        },
        'the comment follows the better name',
        30_000,
      );
      assert.ok(await read(`components/${renamed.componentId}/${renamed.componentId}.html`));
      await page.reload();
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 90_000 });
      await pin.waitFor({ timeout: 60_000 });
      await shot('7-page-pin-after-reload');

      await page.getByRole('button', { name: '1 Kommentar senden' }).click();
      const line = `, Komponente ${renamed.componentId}, Abschnitt ${renamed.sectionId}, Breite 1280, Bereich ${component.next}, Punkt`;
      await waitFor(async () => (await studio.turns()).includes(line), 'the agent is told both');
    },
  );
}
