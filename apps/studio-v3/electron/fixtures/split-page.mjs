import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { dataMemberOf } from '../../src/app/free-section.ts';

const FILES = {
  'pages/start/page.json': '{ "free": true, "split": true }',
  'pages/start/page.html':
    '<section studio-element-liste class="liste" data-section="liste" data-name="Liste" [titel]="titel"></section>',
  'pages/start/page.css': ':root { --rand: 12px; }',
  'pages/start/page.component.ts': "export class Seite { protected readonly titel = 'Neu'; }",
  'elements/liste/liste.json': '{ "name": "Liste", "page": "start", "tag": "section" }',
  'elements/liste/liste.html':
    '<h2 class="titel">{{ titel() }}</h2><ul>@for (name of namen; track name) {<li studio-component-karte [name]="name"></li>}</ul>',
  'elements/liste/liste.css': ':host { display: block; padding: var(--rand); } .titel { color: rgb(0, 200, 0); }',
  'elements/liste/liste.component.ts':
    "export class Liste { public titel = input.required<string>(); protected readonly namen = ['Eins', 'Zwei']; }",
  'components/karte/karte.json': '{ "name": "Karte", "tag": "li" }',
  'components/karte/karte.html': '<b class="karte">{{ name() }}</b>',
  'components/karte/karte.css': '.karte { color: rgb(200, 0, 0); }',
  'components/karte/karte.component.ts': 'export class Karte { public name = input.required<string>(); }',
};

/** Writes a split start page over `product`: one element that places a component twice, values passed as inputs. */
export const writeSplitPage = async (product, files = {}) => {
  await rm(join(product, 'pages', 'start'), { recursive: true, force: true });
  for (const [path, text] of Object.entries({ ...FILES, ...files })) {
    await mkdir(dirname(join(product, path)), { recursive: true });
    await writeFile(join(product, path), text);
  }
};

const media = (asset, purpose) =>
  `<studio-media kind="image" asset="${asset}" purpose="${purpose}" aspect="4:3"></studio-media>`;
const rows = (set) =>
  `<div>@for (one of ${dataMemberOf(set)}(); track $index) {<article>{{ one.titel }}<studio-media kind="image" [asset]="one.bild" purpose="Zeile" aspect="1:1"></studio-media></article>}</div>`;
const dataSet = (name, bild) =>
  JSON.stringify({ name, fields: { titel: 'Titel', bild: 'Bild' }, images: ['bild'], rows: [{ titel: name, bild }] });
const partsFile = (id) => JSON.stringify({ parts: { [id]: { kind: 'button', appearance: { variant: 'filled' } } } });
const button = (id) => `<studio-part ref="${id}">Los</studio-part>`;
const kachel = (id, html) => ({
  [`components/${id}/${id}.json`]: '{ "name": "Kachel", "tag": "div" }',
  [`components/${id}/${id}.html`]: html,
});
const block = (id, html) => ({
  [`elements/${id}/${id}.json`]: '{ "name": "Block", "page": "start", "tag": "section" }',
  [`elements/${id}/${id}.html`]: html,
});
const pageOfProduct = (split, html) => ({
  'pages/start/page.json': JSON.stringify({ free: true, ...(split ? { split } : {}) }),
  'pages/start/page.html': html,
});

/** Two products, each as one page and split into Bausteine: the split one holds its part, images and data set in Bausteine only. `image` is one that only a nested Baustein uses. */
export const PRODUCTS = [
  {
    name: 'shop',
    image: 'angebot-siegel',
    files: { 'parts.json': partsFile('kaufen'), 'data/waren.json': dataSet('Waren', 'ware-eins') },
    whole: pageOfProduct(
      false,
      `<section data-section="regal" data-name="Regal">${media('regal-kopf', 'Kopf')}${rows('waren')}<div>${media('angebot-siegel', 'Siegel')}${button('kaufen')}</div></section>`,
    ),
    split: {
      ...pageOfProduct(true, '<section studio-element-regal data-section="regal" data-name="Regal"></section>'),
      ...block('regal', `${media('regal-kopf', 'Kopf')}${rows('waren')}<div studio-component-angebot></div>`),
      ...kachel('angebot', `${media('angebot-siegel', 'Siegel')}${button('kaufen')}`),
    },
  },
  {
    name: 'club',
    image: 'wappen',
    files: { 'parts.json': partsFile('beitreten'), 'data/termine.json': dataSet('Termine', 'halle') },
    whole: pageOfProduct(
      false,
      `<section data-section="kalender" data-name="Kalender">${rows('termine')}<div>${media('wappen', 'Wappen')}${button('beitreten')}</div></section>`,
    ),
    split: {
      ...pageOfProduct(true, '<section studio-element-kalender data-section="kalender" data-name="Kalender"></section>'),
      ...block('kalender', `${rows('termine')}<div studio-component-verein></div>`),
      ...kachel('verein', `${media('wappen', 'Wappen')}${button('beitreten')}`),
    },
  },
];
