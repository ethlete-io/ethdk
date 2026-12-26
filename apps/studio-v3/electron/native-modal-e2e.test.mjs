import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, isSamePicture, openProduct } from './fixtures/split-canvas.mjs';
import { quietBrowser } from './headless-electron.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
const SCALE = 0.65;
const LINES = Array.from({ length: 40 }, (_, index) => `<li>Zeile ${index + 1}</li>`).join('');
const opener = (place) =>
  `<button type="button" class="oeffner ${place}" (click)="fenster.showModal()">Fenster öffnen</button>`;
const TOP = `${opener('erste')}
<dialog #fenster class="fenster" (click)="$event.target === fenster ? fenster.close('daneben') : null" (cancel)="spur.set(spur() + 'cancel ')" (close)="spur.set(spur() + 'close:' + fenster.returnValue + ' ')">
<form method="dialog"><input aria-label="Suchwort" /><button value="fertig">Fertig</button><button type="button" (click)="fenster.close('knopf')">Zu</button><button type="button" (click)="zweites.showModal()">Weiter</button></form><ul>${LINES}</ul></dialog>
<dialog #zweites class="zweites"><p>Noch eins</p><button type="button" (click)="zweites.close()">Zurück</button></dialog>
<output class="spur" hidden>{{ spur() }}</output>`;
const BOTTOM = `<section class="unten" data-section="unten" data-name="Unten">${opener('letzte')}</section>`;
const CSS = `
.unten { padding-top: 900px; }
.halter { position: sticky; top: 0; z-index: 3; backdrop-filter: blur(4px); }
.fenster { box-sizing: border-box; padding: 16px; background: rgb(255, 255, 255); color: rgb(0, 0, 0); }
.fenster::backdrop { background: rgb(200 0 0 / 60%); }
.fenster:modal { border: 4px solid rgb(0, 0, 200); }
.zweites { margin: auto; }`;
const PRODUCTS = [
  {
    id: 'tischlerei',
    holder: '<header class="kopf',
    ownCss: '.fenster { width: 80%; height: 50vh; margin: auto; }',
    place: ({ width, height }) => ({ left: width * 0.1, right: width * 0.9, top: height / 4, bottom: height * 0.75 }),
  },
  {
    id: 'lagerleitstand',
    holder: '<header class="werkzeuge',
    ownCss: '.fenster { inset: 0 0 0 auto; width: 300px; height: 100%; max-height: none; margin: 0; }',
    place: ({ width, height }) => ({ left: width - 300, right: width, top: 0, bottom: height }),
  },
];

const filesOf = async ({ id, holder, ownCss }) => {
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
  assert.ok(html.includes(holder));

  return {
    ...files,
    'pages/start/page.html': html
      .replace('</header>', `${TOP}</header>`)
      .replace('<footer', `${BOTTOM}<footer`)
      .replace(holder, `${holder} halter`),
    'pages/start/page.css': css + CSS + ownCss,
    'pages/start/page.component.ts': source.replace(
      'export class Seite {',
      "export class Seite {\n  protected spur = signal('');",
    ),
  };
};

const placeOf = (locator) =>
  locator.evaluate((node) => {
    const box = node.closest('[data-frame-box]');
    const [inner, outer] = [node, box].map((element) => element.getBoundingClientRect());
    const zoom = outer.width / box.offsetWidth;
    const height = parseFloat(getComputedStyle(box).getPropertyValue('--studio-vh')) * 100;
    const left = outer.left / zoom + box.clientLeft;
    const frameTop = outer.top / zoom + box.clientTop;
    const top = frameTop + Math.max(0, Math.min(-frameTop, box.clientHeight - height));

    return {
      left: inner.left / zoom - left,
      right: inner.right / zoom - left,
      top: inner.top / zoom - top,
      bottom: inner.bottom / zoom - top,
      border: getComputedStyle(node).borderTopColor,
      width: box.clientWidth,
      height,
      frameHeight: box.clientHeight,
      held: box.style.getPropertyValue('--studio-screen-top'),
    };
  });

