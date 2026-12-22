import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { splitPixelsOf } from './fixtures/split-pixels.mjs';
import { splitFilesOf } from './split-page.mjs';
import { partKindsOf } from './studio-part-markup.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_V3_SPLIT_SHOTS'];
const DEVICES = ['desktop', 'phone'];

const projectOf = async (dir, ids) => {
  const design = join(dir, 'project/.ethlete/design');
  const source = join(checkedInCase, '.ethlete/design/tomflix');
  for (const id of ids) {
    await cp(join(PAGES, id), join(design, id), { recursive: true });
    // A round with one variant counts as unfinished, and Studio refuses every action on its frames.
    const round = join(design, id, 'pages/start/layouts-round-1');
    for (const extension of ['html', 'css', 'component.ts'])
      await cp(join(round, `seite.${extension}`), join(round, `zweite.${extension}`));
    await writeFile(join(round, 'zweite.json'), JSON.stringify({ name: 'Zweite', why: 'Eine Kopie.' }));
    await cp(join(source, 'start'), join(design, id, 'start'), { recursive: true });
    await cp(join(source, 'assets/fonts'), join(design, id, 'assets/fonts'), { recursive: true });
  }
  const products = Object.fromEntries(ids.map((id) => [id, { base: '@ethlete/components' }]));
  await writeFile(join(design, 'config.json'), JSON.stringify({ products }));

  return join(dir, 'project');
};

const click = (locator) => locator.first().evaluate((element) => element.click());
const type = (locator, value) =>
  locator.first().evaluate((element, value) => {
    element.value = value;
    element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }, value);
const textOf = async (locator) => (await locator.first().innerText()).replace(/\s+/gu, ' ').trim();
const visible = (locator) => locator.filter({ visible: true }).count();

const INTERACTIONS = {
  'kaffee-shop': async (at) => {
    assert.equal(await at('.karte').count(), 6);
    await click(at('.karte studio-part button, .karte button'));
    await waitFor(async () => (await textOf(at('.zaehler'))) === '1', 'the header counts the added coffee');
    assert.match(await textOf(at('.korbzeile p')), /1 × Kaffee für 12,90 €/u);
    await click(at('input[value="hell"]'));
    await waitFor(async () => (await at('.karte').count()) === 2, 'the roast radio filters the grid');
    assert.match(await textOf(at('.treffer')), /2 von 6/u);
    await type(at('input[type="search"]'), 'zzz');
    await waitFor(() => at('.leer').count(), 'the empty state');
  },
  tischlerei: async (at, device) => {
    assert.equal(await visible(at('.werk')), 4);
    await click(at('#w-kueche'));
    await waitFor(async () => (await visible(at('.werk'))) === 1, 'the page radio filters the works');
    assert.equal(await visible(at('.hinweis-kueche')), 1);
    await click(at('.angebot:nth-child(3) button'));
    await waitFor(async () => (await at('select').inputValue()) === 'treppe', 'the request takes the service');
    await type(at('input[autocomplete="name"]'), 'Mira Haas');
    await type(at('input[autocomplete="email"]'), 'mira@example.org');
    await click(at('button[type="submit"]'));
    await waitFor(async () => (await textOf(at('.danke'))).includes('Treppen'), 'the thanks line');
    if (device === 'desktop') {
      await click(at('.kopf button.knopf'));
      assert.ok(await at('input[autocomplete="name"]').evaluate((input) => input.matches(':focus')));
    }
  },
  sportverein: async (at) => {
    assert.match(await textOf(at('.platz-kachel strong')), /^2\./u);
    await click(at('.mannschaften button:nth-child(2)'));
    await waitFor(async () => (await textOf(at('.platz-kachel strong'))) === '4.', 'the other team');
    assert.equal(await at('details[open]').count(), 1);
    assert.match(await textOf(at('.fuss')), /Nächster Anstoß: So, 10. Januar, 12:30/u);
    await click(at('#o-heim'));
    await waitFor(async () => (await visible(at('.spiel'))) === 1, 'the home radio filters the fixtures');
    assert.equal(await at('.meldung').count(), 3);
  },
  lagerleitstand: async (at, device) => {
    assert.equal(await at('tbody tr').count(), 6);
    await click(at('button.nr:text-is("A-4714")'));
    await waitFor(async () => (await textOf(at('.einzelheit h2'))).includes('A-4714'), 'the detail');
    await click(at('.leiste nav button:nth-child(4)'));
    await waitFor(async () => (await at('tbody tr').count()) === 2, 'the view filters the orders');
    assert.match(await textOf(at('.stand p')), /2 Aufträge angezeigt · 58 Positionen/u);
    await type(at('.filterfeld'), 'Haas');
    await waitFor(async () => (await at('tbody tr').count()) === 1, 'the search');
    const padding = () =>
      at('.auftraege td')
        .first()
        .evaluate((cell) => getComputedStyle(cell).paddingTop);
    const wide = await padding();
    await click(at('input.eng'));
    await waitFor(async () => (await padding()) !== wide, 'the density radio reaches the table');
    if (device === 'desktop') {
      await click(at('.suchknopf'));
      assert.ok(await at('.filterfeld').evaluate((input) => input.matches(':focus')));
    }
  },
};

