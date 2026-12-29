import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, cp, glob, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { componentRowsIn, partVariantsRowIn, sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { canvasProductOf, launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { isUnnamed } from './split-components.mjs';

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));
const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_V3_COMMENT_SHOTS'];

const CASES = [
  {
    id: 'lagerleitstand',
    section: { id: 'kennzahlen', name: 'Kennzahlen' },
    component: { id: 'kennzahl' },
  },
  {
    id: 'tischlerei',
    section: { id: 'fragen', name: 'Fragen' },
    component: { id: 'frage' },
  },
];

const studioOf = async (t, one) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-round-comment-'));
  const { project } = await canvasProductOf(dir);
  const product = join(project, '.ethlete', 'design', 'produkt-a');
  const base = join(checkedInCase, '.ethlete/design/tomflix');
  await rm(product, { recursive: true });
  await cp(join(PAGES, one.id), product, { recursive: true });
  await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
  for (const path of ['adopted.json', 'agent-sessions.json']) await rm(join(product, 'start', path), { force: true });
  await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
  await writeFile(join(product, 'product.json'), JSON.stringify({ name: 'Produkt A' }));
  const round = join(product, 'pages/start/layouts-round-1');
  const variant = JSON.parse(await readFile(join(round, 'seite.json'), 'utf8'));
  for (const type of ['html', 'css', 'component.ts'])
    await cp(join(round, `seite.${type}`), join(round, `zweite.${type}`));
  for (const [index, name] of ['seite', 'zweite'].entries())
    await writeFile(join(round, `${name}.json`), JSON.stringify({ ...variant, name, recommended: !index }));

  const bin = join(dir, 'bin');
  const log = join(dir, 'turns.log');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: project,
    FAKE_AGENT_TURN_LOG: log,
    FAKE_AGENT_NAMES_GATE: join(dir, 'never-names'),
    STUDIO_V3_RECORD: '',
  });
  t.after(() => (process.env = previous));

  const { page } = await launchCanvasApp(t, { dir, project });
  t.after(() => rm(dir, { recursive: true, force: true }));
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
  const sectionRow = (name) => sectionRowsIn(page, name);
  const componentRow = (name) => componentRowsIn(page, name);
  const pinOf = (text) => page.locator(`[data-pin][title="${text}"]`);
  const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
  const boxOf = (id) => canvas.locator(`[data-frame-box="${id}"]`).boundingBox();
  const painted = (id) => waitFor(() => canvas.locator(`[data-frame-id="${id}"][data-ready]`).count(), `${id} paints`);
  const firstPainted = async (start) => {
    const frame = canvas.locator(`[data-frame-id^="${start}"][data-ready]`).first();
    await frame.waitFor({ timeout: 30_000 });

    return frame.getAttribute('data-frame-id');
  };
  const fit = async () => {
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1_000);
  };

  return {
    page,
    product,
    canvas,
    sectionRow,
    componentRow,
    pinOf,
    field,
    boxOf,
    painted,
    firstPainted,
    fit,
    /** Drags the canvas until `target` stands in the middle of it, clear of the toolbars. */
    dragIntoView: async (target) => {
      const view = await page.locator('iframe[title="Canvas"]').boundingBox();
      const middle = view.y + view.height / 2;
      for (let left = middle - (await target.boundingBox()).y; Math.abs(left) > view.height / 4;) {
        const step = Math.max(-300, Math.min(300, left));
        await page.mouse.move(view.x + 20, middle);
        await page.mouse.down();
        await page.mouse.move(view.x + 20, middle + step, { steps: 4 });
        await page.mouse.up();
        left -= step;
      }
    },
    turns: () => readFile(log, 'utf8').catch(() => ''),
    /** The messages and picks whose end Studio has kept in the history. */
    keptIds: async () => {
      const [history] = await Array.fromAsync(glob('config/**/states/*/produkt-a/history.json', { cwd: dir }));
      const { states } = JSON.parse(await readFile(join(dir, history), 'utf8'));

      return states.flatMap(({ ids }) => ids);
    },
    shot: async (name) => {
      if (!shotDir) return;
      await mkdir(shotDir, { recursive: true });
      await page.screenshot({ path: join(shotDir, `${one.id}-${name}.png`) });
    },
    /** Clicks in `frameId` at the given shares of its box, types `text` and adds it; the pin stands where the click was. */
    comment: async (frameId, text, { x = 0.3, y }) => {
      const box = await boxOf(frameId);
      const at = { x: box.x + box.width * x, y: box.y + box.height * y };
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await page.mouse.click(at.x, at.y);
      await field.fill(text);
      await page.getByRole('button', { name: 'Hinzufügen' }).click();
      await pinOf(text).waitFor({ timeout: 10_000 });
      assert.equal(await pinOf(text).count(), 1, `${text} has one pin`);
      const pin = await pinOf(text).boundingBox();
      assert.ok(Math.abs(pin.x - at.x) <= 2, `pin at ${pin.x}, clicked ${at.x}`);
      assert.ok(Math.abs(pin.y + pin.height - at.y) <= 2, `pin tip at ${pin.y + pin.height}, clicked ${at.y}`);
    },
    pickVariant: async (id) => {
      await painted(`${id}:desktop`);
      await fit();
      await page.locator(`[data-chip="${id}:desktop"] [role="button"]`).click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await painted('page:desktop');
    },
  };
};

