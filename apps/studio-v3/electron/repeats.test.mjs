import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { extractElements } from './extract.mjs';
import { repeatGroupsOf } from './repeats.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8/.ethlete/design/tomflix', import.meta.url));
const scripted = fileURLToPath(new URL('./fixtures/b1979-components', import.meta.url));
const freeHtml = () => readFile(join(fixture, 'pages/start/layouts-round-2/stoebern.html'), 'utf8');

test('repeat detection on test-8 finds the nav tiles, the poster cards across shelves and no single button', async () => {
  const groups = repeatGroupsOf(await freeHtml());
  const of = (section, count) =>
    groups.find((group) => group.places.filter((place) => place.section === section).length === count);

  assert.ok(of('titelbild', 3).html.includes('cover-chihiros'));
  const posters = groups.find((group) => group.places.length === 15);
  assert.deepEqual(
    [...new Set(posters.places.map(({ section }) => section))],
    ['reihe-krimi', 'reihe-familie', 'merkliste'],
  );
  assert.equal(groups.length, 7);
  assert.ok(groups.every((group) => !group.html.startsWith('<a class="tf-btn')));
});

const pages = fileURLToPath(new URL('./fixtures/b1987-split-pages', import.meta.url));
const reference = fileURLToPath(
  new URL('./fixtures/b1979-ref-startseite/.ethlete/design/tomflix/pages/start/page.html', import.meta.url),
);

const summaryOf = (html) => {
  const { document } = new JSDOM(html).window;
  const sectionOf = (id) =>
    [...document.querySelectorAll('[data-section]')].find(
      (section) =>
        section.getAttribute('data-section').trim() === id && !section.parentElement?.closest('[data-section]'),
    );

  return repeatGroupsOf(html).map(({ places: [first, ...rest], holds }) => {
    const element = first.path.reduce((at, index) => at.children[index], sectionOf(first.section));

    return `${[element.localName, ...element.classList].join('.')} ×${rest.length + 1}${holds ? ' list' : ''}`;
  });
};

const summaryOfPage = async (name) => summaryOf(await readFile(join(pages, `${name}.html`), 'utf8'));

test('repeat detection keeps the reference page at its seven structures', async () => {
  assert.deepEqual(summaryOf(await readFile(reference, 'utf8')), [
    'li ×3',
    'div.ks-reihe__kopf ×3',
    'li.ks-szene ×8',
    'li.ks-poster ×15',
    'li ×3',
    'div.ks-genre-reihe ×2 list',
    'li ×4',
  ]);
});

test('repeat detection joins a section head with and without its optional link into one structure', async () => {
  assert.deepEqual(await summaryOfPage('heads-with-link'), [
    'li ×3',
    'div.reihe__kopf ×5',
    'li ×11',
    'li ×15',
    'li ×4',
  ]);
});

test('repeat detection lifts a link holding a picture and a label, and joins heads that differ by one piece', async () => {
  assert.deepEqual(await summaryOfPage('heads-and-thumb-links'), [
    'a.sb-mini.is-aktiv ×3',
    'div.sb-kopfzeile-abschnitt ×7',
    'a.sb-genre ×6',
    'a.sb-empf-karte ×4',
    'li ×21',
    'li ×5',
  ]);
});

test('repeat detection keeps a structure whose smaller places are plain picture links, and lists them in a shelf', async () => {
  assert.deepEqual(await summaryOfPage('mixed-poster-links'), [
    'div.tf-fach__kopf ×2',
    'li ×4',
    'li ×5',
    'div.tf-reihe__kopf ×3',
    'li ×16',
    'div.tf-genres__fach ×2 list',
    'li ×5',
  ]);
});

test('repeat detection leaves a bare row of too small items in its element', async () => {
  assert.deepEqual(await summaryOfPage('bare-link-shelves'), [
    'div.wz-kopfzeile ×6',
    'li.wz-stand ×4',
    'li ×5',
    'li ×4',
  ]);
});

test('repeat detection reads numbered classes as one build and lifts the whole slide', async () => {
  assert.deepEqual(await summaryOfPage('numbered-slides'), [
    'article.slide.slide-1 ×3',
    'label.leiste-item.item-1 ×3',
    'a.kachel ×5',
    'a.poster ×26',
  ]);
});