const handOf = (page) => {
  const panBy = async (x, y) => {
    await page.evaluate(
      ([dx, dy]) => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        view.tx.update((tx) => tx + dx);
        view.ty.update((ty) => ty + dy);
      },
      [x, y],
    );
    await page.waitForTimeout(400);
  };
  const panTo = async (box, { frameY, below }) => {
    const at = await box.evaluate((node) => {
      const { left, top, width } = node.getBoundingClientRect();

      return { left, top, zoom: width / node.offsetWidth };
    });
    await panBy(20 - at.left, below - frameY * at.zoom - at.top);
  };
  const zoomTo = async (wanted) => {
    await page.evaluate((scale) => {
      const view = window.ng.getComponent(document.querySelector('et-canvas'));
      view.zoomBy(scale / view.scale());
    }, wanted);
    await page.waitForTimeout(800);
  };
  const pressAt = async (x, y) => {
    // Order: after a screenshot Chromium can give the next press to the iframe element, not to the page in it.
    await page.mouse.move(x, y, { steps: 12 });
    await page.waitForTimeout(200);
    await page.mouse.click(x, y);
  };
  const click = async (locator) => {
    const { x, y, width, height } = await locator.boundingBox();
    await pressAt(x + width / 2, y + height / 2);
  };

  return { panBy, panTo, zoomTo, pressAt, click };
};

const COMMANDS = `<p><button type="button" class="befehl-frueh" command="show-modal" commandfor="auftrag">Früh</button>
<button type="button" class="befehl-spaet" command="show-modal" commandfor="auftrag">Spät</button>`;
const DRAWN = `<dialog id="auftrag" class="fenster auftrag"><button type="button" class="befehl-weg" command="close" commandfor="auftrag">Zu</button></dialog>`;
const DESIGNED = `${COMMANDS} <button type="button" class="befehl-schalter" (click)="steht.set(!steht())">Umschalten</button></p>@if (steht()) {${DRAWN}}`;
const PLAIN = `<!doctype html>${COMMANDS} <button type="button" class="befehl-schalter">Umschalten</button></p><div class="befehl-ort"></div><script>
const ort = document.querySelector('.befehl-ort');
document.querySelector('.befehl-schalter').onclick = () => (ort.innerHTML = ort.innerHTML ? '' : ${JSON.stringify(DRAWN)});
</script>`;

const commandsIn = async (page, root) => {
  const { click } = handOf(page);
  const dialog = root.locator('.auftrag');
  const press = async (name) => {
    await click(root.locator(name));
    await page.waitForTimeout(600);
  };
  const opens = async (name) => {
    await press(name);
    const isOpen = (await dialog.count()) > 0 && (await dialog.evaluate((element) => element.open));
    if (isOpen) await press('.befehl-weg');
    const isClosed = !(await dialog.count()) || !(await dialog.evaluate((element) => element.open));

    return { isOpen, isClosed };
  };
  const seen = { 'no dialog yet': await opens('.befehl-frueh') };
  await press('.befehl-schalter');
  seen['first click with the dialog'] = await opens('.befehl-spaet');
  seen['first click came before the dialog'] = await opens('.befehl-frueh');
  await press('.befehl-schalter');
  seen['dialog removed'] = await opens('.befehl-spaet');
  await press('.befehl-schalter');
  assert.equal(await dialog.count(), 1, 'the dialog is drawn anew');
  seen['dialog drawn anew'] = await opens('.befehl-spaet');

  return seen;
};

