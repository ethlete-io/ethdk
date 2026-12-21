import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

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
