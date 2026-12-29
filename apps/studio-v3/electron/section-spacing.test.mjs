import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { encapsulateStyle } from '@angular/compiler';
import { JSDOM } from 'jsdom';
import postcss from 'postcss';
import { designCssOf } from '../src/app/design-css.ts';
import { DESIGN_DEVICES } from '../src/app/design-devices.ts';
import { adoptOption, dropSection, moveSection } from './adopt.mjs';
import { keptIn } from './fixtures/kept-state.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { OVERLAP, SECTION_CSS, SPACING_PAGES, spacingPageOf } from './fixtures/section-spacing.mjs';
import { startStateOf } from './product-state.mjs';
import { splitOf } from './split-start-page.mjs';

const read = (file) => readFile(file, 'utf8');
const change = (id, pageId) => ({ id, text: id, pageId });
const roundFiles = (dir, key, data, meta) => ({
  [`${dir}/${key}.json`]: JSON.stringify({ name: 'A', why: 'Weil.', recommended: true, ...meta }),
  [`${dir}/${key}.html`]: data.html,
  [`${dir}/${key}.css`]: data.css,
});

const scope = (css) => {
  const framed = designCssOf(css, { devices: DESIGN_DEVICES, freePage: true });

  return encapsulateStyle(framed, 'page');
};

const expectPair = (html, css, expected) => {
  const document = new JSDOM(html).window.document;
  for (const element of document.body.querySelectorAll('*')) {
    element.setAttribute('_ngcontent-page', '');
    element.setAttribute('data-free-el', '');
  }
  const compiled = scope(css);
  const matches = [];
  postcss.parse(compiled).walkDecls('--pair-offset', (declaration) => {
    assert.equal(declaration.value, `${OVERLAP}px`);
    assert.equal(
      declaration.parent.nodes.find(({ prop }) => prop === 'margin-block-start')?.value,
      'var(--pair-offset)',
    );
    matches.push(
      ...[...document.querySelectorAll(declaration.parent.selector)].map((element) => element.dataset.section),
    );
  });
  assert.match(compiled, /\+.*--pair-offset/su);
  assert.deepEqual(matches, expected, compiled);
};

const filesOf = async (component) => {
  assert.equal(component.error, undefined);
  const { file } = component;
  const source = await read(file);
  const load = (field) => read(resolve(dirname(file), new RegExp(`${field}: '([^']+)'`, 'u').exec(source)[1]));

  return Promise.all([load('templateUrl'), load('styleUrl')]);
};