for (const product of PRODUCTS)
  test(`${product.id}: a native modal stands and closes inside its own frame`, { timeout: 300_000 }, async (t) => {
    const { page, canvas, shot, errors } = await openProduct(t, await filesOf(product));
    const boxOf = (device) => canvas().locator(`[data-frame-box="page:${device}"]`);
    for (const device of BOTH)
      await waitFor(() => boxOf(device).locator('.letzte').count(), `the ${device} page`, 60_000).catch((error) => {
        throw new Error([error.message, ...errors].join('\n'));
      });
    await page.waitForTimeout(2000);
    const { panBy, panTo, zoomTo, pressAt, click } = handOf(page);
    await zoomTo(SCALE);
    const neighbourOf = async (box, neighbour) => {
      const view = await page.locator('et-canvas').boundingBox();
      const [own, before] = [await box.boundingBox(), await neighbour.boundingBox()];
      const isRight = before.x > own.x;
      const dx = isRight ? view.x + view.width - 250 - before.x : view.x + 250 - before.x - before.width;
      await panBy(dx, 0);
      const at = await neighbour.boundingBox();
      const x = isRight ? at.x : at.x + at.width - 200;
      const picture = await page.screenshot({ clip: { x, y: Math.max(at.y, view.y) + 60, width: 200, height: 300 } });
      await panBy(-dx, 0);

      return picture;
    };
    const isOpen = (locator) => locator.evaluate((element) => element.open);
    const isFocused = (locator) => locator.evaluate((element) => element === document.activeElement);
    const isOnTop = (locator) =>
      locator.evaluate((element) => {
        const { left, top, width } = element.getBoundingClientRect();

        return element.contains(document.elementFromPoint(left + width / 2, top + 6));
      });

    for (const device of BOTH) {
      const box = boxOf(device);
      const neighbour = boxOf(BOTH.find((other) => other !== device));
      const [dialog, second] = [box.locator('.fenster'), box.locator('.zweites')];
      const opens = (locator, name) => waitFor(() => isOpen(locator), `${device}: ${name} opens`, 10_000);
      const closes = (locator, how) =>
        waitFor(async () => !(await isOpen(locator)), `${device}: ${how} closes`, 10_000);
      const button = (name) => dialog.getByRole('button', { name, exact: true });
      const scrollTo = (end) =>
        box
          .locator('[data-frame-scroll]')
          .evaluate((form, isEnd) => (form.scrollTop = isEnd ? form.scrollHeight : 0), end);

      await panTo(box, { frameY: 0, below: 60 });
      const title = await box.locator('h1').first().boundingBox();
      await page.mouse.dblclick(title.x + 3, title.y + 3);
      await waitFor(async () => (await box.getAttribute('data-operating')) !== null, `the ${device} frame in use`);

      for (const part of ['top', 'lower']) {
        const from = box.locator(part === 'top' ? '.erste' : '.letzte');
        if (part === 'lower') {
          await scrollTo(true);
          const { height, frameHeight } = await placeOf(from);
          await panTo(box, { frameY: frameHeight - height - 60, below: 0 });
        }
        const before = await neighbourOf(box, neighbour);
        await click(from);
        await opens(dialog, `the dialog at the ${part}`);
        await page.mouse.move(5, 5);
        await page.waitForTimeout(400);
        await shot(`${product.id}-${device}-${part}`);
        const place = await placeOf(dialog);
        t.diagnostic(`${device} ${part}: ${JSON.stringify(place)}`);
        for (const [side, wanted] of Object.entries(product.place(place)))
          assert.ok(Math.abs(place[side] - wanted) <= 1, `${device} ${part}: ${side} ${place[side]}, not ${wanted}`);
        assert.equal(place.border, 'rgb(0, 0, 200)', 'the page styles it with :modal');
        assert.equal(await isOnTop(dialog), true, 'the dialog lies over its backdrop');
        const backdrop = await placeOf(box.locator('studio-backdrop'));
        assert.ok(backdrop.bottom - backdrop.top >= backdrop.frameHeight - 1, 'the backdrop covers the whole frame');
        assert.ok(
          isSamePicture(before, await neighbourOf(box, neighbour)),
          `${device} ${part}: the neighbour is unchanged`,
        );

        await panBy(0, -40);
        assert.equal((await placeOf(dialog)).held, place.held, 'an open dialog holds the screen');
        await panBy(0, 40);
        await page.keyboard.press('Escape');
        await closes(dialog, 'Escape');
        assert.notEqual(await box.getAttribute('data-operating'), null, 'Escape closes the dialog, not the use');
        assert.equal(await isFocused(from), true, 'the focus goes back to the button');
      }

      await scrollTo(false);
      await panTo(box, { frameY: 0, below: 60 });
      const open = async () => {
        await click(box.locator('.erste'));
        await opens(dialog, 'the dialog');
      };
      await open();
      for (const key of ['Tab', 'Shift+Tab'])
        for (let step = 0; step < 5; step += 1) {
          await page.keyboard.press(key);
          const isInside = await dialog.evaluate((element) => element.contains(document.activeElement));
          assert.equal(isInside, true, `${key} stays inside the dialog`);
        }
      await click(button('Weiter'));
      await opens(second, 'the second dialog');
      await page.waitForTimeout(300);
      await shot(`${product.id}-${device}-second`);
      assert.equal(await isOnTop(second), true, 'the second dialog lies on top');
      await page.keyboard.press('Escape');
      await closes(second, 'Escape');
      assert.equal(await isOpen(dialog), true, 'Escape closes one dialog at a time');
      assert.equal(await isFocused(button('Weiter')), true, 'the focus goes back into the first dialog');
      await click(button('Fertig'));
      await closes(dialog, 'a form with method="dialog"');
      await open();
      await click(button('Zu'));
      await closes(dialog, 'close()');
      await open();
      const frame = await box.boundingBox();
      await pressAt(frame.x + 8, frame.y + 100);
      await closes(dialog, 'a click beside it');
      const spur = async () => (await box.locator('.spur').textContent()).trim();
      const events = 'cancel close: cancel close: close:fertig close:knopf close:daneben';
      await waitFor(async () => (await spur()) === events, 'the events of the dialog', 5_000).catch(async () =>
        assert.equal(await spur(), events),
      );
      const left = box.locator('studio-backdrop, [data-design-host] [inert], [data-studio-around]');
      assert.equal(await left.count(), 0, 'nothing is left behind');
    }
    assert.deepEqual(errors, []);
  });

