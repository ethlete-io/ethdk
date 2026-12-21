import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { extractElements } from './extract.mjs';
import { startStateOf } from './product-state.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8/.ethlete/design/tomflix', import.meta.url));
const scripted = fileURLToPath(new URL('./fixtures/b1979-components', import.meta.url));
const perDevice = fileURLToPath(new URL('./fixtures/b1989-per-breakpoint', import.meta.url));

const splitOf = async (t, { html, css, lifted }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-component-alone-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(fixture, dir, { recursive: true });
  await cp(html, join(dir, 'pages/start/page.html'));
  await cp(css, join(dir, 'pages/start/page.css'));
  await writeFile(join(dir, 'pages/start/page.json'), '{\n  "free": true\n}\n');
  const lift = () => ({
    send: async (text) => {
      if (text.startsWith('Studio zerlegt')) await cp(lifted, join(dir, 'pages/start/extract'), { recursive: true });
    },
    stop: () => undefined,
  });
  const look = async () => ['desktop', 'phone'].map((device) => ({ device, same: true }));
  const result = await extractElements(dir, { look, lift });
  assert.equal(result.state, 'extracted', result.reason);

  return dir;
};

test('test-8 split into Bausteine: each component carries the html that shows its first use alone, inside its context', async (t) => {
  const dir = await splitOf(t, {
    html: join(fixture, 'pages/start/layouts-round-2/stoebern.html'),
    css: join(fixture, 'pages/start/layouts-round-2/stoebern.css'),
    lifted: scripted,
  });

  const { page } = await startStateOf(dir);
  const byId = new Map(page.components.map((component) => [component.id, component]));
  assert.equal(byId.size, 8);
  assert.ok(
    page.components.every(
      (component) =>
        typeof component.alone.desktop === 'string' &&
        component.alone.desktop === component.alone.phone &&
        component.only === undefined,
    ),
  );

  const poster = JSDOM.fragment(byId.get('poster').alone.desktop);
  assert.equal(poster.querySelectorAll('li').length, 1);
  assert.ok(
    poster.querySelector('[data-section="reihe-krimi"] .tf-reihe--poster li a img'),
    byId.get('poster').alone.desktop,
  );
  assert.doesNotMatch(byId.get('poster').alone.desktop, /data-studio-use-/u);

  const card = JSDOM.fragment(byId.get('weiterschauen-karte').alone.desktop);
  assert.equal(card.querySelectorAll('.tf-weiter__karte').length, 1);
  assert.ok(card.querySelector('[data-section="weiterschauen"] .tf-weiter__karte'));
  assert.equal(card.querySelectorAll('h2').length, 0, 'no sibling of the card or its ancestors comes along');
});

test('a component shows alone per device: the use that device shows, none where no use exists', async (t) => {
  const dir = await splitOf(t, {
    html: join(perDevice, 'bar-wrapped/page.html'),
    css: join(perDevice, 'page.css'),
    lifted: join(perDevice, 'lift'),
  });

  const { page } = await startStateOf(dir);
  const byId = new Map(page.components.map((component) => [component.id, component]));
  const search = byId.get('suche');
  assert.equal(search.uses, 2);
  assert.equal(search.only, undefined);
  assert.ok(JSDOM.fragment(search.alone.desktop).querySelector('[data-section="kopfzeile"] > form.suche--kopf'));
  assert.ok(JSDOM.fragment(search.alone.phone).querySelector('[data-section="finden"] > form.suche--inhalt'));

  const bar = byId.get('leiste-bar');
  assert.equal(bar.only, 'phone');
  assert.equal(bar.alone.desktop, null);
  assert.ok(JSDOM.fragment(bar.alone.phone).querySelector('[data-section="leiste"][data-only="phone"] > nav.leiste'));
  assert.equal(byId.get('karte').only, undefined);

  const element = JSON.parse(await readFile(join(dir, 'elements/leiste/leiste.json'), 'utf8'));
  assert.equal(element.only, 'phone');
  assert.equal(JSON.parse(await readFile(join(dir, 'elements/neu/neu.json'), 'utf8')).only, undefined);
});

test('an element shows alone per device like a component: only the devices it exists on', async (t) => {
  const dir = await splitOf(t, {
    html: join(perDevice, 'bar-wrapped/page.html'),
    css: join(perDevice, 'page.css'),
    lifted: join(perDevice, 'lift'),
  });

  const { page } = await startStateOf(dir);
  const bar = page.elementAlone.leiste;
  assert.equal(bar.desktop, null);
  assert.ok(JSDOM.fragment(bar.phone).querySelector('[data-section="leiste"][data-only="phone"] > nav.leiste'));
  assert.doesNotMatch(bar.phone, /data-studio-/u);

  const neu = page.elementAlone.neu;
  assert.equal(typeof neu.desktop, 'string');
  assert.equal(typeof neu.phone, 'string');
  assert.ok(JSDOM.fragment(neu.desktop).querySelector('[data-section="neu"]'));
});
