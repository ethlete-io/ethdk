import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { grownPageOf, laterSectionOf } from './fixtures/later-section.mjs';
import { splitPixelsOf } from './fixtures/split-pixels.mjs';
import { splitComponentFilesOf } from './split-components.mjs';
import { partKindsOf } from './studio-part-markup.mjs';

const PAGES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'split-pages');
const SECTIONS = { lagerleitstand: 'kennzahlen', tischlerei: 'fragen' };
const componentsIn = (html) => [...html.matchAll(/ studio-component-([\w-]+)/gu)].map(([, id]) => id);

/** The page with one more piece at the end of the first place that the known component `id` has in the later section. */
const withPiece = (page, name, className) => {
  const from = page.html.indexOf(`data-section="${name}-neu"`);
  const at = page.html.indexOf('>', page.html.indexOf(`class="${className}`, from)) + 1;

  return {
    ...page,
    html: `${page.html.slice(0, at)}<em class="neu-marke">Neu</em>${page.html.slice(at)}`,
    css: `${page.css}\n.neu-marke { display: block; padding: 4px; color: rgb(200 30 30); }\n@media (min-width: 900px) { .neu-marke { padding: 9px; } }\n`,
  };
};

test(
  'a section made later takes the components of the product and looks as on the page split at once',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-split-known-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const base = join(checkedInCase, '.ethlete/design/tomflix');
    const pages = [];
    for (const [id, name] of Object.entries(SECTIONS)) {
      const product = join(dir, id);
      await cp(join(PAGES, id), product, { recursive: true });
      await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
      await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
      const html = join(product, 'pages/start/layouts-round-1/seite.html');
      const read = (type) => readFile(html.replace(/html$/u, type), 'utf8');
      const source = { html: await read('html'), css: await read('css'), source: await read('component.ts') };
      const options = { kindOf: partKindsOf(product) };
      const page = grownPageOf(source, name);
      const wideProduct = join(dir, `${id}-wide`);
      await cp(product, wideProduct, { recursive: true });
      await writeFile(html, page.html);
      const once = splitComponentFilesOf(page, options);
      const { files, second } = laterSectionOf(page, `${name}-neu`, options);
      const path = `elements/${name}-neu/${name}-neu.html`;
      const placed = componentsIn(files[path]);
      assert.ok(placed.length > 1, `${id}: ${placed}`);
      assert.deepEqual(placed, componentsIn(once.files[path]), id);
      assert.deepEqual(second.components, [], id);
      pages.push(
        { id: `${id} at once`, html, product, files: once.files },
        { id: `${id} later`, html, product, files },
      );

      const known = laterSectionOf(page, `${name}-neu`, options).first.components;
      const wanted = known.find((one) => placed.includes(one.id) && one.key.includes('.'));
      const wide = withPiece(page, name, wanted.key.split('.').at(-1));
      const wideHtml = join(wideProduct, 'pages/start/layouts-round-1/seite.html');
      await writeFile(wideHtml, wide.html);
      await writeFile(wideHtml.replace(/html$/u, 'css'), wide.css);
      const later = laterSectionOf(wide, `${name}-neu`, options);
      assert.deepEqual(later.second.components, [], id);
      assert.ok(
        later.second.widened.some((one) => one.id === wanted.id),
        id,
      );
      assert.deepEqual(componentsIn(later.files[path]), placed, id);
      pages.push({ id: `${id} wider`, html: wideHtml, product: wideProduct, files: later.files });
    }
    const pixels = {};
    for await (const { id, error, devices } of splitPixelsOf(pages, { change: (_, page) => page.files }))
      pixels[id] = error ?? [devices.desktop, devices.phone].map((one) => one.size ?? one.pixels);
    assert.deepEqual(pixels, Object.fromEntries(pages.map(({ id }) => [id, [0, 0]])));
  },
);