for (const product of PRODUCTS)
  test(
    `${product.id}: a button opens the dialog that stands now, as in a browser tab`,
    { timeout: 300_000 },
    async (t) => {
      const browser = await chromium.launch(quietBrowser);
      t.after(() => browser.close());
      const tab = await browser.newPage();
      await tab.setContent(PLAIN);
      const wanted = await commandsIn(tab, tab);
      t.diagnostic(`tab: ${JSON.stringify(wanted)}`);
      assert.equal(wanted['dialog drawn anew'].isOpen, true, 'the browser opens the new dialog');

      const files = await filesOf(product);
      const { page, canvas, shot, errors } = await openProduct(t, {
        ...files,
        'pages/start/page.html': `${DESIGNED}${files['pages/start/page.html']}`,
        'pages/start/page.component.ts': files['pages/start/page.component.ts'].replace(
          'export class Seite {',
          'export class Seite {\n  protected steht = signal(false);',
        ),
      });
      const { panTo, zoomTo } = handOf(page);
      const boxOf = (device) => canvas().locator(`[data-frame-box="page:${device}"]`);
      for (const device of BOTH)
        await waitFor(() => boxOf(device).locator('.befehl-frueh').count(), `the ${device} page`, 60_000);
      await page.waitForTimeout(2000);
      await zoomTo(SCALE);
      const seen = {};
      for (const device of BOTH) {
        const box = boxOf(device);
        await panTo(box, { frameY: 0, below: 60 });
        const title = await box.locator('h1').first().boundingBox();
        await page.mouse.dblclick(title.x + 3, title.y + 3);
        await waitFor(async () => (await box.getAttribute('data-operating')) !== null, `the ${device} frame in use`);
        seen[device] = await commandsIn(page, box);
        await shot(`${product.id}-${device}-commands`);
        const others = canvas().locator('.auftrag[open]');
        assert.equal(await others.count(), 0, `${device}: no dialog of another frame opens`);
      }
      t.diagnostic(`frame: ${JSON.stringify(seen)}`);
      assert.deepEqual(seen, Object.fromEntries(BOTH.map((device) => [device, wanted])));
      assert.deepEqual(errors, []);
    },
  );

const ANCHORED = {
  unter: { top: 160, css: 'position-area: bottom span-right;' },
  ueber: { top: 240, css: 'position-area: top; margin: 0 0 8px;' },
  neben: { top: 320, css: 'position-area: right center;' },
  kante: { top: 400, css: 'inset: calc(anchor(bottom) + 8px) auto auto anchor(left); margin: 0;' },
  mitte: { top: 480, css: 'inset: auto auto anchor(top) anchor(center); margin: 0;' },
  benannt: { top: 560, css: 'position-anchor: auto; inset: anchor(--anker-benannt bottom) auto auto 20px; margin: 0;' },
  rest: { top: 200, css: 'top: anchor(bottom);' },
  wechsel: {
    top: 600,
    css: 'height: 240px; max-height: none; position-area: bottom; position-try-fallbacks: flip-block;',
  },
  knapp: { top: 680, css: 'height: 240px; position-area: bottom; position-try-fallbacks: flip-block;' },
};
const ANCHORS = `<div class="anker-ort">${Object.keys(ANCHORED)
  .map(
    (id) =>
      `<button type="button" class="anker" id="anker-${id}" command="show-modal" commandfor="an-${id}">${id}</button><dialog class="am-anker" id="an-${id}">${id}</dialog>`,
  )
  .join('')}</div>`;
