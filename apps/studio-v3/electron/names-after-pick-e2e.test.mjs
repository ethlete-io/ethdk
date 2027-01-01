import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { dropSection, moveSection } from './adopt.mjs';
import { componentRowsIn, pageTreesIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { readInFrame } from './fixtures/read-in-frame.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_V3_NAMES_SHOTS'];

const CASES = [
  {
    id: 'lagerleitstand',
    section: { id: 'kennzahlen', name: 'Kennzahlen', next: 'Heute im Lager' },
    component: { id: 'kennzahl', name: 'Baustein 4', next: 'Tageswert' },
  },
  {
    id: 'tischlerei',
    section: { id: 'fragen', name: 'Fragen', next: 'Gut zu wissen' },
    component: { id: 'frage', name: 'Baustein 5', next: 'Häufige Frage' },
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
  const drawnPage = join(product, 'pages/start/layouts-round-1/seite.html');
  await writeFile(drawnPage, (await readFile(drawnPage, 'utf8')).replace(/<\/(?:section|header)>/u, `${DRAWN}$&`));
  await addRound(product, 1, ['seite', 'zweite']);

  return { project, product };
};

/** A drawing styled by its attributes only, as the last thing of the first section of a page. */
const DRAWN =
  '<p><svg data-drawn width="80" height="40" viewBox="0 0 80 40"><path d="M0 20h80" fill="none" stroke="rgb(255 0 0)" stroke-width="4" stroke-dasharray="8 2"/><text x="40" y="9" text-anchor="middle">1</text></svg><img data-drawn alt="" width="50" height="30" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" /></p>';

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

const LOOK = [
  'display',
  'color',
  'background-color',
  'font-family',
  'font-size',
  'font-weight',
  'margin',
  'padding',
  'gap',
];

/** The computed look of every element inside `section`, in document order. */
const lookOf = (canvas, section) =>
  readInFrame(
    canvas,
    section,
    (element, names) =>
      [...element.querySelectorAll('*')].map(
        (element) => `${element.tagName} ${names.map((name) => getComputedStyle(element).getPropertyValue(name))}`,
      ),
    LOOK,
  );

const assertDrawn = async (frameOf, step) => {
  for (const device of ['desktop', 'phone']) {
    const drawn = await waitFor(
      () =>
        frameOf(device).evaluate((site) => {
          const styleOf = (selector) => getComputedStyle(site.querySelector(selector));
          const { stroke, fill, strokeDasharray } = styleOf('svg[data-drawn] path');

          return [
            stroke,
            fill,
            strokeDasharray,
            styleOf('svg[data-drawn] text').textAnchor,
            styleOf('img[data-drawn]').width,
            styleOf('img[data-drawn]').height,
          ];
        }),
      `the drawing of ${step} (${device})`,
    );
    assert.deepEqual(drawn, ['rgb(255, 0, 0)', 'none', '8px, 2px', 'middle', '50px', '30px'], `${step}, ${device}`);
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

for (const one of CASES.slice(0, 1)) {
  const { id, section, component } = one;

  test(
    `${id}: a picked page shows Studio's names at once and the better ones later, on the same canvas`,
    { timeout: 300_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, canvas, row, sectionRow, componentRow, shot } = studio;
      await assertDrawn((device) => studio.frame(`r1:seite:${device}`), 'the round');
      await studio.pickVariant('r1:seite');
      await assertDrawn((device) => studio.frame(`page:${device}`), 'the picked page');
      await studio.open();
      await sectionRow(section.name).first().waitFor({ timeout: 30_000 });
      await componentRow(component.name).first().waitFor({ timeout: 30_000 });
      for (const { next } of [section, component]) assert.equal(await row(next).count(), 0);
      await shot('1-studio-names');

      const loads = [];
      page.on('framenavigated', (frame) => loads.push(frame.url()));
      await canvas.evaluate(() => (window.keptByTheNames = true));
      await studio.answerNames();
      await sectionRow(section.next).first().waitFor({ timeout: 30_000 });
      await componentRow(component.next).first().waitFor({ timeout: 30_000 });
      await waitFor(() => studio.frame('page:desktop').count(), 'the page paints with its better names');
      assert.equal(await sectionRow(section.name).count(), 0, `${section.name} is gone`);
      assert.equal(await componentRow(component.name).count(), 0, `${component.name} is gone`);
      await page.waitForTimeout(2_000);
      await shot('2-better-names');
      assert.deepEqual(loads, [], 'neither the window nor the canvas loads again');
      assert.equal(await canvas.evaluate(() => window.keptByTheNames), true);
      assert.ok(!(await studio.read('pages/start/page.html')).includes(`studio-element-${section.id}>`));
    },
  );
}

for (const one of CASES.slice(1)) {
  const { id, section, component } = one;

  test(
    `${id}: a section round, its pick, a move, a leave-out and a new page round work on a page with its better names`,
    { timeout: 300_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, product, canvas, frame, row, sectionRow, componentRow, read, shot } = studio;
      await studio.answerNames();
      await assertDrawn((device) => studio.frame(`r1:seite:${device}`), 'the round');
      await studio.pickVariant('r1:seite');
      await assertDrawn((device) => studio.frame(`page:${device}`), 'the picked page');
      await studio.open();
      await componentRow(component.next).first().waitFor({ timeout: 30_000 });
      await waitFor(() => frame('page:desktop').count(), 'the page paints with its better names');
      await page.setViewportSize({ width: 1280, height: 1400 });
      const [, element] = (await read('pages/start/page.html'))
        .split('studio-element-')
        .map((tag) => [tag.includes(`data-section="${section.id}"`), /^[\w-]+/u.exec(tag)?.[0]])
        .find(([isSection]) => isSection);
      const folder = `elements/${element}`;
      assert.notEqual(folder, `elements/${section.id}`);
      const file = `${folder}/${element}`;
      const source = {
        html: await read(`${file}.html`),
        // An element whose rules all became utilities has no css file.
        css: await read(`${file}.css`).catch(() => null),
        ts: await read(`${file}.component.ts`).catch(() => null),
      };

      await sectionRow(section.next).first().click();
      await page.locator('textarea').last().fill('Etwas Ruhigeres.');
      await page.getByRole('button', { name: 'Senden', exact: true }).click();
      await page.getByText('Etwas Ruhigeres.').first().waitFor();
      await page.getByRole('button', { name: 'Senden', exact: true }).waitFor();
      const round = join(product, `pages/start/${section.id}-round-1`);
      await mkdir(round, { recursive: true });
      for (const key of ['a', 'b']) {
        await writeFile(join(round, `${key}.html`), key === 'b' ? `${source.html}<p>Neue Zeile</p>` : source.html);
        if (source.css !== null) await writeFile(join(round, `${key}.css`), source.css);
        if (source.ts) await writeFile(join(round, `${key}.component.ts`), source.ts);
        await writeFile(
          join(round, `${key}.json`),
          JSON.stringify({ name: key, why: 'Weil.', recommended: key === 'a' }),
        );
      }
      const drawn = (key, device) => canvas.locator(`[data-frame-box="section:${section.id}:r1:${key}:${device}"]`);
      await sectionRow(section.next).first().click();
      await waitFor(() => drawn('b', 'desktop').count(), 'the round is on the canvas');
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1_000);
      for (const device of ['desktop', 'phone']) {
        await waitFor(
          () => drawn('b', device).getByText('Neue Zeile').isVisible(),
          `alternative b paints (${device})`,
          30_000,
        );
        assert.equal(await drawn('b', device).locator('[data-alone-missing]').count(), 0);
      }
      await shot('8-section-round');
      const classFile = () => stat(join(product, `${file}.component.ts`)).then(({ ino }) => ino);
      const classBefore = await classFile();
      const mounted = { desktop: null, phone: null };
      for (const device of ['desktop', 'phone'])
        mounted[device] = await frame(`page:${device}`).locator('[data-design-host] > *').first().elementHandle();
      const lookBefore = await lookOf(
        canvas,
        `[data-frame-id="page:desktop"][data-ready] [data-section="${section.id}"]`,
      );
      await page.locator(`[data-chip="section:${section.id}:r1:b:desktop"] [role="button"]`).click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await waitFor(async () => (await read(`${file}.html`)).includes('Neue Zeile'), 'the pick is written');
      await waitFor(() => frame('page:desktop').getByText('Neue Zeile').isVisible(), 'the page shows the pick');
      await shot('9-section-picked');
      const lookAfter = await lookOf(
        canvas,
        `[data-frame-id="page:desktop"][data-ready] [data-section="${section.id}"]`,
      );
      assert.deepEqual(lookAfter.slice(0, -1), lookBefore, 'the section keeps its look, the new line comes last');

      assert.equal(await classFile(), classBefore, 'the pick leaves the unchanged class file alone');

      const order = async () =>
        [...(await read('pages/start/page.html')).matchAll(/data-section="([^"]*)"/gu)].map((one) => one[1]);
      const paintedOrder = (device) =>
        frame(`page:${device}`)
          .locator('[data-section]')
          .evaluateAll((all) => all.map((element) => element.dataset.section));
      const paintsItsOrder = async (step) => {
        for (const device of ['desktop', 'phone'])
          await waitFor(
            async () => String(await paintedOrder(device)) === String(await order()),
            `the page paints ${step} (${device})`,
          );
      };
      const heightOf = async () => (await sectionRow(section.next).first().boundingBox()).y;
      const before = await order();
      const at = before.indexOf(section.id);
      await sectionRow(section.next).first().click();
      // The outline of the picked page arrives late and builds the rows anew: a row read in that moment has no box.
      const height = await waitFor(heightOf, 'its row has a place');
      for (const device of ['desktop', 'phone'])
        assert.ok(
          await mounted[device].evaluate((element) => element.isConnected),
          `the pick changes the page in place, it is not mounted again (${device})`,
        );
      await moveSection(product, section.id, { after: before[at - 2] ?? null });
      await waitFor(async () => (await order()).indexOf(section.id) === at - 1, 'the section moved up');
      await paintsItsOrder('the move');
      await waitFor(async () => (await heightOf()) < height, 'its row moved up');
      await shot('10-moved');
      await dropSection(product, section.id);
      await waitFor(async () => !(await order()).includes(section.id), 'the section is left out');
      assert.deepEqual(
        await order(),
        before.filter((other) => other !== section.id),
      );
      await waitFor(async () => (await sectionRow(section.next).count()) === 0, 'its row is gone');
      await paintsItsOrder('the leave-out');
      await shot('11-left-out');

      await addRound(product, 2, ['seite', 'zweite']);
      await row('Startseite').first().click();
      await studio.pickVariant('r2:seite');
      await waitFor(async () => (await order()).includes(section.id), 'the new page is written');
      assert.deepEqual((await order()).toSorted(), before.toSorted());
      for (const device of ['desktop', 'phone']) {
        const placed = frame(`page:${device}`).locator(`[data-section="${section.id}"]`);
        await waitFor(() => placed.isVisible(), `the new page paints (${device})`);
        assert.ok((await placed.innerText()).trim(), `its section has text (${device})`);
        assert.equal(await frame(`page:${device}`).getByText('Neue Zeile').count(), 0);
      }
      await studio.open();
      await waitFor(
        async () => (await sectionRow(section.next).count()) + (await sectionRow(section.name).count()),
        'its section has a row again',
      );
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1_000);
      await shot('12-new-round-picked');
    },
  );
}

