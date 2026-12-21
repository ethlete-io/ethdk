import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  firstPartOf,
  freeRefsOf,
  freeTreeOf,
  headlessRoleErrorsOf,
  partChildErrorsOf,
  scopedCssOf,
  triggerChildrenOf,
} from '../src/app/free-section.ts';
import { headlessOf } from '../src/app/sdk-parts.ts';
import { instructionsOf } from './agent-process.mjs';
import { dataRowsOf, dataSetOf } from './data-sets.mjs';
import { pageIconsOf, pageOf } from './page.mjs';
import { partRecordsOf, storedPartsOf } from './parts.mjs';

const dataDir = new URL('./fixtures/free-data/', import.meta.url);
const freeData = Object.fromEntries(
  readdirSync(dataDir).map((file) => {
    const id = file.replace(/\.json$/u, '');

    return [id, dataSetOf(readFileSync(new URL(file, dataDir), 'utf8'), id)];
  }),
);
const page = pageOf(readFileSync(new URL('./fixtures/free-page.json', import.meta.url), 'utf8'));

test('section markup becomes a tree of allowed elements and Studio references', () => {
  assert.deepEqual(
    freeTreeOf(
      '<nav class="links" aria-label="Haupt">\n  <a href="#">Spiele &amp; Tore</a>\n</nav><studio-part ref="cta">Los <studio-icon name="arrow-right"/></studio-part><studio-logo class="logo"></studio-logo><studio-media kind="video" label="Stream">',
    ),
    [
      {
        kind: 'element',
        tag: 'nav',
        className: 'links',
        label: 'Haupt',
        children: [
          {
            kind: 'element',
            tag: 'a',
            className: '',
            label: '',
            href: '#',
            children: [{ kind: 'text', text: 'Spiele & Tore' }],
          },
        ],
      },
      {
        kind: 'part',
        ref: 'cta',
        className: '',
        children: [
          { kind: 'text', text: 'Los ' },
          { kind: 'icon', name: 'arrow-right', className: '' },
        ],
      },
      { kind: 'logo', className: 'logo' },
      { kind: 'media', media: 'video', label: 'Stream', className: '' },
    ],
  );
});

test('a video keeps an optional aspect and refuses a malformed one', () => {
  assert.deepEqual(freeTreeOf('<studio-media kind="video" label="Stream" aspect="21:9"></studio-media>'), [
    { kind: 'media', media: 'video', label: 'Stream', className: '', aspect: '21:9' },
  ]);
  assert.throws(
    () => freeTreeOf('<studio-media kind="video" label="Stream" aspect="wide"></studio-media>'),
    /aspect "wide"/,
  );
});

test('scripts, event attributes, inline styles, addresses and unknown tags are refused', () => {
  assert.throws(() => freeTreeOf('<script>alert(1)</script>'), /<script> ist nicht erlaubt/);
  assert.throws(() => freeTreeOf('<div onclick="x()">a</div>'), /Ereignis-Attribut "onclick"/);
  assert.throws(() => freeTreeOf('<div ONMOUSEOVER=x>a</div>'), /Ereignis-Attribut "onmouseover"/);
  assert.throws(() => freeTreeOf('<div style="color:red">a</div>'), /"style" ist nicht erlaubt/);
  assert.throws(() => freeTreeOf('<a href="https://example.com">a</a>'), /Adresse "href"/);
  assert.throws(() => freeTreeOf('<a href="javascript:alert(1)">a</a>'), /Adresse "href"/);
  assert.throws(() => freeTreeOf('<img src="x.png">'), /<img> ist nicht erlaubt: ein Bild ist <studio-media/);
  assert.throws(() => freeTreeOf('<iframe></iframe>'), /<iframe> ist nicht erlaubt/);
  assert.throws(() => freeTreeOf('<button>Los</button>'), /studio-part/);
  assert.throws(() => freeTreeOf('<div data-part-id="x">a</div>'), /Attribut "data-part-id"/);
  assert.throws(() => freeTreeOf('<div><span>a</div>'), /<\/div> schließt nichts/);
  assert.throws(() => freeTreeOf('<div>a'), /<div> ist nicht geschlossen/);
  assert.throws(() => freeTreeOf('<studio-part>a</studio-part>'), /braucht "ref"/);
});

