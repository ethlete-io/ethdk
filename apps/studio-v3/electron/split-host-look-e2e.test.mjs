import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { dataSetIdsIn } from './data-loops.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { splitPixelsOf } from './fixtures/split-pixels.mjs';
import { splitOf } from './split-start-page.mjs';
import { tailwindPageOf } from './split-tailwind.mjs';

const COMPONENT_TAG = /<[a-z][\w-]*\sstudio-component-(?:[^<>"']|"[^"]*"|'[^']*')*>/giu;
const more = process.env['STUDIO_V3_LOOK_PAGES'];
const shotDir = process.env['STUDIO_V3_LOOK_SHOTS'];
/** The products to draw; a fixture has no answers and fonts of its own. */
const productsIn = async (dir) => {
  if (more) return JSON.parse(await readFile(more, 'utf8'));
  const base = join(checkedInCase, '.ethlete/design/tomflix');

  return Promise.all(
    ['tischlerei', 'lagerleitstand'].map(async (id) => {
      const product = join(dir, id);
      await cp(join(import.meta.dirname, 'fixtures/split-pages', id), product, { recursive: true });
      for (const own of ['start', 'assets/fonts']) await cp(join(base, own), join(product, own), { recursive: true });

      return { id, product, html: join(product, 'pages/start/layouts-round-1/seite.html') };
    }),
  );
};

/** Every component on the page with the computed styles of it and all inside it, without what only places or measures it. */
const looksOf = (box) => {
  const isPlaced =
    /^(?:--|margin|scroll-margin|inset|top|right|bottom|left|flex-(?:grow|shrink|basis)|order|z-index|float|clear|align-self|justify-self|grid-(?:row|column)-|(?:min-|max-)?(?:width|height|inline-size|block-size)|translate|perspective-origin|transform-origin|position|animation|will-change)/u;
  // The tracks of a grid read as their widths in the page, so only how many there are is its look.
  const readOf = (name, style) =>
    /^grid-template-(?:columns|rows)$/u.test(name)
      ? style.getPropertyValue(name).split(' ').length
      : style.getPropertyValue(name);
  for (const animation of box.getAnimations({ subtree: true })) {
    if (animation.effect.getComputedTiming().endTime === Infinity || animation.timeline !== document.timeline)
      animation.cancel();
    else animation.finish();
  }

  return [...box.querySelectorAll('*')].flatMap((host) => {
    const mark = host.getAttributeNames().find((name) => name.startsWith('studio-component-'));
    if (!mark) return [];
    const styles = [host, ...host.querySelectorAll('*')].map((element) => {
      const style = getComputedStyle(element);

      return Object.fromEntries(
        [...style].filter((name) => !isPlaced.test(name)).map((name) => [name, readOf(name, style)]),
      );
    });

    return [{ mark, isShown: styles[0].display !== 'none', styles }];
  });
};

test('a component keeps its look without the classes on its tag in the page', { timeout: 840_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-host-look-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const products = await productsIn(dir);
  const cut = new Map();
  for (const { id, product, html } of products) {
    const [markup, css, source] = await Promise.all(
      ['html', 'css', 'component.ts'].map((end) => readFile(html.replace(/html$/u, end), 'utf8').catch(() => '')),
    );
    const page = await tailwindPageOf(product, { html: markup, css, source });
    cut.set(id, splitOf(page, { sets: dataSetIdsIn(product) }).files);
  }
  const pages = products.flatMap((one) =>
    ['page', 'bare'].map((side) => ({ ...one, id: `${one.id}-${side}`, of: one.id, side })),
  );
  const change = (_, { of, side }) =>
    Object.fromEntries(
      Object.entries(cut.get(of)).map(([path, text]) => [
        path,
        side === 'bare' && path.endsWith('.html')
          ? text.replace(COMPONENT_TAG, (tag) => tag.replace(/\sclass="[^"]*"/u, ''))
          : text,
      ]),
    );
  const act = async (page, frame) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const found = await frame.evaluate(looksOf);
    if (shotDir) {
      await mkdir(shotDir, { recursive: true });
      const seen = new Set();
      for (const mark of found.filter(({ isShown }) => isShown).map((one) => one.mark)) {
        if (seen.has(mark) || seen.size === 6) continue;
        seen.add(mark);
        const side = page.side === 'bare' ? 'alone' : 'page';
        await frame
          .locator(`[${mark}]`)
          .first()
          .screenshot({ path: join(shotDir, `${page.of}-${mark}-${side}.png`), timeout: 5000 })
          .catch(() => undefined);
      }
    }

    return found;
  };
  const lost = [];
  const looks = new Map();
  for await (const { id, acted, error } of splitPixelsOf(pages, { change, act })) {
    assert.equal(error, undefined, id);
    looks.set(id, acted.split);
  }
  for (const { id } of products) {
    const [whole, bare] = ['page', 'bare'].map((side) => looks.get(`${id}-${side}`));
    assert.deepEqual(
      bare.map(({ mark }) => mark),
      whole.map(({ mark }) => mark),
    );
    assert.ok(whole.length > 2, id);
    let count = 0;
    for (const [index, { mark, isShown, styles }] of whole.entries()) {
      if (!isShown) continue;
      const names = new Set(
        styles.flatMap((style, at) =>
          Object.keys(style).filter((name) => style[name] !== bare[index].styles[at]?.[name]),
        ),
      );
      if (!names.size) continue;
      count++;
      lost.push(`${id} ${mark}: ${[...names].slice(0, 6).join(', ')}`);
    }
    t.diagnostic(`${id}: ${count} of ${whole.length} places lose their look`);
  }
  assert.deepEqual([...new Set(lost)], []);
});
