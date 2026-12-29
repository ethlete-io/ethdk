import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { canvasFitted, waitFor } from './fixtures/canvas-app.mjs';
import { pressVariant, variantFrame, withVariant } from './fixtures/pressed-variant.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { BOTH, openProduct } from './fixtures/split-canvas.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const SCALE = 0.3;
const FADED = [0.08, 0.16];
const WHOLE = [0.96, 1.01];
const OPENERS = { nativ: true, blatt: true, offen: false };
const CLOSINGS = ['Escape', 'beside'];
const TOP = `<button type="button" id="nativ" class="nativ" (click)="fenster.showModal()">Nativ</button>
<button type="button" id="offen" class="offen" (click)="fenster.show()">Offen</button>
<button et-button type="button" id="blatt" class="blatt" [etSheetTrigger]="blatt">Blatt</button>
<ng-template #blatt><p>Inhalt</p></ng-template><dialog #fenster class="fenster" (click)="$event.target === fenster && fenster.close()">Fenster</dialog>`;
const LONG = `<section data-section="lang" data-name="Lang" style="height: 1800px"><i class="rand"></i><i class="fest unten-fest"></i><i class="fest mitte-fest"></i></section>`;
const CSS = `
.rand { position: absolute; z-index: 1; left: 0; top: 0; width: 60px; height: 400px; background: rgb(255, 0, 0); pointer-events: none; }
.fest { position: fixed; z-index: 2; right: 0; width: 60px; height: 40px; background: rgb(0, 0, 255); }
.unten-fest { bottom: 10px; }
.mitte-fest { top: calc(50% - 20px); }
.fenster { margin: auto; }
.fenster::backdrop { background: rgb(0 0 0 / 60%); }`;

const filesOf = async (id) => {
  const root = join(PAGES, id);
  const files = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name).slice(root.length + 1);
    if (entry.isFile() && /^(?:foundations|assets)\//u.test(path))
      files[path] = await readFile(join(root, path), 'utf8');
  }
  const page = join(root, 'pages/start/layouts-round-1/seite');
  const [html, css, source] = await Promise.all(
    ['html', 'css', 'component.ts'].map((ending) => readFile(`${page}.${ending}`, 'utf8')),
  );

  return {
    ...files,
    'pages/start/page.html': html.replace('</header>', `${TOP}</header>`).replace('<footer', `${LONG}<footer`),
    'pages/start/page.css': css + CSS,
    'pages/start/page.component.ts': source,
  };
};

const stateOf = (box) =>
  box.evaluate((node) => {
    const outer = node.getBoundingClientRect();
    const zoom = outer.width / node.offsetWidth;
    const topOf = (name) =>
      Math.round((node.querySelector(name).getBoundingClientRect().top - outer.top) / zoom - node.clientTop);

    return {
      rect: outer.toJSON(),
      height: node.clientHeight,
      screen: parseFloat(getComputedStyle(node).getPropertyValue('--studio-vh')) * 100,
      screenTop: Math.round(parseFloat(node.style.getPropertyValue('--studio-screen-top')) || 0),
      fixed: [topOf('.unten-fest'), topOf('.mitte-fest')],
      marks: node.querySelectorAll('[data-studio-fixed-top], [data-studio-fixed-bottom]').length,
    };
  });

