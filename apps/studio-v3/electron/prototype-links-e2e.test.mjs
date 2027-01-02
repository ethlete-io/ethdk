import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { canvasFitted, waitFor } from './fixtures/canvas-app.mjs';
import { SHOP } from './fixtures/further-canvas.mjs';
import { copyOf, openProduct, roundShown, writeRound } from './fixtures/split-canvas.mjs';
const GAP = '<div style="height:1500px"></div>';
const LINKS = `<div class="wege"><a class="weg" href="#" data-page="team">Weiter</a><a class="tief" href="#unten" data-page="team">Tiefer</a><a class="pfad" href="/team#unten">Pfad</a><a class="sprung" href="#ziel">Sprung</a><a class="leer" href="#">Leer</a><a class="fremd" href="https://example.invalid/team">Fremd</a><a class="fehlt" href="#" data-page="gibt-es-nicht">Fehlt</a>
<div etOverlay mode="modal" role="dialog"><button class="oeffner" et-button type="button" etOverlayTrigger>Los</button><ng-template etOverlaySurface><a class="raus" href="#" data-page="team">Offen</a></ng-template></div></div>${GAP}<p id="ziel">Ziel</p>${GAP}`;
const withLinks = (files) => ({
  ...files,
  'pages/start/page.html': files['pages/start/page.html'] + LINKS,
  'pages/start/page.css': `${files['pages/start/page.css']} .wege { display: flex; gap: 20px; padding: 90px 20px 20px; }`,
  'pages/team/content.html': `${files['pages/team/content.html']}<section data-section="lang" data-name="Lang"><p class="team-da">Da <a class="heim" href="#" data-page="start">Heim</a></p>${GAP}<p id="unten">Unten</p>${GAP}</section>`,
});

const openPrototype = async (t, { files, name }) => {
  const app = await openProduct(t, withLinks(files));
  const { page, canvas } = app;
  await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] .weg').count(), 'the page', 60_000);
  const screen = canvas().locator('[data-screen]');
  const topOf = () => screen.locator('[data-frame-scroll]').evaluate((e) => Math.round(e.scrollTop));
  const has = (selector) => screen.locator(selector).count();
  /** Whether the page of `selector` stands alone: the links are part of the page frame, so the team page has them too. */
  const stands = async (selector) =>
    (await has(selector)) > 0 && (await has('.team-da')) === (selector === '.team-da' ? 1 : 0);

  return {
    ...app,
    screen,
    topOf,
    has,
    stands,
    button: page.getByRole('button', { name: 'Prototyp', exact: true }),
    shot: (what) => app.shot(`${name}-${what}`),
    viewOf: () =>
      page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));

        return [view.scale(), view.tx(), view.ty()];
      }),
    /** Clicks `link` and says how long `wanted` took to stand there, and in how many frames between nothing stood. */
    walk: async (link, wanted) => {
      assert.equal(await has(wanted), 0, `${wanted} is not there before ${link}`);
      const body = canvas().locator('body');
      await body.evaluate((node, seek) => {
        const win = node.ownerDocument.defaultView;
        const walk = { blank: 0, frames: 0, ms: null, from: null };
        win.walk = walk;
        node.addEventListener('click', () => (walk.from = performance.now()), { capture: true, once: true });
        const look = () => {
          const box = node.querySelector('[data-screen]');
          const isDrawn = box?.querySelector('section')?.checkVisibility({ opacityProperty: true });
          walk.frames++;
          if (!isDrawn || !box.innerText.trim()) walk.blank++;
          if (box?.querySelector(seek)) walk.ms = Math.round(performance.now() - walk.from);
          else win.requestAnimationFrame(look);
        };
        look();
      }, wanted);
      await screen.locator(link).click();
      await waitFor(() => stands(wanted), `${wanted} after ${link}`, 10_000);
      const walk = await waitFor(
        () =>
          body.evaluate((node) =>
            node.ownerDocument.defaultView.walk.ms === null ? null : node.ownerDocument.defaultView.walk,
          ),
        'the measure',
        5000,
      );
      t.diagnostic(`${name} ${link}: ${walk.ms} ms, ${walk.blank} of ${walk.frames} frames blank`);
      assert.equal(walk.blank, 0, 'no blank picture between');
      await page.waitForTimeout(300);
    },
    back: async (wanted) => {
      await page.keyboard.press('Alt+ArrowLeft');
      await waitFor(() => stands(wanted), `back to ${wanted}`, 10_000);
    },
    wheel: async (by) => {
      const { x, y, width, height } = await screen.boundingBox();
      await page.mouse.move(x + width / 2, y + height / 2);
      await page.mouse.wheel(0, by);
      await waitFor(async () => (await topOf()) > 0, 'the wheel', 5000);
      await page.waitForTimeout(500);
    },
  };
};