const ANCHOR_CSS = `.anker-ort { position: relative; height: 900px; }
.anker { position: absolute; left: 40px; box-sizing: border-box; width: 120px; height: 40px; }
.am-anker { box-sizing: border-box; width: 140px; height: 60px; background: rgb(255, 220, 120); }
${Object.entries(ANCHORED)
  .map(
    ([id, { top, css }]) =>
      `#anker-${id} { top: ${top}px; anchor-name: --anker-${id}; } #an-${id} { position-anchor: --anker-${id}; ${css} }`,
  )
  .join('\n')}`;

for (const product of PRODUCTS)
  test(
    `${product.id}: a dialog placed at an element by css stands there, as in a browser tab`,
    { timeout: 300_000 },
    async (t) => {
      const browser = await chromium.launch(quietBrowser);
      t.after(() => browser.close());
      const files = await filesOf(product);
      const { page, canvas, shot, errors } = await openProduct(t, {
        ...files,
        'pages/start/page.html': `${ANCHORS}${files['pages/start/page.html']}`,
        'pages/start/page.css': files['pages/start/page.css'] + ANCHOR_CSS,
      });
      const { panTo, zoomTo, click } = handOf(page);
      const boxOf = (device) => canvas().locator(`[data-frame-box="page:${device}"]`);
      for (const device of BOTH)
        await waitFor(() => boxOf(device).locator('.anker').count(), `the ${device} page`, 60_000);
      await page.waitForTimeout(2000);
      await zoomTo(SCALE);
      const seen = {};
      const wanted = {};
      for (const device of BOTH) {
        const box = boxOf(device);
        await panTo(box, { frameY: 0, below: 60 });
        const title = await box.locator('.anker-ort').boundingBox();
        await page.mouse.dblclick(title.x + 3, title.y + 100);
        await waitFor(async () => (await box.getAttribute('data-operating')) !== null, `the ${device} frame in use`);
        const { left, top, width, height } = await placeOf(box.locator('.anker-ort'));
        const tab = await browser.newPage({ viewport: { width: Math.round(width), height: Math.round(height) } });
        await tab.setContent(`<!doctype html><style>body { margin: 0; padding: ${top}px 0 0 ${left}px; }
${ANCHOR_CSS}</style>${ANCHORS}`);
        for (const id of Object.keys(ANCHORED)) {
          await tab.locator(`#anker-${id}`).click();
          const inTab = await tab.locator(`#an-${id}`).evaluate((node) => {
            const { x, y, width: wide, height: high } = node.getBoundingClientRect();

            return [x, y, wide, high].map(Math.round);
          });
          if (shotDir) await tab.screenshot({ path: join(shotDir, `${product.id}-${device}-${id}-tab.png`) });
          await tab.keyboard.press('Escape');
          const dialog = box.locator(`#an-${id}`);
          await click(box.locator(`#anker-${id}`));
          await waitFor(() => dialog.evaluate((node) => node.open), `${device}: ${id} opens`, 10_000);
          await page.waitForTimeout(300);
          await shot(`${product.id}-${device}-${id}`);
          const place = await placeOf(dialog);
          wanted[`${device} ${id}`] = inTab;
          seen[`${device} ${id}`] = [place.left, place.top, place.right - place.left, place.bottom - place.top].map(
            Math.round,
          );
          await page.keyboard.press('Escape');
          await waitFor(() => dialog.evaluate((node) => !node.open), `${device}: ${id} closes`, 10_000);
        }
      }
      for (const key of Object.keys(wanted)) t.diagnostic(`${key}: tab ${wanted[key]} frame ${seen[key]}`);
      assert.deepEqual(seen, wanted);
      assert.deepEqual(errors, []);
    },
  );