for (const product of ['tischlerei', 'lagerleitstand'])
  for (const device of BOTH)
    test(
      `${product} ${device}: outside the screen the page fades while a backdrop lies over it, and comes back`,
      { timeout: 300_000 },
      async (t) => {
        const { page, canvas, shot, errors } = await openProduct(t, await filesOf(product));
        const box = canvas().locator(`[data-frame-box="page:${device}"]`);
        await waitFor(() => box.locator('.rand').count(), 'the page', 60_000);
        await canvasFitted(page);
        await page.waitForTimeout(2000);
        const view = (change, arg) =>
          page.evaluate(
            ([source, value]) =>
              new Function('view', 'value', source)(window.ng.getComponent(document.querySelector('et-canvas')), value),
            [change, arg],
          );
        const colorAt = async (x, y) =>
          [...PNG.sync.read(await page.screenshot({ clip: { x, y, width: 1, height: 1 } })).data].slice(0, 3);
        await view('view.zoomBy(value / view.scale())', SCALE);
        await page.waitForTimeout(800);
        const panBy = async (x, y) => {
          await view('view.tx.update((tx) => tx + value[0]); view.ty.update((ty) => ty + value[1])', [x, y]);
          await page.waitForTimeout(500);
        };
        const panTo = async (frameY) => {
          const { rect } = await stateOf(box);
          const pane = await page.locator('et-canvas').boundingBox();
          await panBy(pane.x + 60 - (await box.boundingBox()).x, (frameY ? 0 : 60) - frameY * SCALE - rect.y);
        };
        /** How much of a red strip of the page shows at `frameY`, against the canvas beside the frame. */
        const strengthAt = async (frameY) => {
          await box.locator('.rand').evaluate((strip, y) => {
            const outer = strip.closest('[data-frame-box]').getBoundingClientRect();
            const zoom = outer.width / strip.closest('[data-frame-box]').offsetWidth;
            const now = (strip.getBoundingClientRect().top - outer.top) / zoom;
            strip.style.top = `${(parseFloat(strip.style.top) || 0) + y - 200 - now}px`;
          }, frameY);
          await page.waitForTimeout(250);
          const own = await box.boundingBox();
          const y = own.y + frameY * SCALE;
          const [[inside], [beside]] = [await colorAt(own.x + 8, y), await colorAt(own.x - 12, y)];

          return (inside - beside) / (255 - beside);
        };

        const { height, screen } = await stateOf(box);
        const opened = box.locator('.et-overlay-runtime-root, dialog[open]');
        const open = async (opener) => {
          await box.locator(`.${opener}`).evaluate((button) => button.click());
          await waitFor(() => opened.count(), `${opener} opens`, 20_000);
          await page.waitForTimeout(1500);
        };
        const close = async (name) => {
          // No key or press reaches a page on the canvas, so only its own code closes what is open.
          await box.evaluate((node) => {
            node.querySelector('dialog[open]')?.close();
            const site = [...node.querySelectorAll('*')].map((e) => window.ng.getComponent(e)).find((c) => c?.overlays);
            for (const overlay of site.overlays.openOverlays()) overlay.close();
          });
          await waitFor(async () => !(await opened.count()), `${name} closes`, 20_000);
          await waitFor(() => box.locator('.rand').count(), `${name}: the page again`, 20_000);
          await page.waitForTimeout(1500);
        };
        assert.ok(height > screen * 2, `${device}: the page is longer than two screens`);
        await panTo(0);
        for (const part of ['top', 'lower']) {
          await panTo(part === 'top' ? 0 : Math.round(screen * 0.7));
          const before = await stateOf(box);
          for (const [opener, fades] of Object.entries(OPENERS)) {
            const name = `${product}-${device}-${part}-${opener}`;
            await open(opener);
            const during = await stateOf(box);
            await shot(name);
            const { screenTop } = during;
            const strengths = [await strengthAt(screenTop + screen + 60)];
            if (screenTop > 0) {
              await panBy(0, 60);
              strengths.push(await strengthAt(screenTop - 60));
              await panBy(0, -60);
            }
            t.diagnostic(`${name}: ${strengths}, ${JSON.stringify(during)}`);
            assert.deepEqual([during.rect, during.height], [before.rect, before.height], `${name}: size and place`);
            const [least, most] = fades ? FADED : WHOLE;
            for (const strength of strengths)
              assert.ok(strength >= least && strength <= most, `${name}: ${strength} of the page left`);
            if (fades) {
              const wanted = [screenTop + screen - 50, screenTop + screen / 2 - 20];
              assert.equal(screenTop > 0, part === 'lower', `${name}: the screen stands where the person looks`);
              assert.ok(
                during.fixed.every((top, index) => Math.abs(top - wanted[index]) <= 1),
                `${name}: what is fixed stands on the screen, ${during.fixed}, not ${wanted}`,
              );
            }
            if (opener !== 'blatt') {
              await box.locator('.fenster').evaluate((dialog) => dialog.close());
              await waitFor(async () => !(await opened.count()), `${name} closes by the page`, 10_000);
              await page.waitForTimeout(400);
              const closed = await stateOf(box);
              assert.deepEqual([closed.rect, closed.fixed, closed.marks], [before.rect, before.fixed, 0], name);
              assert.ok((await strengthAt(screenTop + screen + 60)) >= WHOLE[0], `${name}: the page comes back`);
            }
            await close(name);
            const after = await stateOf(box);
            assert.deepEqual([after.rect, after.fixed, after.marks], [before.rect, before.fixed, 0], `${name}: back`);
            assert.ok((await strengthAt(screenTop + screen + 60)) >= WHOLE[0], `${name}: the page is back`);
          }
        }

        await panTo(0);
        const { x, y } = await box.boundingBox();
        await open('nativ');
        await shot(`${product}-${device}-outline`);
        const outlineAt = (frameY) => colorAt(Math.round(x) - 1, y + frameY * SCALE);
        assert.deepEqual(await outlineAt(screen + 200), await outlineAt(200), 'the outline of the frame stays whole');
        await close('nativ');

        const chip = page.locator(`[data-chip="page:${device}"] [role=button]`);
        await panTo(0);
        await chip.click();
        const tested = { page, canvas: canvas() };
        const screenBox = await openPrototype(tested, device);
        const openedThere = screenBox.locator('.et-overlay-runtime-root, dialog[open]');
        for (const opener of Object.keys(OPENERS).filter((id) => OPENERS[id]))
          for (const closing of CLOSINGS) {
            const name = `${product}-${device}-prototype-${opener}-${closing}`;
            await screenBox.locator(`.${opener}`).click();
            await waitFor(() => openedThere.count(), `${name} opens`, 10_000);
            await page.waitForTimeout(1000);
            await shot(name);
            if (closing === 'Escape') await page.keyboard.press('Escape');
            else {
              const own = await screenBox.boundingBox();
              // Order: after a screenshot Chromium can give the next press to the iframe element, not to the page in it.
              await page.mouse.move(own.x + own.width * 0.4, own.y + 60, { steps: 12 });
              await page.waitForTimeout(200);
              await page.mouse.click(own.x + own.width * 0.4, own.y + 60);
            }
            await waitFor(async () => !(await openedThere.count()), `${name} closes`, 10_000);
            assert.equal(await screenBox.count(), 1, `${name}: ${closing} does not leave the prototype`);
          }
        await leavePrototype(tested);
        assert.deepEqual(errors, []);
      },
    );