for (const product of SPACING_PAGES) {
  const original = spacingPageOf(product);
  const afterIn = (ids) => ids[product.delta < 0 ? product.moveAt - 2 : product.moveAt + 1] ?? null;
  test(`${product.name}: splitting keeps the whole pair rule in the compiled page scope`, async () => {
    const recorded = (ending) =>
      read(
        new URL(`./fixtures/split-pages/${product.name}/pages/start/layouts-round-1/seite.${ending}`, import.meta.url),
      );
    const [html, css, source] = await Promise.all(['html', 'css', 'component.ts'].map(recorded));
    const { files } = splitOf({ html, css: `${css}\n${original.rule}`, source });
    expectPair(files['pages/start/page.html'], files['pages/start/page.css'], [original.right]);
    assert.doesNotMatch(files[`elements/${original.right}/${original.right}.css`], /--pair-offset/u);
  });

  test(`${product.name}: a named pair can separate while generic sibling styling still guards a move`, async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-section-spacing-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const { ids, html, css } = original;
    const { moveAt } = product;
    const move = () => moveSection(folder, ids[moveAt], { after: afterIn(ids) }, 'start', change('hin', 'start'));
    await writeFiles(folder, {
      'pages/start/page.json': '{ "free": true, "split": true }',
      'pages/start/page.html': html,
      'pages/start/page.css': css,
    });
    const back = await keptIn(t, folder);
    await move();
    await back();
    await writeFiles(folder, {
      'pages/start/page.css': `${css}\nsection + section:nth-child(${moveAt + 1}) { color: red; }`,
    });
    await assert.rejects(move, /kann nicht an .* vorbei/u);
  });

  test(`${product.name}: the one distance of the page holds with each section at every place`, async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-section-spacing-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const { ids, html } = original;
    const kopf = '<header data-section="kopf" data-shared data-name="Kopf"><b>Kopf</b></header>';
    const pair = '[data-section]:not([data-shared]) + [data-section]:not([data-shared])';
    const css = `${SECTION_CSS.replace(':host', '[data-section]')}\n${pair} { margin-top: var(--space-6); }`;
    const { files } = splitOf({ html: `${kopf}\n${html}`, css, source: 'export class Seite {}' });
    await writeFiles(folder, { 'pages/start/page.json': '{ "free": true, "split": true }', ...files });
    for (const [name, text] of Object.entries(files))
      if (name !== 'pages/start/page.css' && name.endsWith('.css')) assert.doesNotMatch(text, /--space-6/u);
    for (const id of ids)
      for (const after of ['kopf', ...ids.filter((one) => one !== id)]) {
        await moveSection(folder, id, { after }, 'start');
        const document = new JSDOM(await read(join(folder, 'pages/start/page.html'))).window.document;
        const order = [...document.querySelectorAll('[data-section]')].map(({ dataset }) => dataset.section);
        assert.equal(order.indexOf(id), order.indexOf(after) + 1);
        const [rule] = postcss
          .parse(await read(join(folder, 'pages/start/page.css')))
          .nodes.filter((node) => node.toString().includes('--space-6'));
        const spaced = [...document.querySelectorAll(rule.selector)].map(({ dataset }) => dataset.section);
        assert.deepEqual(spaced, order.slice(2));
      }
  });

  for (const pageId of ['start', 'weiter']) {
    test(`${product.name}/${pageId}: both previews and file operations use the page's paired spacing`, async (t) => {
      const folder = await mkdtemp(join(tmpdir(), 'studio-section-spacing-'));
      t.after(() => rm(folder, { recursive: true, force: true }));
      const page = pageId === 'start' ? original : spacingPageOf(product, 'weiter-');
      const { ids, left, right } = page;
      const round = (id) => `pages/${id}/layouts-round-1`;
      const pick = (request) => adoptOption(folder, { step: 'startseite', pageId, round: 1, id: 'a', ...request });
      await writeFiles(folder, {
        'start/adopted.json': '{}',
        ...roundFiles(round('start'), 'a', original),
        ...(pageId === 'start' ? {} : roundFiles(round(pageId), 'a', page, { page: { name: 'Weiter' } })),
      });
      await pick({ pageId: 'start' });
      if (pageId !== 'start') await pick({});

      const state = () => startStateOf(folder, { pageId });
      const current = async (order, expected) => {
        const {
          page: { sections, component },
        } = await state();
        assert.deepEqual(
          sections.map(({ id }) => id),
          order,
        );
        expectPair(...(await filesOf(component)), expected);
      };
      const preview = async (section, key, expected) => {
        const { sectionRounds } = await state();
        const option = sectionRounds
          .find((one) => one.section === section)
          .alternatives.find((alternative) => alternative.id === key);
        expectPair(...(await filesOf(option.component)), expected);
      };

      const newRound = `pages/${pageId}/new-sections-round-1`;
      const alternative = { html: '<strong>Neu</strong>', css: SECTION_CSS };
      await writeFiles(folder, {
        ...roundFiles(`pages/${pageId}/${right}-round-1`, 'a', alternative),
        ...roundFiles(newRound, 'a', alternative, { section: { id: 'dazu', name: 'Dazu', after: left } }),
        ...roundFiles(newRound, 'b', alternative, { section: { id: 'danach', name: 'Danach', after: right } }),
      });
      await preview(right, 'a', [right]);
      await preview('new-sections', 'a', []);
      await preview('new-sections', 'b', [right]);
      await pick({ section: right });
      await current(ids, [right]);

      const { moveAt, delta } = product;
      const to = moveAt + delta;
      const moved = ids.with(moveAt, ids[to]).with(to, ids[moveAt]);
      const beforeMove = await keptIn(t, folder);
      await moveSection(folder, ids[moveAt], { after: afterIn(ids) }, pageId, change('hin', pageId));
      await current(moved, []);
      await beforeMove();
      await current(ids, [right]);
      await moveSection(folder, ids[moveAt], { after: afterIn(ids) }, pageId);
      await current(moved, []);
      await moveSection(folder, ids[moveAt], { after: ids[moveAt - 1] ?? null }, pageId);
      await current(ids, [right]);

      const beforeAdded = await keptIn(t, folder);
      await pick({ section: 'new-sections', after: true, change: change('ein', pageId) });
      await current([ids[0], left, 'dazu', right, ids[3]], []);
      const beforeDrop = await keptIn(t, folder);
      await dropSection(folder, 'dazu', pageId, change('weg', pageId));
      await current(ids, [right]);
      await beforeDrop();
      await current([ids[0], left, 'dazu', right, ids[3]], []);
      await beforeAdded();
      await current(ids, [right]);
      const beforePairDrop = await keptIn(t, folder);
      await dropSection(folder, right, pageId, change('paar-weg', pageId));
      await current(
        ids.filter((id) => id !== right),
        [],
      );
      await beforePairDrop();
      await current(ids, [right]);
    });
  }
}
