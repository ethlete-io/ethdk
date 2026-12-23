import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { emptyPiecesOf, LOOK, PLAIN_PLACES, withLastSection } from './fixtures/empty-pieces.mjs';
import { PICKS, writeFiles, writeSectionPick } from './fixtures/section-pick.mjs';
import { splitPixelsOf } from './fixtures/split-pixels.mjs';
import { startStateOf } from './product-state.mjs';

const splitFilesIn = async (product) => {
  const paths = (await readdir(product, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(product.length + 1))
    .filter((path) => /^(?:elements|components)\/|^pages\/start\/page\./u.test(path));

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(product, path), 'utf8')])),
  );
};

test(
  'a page with a picked section looks as if it was never split, also where the pick widened a component',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-section-pick-e2e-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const base = join(checkedInCase, '.ethlete/design/tomflix');
    const pages = [];
    for (const one of PICKS)
      for (const id of ['like', 'wide']) {
        const product = join(dir, `${one.name}-${id}`, '.ethlete', 'design', 'produkt-a');
        await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
        await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
        const { pages: whole, placedBy } = await writeSectionPick(product, one);
        await startStateOf(product);
        await adoptOption(product, {
          step: 'startseite',
          section: 'new-sections',
          round: 1,
          id,
          pageId: 'start',
          after: true,
        });
        await startStateOf(product);
        const files = await splitFilesIn(product);
        assert.match(files['elements/dazu/dazu.html'], new RegExp(`studio-component-${one.piece}[ >]`, 'u'));
        // A new section has a bare tag; here it stands where the whole page has it, so only the split can differ.
        files['pages/start/page.html'] = files['pages/start/page.html'].replace(
          ' studio-element-dazu',
          () => ` studio-element-dazu${placedBy}`,
        );
        const { html, css, source } = whole[id];
        await writeFiles(join(dir, `${one.name}-${id}`), {
          'whole/seite.html': html,
          'whole/seite.css': css,
          'whole/seite.component.ts': source,
        });
        pages.push({
          id: `${one.name} ${id}`,
          html: join(dir, `${one.name}-${id}`, 'whole/seite.html'),
          product,
          files,
        });
      }
    const pixels = {};
    for await (const { id, error, devices } of splitPixelsOf(pages, {
      change: (_, page) => page.files,
      shotDir: process.env.SHOT_DIR,
    }))
      pixels[id] = error ?? [devices.desktop, devices.phone].map((one) => one.size ?? one.pixels);
    assert.deepEqual(pixels, Object.fromEntries(pages.map(({ id }) => [id, [0, 0]])));
  },
);

test(
  'a page looks the same with a component that draws nothing and after a pick took it away',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-draws-nothing-e2e-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const base = join(checkedInCase, '.ethlete/design/tomflix');
    const pages = [];
    for (const one of PICKS) {
      const product = join(dir, one.name, '.ethlete', 'design', 'produkt-a');
      await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
      await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
      const { pages: whole, placedBy } = await writeSectionPick(product, one);
      const read = (path) => readFile(join(product, path), 'utf8');
      await writeFiles(product, {
        ...emptyPiecesOf(await read('pages/start/page.html')),
        'pages/start/page.css': `${await read('pages/start/page.css')}\n${LOOK}`,
      });
      await startStateOf(product);
      const before = await splitFilesIn(product);
      await adoptOption(product, {
        step: 'startseite',
        section: 'new-sections',
        round: 1,
        id: 'like',
        pageId: 'start',
        after: true,
      });
      await startStateOf(product);
      const gone = await splitFilesIn(product);
      gone['pages/start/page.html'] = gone['pages/start/page.html'].replace(
        ' studio-element-dazu',
        () => ` studio-element-dazu${placedBy}`,
      );
      assert.ok(!Object.keys(gone).some((path) => path.startsWith('components/leer/')));
      const own = Object.entries(before).filter(([path]) => /^components\/(?:leer|huelle)\//u.test(path));
      const [tag] = /<span studio-component-leer[^>]*><\/span>/u.exec(before['pages/start/page.html']);
      const kept = {
        ...gone,
        ...Object.fromEntries(own),
        'pages/start/page.html': gone['pages/start/page.html'].replace('<span class="schleier"></span>', () => tag),
      };
      const html = join(dir, one.name, 'whole/seite.html');
      await writeFiles(join(dir, one.name, 'whole'), {
        'seite.html': withLastSection(whole.like.html, PLAIN_PLACES),
        'seite.css': `${whole.like.css}\n${LOOK}`,
        'seite.component.ts': whole.like.source,
      });
      pages.push({ id: `${one.name} before`, html, product, files: kept });
      pages.push({ id: `${one.name} after`, html, product, files: gone });
    }
    const pixels = {};
    for await (const { id, error, devices } of splitPixelsOf(pages, {
      change: (_, page) => page.files,
      shotDir: process.env.SHOT_DIR && join(process.env.SHOT_DIR, 'draws-nothing'),
    }))
      pixels[id] = error ?? [devices.desktop, devices.phone].map((one) => one.size ?? one.pixels);
    assert.deepEqual(pixels, Object.fromEntries(pages.map(({ id }) => [id, [0, 0]])));
  },
);