const card = (extra, inner = '') =>
  `<li class="c-card"><div class="c-card__media"><img src="a.webp" alt="">${inner}</div>${extra}<p class="c-card__info"><b>Eins</b><span>Zwei</span></p></li>`;
const genericPage = `<section data-section="first"><div class="c-head"><h2><span class="c-icon c-icon--a" aria-hidden="true"></span>Erste</h2></div>
<ul class="c-row">${card('<div class="c-bar"><span></span></div>').repeat(2)}</ul></section>
<section data-section="second"><div class="c-head"><h2><span class="c-icon c-icon--b" aria-hidden="true"></span>Zweite</h2></div>
<ul class="c-row">${card('', '<span class="c-badge">neu</span>').repeat(2)}</ul>
<ul class="c-links"><li><a href="#"><span>Alpha</span><span>3</span></a></li><li><a href="#"><span>Beta</span><span>4</span></a></li></ul>
<div class="c-shelf"><h3>Links</h3><ul class="c-row">${card('').repeat(2)}</ul></div>
<div class="c-shelf"><h3>Rechts</h3><ul class="c-row">${card('').repeat(2)}</ul></div></section>`;

test('repeat detection merges near-equal builds, counts hidden icons, skips plain links and nests a titled list', () => {
  const groups = repeatGroupsOf(genericPage);
  const startOf = (prefix) => groups.filter((group) => group.html.startsWith(prefix));

  assert.equal(startOf('<li class="c-card">').length, 1);
  assert.equal(startOf('<li class="c-card">')[0].places.length, 8);
  assert.equal(startOf('<div class="c-head">')[0]?.places.length, 2);
  assert.equal(startOf('<li><a').length, 0);
  const shelf = startOf('<div class="c-shelf">')[0];
  assert.deepEqual(
    shelf?.holds,
    startOf('<li class="c-card">').map((group) => group.id),
  );
});

const freeProductOf = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-b1979-lift-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(fixture, dir, { recursive: true });
  await cp(join(dir, 'pages/start/layouts-round-2/stoebern.html'), join(dir, 'pages/start/page.html'));
  await cp(join(dir, 'pages/start/layouts-round-2/stoebern.css'), join(dir, 'pages/start/page.css'));
  await writeFile(join(dir, 'pages/start/page.json'), '{\n  "free": true\n}\n');

  return dir;
};

const liftOf =
  (dir, { drop = false } = {}) =>
  () => ({
    send: async (text) => {
      if (!text.startsWith('Studio zerlegt')) return;
      const staging = join(dir, 'pages/start/extract');
      await cp(scripted, staging, { recursive: true });
      if (!drop) return;
      const path = join(staging, 'elements/titelbild/titelbild.html');
      const html = await readFile(path, 'utf8');
      const last = html.lastIndexOf('<studio-use part="navi-kachel"');
      await writeFile(
        path,
        html.slice(0, last) + html.slice(html.indexOf('</studio-use>', last) + '</studio-use>'.length),
      );
    },
    stop: () => undefined,
  });

test('the scripted component turn composes back to the free page byte for byte in its html', async (t) => {
  const dir = await freeProductOf(t);
  let composed = null;
  const look = async (before, after) => {
    composed = after;
    const same =
      before.html.replace(/\s+/gu, ' ') === after.html.replace(/\s+/gu, ' ').replaceAll('<li class="">', '<li>');

    return ['desktop', 'phone'].map((device) => ({ device, same }));
  };

  const result = await extractElements(dir, { look, lift: liftOf(dir) });
  assert.equal(result.state, 'extracted', result.reason);
  assert.ok(composed.html.includes('poster-breaking-bad'));
  const json = JSON.parse(await readFile(join(dir, 'components/poster/poster.json'), 'utf8'));
  assert.equal(json.name, 'Poster');
});

test('a component turn that leaves one nav tile out is refused and the page stays free', async (t) => {
  const dir = await freeProductOf(t);
  const look = async () => ['desktop', 'phone'].map((device) => ({ device, same: true }));

  const result = await extractElements(dir, { look, lift: liftOf(dir, { drop: true }) });
  assert.equal(result.state, 'refused');
  assert.match(result.reason, /nicht jede Wiederholung ist ein Baustein: w1 fehlt in titelbild \(1 von 3\)/u);
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'pages/start/page.json'), 'utf8')), { free: true });
});