/** What lies over the canvas instead of in its frame, at any time from now on. */
const watchOutsideFrames = (canvas) =>
  canvas.evaluate(() => {
    const seen = new Set();
    const read = () => {
      for (const element of document.querySelectorAll('dialog:modal, .et-overlay-runtime-root'))
        if (element.matches(':modal') || !element.closest('[data-frame-key]')) seen.add(element.className);
      requestAnimationFrame(read);
    };
    read();
    globalThis.outsideFrames = seen;
  });

for (const product of ['tischlerei', 'lagerleitstand'])
  for (const opener of ['nativ', 'blatt'])
    test(
      `${product} ${opener}: what a page opens while its view is prepared stands in its own frame`,
      { timeout: 180_000 },
      async (t) => {
        const opened = await openProduct(t, withVariant(await filesOf(product)));
        const { page, product: folder, canvas, pick, shot, errors } = opened;
        const boxOf = (device) => canvas().locator(`[data-frame-box="${variantFrame(device)}"]`);
        const isOpen = '.et-overlay-runtime-root, dialog[open]';
        const stateOfAll = () =>
          Promise.all(
            BOTH.map(async (device) => {
              const box = boxOf(device);
              const { screen, screenTop, fixed } = await stateOf(box);

              return {
                open: await box.locator(isOpen).count(),
                held: await box.evaluate((node) => node.hasAttribute('data-studio-held')),
                inert: await box.evaluate((node) => node.inert),
                screen,
                screenTop,
                fixed,
              };
            }),
          );

        await boxOf('phone').locator('.rand').waitFor({ timeout: 60_000 });
        await pressVariant(folder, opener);
        await waitFor(async () => (await canvas().locator(isOpen).count()) === 2, 'both frames open it', 20_000);
        await page.waitForTimeout(1500);
        const before = await stateOfAll();
        await shot(`${product}-${opener}-before`);
        await pick('Button');
        await canvas().locator('[data-frame-box^="drawing-sdk-button-"]').first().waitFor({ timeout: 30_000 });
        await page.waitForTimeout(1500);
        await watchOutsideFrames(canvas());
        await pick('Startseite');
        await boxOf('phone').waitFor({ timeout: 30_000 });
        await page.waitForTimeout(1500);
        await shot(`${product}-${opener}-after`);
        const outside = await canvas().evaluate(() => [...globalThis.outsideFrames]);
        const after = await stateOfAll();
        t.diagnostic(JSON.stringify({ outside, before, after }));
        assert.deepEqual(outside, [], 'nothing lies over the canvas');
        assert.deepEqual(after, before, 'the view comes back as it was left');
        assert.deepEqual(errors, []);
      },
    );
