import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { BOTH, CLUB, openProduct, roundIds, roundShown, SHOP, writeRound } from './fixtures/split-canvas.mjs';

const css =
  ':host { display: block; padding: 24px; min-height: 300px; } .inhalt { background: rgb(255, 230, 120); color: rgb(20, 20, 20); animation: auf 900ms linear; } @keyframes auf { from { opacity: 0; } }';
const alternative = (html, source) => ({
  files: {
    'drawings.html': '<page data-drawing="Offen" data-press="oeffner"></page>',
    html,
    css,
    ...(source ? { 'component.ts': source } : {}),
  },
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
const PROTOTYPE = 'the prototype';
const filterOf = (own) =>
  `export class Filter { public sorten = input.required<{ name: string; preis: number }[]>(); ${own} }`;
const vereinOf = (own) => own && `export class Verein { ${own} }`;
const PRODUCTS = [
  {
    name: 'shop',
    files: SHOP,
    id: 'filter',
    row: 'Filter',
    round: roundOf('Sorten', filterOf),
    sourceOf: filterOf,
  },
  {
    name: 'club',
    files: CLUB,
    id: 'verein',
    row: 'Verein',
    round: roundOf('Beitritt', vereinOf),
    sourceOf: vereinOf,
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
        .evaluateAll(
          (all, prototype) =>
            all
              .filter((element) => element.checkVisibility())
              .map((element) => {
                const box = element.closest('[data-frame-box]');
                const [inner, outer] = [element, box].map((one) => one.getBoundingClientRect());
                const isInside = inner.left >= outer.left - 1 && inner.right <= outer.right + 1;

                return `${box.matches('[data-screen]') ? prototype : box.dataset.frameBox}${isInside ? '' : ' outside'}`;
              })
              .sort(),
          PROTOTYPE,
        );
    const all = roundIds(id, alternatives, BOTH).sort();
    const allOpen = async (when, expected = all) => {
      await waitFor(async () => (await opened()).length === expected.length, when, 15_000).catch(() => undefined);
      await page.waitForTimeout(1500);
      assert.deepEqual(await opened(), expected, when);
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
    for (const words of ['Nachtrag eins', 'Nachtrag zwei']) {
      await writeFile(pageFile, `${await readFile(pageFile, 'utf8')}\n<p>${words}</p>`);
      await waitFor(
        async () => (await canvas().getByText(words).count()) >= all.length,
        `the edit of the page shows ${words}`,
        15_000,
      );
      await allOpen(`after an edit of the page every variant is still open (${words})`);
    }
    assert.deepEqual(await canvas().evaluate(() => globalThis.faint), [], 'nothing opens a second time after an edit');
    await chatKeepsFocus('the chat keeps the focus after the edits');

    await writeFile(
      join(folder, 'eigen.drawings.html'),
      '<page data-drawing="Offen" data-press="fort oeffner"></page>',
    );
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

    const choose = async (alternative, device) => {
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.locator(`[data-chip="section:${id}:r1:${alternative}:${device}"] [role=button]`).click();

      return openPrototype({ page, canvas: canvas() }, device);
    };
    const used = [...all, PROTOTYPE].sort();
    for (const alternative of alternatives) {
      const screen = await choose(alternative, 'desktop');
      const opener = screen.locator('#oeffner');
      const press = async () => {
        const place = await opener.boundingBox();
        await page.mouse.click(place.x + place.width / 2, place.y + place.height / 2);
      };
      await allOpen(`${alternative}: the prototype starts opened and every variant stays open`, used);
      await shot(`${name}-${alternative}`);
      if (alternative === 'eigen') await press();
      else {
        const field = await screen.locator('input').boundingBox();
        await page.mouse.click(field.x + field.width / 2, field.y + field.height / 2);
        await page.keyboard.press('Escape');
      }
      await waitFor(async () => (await opened()).length === all.length, `${alternative}: the person closes it`, 10_000);
      assert.deepEqual(await opened(), all, `${alternative}: only the used one closes`);
      await press();
      await allOpen(`${alternative}: the person opens it again`, used);
      if (alternative !== 'eigen') {
        await page.keyboard.press('Escape');
        await screen.locator('dialog[open], #oeffner[aria-expanded="true"]').waitFor({ state: 'hidden' });
        assert.equal(await screen.count(), 1, `${alternative}: the first Escape leaves the prototype open`);
      }
      await leavePrototype({ page, canvas: canvas() });
      await allOpen(`${alternative}: every variant is open back on the canvas`);
    }
    const phone = await choose('sdk', 'phone');
    await allOpen('every variant is open when the person starts to use the phone', used);
    const { x, y, width } = await phone.locator('#oeffner').boundingBox();
    const scale = width / (await phone.locator('#oeffner').evaluate((element) => element.offsetWidth));
    await page.mouse.click(x - 12 * scale, y + 6 * scale);
    await waitFor(async () => (await opened()).length < used.length, 'a press beside the overlay closes it', 10_000);
    await page.waitForTimeout(500);
    assert.deepEqual(await opened(), all, 'a press beside the overlay closes it and leaves those of the canvas');
    assert.deepEqual(errors, []);
  });

const FIELD = '<p class="inhalt">Suche</p><input #feld aria-label="Suche" />';
const late = (ref, type, call) =>
  `private ${ref} = viewChild<ElementRef<${type}>>('${ref}'); public constructor() { setTimeout(() => this.${ref}()?.nativeElement.${call}(), 800); }`;

for (const { name, files, id, row, sourceOf } of PRODUCTS)
  test(`${name}: pages that ask for the focus leave every letter in the chat`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { page, product, canvas, pick, errors } = app;
    await pick(row);
    const chat = page.locator('textarea').first();
    await chat.click();
    const plain = (html, source) => ({ files: { html, css, 'component.ts': sourceOf(source) } });
    const round = {
      feld: plain(FIELD, late('feld', 'HTMLInputElement', 'focus')),
      fenster: plain(`<dialog #fenster>${FIELD}</dialog>`, late('fenster', 'HTMLDialogElement', 'showModal')),
    };
    await writeRound(product, `${id}-round-1`, round);
    let isShown = false;
    const shown = roundShown(app, { id, alternatives: Object.keys(round), devices: BOTH }).finally(
      () => (isShown = true),
    );
    let typed = '';
    for (let left = 30; left > 0; left -= isShown ? 1 : 0) {
      const letter = 'abcdefghij'[typed.length % 10];
      await page.keyboard.type(letter);
      typed += letter;
      await page.waitForTimeout(100);
    }
    await shown;
    assert.equal(await canvas().getByLabel('Suche').count(), 4, 'every variant shows its field');
    assert.equal(await chat.inputValue(), typed);
    assert.deepEqual(errors, []);
  });
