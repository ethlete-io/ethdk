import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, element, openProduct, squeezed } from './fixtures/split-canvas.mjs';

const PAGE = 'pages/start/page';
const surface = (id, text) =>
  `<div etOverlay mode="modal" role="dialog"><button id="${id}" et-button type="button" etOverlayTrigger>${id}</button><ng-template etOverlaySurface><p class="inhalt">{{ ${text} }}</p></ng-template></div>`;

/** An overlay that no template of the page holds: the class of the page opens it. */
const openedByClass = (template, source) =>
  `import { Component } from '@angular/core';
import { createOverlayOpener, defineOverlay, dialogOverlayStrategy } from '@ethlete/components';
@Component({ selector: 'app-hinweis', template: '${template}' })
class Hinweis {}
${source.replace('{', '{ private hinweis = createOverlayOpener(defineOverlay({ component: Hinweis, strategies: dialogOverlayStrategy() })); protected zeige() { this.hinweis.open(); }')}`;

const PRODUCTS = {
  tischlerei: {
    files: {
      [`${PAGE}.html`]: `<header data-section="kopf" data-name="Kopf"><h1>Holz nach Maß</h1><button id="hilfe" type="button" (click)="zeige()">Hilfe</button></header>
<section studio-element-anfrage data-section="anfrage" data-name="Anfrage" [ort]="ort()"></section>
@if (gesendet()) {<p data-section="dank" data-name="Dank">Danke, bis bald</p>}
<footer data-section="fuss" data-name="Fuss">${surface('Rufen', "'Telefon ' + ort()")}</footer>`,
      [`${PAGE}.css`]: 'h1, p { padding: 24px; }',
      [`${PAGE}.component.ts`]: openedByClass(
        '<p>Wir rufen an</p>',
        "export class Seite { protected gesendet = signal(false); protected ort = signal('Werkstatt'); }",
      ),
      ...element('anfrage', {
        name: 'Anfrage',
        tag: 'section',
        html: '<p>{{ ort() }}: {{ holz() }}</p><ul>@for (m of muster(); track m) {<li><b>{{ m }}</b></li>}</ul>@if (offen()) {<div><p>Tiefe in cm</p><i>Breite</i></div>}<button id="masse" type="button" (click)="offen.set(true)">Angaben</button>',
        css: ':host { display: block; padding: 32px; }',
        source:
          "export class Anfrage { public ort = input.required<string>(); protected holz = signal('Eiche'); protected muster = signal(['Rund', 'Glatt']); protected offen = signal(false); }",
      }),
      [`${PAGE}.drawings.html`]: `<page data-drawing="Text"><section studio-element-anfrage [holz]="'Esche'"></section></page>
<page data-drawing="Schleife"><section studio-element-anfrage [muster]="['Neu', 'Rund', 'Glatt']"></section></page>
<page data-drawing="Block im Teil" data-press="masse"></page>
<page data-drawing="Block der Seite" [gesendet]="true"></page>
<page data-drawing="Darueber" data-press="Rufen"></page>
<page data-drawing="Klasse" data-press="hilfe"></page>
<page data-drawing="Alles" [gesendet]="true" [ort]="'Hof'" data-press="masse"><section studio-element-anfrage [holz]="'Esche'"></section></page>`,
    },
    rows: [
      '1 Kopf',
      '2 Holz nach Maß',
      '2 Hilfe',
      '3 Wir rufen an',
      '1 Anfrage',
      '2 Werkstatt: Eiche',
      '2 Rund',
      '2 Glatt',
      '2 Angaben',
      '3 Tiefe in cm',
      '4 Breite',
      '2 Neu',
      '1 Dank',
      '2 Danke, bis bald',
      '1 Fuss',
      '2 Rufen',
      '3 Telefon Werkstatt',
    ],
    leads: {
      'Wir rufen an': 'klasse',
      'Telefon Werkstatt': 'darueber',
      'Tiefe in cm': 'block-im-teil',
      'Danke, bis bald': 'block-der-seite',
      Neu: 'schleife',
      Dank: 'block-der-seite',
    },
    context: /› Dank$/u,
  },
  lagerleitstand: {
    files: {
      [`${PAGE}.html`]: `<main data-section="halle" data-name="Halle"><h2>Halle {{ halle() }}</h2><button id="melden" type="button" (click)="zeige()">Melden</button><table>@for (tor of tore(); track tor.nr) {<tr><td>Tor {{ tor.nr }}</td>@if (tor.warnt) {<td><em>Klemmt</em></td>}</tr>} @empty {<tr><td>Kein Tor frei</td></tr>}</table></main>
@if (sperre()) {<aside><strong>Halle gesperrt</strong><span>bis 6 Uhr</span></aside>} @else {<aside><strong>Halle offen</strong></aside>}
<footer studio-element-schicht data-section="schicht" data-name="Schicht"></footer>`,
      [`${PAGE}.css`]: 'main { padding: 32px; }',
      [`${PAGE}.component.ts`]: openedByClass(
        '<h3>Schaden</h3><p>An die Leitung</p>',
        "export class Seite { protected halle = signal('Nord'); protected sperre = signal(false); protected tore = signal([{ nr: 1, warnt: false }, { nr: 2, warnt: false }]); }",
      ),
      ...element('schicht', {
        name: 'Schicht',
        tag: 'footer',
        html: `Schicht {{ name() }} @if (plan()) {<ol><li>Kran</li><li>Rampe</li></ol>} ${surface('Tauschen', "'Mit ' + name()")}`,
        css: ':host { display: block; padding: 32px; }',
        source: "export class Schicht { protected name = signal('früh'); protected plan = signal(false); }",
      }),
      [`${PAGE}.drawings.html`]: `<page data-drawing="Text" [halle]="'Süd'"></page>
<page data-drawing="Schleife" [tore]="[{ nr: 3, warnt: false }, { nr: 1, warnt: true }, { nr: 2, warnt: false }]"></page>
<page data-drawing="Block im Teil"><footer studio-element-schicht [plan]="true"></footer></page>
<page data-drawing="Block der Seite" [sperre]="true"></page>
<page data-drawing="Darueber" data-press="Tauschen"></page>
<page data-drawing="Klasse" data-press="melden"></page>
<page data-drawing="Leer" [tore]="[]"></page>`,
    },
    rows: [
      '1 Halle',
      '2 Halle Nord',
      '2 Melden',
      '3 Schaden',
      '4 An die Leitung',
      '2 Tor 1',
      '2 Tor 2',
      '2 Tor 3',
      '2 Klemmt',
      '2 Kein Tor frei',
      '1 Schicht',
      '2 Schicht früh',
      '2 Tauschen',
      '3 Mit früh',
      '2 Kran',
      '3 Rampe',
      '1 Halle gesperrt',
      '2 bis 6 Uhr',
    ],
    leads: {
      'An die Leitung': 'klasse',
      'Kein Tor frei': 'leer',
      'Tor 3': 'schleife',
      Kran: 'block-im-teil',
      'Mit früh': 'darueber',
      'bis 6 Uhr': 'block-der-seite',
    },
    context: /^(?!.*›)/u,
  },
};

