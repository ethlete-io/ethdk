import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, CLUB, openProduct, roundIds, roundShown, SHOP, writeRound } from './fixtures/split-canvas.mjs';

const css =
  ':host { display: block; padding: 24px; min-height: 300px; } .inhalt { background: rgb(255, 230, 120); color: rgb(20, 20, 20); animation: auf 900ms linear; } @keyframes auf { from { opacity: 0; } }';
const alternative = (html, source) => ({
  press: ['oeffner'],
  files: { html, css, ...(source ? { 'component.ts': source } : {}) },
});
const roundOf = (word, sourceOf) => ({
  dialog: alternative(
    `<button id="oeffner" type="button" (click)="fenster.showModal()">Los</button><dialog #fenster><p class="inhalt">${word} Dialog</p><input /></dialog>`,
    sourceOf(''),
  ),
  eigen: alternative(
    `<button id="oeffner" type="button" (click)="offen.set(!offen())">Los</button>@if (offen()) {<p class="inhalt">${word} Eigen</p>}`,
    sourceOf('protected offen = signal(false);'),
  ),
  sdk: alternative(
    `<div etOverlay mode="modal" role="dialog"><button id="oeffner" et-button type="button" etOverlayTrigger>Los</button><ng-template etOverlaySurface><p class="inhalt">${word} Sdk</p><input /></ng-template></div>`,
    sourceOf(''),
  ),
});
const PRODUCTS = [
  {
    name: 'shop',
    files: SHOP,
    id: 'filter',
    row: 'Filter',
    round: roundOf(
      'Sorten',
      (own) => `export class Filter { public sorten = input.required<{ name: string; preis: number }[]>(); ${own} }`,
    ),
  },
  {
    name: 'club',
    files: CLUB,
    id: 'verein',
    row: 'Verein',
    round: roundOf('Beitritt', (own) => own && `export class Verein { ${own} }`),
  },
];

