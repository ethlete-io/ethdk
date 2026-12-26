import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, element, openProduct, squeezed } from './fixtures/split-canvas.mjs';

const PAGE = 'pages/start/page';
const PRODUCTS = {
  tischlerei: {
    files: {
      [`${PAGE}.html`]: `<header data-section="kopf" data-name="Kopf"><h1>Holz nach Maß</h1></header>
<section studio-element-anfrage data-section="anfrage" data-name="Anfrage" [ort]="ort()"></section>
@if (gesendet()) {<p data-section="dank" data-name="Dank">Danke, bis bald</p>}`,
      [`${PAGE}.css`]: 'body { background: rgb(250, 244, 232); color: rgb(38, 30, 24); } h1, p { padding: 24px; }',
      [`${PAGE}.component.ts`]:
        "export class Seite { protected gesendet = signal(false); protected ort = signal('Werkstatt'); }",
      ...element('anfrage', {
        name: 'Anfrage',
        tag: 'section',
        html: '<p>{{ ort() }}: {{ holz() }}</p>@if (offen()) {<p>Tiefe in cm</p>}<button id="masse" type="button" (click)="offen.set(true)">Angaben</button>',
        css: ':host { display: block; padding: 32px; font-size: 24px; background: rgb(226, 206, 170); }',
        source:
          "export class Anfrage { public ort = input.required<string>(); protected holz = signal('Eiche'); protected offen = signal(false); }",
      }),
      [`${PAGE}.drawings.html`]: `<page data-drawing="Gesendet" [gesendet]="true" [ort]="'Hof'"></page>
<page data-drawing="Esche, offen" data-press="masse"><section studio-element-anfrage [holz]="'Esche'"></section></page>`,
    },
    drawn: {
      page: 'Holz nach Maß Werkstatt: Eiche Angaben',
      gesendet: 'Holz nach Maß Hof: Eiche Angaben Danke, bis bald',
      'esche-offen': 'Holz nach Maß Werkstatt: Esche Tiefe in cm Angaben',
    },
    names: ['Gesendet', 'Esche, offen'],
    markup: ['Holz nach', 'Möbel nach', 'Holz nach', 'Möbel nach'],
    source: ['elements/anfrage/anfrage.component.ts', "signal('Eiche')", "signal('Buche')", 'Eiche', 'Buche'],
    broken: ['[gesendet]="true"', '[verschickt]="true"', 'gesendet', 'verschickt'],
  },
  lagerleitstand: {
    files: {
      [`${PAGE}.html`]: `<main data-section="halle" data-name="Halle"><h2>Halle {{ halle() }}</h2>@for (tor of tore(); track tor) {<div>Tor {{ tor }}</div>} @empty {<div>Kein Tor frei</div>}</main>
<footer studio-element-schicht data-section="schicht" data-name="Schicht"></footer>`,
      [`${PAGE}.css`]:
        'body { background: rgb(16, 22, 30); color: rgb(220, 230, 240); } main { padding: 32px; } h2 { font-size: 32px; }',
      [`${PAGE}.component.ts`]:
        "export class Seite { protected halle = signal('Nord'); protected tore = signal([1, 2]); }",
      ...element('schicht', {
        name: 'Schicht',
        tag: 'footer',
        html: 'Schicht {{ name() }}',
        css: ':host { display: block; padding: 32px; background: rgb(40, 60, 80); }',
        source: "export class Schicht { protected name = signal('früh'); }",
      }),
      [`${PAGE}.drawings.html`]: `<page data-drawing="Nichts frei" [tore]="[]"></page>
<page data-drawing="Süd, nachts" [halle]="'Süd'"><footer studio-element-schicht [name]="'nachts'"></footer></page>`,
    },
    drawn: {
      page: 'Halle Nord Tor 1 Tor 2 Schicht früh',
      'nichts-frei': 'Halle Nord Kein Tor frei Schicht früh',
      'sued-nachts': 'Halle Süd Tor 1 Tor 2 Schicht nachts',
    },
    names: ['Nichts frei', 'Süd, nachts'],
    markup: ['Halle {{', 'Lager {{', 'Halle', 'Lager'],
    source: [`${PAGE}.component.ts`, 'signal([1, 2])', 'signal([1, 3])', 'Tor 2', 'Tor 3'],
    broken: ['[tore]="[]"', '[rampen]="[]"', 'nichts-frei', 'rampen'],
  },
};