const one = {
  id: 'lagerleitstand',
  section: { id: 'kennzahlen', name: 'Kennzahlen', next: 'Heute im Lager' },
  component: { id: 'kennzahl', name: 'Baustein 4', next: 'Tageswert' },
};

const { id, section } = one;

test(
  `${id}: a new file keeps the window and the typed words while an alternative misses its element`,
  { timeout: 300_000 },
  async (t) => {
    const studio = await studioOf(t, one);
    const { page, product } = studio;
    await assertDrawn((device) => studio.frame(`r1:zweite:${device}`), 'the round');
    const typed = page.locator('textarea').last();
    await typed.fill('Noch nicht gesendet');
    const loads = [];
    page.on('framenavigated', (frame) => loads.push(frame.url()));
    const failed = page.waitForEvent('console', {
      predicate: (message) => message.text().includes('Failed to resolve import'),
      timeout: 60_000,
    });
    const alternative = join(product, 'pages/start/layouts-round-1/zweite.component.ts');
    await writeFile(
      alternative,
      `import '../../../elements/${section.id}-fehlt/teil.component';\n${await readFile(alternative, 'utf8')}`,
    );
    await failed;
    await writeFile(join(product, 'pages/start/layouts-round-1/notiz.json'), '{}');
    await page.waitForTimeout(3_000);

    assert.deepEqual(loads, [], 'neither the window nor the canvas loads again');
    assert.equal(await typed.inputValue(), 'Noch nicht gesendet');
  },
);