test('the four split fixtures render on the Angular path and work at 1280 and 390', { timeout: 600_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-split-fixtures-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  if (shotDir) await mkdir(shotDir, { recursive: true });
  const ids = Object.keys(INTERACTIONS);
  const project = await projectOf(dir, ids);

  for (const id of ids) {
    await t.test(id, async (t) => {
      const { page, stop } = await launchCanvasApp(t, { dir: join(dir, `app-${id}`), project });
      const { name } = JSON.parse(await readFile(join(PAGES, id, 'product.json'), 'utf8'));
      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page.locator('et-select-option').filter({ hasText: name }).first().click();
      await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
      const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
      await waitFor(() => canvas()?.locator('[data-frame-box]').count(), 'the canvas frames');
      const fill = () =>
        page.locator('iframe[src*="canvas.html"]').evaluate((iframe) => {
          iframe.popover = 'manual';
          iframe.showPopover();
          iframe.style.cssText =
            'position:fixed;inset:0;width:100vw;height:100vh;max-width:none;border:0;margin:0;padding:0';
        });
      const unfill = () =>
        page.locator('iframe[src*="canvas.html"]').evaluate((iframe) => {
          iframe.hidePopover();
          iframe.removeAttribute('popover');
          iframe.style.cssText = '';
        });

      for (const device of DEVICES) {
        const frameId = `r1:seite:${device}`;
        const site = canvas().locator(`[data-frame-id="${frameId}"]`);
        const host = site.locator(`[data-design-host="${frameId}"]`);
        await waitFor(() => canvas().locator(`[data-frame-id="${frameId}"][data-ready]`).count(), frameId).catch(
          async (error) => {
            const errors = await canvas().locator('[data-design-error], [data-section-error]').allInnerTexts();
            if (shotDir) await page.screenshot({ path: join(shotDir, `${id}-failed.png`) });
            const boxes = await canvas()
              .locator('[data-frame-box]')
              .evaluateAll((all) => all.map((e) => e.dataset.frameBox));
            const html = `boxes=${boxes} canvas=${await canvas().locator('body').innerText()} app=${await page.locator('body').innerText()}`;
            throw new Error(`${error.message}: ${errors.join(' | ')} ${html}`);
          },
        );
        await waitFor(() => host.locator('[data-section]').count(), `${frameId} painted`);
        if (shotDir) {
          const size = page.viewportSize();
          await page.setViewportSize({ width: 1400, height: 4000 });
          await fill();
          const box = canvas().locator(`[data-frame-box="${frameId}"]`);
          await box.evaluate(async (element) => {
            await document.fonts.ready;
            const moved = [element.parentElement, ...element.parentElement.querySelectorAll('[data-frame-box]')];
            window.restoreBoxes = moved.map((each) => [each, each.getAttribute('style') ?? '']);
            element.parentElement.style.setProperty('transform', 'none', 'important');
            for (const other of element.parentElement.querySelectorAll('[data-frame-box]'))
              other.style.visibility = other === element ? 'visible' : 'hidden';
            for (const [key, value] of [
              ['left', '0px'],
              ['top', '0px'],
              ['transform', 'none'],
            ])
              element.style.setProperty(key, value, 'important');
            const full = element.querySelector('[data-design-host]').scrollHeight;
            element.style.setProperty('height', `${full}px`, 'important');
          });
          await new Promise((resolve) => setTimeout(resolve, 1500));
          await box.screenshot({ path: join(shotDir, `${id}-${device}.png`), animations: 'disabled' });
          await box.evaluate(() => {
            for (const [each, style] of window.restoreBoxes) each.setAttribute('style', style);
          });
          await unfill();
          await page.setViewportSize(size);
        }
        assert.equal(await site.locator('[data-design-error], [data-section-error]').count(), 0, `${frameId} error`);
        const images = await host
          .locator('img')
          .evaluateAll((all) =>
            all.filter((image) => !image.complete || !image.naturalWidth).map((image) => image.getAttribute('src')),
          );
        assert.deepEqual(images, [], `${frameId} images`);
        const frameBox = canvas().locator(`[data-frame-box="${frameId}"]`);
        // The canvas refits after the shot's resize, so a first double click can land beside the frame.
        await waitFor(
          async () => {
            const { x, y, width, height } = await frameBox.boundingBox();
            await page.mouse.dblclick(x + width / 2, y + height * 0.75);
            await new Promise((resolve) => setTimeout(resolve, 500));

            return (await frameBox.getAttribute('data-operating')) !== null;
          },
          `${frameId} operating`,
          20_000,
        );
        await INTERACTIONS[id]((selector) => host.locator(selector), device);
      }
      await stop();
    });
  }
});

test('the four fixtures, cut with the class of their page, look the same as whole', { timeout: 600_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-split-fixtures-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const ids = Object.keys(INTERACTIONS);
  const project = await projectOf(dir, ids);
  const pages = [];
  const cut = {};
  for (const id of ids) {
    const product = join(project, '.ethlete/design', id);
    const file = join(product, 'pages/start/layouts-round-1/seite');
    const [html, css, source] = await Promise.all(
      ['html', 'css', 'component.ts'].map((extension) => readFile(`${file}.${extension}`, 'utf8')),
    );
    cut[id] = splitFilesOf({ html, css, source }, { kindOf: partKindsOf(product) });
    assert.deepEqual([cut[id].reasons, cut[id].crossing], [[], []], id);
    pages.push({ id, product, html: `${file}.html` });
  }
  const change = (_, { id }) => cut[id].files;
  for await (const { id, error, devices } of splitPixelsOf(pages, { shotDir, change })) {
    assert.equal(error, undefined, id);
    assert.deepEqual([devices.desktop.pixels, devices.phone.pixels], [0, 0], id);
  }
});