const isInView = async ({ page, canvas }, frameId) => {
  const chip = await page.locator(`[data-chip="${frameId}"]`).boundingBox();
  const shown = await (await canvas().frameElement()).boundingBox();

  return !!chip && !!shown && chip.y >= shown.y && chip.y < shown.y + shown.height / 4;
};

for (const [name, { files, drawn, names, markup, source, broken }] of Object.entries(PRODUCTS)) {
  test(`${name}: the page stands in each of its conditions below itself and takes every change`, async (t) => {
    const { page, product, canvas, shot } = await openProduct(t, files);
    const idOf = (id, device) => (id === 'page' ? `page:${device}` : `page-drawing-${id}:${device}`);
    const textsNow = async () => {
      const shown = await canvas()
        .locator('et-design-component-site[data-frame-id]')
        .evaluateAll((sites) =>
          sites.map((site) => {
            const error = site.querySelector('[data-design-error]')?.textContent;

            return [
              site.dataset.frameId,
              error ? `Fehler: ${error}` : (site.querySelector('[data-design-host]')?.innerText ?? ''),
            ];
          }),
        );

      return Object.fromEntries(shown.map(([id, text]) => [id, squeezed(text)]));
    };
    const stands = async (texts, what) => {
      const wanted = Object.fromEntries(
        Object.entries(texts).flatMap(([id, text]) => BOTH.map((device) => [idOf(id, device), text])),
      );
      let last = {};
      const isThere = async () => {
        last = await textsNow();

        return Object.entries(wanted).every(([id, text]) => last[id] === text);
      };
      await waitFor(isThere, what, 60_000).catch(() => assert.deepEqual(last, wanted, what));
    };
    const edit = async (file, [from, to]) => {
      const text = await readFile(join(product, file), 'utf8');
      assert.ok(text.includes(from), `${file}: ${from}`);
      await writeFile(join(product, file), text.replace(from, to));
    };
    const changed = (texts, [from, to]) =>
      Object.fromEntries(Object.entries(texts).map(([id, text]) => [id, text.replace(from, to)]));

    await stands(drawn, 'the conditions');
    const tops = await Promise.all(
      Object.keys(drawn).map((id) =>
        canvas()
          .locator(`[data-frame-box="${idOf(id, 'desktop')}"]`)
          .evaluate((box) => box.getBoundingClientRect().top),
      ),
    );
    assert.deepEqual(
      tops,
      [...new Set(tops)].sort((a, b) => a - b),
      'below each other, in order',
    );
    for (const one of names) assert.ok(await page.getByText(one, { exact: true }).first().isVisible(), one);
    await shot(`page-drawings-${name}`);

    await edit(`${PAGE}.html`, markup.slice(0, 2));
    const relabelled = changed(drawn, markup.slice(2));
    await stands(relabelled, 'after the markup');
    await edit(source[0], source.slice(1, 3));
    const rewritten = changed(relabelled, source.slice(3));
    await stands(rewritten, 'after the class');

    const [good, bad, id, member] = broken;
    await edit(`${PAGE}.drawings.html`, [good, bad]);
    await stands({ ...rewritten, [id]: `Fehler: Nicht zu setzen: ${member} (Seite)` }, 'an unknown member');
  });

  test(`${name}: a condition is opened on the left and runs in the prototype`, async (t) => {
    const { page, product, canvas, shot } = await openProduct(t, files);
    const [, second] = names;
    const id = Object.keys(drawn)[2];
    const pages = page.locator('et-tree[aria-label="Seiten"]');
    const marked = () => pages.locator('[aria-selected="true"] .et-tree-node-label').allInnerTexts();
    const labels = async () => (await pages.locator('.et-tree-node-label').allInnerTexts()).map(squeezed);
    const isMarked = (label) => async () => (await marked()).map(squeezed).join() === label;
    const frame = canvas().locator(`[data-frame-box="page-drawing-${id}:desktop"]`);
    await waitFor(() => frame.locator('[data-ready]').count(), 'the frames', 60_000);
    const [before] = await labels();
    await pages.locator('[aria-expanded="false"]').first().focus();
    await page.keyboard.press('ArrowRight');
    await waitFor(async () => (await labels()).length === 3, 'the page unfolds', 20_000);
    assert.deepEqual(await labels(), [before, ...names]);

    await pages.locator('.et-tree-node-label').filter({ hasText: second }).click();
    await waitFor(isMarked(second), 'the row is marked', 20_000);
    await waitFor(
      () => isInView({ page, canvas }, `page-drawing-${id}:desktop`),
      'its name and the top of its frame are in view',
      20_000,
    );
    await page.waitForTimeout(800);
    await shot(`page-drawings-row-${name}`);

    const button = page.getByRole('button', { name: 'Prototyp', exact: true });
    const screen = canvas().locator('[data-screen] [data-design-host]');
    const runs = async (text, what) => {
      let last = '';
      await waitFor(async () => (last = squeezed(await screen.innerText())) === text, what, 20_000).catch(() =>
        assert.equal(last, text, what),
      );
    };
    await button.click();
    await runs(drawn[id], 'the prototype starts in the condition');
    await page.getByRole('button', { name: 'Smartphone' }).click();
    await runs(drawn[id], 'also on the phone');
    await button.click();

    const file = join(product, `${PAGE}.drawings.html`);
    const text = await readFile(file, 'utf8');
    await writeFile(file, text.split('\n')[0]);
    await waitFor(async () => (await labels()).length === 2, 'no dead row', 20_000);
    await waitFor(isMarked(before), 'the page is marked', 20_000);
    await button.click();
    await runs(drawn.page, 'the prototype starts as the page');
  });

  test(`${name}: a condition of another page opens that page and stands in view`, async (t) => {
    const { page, canvas, shot } = await openProduct(t, {
      ...files,
      'pages/team/page.json': JSON.stringify({ free: true, name: 'Team', split: true }),
      'pages/team/content.html': '<section data-section="leute" data-name="Leute"><h1>{{ wort() }}</h1></section>',
      'pages/team/content.css': '',
      'pages/team/content.component.ts': "export class Seite { protected wort = signal('Alle da'); }",
      'pages/team/content.drawings.html': `<page data-drawing="Einer fehlt" [wort]="'Einer fehlt noch'"></page>
<page data-drawing="Niemand da" [wort]="'Heute frei'"></page>`,
    });
    const pages = page.locator('et-tree[aria-label="Seiten"]');
    const row = (label) => pages.locator('.et-tree-node-label').filter({ hasText: label });
    await waitFor(() => canvas().locator('[data-ready]').count(), 'the start page', 60_000);
    await pages
      .locator('[role="treeitem"]')
      .filter({ has: page.getByText('Team', { exact: true }) })
      .focus();
    await page.keyboard.press('ArrowRight');
    await waitFor(() => row('Niemand da').count(), 'the page unfolds', 20_000);
    await row('Niemand da').click();
    const site = canvas().locator('[data-frame-id="page-drawing-niemand-da:desktop"] [data-design-host]');
    await waitFor(
      async () => (await site.count()) && squeezed(await site.innerText()) === 'Heute frei',
      'it is drawn',
      30_000,
    );
    await waitFor(() => isInView({ page, canvas }, 'page-drawing-niemand-da:desktop'), 'it is in view', 20_000);
    await page.waitForTimeout(800);
    assert.ok(await isInView({ page, canvas }, 'page-drawing-niemand-da:desktop'), 'it stays in view');
    const marked = await pages.locator('[aria-selected="true"] .et-tree-node-label').allInnerTexts();
    assert.deepEqual(marked.map(squeezed), ['Niemand da']);
    await shot(`page-drawings-other-page-${name}`);
  });
}
