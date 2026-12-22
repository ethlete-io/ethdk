import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { freePageErrorsOf, freeRefsOf, partChildErrorsOf, triggerChildrenOf } from '../src/app/free-section.ts';
import { instructionsOf } from './agent-process.mjs';
import { freePageTreeOf } from './page.mjs';

const errorsOf = (html) => freePageErrorsOf(new JSDOM(html).window.document.body).join('\n');

test('page markup becomes a tree of elements and Studio references', () => {
  const [nav, part, logo, video] = freePageTreeOf(
    '<nav class="links" aria-label="Haupt"><a href="#">Spiele &amp; Tore</a></nav><studio-part ref="cta">Los <studio-icon name="arrow-right"></studio-icon></studio-part><studio-logo class="logo"></studio-logo><studio-media kind="video" label="Stream"></studio-media>',
  );

  assert.deepEqual(
    [nav.kind, nav.tag, Object.fromEntries(nav.attributes)],
    ['raw', 'nav', { class: 'links', 'aria-label': 'Haupt' }],
  );
  assert.deepEqual(nav.children[0].children, [{ kind: 'text', text: 'Spiele & Tore' }]);
  assert.deepEqual(part, {
    kind: 'part',
    ref: 'cta',
    className: '',
    children: [
      { kind: 'text', text: 'Los ' },
      { kind: 'icon', name: 'arrow-right', className: '' },
    ],
  });
  assert.deepEqual(logo, { kind: 'logo', className: 'logo' });
  assert.deepEqual(video, { kind: 'media', media: 'video', label: 'Stream', className: '' });
});

test('a video keeps an optional aspect and refuses a malformed one', () => {
  assert.deepEqual(freePageTreeOf('<studio-media kind="video" label="Stream" aspect="21:9"></studio-media>'), [
    { kind: 'media', media: 'video', label: 'Stream', className: '', aspect: '21:9' },
  ]);
  assert.match(errorsOf('<studio-media kind="video" label="Stream" aspect="wide"></studio-media>'), /aspect "wide"/);
});

test('a studio-part without a ref is refused', () => {
  assert.match(errorsOf('<studio-part>a</studio-part>'), /braucht "ref"/);
});

test('part refs count once per rendered occurrence, a nested button on its own', () => {
  const card = '<studio-part ref="card"><h3>Pokal</h3><studio-part ref="main-cta">Anmelden</studio-part></studio-part>';

  assert.deepEqual(freeRefsOf(freePageTreeOf(`${card}${card}<studio-part ref="main-cta">Los</studio-part>`)).parts, {
    card: 2,
    'main-cta': 3,
  });
});

test('a part ref named like an object property counts as a part', () => {
  const refs = freeRefsOf(
    freePageTreeOf('<studio-part ref="constructor">a</studio-part><studio-part ref="__proto__">b</studio-part>'),
  );

  assert.equal(Object.getOwnPropertyDescriptor(refs.parts, 'constructor')?.value, 1);
  assert.equal(Object.getOwnPropertyDescriptor(refs.parts, '__proto__')?.value, 1);
});

test('the prompt tells the agent a sideways row is a scrollable and a slideshow a carousel', () => {
  const prompt = instructionsOf(false);

  assert.match(
    prompt,
    /A row of cards people scroll is a `scrollable` part \(gap: `--track-gap`\); `carousel` is only for one current slide at a time/,
  );
  assert.doesNotMatch(prompt, /a row that scrolls sideways is a `carousel` part/);
  assert.doesNotMatch(prompt, /`picture` part/);
});

test('a menu or sheet part splits its children into the button label and its links, and is refused without a link', () => {
  const [part] = freePageTreeOf(
    '<studio-part ref="navi">Menü <studio-icon name="menu"></studio-icon><ul><li><a href="#">Start</a></li></ul><studio-repeat set="ligen"><a href="#"><studio-field name="titel"></studio-field></a></studio-repeat></studio-part>',
  );
  const { label, links } = triggerChildrenOf(part.children);
  assert.deepEqual(
    label.map((node) => node.kind),
    ['text', 'icon'],
  );
  assert.deepEqual(
    links.map((node) => [node.kind, node.tag]),
    [
      ['raw', 'a'],
      ['raw', 'a'],
    ],
  );

  const kindOf = (ref) => (ref === 'leer' || ref === 'navi' ? 'menu' : undefined);
  assert.deepEqual(partChildErrorsOf([part], kindOf), []);
  const errors = partChildErrorsOf(
    freePageTreeOf('<div><studio-part ref="leer">Mehr</studio-part><studio-part ref="knopf">Los</studio-part></div>'),
    kindOf,
  );
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^Teil "leer": menu .*mindestens einen Link <a href="…">/u);
});