const files = SHOP;
const section = 'regal';

test('links in the prototype lead through the product', { timeout: 300_000 }, async (t) => {
  const app = await openPrototype(t, { files, name: 'shop' });
  const { page, canvas, screen, topOf, has, stands, button, viewOf, walk, back, wheel, shot, errors } = app;
  const url = page.url();
  const canvasUrl = canvas().url();
  await canvasFitted(page);
  await page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).zoomBy(1.3));
  const view = await viewOf();
  const chosen = await page.locator('[data-canvas-header]').innerText();
  await button.click();
  await waitFor(() => screen.locator('.weg').isVisible(), 'the screen', 20_000);

  for (const dead of ['.leer', '.fremd', '.fehlt']) await screen.locator(dead).click();
  await page.waitForTimeout(500);
  assert.equal(await topOf(), 0);
  assert.ok(await stands('.weg'), 'a link to nowhere stays');

  await screen.locator('.sprung').click();
  await waitFor(async () => (await topOf()) > 1000, 'the link inside the page scrolls', 5000);
  await page.keyboard.press('Alt+ArrowLeft');
  await waitFor(async () => (await topOf()) === 0, 'back to the place before the jump', 5000);

  await wheel(40);
  const left = await topOf();
  await shot('before');
  await walk('.weg', '.team-da');
  assert.equal(await topOf(), 0, 'from its top');
  await shot('after');
  await back('.weg');
  await waitFor(async () => (await topOf()) === left, 'where it was left', 5000);
  await page.keyboard.press('Alt+ArrowRight');
  await waitFor(() => stands('.team-da'), 'forward', 10_000);
  await screen.evaluate((box) => {
    for (const type of ['mousedown', 'mouseup'])
      box.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 3 }));
  });
  await waitFor(() => stands('.weg'), 'the mouse button leads back', 10_000);

  for (const deep of ['.tief', '.pfad']) {
    await walk(deep, '.team-da');
    const [top, target] = [await screen.boundingBox(), await screen.locator('#unten').boundingBox()];
    assert.ok(Math.abs(target.y - top.y) < 40, `${deep} opens at the section: ${target.y - top.y}`);
    if (deep === '.tief') await shot('section');
    await back('.weg');
  }

  await screen.locator('.oeffner').click();
  await waitFor(() => screen.locator('.raus').isVisible(), 'the overlay', 10_000);
  await page.waitForTimeout(700);
  await walk('.raus', '.team-da');
  assert.equal(await has('.raus'), 0, 'what was open closes with its page');
  await page.waitForTimeout(700);
  await shot('after-open');
  await wheel(300);
  await screen.locator('.heim').click();
  await waitFor(() => stands('.weg'), 'a link of the page after it works', 10_000);
  assert.equal(await has('.raus'), 0, 'and stays closed');
  await screen.locator('.oeffner').click();
  await waitFor(() => screen.locator('.raus').isVisible(), 'the overlay opens again', 10_000);
  await page.waitForTimeout(700);
  await back('.team-da');
  assert.equal(await has('.raus'), 0, 'the way back closes it too');
  await back('.weg');

  await page.getByRole('button', { name: 'Smartphone' }).click();
  await page.waitForTimeout(500);
  await shot('phone-before');
  await walk('.weg', '.team-da');
  await shot('phone-after');

  await button.click();
  await waitFor(async () => !(await screen.count()), 'the button leads back', 5000);
  await page.waitForTimeout(500);
  assert.deepEqual(await viewOf(), view, 'zoom and place');
  assert.equal(await page.locator('[data-canvas-header]').innerText(), chosen, 'the mark');
  assert.equal(page.url(), url);
  assert.equal(canvas().url(), canvasUrl);
  assert.deepEqual(errors, []);
});