const writeAlternatives = async (
  folder,
  { ids, types = ['html', 'css', 'component.ts', 'json'], sectionOf = () => ({}) },
) => {
  await mkdir(folder, { recursive: true });
  for (const id of ids) {
    const files = {
      html: `<h2>Fassung ${id.toUpperCase()} aus ${basename(folder)}</h2>`,
      css: ':host { display: block; padding: 24px; }',
      'component.ts': 'export class A {}',
      json: JSON.stringify({ name: id.toUpperCase(), why: 'Weil.', recommended: id === 'a', ...sectionOf(id) }),
    };
    for (const type of types) await writeFile(join(folder, `${id}.${type}`), files[type]);
  }
};

const writeRound = (product, dir, sectionOf) =>
  writeAlternatives(join(product, 'pages/start', dir), { ids: ['a', 'b'], sectionOf });

const newSectionOf = (after) => (id) => ({ section: { id: `dazu-${id}`, name: `Dazu ${id.toUpperCase()}`, after } });

for (const one of CASES.slice(1)) {
  const { id, section, component } = one;

  test(
    `${id}: a comment on a round for a new or an existing section and on a component alone keeps its pin`,
    { timeout: 600_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, product, canvas, componentRow, pinOf, field, painted, firstPainted, fit, shot, comment } = studio;
      const { dragIntoView } = studio;
      const isTold = (line) =>
        waitFor(async () => (await studio.turns()).includes(line), `the agent reads ${line}`, 20_000);
      const stored = async () => {
        const folder = join(product, 'comments');
        const files = await readdir(folder);

        return Promise.all(files.map(async (file) => JSON.parse(await readFile(join(folder, file), 'utf8'))));
      };
      const pressOlderRound = async () => {
        const older = page.getByRole('button', { name: /Runde 1 · 2/u }).last();
        await dragIntoView(older);
        await older.hover();
        await older.click();
      };
      const newA = 'new:new-sections:r1:a:desktop';
      const oldA = `section:${section.id}:r1:a:desktop`;

      await studio.pickVariant('r1:seite');
      for (const name of ['Startseite']) {
        const node = page.locator('[role="treeitem"]').filter({ hasText: name }).first();
        if ((await node.count()) && (await node.getAttribute('aria-expanded')) === 'false')
          await node.locator('et-tree-marker').first().click();
      }
      await waitFor(
        () => readFile(join(product, `elements/${section.id}/${section.id}.html`), 'utf8'),
        'the pick splits the page',
      );
      await writeRound(product, `${section.id}-round-1`);
      await writeRound(product, 'new-sections-round-1', newSectionOf(section.id));
      await page.locator('[data-row="round-new-1"]').waitFor({ timeout: 30_000 });
      await partVariantsRowIn(page).click({ timeout: 30_000 });
      await painted(newA);
      await pressOlderRound();
      await painted(oldA);
      await fit();
      await shot('0-rounds');

      await comment(newA, 'Neu am Abschnitt', { x: 0.1, y: 0.07 });
      await comment(newA, 'Neu im Leeren', { x: 0.6, y: 0.7 });
      await shot('1-new-round-drafts');
      await pinOf('Neu im Leeren').click();
      await field.fill('Neu im Leeren, mehr');
      await page.getByRole('button', { name: 'Speichern' }).click();
      await pinOf('Neu im Leeren, mehr').waitFor();
      await comment(newA, 'Weg damit', { x: 0.8, y: 0.8 });
      await pinOf('Weg damit').click();
      await page.getByRole('button', { name: 'Löschen' }).click();
      await pinOf('Weg damit').waitFor({ state: 'detached' });
      await comment(oldA, 'Alt im Leeren', { x: 0.6, y: 0.7 });
      await shot('2-both-kinds');

      const keptBefore = (await studio.keptIds()).length;
      await page.getByRole('button', { name: '3 Kommentare senden' }).click({ timeout: 20_000 });
      await waitFor(() => page.getByRole('button', { name: 'Senden', exact: true }).count(), 'the drafts are sent');
      for (const text of ['Neu am Abschnitt', 'Neu im Leeren, mehr']) {
        await isTold('Zu „A“ aus Runde 1 (neuer Abschnitt), Breite 1280');
        await isTold(text);
        await pinOf(text).waitFor();
      }
      await isTold(`Zu „A“ aus Runde 1, Abschnitt ${section.id}, Breite 1280`);
      assert.doesNotMatch(await studio.turns(), /ganze Seite/u);
      await shot('3-sent');

      // A round written while the message still lands would count as its change and answer all of its comments.
      await page.getByText('Verstanden.').last().waitFor();
      await waitFor(async () => (await studio.keptIds()).length > keptBefore, 'the message has landed', 60_000);
      await writeRound(product, `${section.id}-round-2`);
      await pinOf('Alt im Leeren').waitFor({ state: 'detached', timeout: 30_000 });
      await pressOlderRound();
      await page.getByRole('button', { name: /Runde 1 · 2/u }).waitFor({ state: 'detached' });
      await fit();
      await shot('4-after-section-round-2');
      assert.equal(await pinOf('Neu am Abschnitt').count(), 1, 'a section round does not answer a new-section pin');
      assert.equal(await pinOf('Alt im Leeren').count(), 0);
      await writeRound(product, 'new-sections-round-2', newSectionOf(section.id));
      await pinOf('Neu am Abschnitt').waitFor({ state: 'detached', timeout: 30_000 });
      assert.equal((await stored()).length, 3);

      const { name: workingName } = JSON.parse(
        await readFile(join(product, `components/${component.id}/${component.id}.json`), 'utf8'),
      );
      assert.ok(isUnnamed(workingName), `${component.id} has only its working name: ${workingName}`);
      await componentRow(workingName).first().click();
      const alone = await firstPainted(`drawing-${component.id}-`);
      await page.waitForTimeout(1_000);
      await comment(alone, 'Allein im Leeren', { x: 0.6, y: 0.9 });
      await shot('5-component-draft');
      await page.getByRole('button', { name: '1 Kommentar senden' }).click({ timeout: 20_000 });
      await isTold(`, Komponente ${component.id}, Breite 1280`);
      await pinOf('Allein im Leeren').waitFor();
      await shot('6-component-sent');
      assert.equal((await canvas.locator('[data-frame-box]').count()) > 0, true);
    },
  );

  test(
    `${id}: an older round stays under the pointer while the page above it is measured, so a press opens it`,
    { timeout: 300_000 },
    async (t) => {
      const { page, product, painted, boxOf, dragIntoView, shot, pickVariant } = await studioOf(t, one);
      await pickVariant('r1:seite');
      await waitFor(
        () => readFile(join(product, `elements/${section.id}/${section.id}.html`), 'utf8'),
        'the pick splits the page',
      );
      await writeRound(product, `${section.id}-round-1`);
      await writeRound(product, 'new-sections-round-1', newSectionOf(section.id));
      await page.locator('[data-row="round-new-1"]').waitFor({ timeout: 30_000 });
      await partVariantsRowIn(page).click({ timeout: 30_000 });
      const above = 'new:new-sections:r1:b:desktop';
      await painted(above);
      await page.waitForTimeout(1_000);

      const older = page.locator('[data-row="round-1"] button');
      const pageCss = join(product, 'pages/start/page.css');
      const pageStyles = await readFile(pageCss, 'utf8');
      const growAbove = async (padding) => {
        const { height } = await boxOf('page:desktop');
        await writeFile(pageCss, `${pageStyles}\nbody { padding-bottom: ${padding}px; }`);
        await waitFor(async () => (await boxOf('page:desktop')).height > height + 50, 'the page above grows', 30_000);
        await page.waitForTimeout(500);
      };
      const isOpen = (open) =>
        waitFor(
          async () => (await older.getAttribute('aria-expanded')) === String(open),
          `the pressed round is ${open ? 'open' : 'closed'}`,
          10_000,
        );

      await dragIntoView(older);
      await older.hover();
      await growAbove(600);
      await page.mouse.down();
      await page.mouse.up();
      await isOpen(true);
      await painted(`section:${section.id}:r1:a:desktop`);
      await page.mouse.down();
      await growAbove(1_200);
      await page.mouse.up();
      await isOpen(false);
      await shot('7-stayed-under-press');

      await writeRound(product, `${section.id}-round-2`);
      await page.locator('[data-row="round-2"]').waitFor({ timeout: 30_000 });
      await painted(`section:${section.id}:r2:b:desktop`);
      await page.waitForTimeout(1_000);
      await page.mouse.down();
      await page.mouse.up();
      await isOpen(true);
    },
  );

  test(
    `${id}: the buttons of a comment box near the bottom of the canvas stay free of the toolbars`,
    { timeout: 300_000 },
    async (t) => {
      const { page, sectionRow, field, boxOf, pinOf, shot, pickVariant } = await studioOf(t, one);
      await pickVariant('r1:seite');
      await sectionRow(section.name).first().click({ timeout: 30_000 });
      await page.waitForTimeout(1_000);

      const view = await page.locator('iframe[title="Canvas"]').boundingBox();
      const x = view.x + view.width / 2 - 100;
      /** Drags the page frame under the point `fromBottom` above the canvas' lower edge and opens a comment there. */
      const boxAt = async (fromBottom) => {
        const y = view.y + view.height - fromBottom;
        const frame = await boxOf('page:desktop');
        const shift = Math.min(0, y - 60 - frame.y) || Math.max(0, y + 20 - frame.y - frame.height);
        if (shift) {
          const from = view.y + view.height / 2;
          await page.mouse.move(x, from);
          await page.mouse.down();
          await page.mouse.move(x, from + shift, { steps: 4 });
          await page.mouse.up();
        }
        await page.getByRole('button', { name: 'Kommentar (C)' }).click();
        await page.mouse.click(x, y);
        await field.waitFor();
        await page.waitForTimeout(300);

        return page.locator('div.w-80').filter({ has: field }).boundingBox();
      };
      const { height } = await boxAt(view.height / 2);
      await page.getByRole('button', { name: 'Abbrechen' }).click();
      const box = await boxAt(height + 12);
      await shot('8-box-near-the-bottom');
      for (const name of ['Bewegen (V)', 'Verkleinern']) {
        const tool = await page.getByRole('button', { name }).boundingBox();
        assert.ok(box.y + box.height <= tool.y, `the box ends at ${box.y + box.height}, ${name} starts at ${tool.y}`);
      }
      await field.fill('Ganz unten');
      await page.getByRole('button', { name: 'Hinzufügen' }).click({ timeout: 5_000 });
      await pinOf('Ganz unten').waitFor();
    },
  );

  test(
    `${id}: the canvas stays where the person moved it when the heading of a new round appears under a resting pointer`,
    { timeout: 300_000 },
    async (t) => {
      const { page, product, sectionRow, painted, boxOf, pickVariant } = await studioOf(t, one);
      await pickVariant('r1:seite');
      await waitFor(
        () => readFile(join(product, `elements/${section.id}/${section.id}.html`), 'utf8'),
        'the pick splits the page',
      );
      await sectionRow(section.name).first().click({ timeout: 30_000 });
      await page.waitForTimeout(1_000);

      const view = await page.locator('iframe[title="Canvas"]').boundingBox();
      const middle = view.y + view.height / 2;
      const headingSpot = async () => {
        const frames = [await boxOf('page:desktop'), await boxOf('page:phone')];
        const end = Math.max(...frames.map(({ y, height }) => y + height));

        return { x: frames[0].x + 20, y: end + 320 * (frames[0].width / 1280) + 12 };
      };
      for (let left = middle - (await headingSpot()).y; Math.abs(left) > 1;) {
        const step = Math.max(-300, Math.min(300, left));
        await page.mouse.move(view.x + 20, middle);
        await page.mouse.down();
        await page.mouse.move(view.x + 20, middle + step, { steps: 4 });
        await page.mouse.up();
        left -= step;
      }
      const spot = await headingSpot();
      await page.mouse.move(spot.x, spot.y);
      const heading = page.locator('[data-row="round-new-1"]');
      const stood = await boxOf('page:desktop');
      await page.evaluate(() => {
        const frame = globalThis.requestAnimationFrame;
        const held = [];
        globalThis.requestAnimationFrame = (callback) => held.push(callback);
        globalThis.releaseFrames = () => {
          globalThis.requestAnimationFrame = frame;
          for (const callback of held) frame(callback);
        };
      });
      await writeRound(product, 'new-sections-round-1', newSectionOf(section.id));
      await heading.waitFor({ timeout: 30_000 });
      await page.mouse.move(spot.x + 1, spot.y);
      await waitFor(() => heading.evaluate((row) => row.matches(':hover')), 'the heading is under the pointer');
      await page.evaluate(() => globalThis.releaseFrames());
      await page.waitForTimeout(100);
      await page.mouse.move(view.x + 20, middle);
      await painted('new:new-sections:r1:a:desktop');
      await page.waitForTimeout(1_000);
      const stands = await boxOf('page:desktop');
      for (const side of ['x', 'y', 'width'])
        assert.ok(Math.abs(stands[side] - stood[side]) <= 2, `${side} went from ${stood[side]} to ${stands[side]}`);
      assert.ok(await heading.isVisible(), 'the person sees the new round begin');
    },
  );

  test(
    `${id}: a new round Studio moved to stays there when its alternatives are finished one after the other`,
    { timeout: 300_000 },
    async (t) => {
      const { page, product, sectionRow, painted, pickVariant } = await studioOf(t, one);
      await pickVariant('r1:seite');
      await waitFor(
        () => readFile(join(product, `elements/${section.id}/${section.id}.html`), 'utf8'),
        'the pick splits the page',
      );
      await sectionRow(section.name).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(1_000);

      const view = await page.locator('iframe[title="Canvas"]').boundingBox();
      const heading = page.locator('[data-row="round-new-1"]');
      const top = async () => (await heading.boundingBox()).y - view.y;
      const atTheTop = async () => Math.abs((await top()) - 72) <= 2;
      await page.mouse.move(view.x + 20, view.y + view.height / 2);
      const folder = join(product, 'pages/start/new-sections-round-1');
      await writeAlternatives(folder, { ids: ['a', 'b'], types: ['json'], sectionOf: newSectionOf(section.id) });
      await page.locator('[data-chip^="new:new-sections:r1:"] [data-in-work]').first().waitFor({ timeout: 30_000 });
      await waitFor(atTheTop, 'Studio moves to the new round');
      for (const key of ['a', 'b']) {
        await writeAlternatives(folder, { ids: [key], sectionOf: newSectionOf(section.id) });
        await painted(`new:new-sections:r1:${key}:desktop`);
        await page.waitForTimeout(1_000);
      }
      assert.ok(await atTheTop(), `the new round stands ${await top()} below the top of the canvas`);
    },
  );

  test(
    `${id}: a label the pointer left for the canvas is no longer held when the page above it changes its height`,
    { timeout: 300_000 },
    async (t) => {
      const { page, product, sectionRow, painted, boxOf, pickVariant } = await studioOf(t, one);
      await pickVariant('r1:seite');
      await waitFor(
        () => readFile(join(product, `elements/${section.id}/${section.id}.html`), 'utf8'),
        'the pick splits the page',
      );
      await sectionRow(section.name).first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(1_000);

      const view = await page.locator('iframe[title="Canvas"]').boundingBox();
      const heading = page.locator('[data-row="round-new-1"]');
      const top = async () => (await heading.boundingBox()).y - view.y;
      await page.mouse.move(view.x + 20, view.y + view.height / 2);
      await writeRound(product, 'new-sections-round-1', newSectionOf(section.id));
      for (const key of ['a', 'b']) await painted(`new:new-sections:r1:${key}:desktop`);
      await page.waitForTimeout(1_000);
      assert.ok(Math.abs((await top()) - 72) <= 2, `Studio moves to the new round, it stands at ${await top()}`);

      await page.locator('[data-chip="new:new-sections:r1:b:desktop"] [role="button"]').hover();
      await page.mouse.move(view.x + 20, view.y + view.height / 2);
      const { height } = await boxOf('page:desktop');
      const pageCss = join(product, 'pages/start/page.css');
      await writeFile(pageCss, `${await readFile(pageCss, 'utf8')}\nbody { padding-bottom: 600px; }`);
      await waitFor(async () => (await boxOf('page:desktop')).height > height + 100, 'the page above grows');
      await page.waitForTimeout(1_000);
      assert.ok(Math.abs((await top()) - 72) <= 2, `the new round stands ${await top()} below the top of the canvas`);
    },
  );

  test(`${id}: the fit keeps the lowest row above the tools`, { timeout: 300_000 }, async (t) => {
    const { page, product, painted, fit, shot, pickVariant } = await studioOf(t, one);
    await pickVariant('r1:seite');
    await waitFor(
      () => readFile(join(product, `elements/${section.id}/${section.id}.html`), 'utf8'),
      'the pick splits the page',
    );
    await writeRound(product, `${section.id}-round-1`);
    await writeRound(product, 'new-sections-round-1', newSectionOf(section.id));
    await page.locator('[data-row="round-new-1"]').waitFor({ timeout: 30_000 });
    await partVariantsRowIn(page).click({ timeout: 30_000 });
    const tools = page.getByRole('button', { name: 'Bewegen (V)' });
    await tools.waitFor();
    const lowest = page.locator('[data-row="round-1"] button');
    await lowest.waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1_000);
    await fit();
    await shot('9-fit-above-the-tools');
    const row = await lowest.boundingBox();
    const bar = await tools.boundingBox();
    assert.ok(row.y + row.height <= bar.y, `the row ends at ${row.y + row.height}, the tools start at ${bar.y}`);
    await lowest.click({ timeout: 5_000 });
    await painted(`section:${section.id}:r1:a:desktop`);
  });
}
