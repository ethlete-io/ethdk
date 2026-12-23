import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentTreeOf } from '../src/app/component-tree.ts';
import { startStateOf } from './product-state.mjs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeSplitPage } from './fixtures/split-page.mjs';

const splitOf = async (t, files) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-bausteine-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete', 'design', 'produkt-a');
  await writeSplitPage(product, files);

  return { product };
};

const pageOf = (id, name, page) => ({ id, name, page });
const component = (id, more = {}) => ({
  id,
  name: id.toUpperCase(),
  pages: ['start'],
  isPlaced: true,
  within: [],
  ...more,
});
const drawnOf = (rows) => rows.map(({ label, note, children }) => [label, note, drawnOf(children)]);
const valuesOf = (rows) => rows.flatMap(({ value, children }) => [value, ...valuesOf(children)]);

test('a component on two pages is one row with the count of its pages, one on a single page names it', () => {
  const both = component('a', { pages: ['start', 'zwei'] });
  const rows = componentTreeOf([
    pageOf('start', 'Eins', { components: [both, component('b')] }),
    pageOf('zwei', 'Zwei', { components: [both] }),
  ]);
  assert.deepEqual(drawnOf(rows), [
    ['A', '2 Seiten', []],
    ['B', 'Eins', []],
  ]);
});

test('a component inside two others stands under both with a value of its own, as the same component', () => {
  const inner = component('c', { isPlaced: false, within: ['a', 'b'] });
  const rows = componentTreeOf([pageOf('start', 'Eins', { components: [component('a'), component('b'), inner] })]);
  assert.deepEqual(drawnOf(rows), [
    ['A', undefined, [['C', undefined, []]]],
    ['B', undefined, [['C', undefined, []]]],
  ]);
  assert.equal(new Set(valuesOf(rows)).size, 4);
  assert.deepEqual(
    rows.flatMap(({ children }) => children.map(({ component: id }) => id)),
    ['c', 'c'],
  );
});

test('an SDK part of two pages is one row after the components and knows its first place on each', () => {
  const part = (sections) => ({ id: 'button', name: 'Button', sections });
  const rows = componentTreeOf([
    pageOf('start', 'Eins', { components: [component('z')], sdkParts: [part(['kopf', 'fuss'])] }),
    pageOf('zwei', 'Zwei', { components: [], sdkParts: [part(['liste'])] }),
  ]);
  assert.deepEqual(drawnOf(rows), [
    ['Z', 'Eins', []],
    ['Button', '2 Seiten', []],
  ]);
  assert.deepEqual(rows[1].places, [
    { pageId: 'start', section: 'kopf' },
    { pageId: 'zwei', section: 'liste' },
  ]);
});

test('a product without components has no row', () => {
  assert.deepEqual(componentTreeOf([pageOf('start', 'Eins', { components: [] }), pageOf('zwei', 'Zwei', null)]), []);
});

test('the state of a page says what its components stand in and which SDK parts it uses, an unused component is none', async (t) => {
  const { product } = await splitOf(t, {
    'elements/liste/liste.html':
      '<div studio-component-karte name="Eins"></div><a et-button href="#">Los</a><i etIcon="x"></i>',
    'components/karte/karte.html': '<p studio-component-punkt></p><button et-button type="button">Mehr</button>',
    'components/punkt/punkt.html': '<b></b>',
    'components/rest/rest.html': '<b></b>',
  });
  const { page } = await startStateOf(product);
  assert.deepEqual(
    page.components.map(({ id, isPlaced, within }) => [id, isPlaced, within]),
    [
      ['karte', true, []],
      ['punkt', false, ['karte']],
    ],
  );
  assert.deepEqual(
    page.sdkParts.map(({ id, name, sections }) => [id, name, sections.length]),
    [['button', 'Button', 1]],
  );
});