test('the prototype of a variant leads to the product and back to it', { timeout: 300_000 }, async (t) => {
  const app = await openPrototype(t, { files, name: 'shop-variant' });
  const { page, product, canvas, screen, topOf, has, button, viewOf, walk, back, shot, errors } = app;
  // Before the round: the round marks its section, and a click on a marked section opens it alone.
  await app.pick(section[0].toUpperCase() + section.slice(1));
  const copy = copyOf(files, section);
  const source = copy.files['component.ts'] ?? 'export class Teil {}';
  const variant = {
    files: {
      ...copy.files,
      html: `${copy.files.html}<p class="variante">{{ eigene()[0].wort }}</p>`,
      'component.ts': source.replace(/\}\s*$/u, " protected readonly eigene = injectStudioRows('eigene'); }"),
    },
  };
  await mkdir(join(product, 'pages/start', `${section}-round-1`, 'data'), { recursive: true });
  await writeFile(
    join(product, 'pages/start', `${section}-round-1`, 'data', 'b.json'),
    JSON.stringify({
      sets: { eigene: { name: 'Eigene', fields: { wort: 'Wort' }, rows: [{ wort: 'Nur in der Variante' }] } },
    }),
  );
  await writeRound(product, `${section}-round-1`, { a: { ...copy, recommended: true }, b: variant });
  await roundShown(app, { id: section, alternatives: ['a', 'b'], devices: ['desktop', 'phone'] });
  await page.locator(`[data-chip="section:${section}:r1:b:desktop"] [role="button"]`).click();
  await page.waitForTimeout(1000);
  const view = await viewOf();
  const chosen = await page.locator('[data-canvas-header]').innerText();
  await button.click();
  await waitFor(() => screen.locator('.variante').isVisible(), 'the marked variant', 20_000);
  await shot('before');

  await walk('.weg', '.team-da');
  assert.equal(await topOf(), 0, 'from its top');
  await shot('after');
  await walk('.heim', '.variante');
  assert.equal(await screen.locator('.variante').innerText(), 'Nur in der Variante');
  await back('.team-da');
  await back('.variante');
  await page.getByRole('button', { name: 'Smartphone' }).click();
  await page.waitForTimeout(500);
  await shot('phone');
  await walk('.weg', '.team-da');
  assert.equal(await has('.variante'), 0);

  await button.click();
  await waitFor(async () => !(await screen.count()), 'the button leads back', 5000);
  await page.waitForTimeout(500);
  assert.deepEqual(await viewOf(), view, 'zoom and place');
  assert.equal(await page.locator('[data-canvas-header]').innerText(), chosen, 'the mark');
  assert.equal(await canvas().locator(`[data-frame-box="section:${section}:r1:b:desktop"] .variante`).count(), 1);
  assert.deepEqual(errors, []);
});

test('the prototype shows the variant picked while its section still opens', { timeout: 120_000 }, async (t) => {
  const app = await openPrototype(t, { files, name: 'shop-early' });
  const { page, product, screen, has, button, shot, errors } = app;
  const copy = copyOf(files, section);
  const html = `${copy.files.html}<p class="variante">Nur in der Variante</p>`;
  const variant = { files: { ...copy.files, html } };
  await writeRound(product, `${section}-round-1`, { a: { ...copy, recommended: true }, b: variant });
  await waitFor(
    () =>
      page.evaluate(
        (id) => window.ng.getComponent(document.querySelector('et-studio-shell')).markedSection() === id,
        section,
      ),
    'the mark of the round',
    20_000,
  );
  await roundShown(app, { id: section, alternatives: ['a', 'b'], devices: ['desktop', 'phone'] });
  await app.pick(section[0].toUpperCase() + section.slice(1));
  await page.locator(`[data-chip="section:${section}:r1:b:desktop"] [role="button"]`).click();
  await button.click();
  await waitFor(() => has('.variante'), 'the page of the picked variant', 20_000);
  await waitFor(() => screen.locator('.variante').isVisible(), 'the picked variant', 20_000);
  await shot('variant');
  assert.deepEqual(errors, []);
});