test('section CSS is nested under its instance scope and refuses addresses, imports and breaking out', () => {
  assert.equal(
    scopedCssOf('.a { color: red; }', { scope: '[data-studio-section="s1"]' }),
    '[data-studio-section="s1"] {\n.a { color: red; }\n}',
  );
  assert.match(scopedCssOf('@container (min-width: 720px) { .a { display: flex; } }', { scope: 'S' }), /^S \{/);
  assert.throws(() => scopedCssOf('.a { background: url(https://x.test/a.png); }', { scope: 'S' }), /Adressen/);
  assert.throws(() => scopedCssOf('.a { background: u\\72l(x); }', { scope: 'S' }), /"\\" ist nicht erlaubt/);
  assert.throws(() => scopedCssOf('@import "x.css";', { scope: 'S' }), /@import ist nicht erlaubt/);
  assert.throws(() => scopedCssOf('@font-face { font-family: x; }', { scope: 'S' }), /@font-face ist nicht erlaubt/);
  assert.throws(() => scopedCssOf('} body { display: none; } .a {', { scope: 'S' }), /ohne öffnende Klammer/);
  assert.throws(() => scopedCssOf('.a { color: red;', { scope: 'S' }), /nicht geschlossen/);
  assert.equal(scopedCssOf('.a::before { content: "}"; }', { scope: 'S' }).includes('content: "}"'), true);
});

test('part refs count once per rendered occurrence, a nested button on its own', () => {
  const card = '<studio-part ref="card"><h3>Pokal</h3><studio-part ref="main-cta">Anmelden</studio-part></studio-part>';

  assert.deepEqual(freeRefsOf(freeTreeOf(`${card}${card}<studio-part ref="main-cta">Los</studio-part>`)).parts, {
    card: 2,
    'main-cta': 3,
  });
});

test('a page of free sections parses with readable names, its icons and its part uses', () => {
  assert.deepEqual(
    page.sections.map((section) => [section.id, section.name]),
    [
      ['kopf', 'Schwebender Kopf'],
      ['spiele', 'Spiele heute'],
      ['turnier', 'Nächstes Turnier'],
      ['pokale', 'Wettbewerbe'],
      ['news', 'News'],
    ],
  );
  assert.deepEqual(pageIconsOf(page), ['arrow-right']);
  const used = Object.fromEntries(
    partRecordsOf(
      storedPartsOf(readFileSync(new URL('./fixtures/free-parts.json', import.meta.url), 'utf8')),
      page,
      null,
      dataRowsOf(freeData),
    ).map((record) => [record.id, record.usedBy.length]),
  );
  assert.deepEqual(used, {
    'primary-button': 1,
    'secondary-button': 2,
    'header-button': 1,
    card: 3,
    'match-card': 7,
    'match-row': 1,
    'news-row': 1,
  });
});

test('a free section with refused markup or CSS is refused with its section named', () => {
  const of = (change) =>
    JSON.stringify({ sections: [{ ...JSON.parse(JSON.stringify(page.sections[0])), ...change }], replies: [] });

  assert.throws(
    () => pageOf(of({ html: '<div onclick="x">a</div>' })),
    /Abschnitt 1 \("kopf"\): <div>: Ereignis-Attribut/,
  );
  assert.throws(() => pageOf(of({ css: '@import "x";' })), /Abschnitt 1 \("kopf"\): CSS: @import/);
  assert.throws(() => pageOf(of({ name: '' })), /braucht "name"/);
});

test('href="#" on a link and a plain ISO datetime on time stay on the node, any other datetime is refused', () => {
  const [link, time] = freeTreeOf('<a href="#">x</a><time datetime="2026-01-10T18:30">Sa</time>');

  assert.equal(link.href, '#');
  assert.equal(time.datetime, '2026-01-10T18:30');
  assert.equal(freeTreeOf('<time datetime="2026-01-10">Sa</time>')[0].datetime, '2026-01-10');
  assert.equal(freeTreeOf('<a>x</a>')[0].href, undefined);
  assert.throws(() => freeTreeOf('<time datetime="javascript:x">Sa</time>'), /datetime/);
  assert.throws(() => freeTreeOf('<div datetime="2026-01-10">Sa</div>'), /datetime/);
});

test('CSS starting a selector with a sibling combinator is refused, nested and relative selectors are kept', () => {
  assert.throws(() => scopedCssOf('+ .x { color: red; }', { scope: 'S' }), /nicht mit \+ oder ~/);
  assert.throws(() => scopedCssOf('.a { color: red; } ~ .x { color: red; }', { scope: 'S' }), /nicht mit/);
  assert.throws(() => scopedCssOf('.a, + .x { color: red; }', { scope: 'S' }), /nicht mit/);
  assert.throws(() => scopedCssOf('@media (min-width: 1px) { + .x { color: red; } }', { scope: 'S' }), /nicht mit/);
  assert.ok(scopedCssOf('.a { > .b { color: red; } + .c { color: red; } }', { scope: 'S' }));
  assert.ok(scopedCssOf('.a + .b, .c > .d { color: red; } .e:is(.f, .g) { color: red; }', { scope: 'S' }));
});

test('an unescaped newline ends a CSS string like the browser does, so a brace in it counts', () => {
  assert.throws(
    () => scopedCssOf('.a { content: "x\n} } body { color: red; } .b { content: "; }', { scope: 'S' }),
    /ohne öffnende Klammer/,
  );
  assert.ok(scopedCssOf('.a { content: "x }"; } .b { content: \'{\'; }', { scope: 'S' }));
});

test('a part ref named like an object property counts as a part', () => {
  const refs = freeRefsOf(
    freeTreeOf('<studio-part ref="constructor">a</studio-part><studio-part ref="__proto__">b</studio-part>'),
  );

  assert.equal(Object.getOwnPropertyDescriptor(refs.parts, 'constructor')?.value, 1);
  assert.equal(Object.getOwnPropertyDescriptor(refs.parts, '__proto__')?.value, 1);
});

test('the product heading font is set on h1 to h4 below the section rules, an unsafe font stack is left out', () => {
  const css = scopedCssOf('.title { margin: 0; }', { scope: 'S', heading: { font: '"Fraunces", serif', weight: 600 } });

  assert.ok(css.startsWith('S {\n:where(h1, h2, h3, h4) { font-family: "Fraunces", serif; font-weight: 600; }\n'));
  assert.ok(css.indexOf(':where(') < css.indexOf('.title'));
  assert.equal(
    scopedCssOf('.a { color: red; }', {
      scope: 'S',
      heading: { font: 'x; } body { color: red', weight: null },
    }).includes('body'),
    false,
  );
  assert.equal(scopedCssOf('.a { color: red; }', { scope: 'S' }), 'S {\n.a { color: red; }\n}');
});

test('a child combinator at the start of a rule stays inside the section', () => {
  assert.match(scopedCssOf('> header { padding: 1rem; }', { scope: '[x]' }), /> header/);
  assert.match(scopedCssOf('.a, > b { color: red; }', { scope: '[x]' }), /> b/);
});

test('commas in strings and attribute values do not split selectors', () => {
  assert.doesNotThrow(() => scopedCssOf('[aria-label="a, + b"] { color: red; }', { scope: '[x]' }));
  assert.doesNotThrow(() => scopedCssOf("[title='x, ~ y'] { color: red; }", { scope: '[x]' }));
  assert.throws(() => scopedCssOf('[title="x"], + b { color: red; }', { scope: '[x]' }), /darf nicht/);
});

test('every valid HTML datetime value is accepted', () => {
  for (const value of [
    '09:30:00.500',
    '09:30:00.5',
    '09:30:00.123456',
    '2026-01-10',
    '2026-01',
    '2026',
    '2026-W05',
    '01-10',
    '2026-01-10T18:30',
    '2026-01-10 18:30:15.25',
    '2026-01-10T18:30:15.250Z',
    '2026-01-10T18:30+02:00',
    'PT1H30M',
    'P2DT3H',
    '1h 30m',
  ]) {
    assert.doesNotThrow(() => freeTreeOf(`<time datetime="${value}">x</time>`), value);
  }
  assert.throws(() => freeTreeOf('<time datetime="soon">x</time>'), /datetime/);
  assert.throws(() => freeTreeOf('<time datetime="25:99">x</time>'), /datetime/);
});

test('no selector in section CSS matches outside the section', () => {
  for (const css of [
    '& + .x { color: red; }',
    '.a & { color: red; }',
    ':is(&) { color: red; }',
    '+ .x { }',
    '~ .x { }',
  ]) {
    assert.throws(() => scopedCssOf(css, { scope: '[x]' }), /darf nicht/, css);
  }
  assert.doesNotThrow(() => scopedCssOf('.a { & + .b { color: red; } }', { scope: '[x]' }));
  assert.doesNotThrow(() => scopedCssOf('@media (min-width: 1px) { .a { color: red; } }', { scope: '[x]' }));
  assert.throws(
    () => scopedCssOf('@media (min-width: 1px) { & + .x { color: red; } }', { scope: '[x]' }),
    /darf nicht/,
  );
});

test('the first part node of a ref is found in document order, also inside another part', () => {
  const tree = freeTreeOf(
    '<div><studio-part ref="card" class="a"><studio-part ref="match-card" class="first">X</studio-part></studio-part><studio-part ref="match-card" class="second">Y</studio-part></div>',
  );
  assert.equal(firstPartOf(tree, 'match-card')?.className, 'first');
  assert.equal(firstPartOf(tree, 'card')?.className, 'a');
  assert.equal(firstPartOf(tree, 'nope'), null);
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

test('a studio-role element stands inside a studio-part; an ARIA role stays refused', () => {
  const [part] = freeTreeOf('<studio-part ref="k"><div class="go" studio-role="next">Weiter</div></studio-part>');
  assert.equal(part.children[0].role, 'next');
  assert.equal(part.children[0].tag, 'div');
  assert.throws(
    () => freeTreeOf('<div studio-role="next">x</div>'),
    /studio-role="next"> steht nur in einem <studio-part>/u,
  );
  assert.throws(() => freeTreeOf('<studio-part ref="k"><div studio-role="Next">x</div></studio-part>'), /Rollenname/u);
  assert.throws(
    () => freeTreeOf('<studio-part ref="k"><div role="button">x</div></studio-part>'),
    /"role" ist nicht erlaubt/u,
  );
});

test('the roles under a part are checked against its headless registry row', () => {
  const tiers = { stage: 'headless', plain: undefined };
  const partOf = (ref) =>
    ref in tiers ? { kind: 'carousel', headless: headlessOf('carousel', tiers[ref]) } : undefined;
  const errorsOf = (html) => headlessRoleErrorsOf(freeTreeOf(html), partOf);
  const track = '<div studio-role="track"><div>a</div><div>b</div></div>';

  assert.deepEqual(
    errorsOf(
      `<studio-part ref="stage">${track}<div class="nav"><div studio-role="previous"></div><div studio-role="next"></div></div></studio-part>`,
    ),
    [],
  );
  assert.match(errorsOf(`<studio-part ref="plain">${track}</studio-part>`)[0], /"tier": "headless"/u);
  assert.match(
    errorsOf(`<studio-part ref="stage">${track}<div studio-role="dots"></div></studio-part>`)[0],
    /"dots" gibt es nicht; Rollen von carousel: track, previous, next/u,
  );
  assert.match(
    errorsOf(`<studio-part ref="stage">${track}<div studio-role="dots"></div></studio-part>`)[0],
    /track: the sliding track; each child is one slide \(et-scrollable, direkt im Teil, genau einmal\); previous: goes one slide back \(button, irgendwo im Teil\)/u,
  );
  assert.match(
    errorsOf('<studio-part ref="stage"><div studio-role="next"></div></studio-part>')[0],
    /"track" steht genau einmal/u,
  );
  assert.match(
    errorsOf(`<studio-part ref="stage"><div>${track}</div></studio-part>`)[0],
    /"track" steht direkt im <studio-part>; Rollen von carousel/u,
  );
  assert.match(
    errorsOf(`<studio-part ref="stage">${track}${track}</studio-part>`)[0],
    /"track" steht genau einmal im Teil, nicht 2/u,
  );
});

test('a free page session prompt leaves out the section format rules', () => {
  const prompt = instructionsOf(false, { freePage: true });

  assert.doesNotMatch(prompt, /### Section format/);
  assert.doesNotMatch(prompt, /`scrollable` or `carousel` part/);
  assert.match(prompt, /### Changes to the page/);
  assert.match(prompt, /## Start page/);
});

test('a menu or sheet part splits its children into the button label and its links, and is refused without a link', () => {
  const [part] = freeTreeOf(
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
      ['element', 'a'],
      ['element', 'a'],
    ],
  );

  const kindOf = (ref) => (ref === 'leer' || ref === 'navi' ? 'menu' : undefined);
  assert.deepEqual(partChildErrorsOf([part], kindOf), []);
  const errors = partChildErrorsOf(
    freeTreeOf('<div><studio-part ref="leer">Mehr</studio-part><studio-part ref="knopf">Los</studio-part></div>'),
    kindOf,
  );
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^Teil "leer": menu .*mindestens einen Link <a href="…">/u);
});

test('a plain element in a section takes data-only phone or desktop and keeps it', () => {
  const [phone, desktop] = freeTreeOf('<nav data-only="phone">Menü</nav><div data-only="desktop"></div>');

  assert.equal(phone.only, 'phone');
  assert.equal(desktop.only, 'desktop');
  assert.throws(() => freeTreeOf('<p data-only="tablet">x</p>'), /data-only "tablet"/u);
});
