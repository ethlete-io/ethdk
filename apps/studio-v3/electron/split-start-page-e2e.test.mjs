import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { grownPageOf, sectionsOf } from './fixtures/later-section.mjs';
import { splitPixelsOf } from './fixtures/split-pixels.mjs';
import { joinedCssOf } from './split-components.mjs';
import { knownOf } from './split-known.mjs';
import { finishedSplitOf, splitOf } from './split-start-page.mjs';

const PAGES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'split-pages');
const PAGE = 'pages/start/page';
const PAGE_CLASS = `${PAGE}.component.ts`;
const MARK = '<!--later-->';
const CASES = {
  lagerleitstand: {
    section: 'kennzahlen',
    className: 'kennzahl',
    names: { 'components/kennzahl': 'Tageswert', 'components/kennzahl.text': 'Bezeichnung' },
    id: 'tageswert',
  },
  tischlerei: {
    section: 'fragen',
    className: 'frage',
    names: {
      'components/frage': 'Häufige Frage',
      'components/frage.text': 'Frage',
      'components/frage.text2': 'Antwort',
    },
    id: 'haeufige-frage',
  },
};

/** The page with one more piece at the end of the head of the first place of `className` in the section `name`. */
const withPiece = (page, name, className) => {
  const from = page.html.indexOf(`data-section="${name}"`);
  const at = page.html.indexOf('>', page.html.indexOf(`class="${className}`, from)) + 1;

  return {
    ...page,
    html: `${page.html.slice(0, at)}<em class="neu-marke">Neu</em>${page.html.slice(at)}`,
    css: `${page.css}\n.neu-marke { display: block; padding: 4px; color: rgb(200 30 30); }\n`,
  };
};

/** `page` split and named without its section `name`, then that section alone with what the files of the first tell about its components. The page keeps its own class: the second run moves members out of it that other sections still use. */
const laterOf = ({ html, css, source }, name, names) => {
  const all = sectionsOf(html);
  const own = all.find((section) => section.name === name);
  const without = `${html.slice(0, own.from)}${MARK}${html.slice(own.to)}`;
  const alone = all.reduceRight(
    (text, section) => (section === own ? text : text.slice(0, section.from) + text.slice(section.to)),
    html,
  );
  const first = finishedSplitOf(splitOf({ html: without, css, source }), { names });
  const taken = first.elements.map(({ id }) => id);
  const split = splitOf({ html: alone, css, source }, { known: knownOf(first.files), taken });
  const second = finishedSplitOf(split, undefined);
  const page = second.files[`${PAGE}.html`];
  const [host] = sectionsOf(page);

  return {
    first,
    split,
    files: {
      ...first.files,
      ...second.files,
      [PAGE_CLASS]: first.files[PAGE_CLASS],
      [`${PAGE}.html`]: first.files[`${PAGE}.html`].replace(MARK, () => page.slice(host.from, host.to)),
      [`${PAGE}.css`]: joinedCssOf([first.files[`${PAGE}.css`], second.files[`${PAGE}.css`]]),
    },
  };
};

test(
  'a later section reuses and widens a component an agent named, the page looks as before',
  { timeout: 300_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-split-start-page-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const base = join(checkedInCase, '.ethlete/design/tomflix');
    const pages = [];
    for (const [id, { section, className, names, id: named }] of Object.entries(CASES)) {
      const from = join(PAGES, id, 'pages/start/layouts-round-1/seite');
      const read = (type) => readFile(`${from}.${type}`, 'utf8');
      const later = `${section}-neu`;
      const grown = grownPageOf(
        { html: await read('html'), css: await read('css'), source: await read('component.ts') },
        section,
      );
      for (const [kind, page] of Object.entries({ reused: grown, widened: withPiece(grown, later, className) })) {
        const product = join(dir, `${id}-${kind}`);
        await cp(join(PAGES, id), product, { recursive: true });
        await cp(join(base, 'start'), join(product, 'start'), { recursive: true });
        await cp(join(base, 'assets/fonts'), join(product, 'assets/fonts'), { recursive: true });
        const html = join(product, 'pages/start/layouts-round-1/seite.html');
        await writeFile(html, page.html);
        await writeFile(html.replace(/html$/u, 'css'), page.css);
        const { first, split, files } = laterOf(page, later, names);
        assert.deepEqual(first.skipped, [], id);
        assert.deepEqual(split.plain.components, [], id);
        assert.ok(
          split.plain[kind].some((one) => one.id === named),
          `${id}: ${kind}`,
        );
        assert.ok(files[`elements/${later}/${later}.html`].includes(` studio-component-${named} `), id);
        pages.push({ id: `${id} ${kind}`, html, product, files });
      }
    }
    const pixels = {};
    for await (const { id, error, devices } of splitPixelsOf(pages, { change: (_, page) => page.files }))
      pixels[id] = error ?? [devices.desktop, devices.phone].map((one) => one.size ?? one.pixels);
    assert.deepEqual(pixels, Object.fromEntries(pages.map(({ id }) => [id, [0, 0]])));
  },
);