for (const [name, { files, rows: wanted, leads, context }] of Object.entries(PRODUCTS))
  test(`${name}: what only a condition shows has one row, and the row leads there`, { timeout: 300_000 }, async (t) => {
    const { page, canvas, shot } = await openProduct(t, files);
    const outline = page.locator('et-tree[aria-label="Aufbau"]');
    const closed = outline.locator('.et-tree-node[aria-expanded="false"] .et-tree-node-chevron');
    const rows = async () => {
      if (await closed.count())
        await closed
          .first()
          .click({ timeout: 1_000 })
          .catch(() => null);

      return outline
        .locator('[role="treeitem"]')
        .evaluateAll((items) =>
          items.map(
            (item) => `${item.getAttribute('aria-level')} ${item.querySelector('.et-tree-node-label').innerText}`,
          ),
        );
    };
    const isInView = async (frameId) => {
      const chip = await page.locator(`[data-chip="${frameId}"]`).boundingBox();
      const shown = await (await canvas().frameElement()).boundingBox();

      return !!chip && !!shown && chip.y >= shown.y && chip.y < shown.y + shown.height / 4;
    };
    await waitFor(async () => (await canvas().locator('[data-ready]').count()) >= 14, 'the frames', 90_000);
    for (const device of BOTH) {
      if (device === 'phone') {
        await page.getByRole('button', { name: 'Einpassen' }).click();
        await page.waitForTimeout(800);
        const box = await canvas().locator('[data-frame-box="page:phone"] [data-section]').first().boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      }
      let last;
      await waitFor(
        async () => JSON.stringify((last = (await rows()).map(squeezed))) === JSON.stringify(wanted),
        `the rows on ${device}`,
        60_000,
      ).catch(() => assert.deepEqual(last, wanted, device));
      await shot(`opened-rows-${name}-${device}`);
      for (const [label, drawing] of Object.entries(leads)) {
        await outline
          .locator('.et-tree-node-label')
          .filter({ has: page.locator(`[title="${label}"]`) })
          .first()
          .click();
        await waitFor(() => isInView(`page-drawing-${drawing}:desktop`), `${label} leads to ${drawing}`, 20_000);
        await waitFor(
          async () =>
            (await outline.locator('[aria-selected="true"] .et-tree-node-label').allInnerTexts())
              .map(squeezed)
              .join() === label,
          `only the row ${label} is marked`,
          20_000,
        );
        const named = Object.values(files)
          .flatMap((text) => [...text.matchAll(/data-drawing="([^"]+)"/gu)])
          .find(([, called]) => called.toLowerCase().replaceAll(' ', '-') === drawing)[1];
        await waitFor(
          async () => (await page.getByText(/^Im Kontext:/u).allInnerTexts()).join(' ').includes(`„${named}“`),
          `${label} marks „${named}“`,
          20_000,
        );
      }
      await waitFor(
        async () => context.test((await page.getByText(/^Im Kontext:/u).allInnerTexts()).join(' ')),
        'the last row marks where it stands',
        20_000,
      );
      await page.waitForTimeout(400);
      await shot(`opened-rows-${name}-${device}-led`);
    }
  });
