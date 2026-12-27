import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { splitPixelsOf } from './fixtures/split-pixels.mjs';
import { splitComponentFilesOf } from './split-components.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const CASES = {
  lagerleitstand: {
    from: 'kennzahlen',
    to: 'stand',
    part: '<div data-component="Zonensuche" style="min-width: 320px"><b>Zone</b><i>oder Tor</i><input class="wort" [value]="wort()" (input)="wort.set($any($event.target).value)"><et-form-field><et-label>Suche</et-label><et-input [(value)]="wort"></et-input></et-form-field></div>',
  },
  tischlerei: {
    from: 'leistungen',
    to: 'fuss',
    part: '<form data-component="Holzwahl" class="p-4" (submit)="$event.preventDefault()"><et-form-field fill="filled"><et-label>Holz</et-label><et-input [(value)]="wort"></et-input></et-form-field><p>Eiche oder Esche</p></form>',
  },
};
const LIST =
  '<p class="treffer">@for (one of ["Eiche", "Esche", "Tor 4"]; track one) {@if (one.toLowerCase().includes(wort().toLowerCase())) {<b>{{ one }}</b>}}</p>';

const withEnd = (html, id, text) => {
  const tag = id === 'stand' || id === 'fuss' ? '</footer>' : '</section>';
  const at = html.indexOf(tag, html.indexOf(`data-section="${id}"`));

  return `${html.slice(0, at)}${text}${html.slice(at)}`;
};

test(
  'typing in a cut component filters another section, and the page looks the same',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-split-two-way-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const base = join(checkedInCase, '.ethlete/design/tomflix');
    const pages = [];
    for (const [id, { from, to, part }] of Object.entries(CASES)) {
      const product = join(dir, id);
      await cp(join(PAGES, id), product, { recursive: true });
      await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
      await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
      const path = (type) => join(product, `pages/start/layouts-round-1/seite.${type}`);
      const read = (type) => readFile(path(type), 'utf8');
      const html = withEnd(withEnd(await read('html'), from, part), to, LIST);
      const source = (await read('component.ts')).replace('class Seite {', "class Seite {\n  wort = signal('');");
      await writeFile(path('html'), html);
      await writeFile(path('component.ts'), source);
      const { files, refused } = splitComponentFilesOf({ html, css: await read('css'), source });
      assert.deepEqual(
        refused.filter(({ mark }) => mark),
        [],
      );
      assert.match(Object.values(files).join('\n'), /studio-component-(?:zonensuche|holzwahl)[^>]*\[\(\w+\)\]="wort"/u);
      pages.push({ id, html: path('html'), product, files });
    }
    const options = { change: (_, page) => page.files };
    const typed = {};
    const act = async (_, frame) => {
      const field = frame.locator('et-input input').last();
      await field.fill('eS');
      await frame
        .locator('.treffer')
        .filter({ hasText: /^\s*Esche\s*$/u })
        .waitFor({ timeout: 15_000 });

      return field.inputValue();
    };
    for await (const { id, error, acted } of splitPixelsOf(pages, { ...options, act })) typed[id] = error ?? acted;
    assert.deepEqual(typed, Object.fromEntries(pages.map(({ id }) => [id, { whole: 'eS', split: 'eS' }])));
    const pixels = {};
    for await (const { id, error, devices } of splitPixelsOf(pages, { ...options, shotDir: process.env.SHOT_DIR }))
      pixels[id] = error ?? [devices.desktop, devices.phone].map((one) => one.size ?? one.pixels);
    assert.deepEqual(pixels, Object.fromEntries(pages.map(({ id }) => [id, [0, 0]])));
  },
);