for (const [index, one] of CASES.entries()) {
  const missing = ['helfer/stand', 'elements/spaeter/teil.component'][index];

  test(
    `${one.id}: an alternative draws again once the script it misses is written in another folder`,
    { timeout: 300_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, product, canvas } = studio;
      const frameOf = (device) => studio.frame(`r1:zweite:${device}`);
      await assertDrawn(frameOf, 'the round');
      const typed = page.locator('textarea').last();
      await typed.fill('Noch nicht gesendet');
      const loads = [];
      page.on('framenavigated', (frame) => loads.push(frame.url()));
      const failed = page.waitForEvent('console', {
        predicate: (message) => message.text().includes('Failed to resolve import'),
        timeout: 60_000,
      });
      const alternative = join(product, 'pages/start/layouts-round-1/zweite.component.ts');
      await writeFile(alternative, `import '../../../${missing}';\n${await readFile(alternative, 'utf8')}`);
      await failed;
      const box = canvas.locator('[data-frame-box="r1:zweite:desktop"]');
      await box.getByText('Wegen eines Fehlers').waitFor({ timeout: 30_000 });
      await page.waitForTimeout(2_000);
      await studio.shot('missing-script');
      const script = join(product, `${missing}.ts`);
      await mkdir(dirname(script), { recursive: true });
      await writeFile(script, 'export const taken = true;\n');
      await assertDrawn(frameOf, 'the round with its script');
      await studio.shot('script-taken');

      assert.deepEqual(loads, [], 'neither the window nor the canvas loads again');
      assert.equal(await typed.inputValue(), 'Noch nicht gesendet');
    },
  );
}