for (const { name, files, id, row, round } of PRODUCTS)
  test(`${name}: variants closed at first stand opened in their frames`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { page, product, canvas, pick, shot, errors } = app;
    await pick(row);
    const chat = page.locator('textarea').first();
    await chat.click();
    const folder = await writeRound(product, `${id}-round-1`, round);
    const alternatives = Object.keys(round);
    await roundShown(app, { id, alternatives, devices: BOTH });
    const opened = () =>
      canvas()
        .locator('.inhalt')
        .evaluateAll((all) =>
          all
            .filter((element) => element.checkVisibility())
            .map((element) => {
              const box = element.closest('[data-frame-box]');
              const [inner, outer] = [element, box].map((one) => one.getBoundingClientRect());
              const isInside = inner.left >= outer.left - 1 && inner.right <= outer.right + 1;

              return `${box.dataset.frameBox}${isInside ? '' : ' outside'}`;
            })
            .sort(),
        );
    const all = roundIds(id, alternatives, BOTH).sort();
    const allOpen = async (when) => {
      await waitFor(async () => (await opened()).length === all.length, when, 15_000).catch(() => undefined);
      await page.waitForTimeout(1500);
      assert.deepEqual(await opened(), all, when);
    };
    await allOpen('every variant shows its opened content in its own frame');
    await shot(name);
    const chatKeepsFocus = async (when) =>
      assert.equal(await chat.evaluate((field) => document.hasFocus() && field === document.activeElement), true, when);
    await chatKeepsFocus('the chat keeps the focus');

    await canvas().evaluate(() => {
      globalThis.faint = [];
      const look = () => {
        for (const element of document.querySelectorAll('.inhalt'))
          if (element.checkVisibility() && getComputedStyle(element).opacity !== '1')
            globalThis.faint.push(element.innerText);
        requestAnimationFrame(() => setTimeout(look));
      };
      look();
    });
    for (const alternative of alternatives) {
      const file = join(folder, `${alternative}.html`);
      await writeFile(file, (await readFile(file, 'utf8')).replace('</p>', ' neu</p>'));
      await waitFor(
        async () => (await canvas().locator('.inhalt', { hasText: / neu$/u }).count()) === 2,
        `the edit of ${alternative} shows opened`,
        15_000,
      );
      await allOpen(`after an edit of ${alternative} every variant is still open`);
      const html = await readFile(file, 'utf8');
      await writeFile(file, html.replace(' neu</p>', '</p>'));
      await allOpen(`after ${alternative} is set back every variant is still open`);
    }
    const pageFile = join(product, 'pages', 'start', 'page.html');
    await writeFile(pageFile, `${await readFile(pageFile, 'utf8')}\n<p>Nachtrag</p>`);
    await waitFor(
      async () => (await canvas().getByText('Nachtrag').count()) >= all.length,
      'the edit of the page shows',
      15_000,
    );
    await allOpen('after an edit of the page every variant is still open');
    assert.deepEqual(await canvas().evaluate(() => globalThis.faint), [], 'nothing opens a second time after an edit');
    await chatKeepsFocus('the chat keeps the focus after the edits');

    const json = join(folder, 'eigen.json');
    await writeFile(json, JSON.stringify({ ...JSON.parse(await readFile(json, 'utf8')), press: ['fort', 'oeffner'] }));
    const missing = () =>
      canvas()
        .locator('[data-press-missing]')
        .evaluateAll((sites) => sites.map((site) => `${site.dataset.frameId} ${site.dataset.pressMissing}`).sort());
    await waitFor(async () => (await missing()).length === 2, 'the missing mark is readable', 15_000);
    assert.deepEqual(
      await missing(),
      BOTH.map((device) => `section:${id}:r1:eigen:${device} fort`),
    );
    await allOpen('a missing mark leaves every variant as it is');

    const boxOf = (alternative) => canvas().locator(`[data-frame-box="section:${id}:r1:${alternative}:desktop"]`);
    const intoView = async (locator) => {
      const { x, y } = await locator.boundingBox();
      await page.mouse.move(700, 500);
      await page.mouse.wheel(x - 370, y - 300);
      await page.waitForTimeout(500);
      const now = await locator.boundingBox();
      assert.ok(now.y > 110 && now.y < 800 && now.x > 320, `in view: ${JSON.stringify(now)}`);

      return now;
    };
    for (const alternative of alternatives) {
      const box = boxOf(alternative);
      const own = all.filter((one) => one !== `section:${id}:r1:${alternative}:desktop`);
      const opener = box.locator('#oeffner');
      const { x, y, width } = await intoView(opener);
      const scale = width / (await opener.evaluate((element) => element.offsetWidth));
      if (alternative === 'sdk') await shot(`${name}-sdk`);
      await page.mouse.dblclick(x - 12 * scale, y + 6 * scale);
      await waitFor(async () => (await box.getAttribute('data-operating')) !== null, `${alternative} in use`);
      const press = async () => {
        const place = await opener.boundingBox();
        await page.mouse.click(place.x + place.width / 2, place.y + place.height / 2);
      };
      if (!(await opened()).includes(`section:${id}:r1:${alternative}:desktop`)) await press();
      await allOpen(`${alternative}: every variant is open when the person starts to use one`);
      if (alternative === 'eigen') await press();
      else {
        const field = await canvas()
          .locator(`[data-frame-box="section:${id}:r1:${alternative}:desktop"] input`)
          .boundingBox();
        await page.mouse.click(field.x + field.width / 2, field.y + field.height / 2);
        await page.keyboard.press('Escape');
      }
      await waitFor(async () => (await opened()).length === own.length, `${alternative}: the person closes it`, 10_000);
      assert.deepEqual(await opened(), own, `${alternative}: only the used one closes`);
      await press();
      await allOpen(`${alternative}: the person opens it again`);
    }
    const phone = `section:${id}:r1:sdk:phone`;
    const phoneBox = canvas().locator(`[data-frame-box="${phone}"]`);
    const { x, y, width } = await phoneBox.locator('#oeffner').boundingBox();
    const scale = width / (await phoneBox.locator('#oeffner').evaluate((element) => element.offsetWidth));
    const beside = [x - 12 * scale, y + 6 * scale];
    await page.mouse.dblclick(...beside);
    await waitFor(async () => (await phoneBox.getAttribute('data-operating')) !== null, 'the phone in use');
    await allOpen('every variant is open when the person starts to use the phone');
    await page.mouse.click(...beside);
    await waitFor(async () => (await opened()).length < all.length, 'a press beside the overlay closes it', 10_000);
    await page.waitForTimeout(500);
    assert.deepEqual(
      await opened(),
      all.filter((one) => one !== phone),
      'a press beside the older overlay closes it and leaves the newer one of the other frame',
    );
    assert.deepEqual(errors, []);
  });
