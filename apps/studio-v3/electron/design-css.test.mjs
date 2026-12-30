import assert from 'node:assert/strict';
import { test } from 'node:test';
import { designCssOf as designCss } from '../src/app/design-css.ts';
import { freePageCssOf } from '../src/app/free-page.ts';

const DEVICES = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };
const designCssOf = (css, assetUrlOf) => designCss(css, { devices: DEVICES, assetUrlOf });

test('designCssOf retargets :root, html and body to :host and keeps other selectors for Angular to scope', () => {
  const css = designCssOf(
    ':root { --a: 1px; } html, body { margin: 0; } body.dark .x > a, .y { color: red } html body { top: 0 }',
  );

  assert.match(css, /:host \{ --a: 1px; \}/u);
  assert.match(css, /:host, :host \{ margin: 0; \}/u);
  assert.match(css, /:host\(\.dark\) \.x > a, \.y \{ color: red \}/u);
  assert.match(css, /(^|\n):host \{ top: 0 \}/u);
  assert.doesNotMatch(css, /data-free|:where/u);
});

test('designCssOf turns width media into frame container queries, nested and mixed with other features', () => {
  const css = designCssOf(
    '@media (max-width: 700px) { .a { width: 50vw } } @media screen and (min-width: 40rem) and (hover: hover) { .b { color: blue } } @media (min-width: 1px) { @supports (display: grid) { .c { top: 0 } } }',
  );

  assert.match(
    css,
    /@container studio-free-page \(max-width: 700px\) \{\s*\.a \{ width: calc\(50 \* var\(--studio-vw\)\) \}/u,
  );
  assert.match(css, /@container studio-free-page \(min-width: 640px\) \{ @media \(hover: hover\) \{/u);
  assert.match(css, /@container studio-free-page \(min-width: 1px\) \{\s*@supports \(display: grid\) \{\s*\.c/u);
});

test('designCssOf expresses vh, vmin and vmax against the frame height variable, signs kept', () => {
  const css = designCssOf(
    '.a { height: 100vh; margin: -2.5dvh; min-height: calc(50svh - 8px); width: 10vmin; top: 5vmax }',
  );

  assert.match(css, /height: calc\(100 \* var\(--studio-vh\)\)/u);
  assert.match(css, /margin: calc\(-2\.5 \* var\(--studio-vh\)\)/u);
  assert.match(css, /calc\(calc\(50 \* var\(--studio-vh\)\) - 8px\)/u);
  assert.match(css, /width: calc\(10 \* min\(var\(--studio-vw\), var\(--studio-vh\)\)\)/u);
  assert.match(css, /top: calc\(5 \* max\(var\(--studio-vw\), var\(--studio-vh\)\)\)/u);
});

test('designCssOf evaluates height, orientation and ratio features per frame device', () => {
  const css = designCssOf(
    '@media (max-height: 800px) { .a { top: 1px } } @media (min-height: 100px) { .b { top: 1px } } @media (min-height: 5000px) { .c { top: 1px } } @media (orientation: portrait) { .d { top: 1px } } @media (min-width: 600px) and (min-height: 820px) { .e { top: 1px } }',
  );

  assert.match(css, /@container studio-free-page style\(--studio-device: desktop\) \{\s*\.a/u);
  assert.match(css, /@media all \{\s*\.b/u);
  assert.match(css, /@media not all \{\s*\.c/u);
  assert.match(css, /@container studio-free-page style\(--studio-device: phone\) \{\s*\.d/u);
  assert.match(css, /@container studio-free-page \(min-width: 600px\) and style\(--studio-device: phone\) \{\s*\.e/u);
});

test('designCssOf answers a width feature in vh per device against that frame height', () => {
  const css = designCssOf('@media (min-width: 100vh) { .a { top: 1px } }');

  assert.match(css, /@container studio-free-page style\(--studio-device: desktop\) \{\s*\.a/u);
  assert.doesNotMatch(css, /100vh/u);
});

test('designCssOf drops imports, strips comments, keeps font faces and leaves keyframe names to Angular', () => {
  const css = designCssOf(
    '@charset "utf-8"; @import url(x.css); /* note */ @font-face { font-family: F; src: url(f.woff2) } @keyframes spin { from { opacity: 0 } to { opacity: 1 } } .a { animation: spin 1s }',
  );

  assert.doesNotMatch(css, /@import|@charset|note/u);
  assert.match(css, /@font-face \{ font-family: F; src: url\(f\.woff2\) \}/u);
  assert.match(css, /@keyframes spin \{/u);
  assert.match(css, /animation: spin 1s/u);
});

test('designCssOf resolves product asset urls through the resolver and leaves others', () => {
  const css = designCssOf(
    '.a { background: url("assets/img/hero.png") } .b { background: url(https://x/y.png) }',
    (path) => (path === 'assets/img/hero.png' ? '/@fs/p/assets/img/hero.png' : null),
  );

  assert.match(css, /url\("\/@fs\/p\/assets\/img\/hero\.png"\)/u);
  assert.match(css, /url\(https:\/\/x\/y\.png\)/u);
});

test('designCssOf skips escaped quotes and braces inside strings and comments', () => {
  const css = designCssOf(
    '.x{content:"a\\"}b";color:red} /* } " */ .y{content:"/*";top:1px} @media (max-width: 700px){.z{top:2px}}',
  );

  assert.match(css, /\.x \{content:"a\\"\}b";color:red\}/u);
  assert.match(css, /\.y \{content:"\/\*";top:1px\}/u);
  assert.match(css, /@container studio-free-page \(max-width: 700px\) \{\s*\.z/u);
});

test('designCssOf rewrites a media query nested in a rule', () => {
  const css = designCssOf('.hero { color: blue; @media (max-width:500px) { color:red } }');

  assert.match(css, /@container studio-free-page \(max-width:500px\) \{ color:red \}/u);
  assert.doesNotMatch(css, /@media/u);
});

test('designCssOf keeps :not() lists in the host argument', () => {
  const css = designCssOf('body:not(.a,.b), .card { top: 0 } :is(:root:not(.a,.b), .z) .c { top: 1px }');

  assert.match(css, /:host\(:not\(\.a,\.b\)\), \.card \{/u);
  assert.match(css, /:is\(:host\(:not\(\.a,\.b\)\), \.z\) \.c/u);
});

test('designCssOf hoists or drops keyframes and layers of a width media query by the frame widths', () => {
  const always = designCssOf(
    '@media (min-width: 100px) { @keyframes spin { to { opacity: 0 } } .a { animation: spin 1s } }',
  );
  const never = designCssOf('@media (min-width: 5000px) { @keyframes spin { to { opacity: 0 } } }');
  const mixed = designCssOf('@media (min-width: 800px) { @layer base { .x { color: red } } }');

  assert.doesNotMatch(always, /@container|@media/u);
  assert.match(always, /@keyframes spin/u);
  assert.doesNotMatch(never, /keyframes/u);
  assert.match(mixed, /@container studio-free-page style\(--studio-device: desktop\) \{\s*@layer base/u);
  assert.doesNotMatch(mixed, /@media/u);
});

test('designCssOf answers not and or media queries per frame device', () => {
  const not = designCssOf('@media not (orientation: landscape) { .a { top: 1px } }');
  const or = designCssOf('@media (width < 500px) or (orientation: portrait) { .a { top: 1px } }');

  assert.match(
    not,
    /@container studio-free-page not \(style\(--studio-device: desktop\)\)|@container studio-free-page style\(--studio-device: phone\)|@container studio-free-page \(not /u,
  );
  assert.doesNotMatch(not, /@media/u);
  assert.match(
    or,
    /@container studio-free-page \(\(width < 500px\)\) or \(style\(--studio-device: phone\)\)|@container studio-free-page \(width < 500px\) or/u,
  );
  assert.doesNotMatch(or, /@media/u);
});

test('designCssOf converts media rem and em to px at the 16px browser default', () => {
  const css = designCssOf('@media (max-width: 30rem) { .a { top: 1px } } @media (min-width: 20em) { .b { top: 1px } }');

  assert.match(css, /\(max-width: 480px\)/u);
  assert.match(css, /\(min-width: 320px\)/u);
});

test('designCssOf evaluates vh in a media query per device and leaves strings, urls and exponents alone', () => {
  const css = designCssOf(
    '@media (min-height: 100vh) { .a { top: 1px } } .b { height: calc(1e-1vh + 8px); background: url("10vh.svg"); content: "5vh"; margin: 3vh }',
  );

  assert.doesNotMatch(css, /@media[^{]*var\(/u);
  assert.match(css, /@media all/u);
  assert.match(css, /height: calc\(calc\(1e-1 \* var\(--studio-vh\)\) \+ 8px\)/u);
  assert.match(css, /url\("10vh\.svg"\)/u);
  assert.match(css, /content: "5vh"/u);
  assert.match(css, /margin: calc\(3 \* var\(--studio-vh\)\)/u);
});

test('designCssOf resolves vw against the frame, not an author container', () => {
  const css = designCssOf('.a { width: 50vw; height: 10vmin }');

  assert.match(css, /width: calc\(50 \* var\(--studio-vw\)\)/u);
  assert.match(
    css,
    /@container studio-free-page style\(--studio-device: phone\) \{\s*:host, \[data-design-host\] \{ --studio-vw: var\(--studio-screen-vw, 3\.9px\)/u,
  );
  assert.doesNotMatch(css, /cqw/u);
});

test('designCssOf keeps the fragment of a product asset url and remote imports', () => {
  const css = designCssOf(
    '@import "https://example.com/fonts.css"; @import url(local.css); .a { filter: url(assets/f.svg#blur) }',
    () => '/@fs/p/f.svg',
  );

  assert.match(css, /@import "https:\/\/example\.com\/fonts\.css";/u);
  assert.doesNotMatch(css, /local\.css/u);
  assert.match(css, /url\(\/@fs\/p\/f\.svg#blur\)/u);
});

test('designCssOf keeps @import and @layer statements before the generated frame rules', () => {
  const css = designCssOf('@import "https://example.com/fonts.css"; @layer base, theme; .a { width: 10vw }');

  assert.match(css, /^@import "https:\/\/example\.com\/fonts\.css";\n@layer base, theme;\n/u);
  assert.ok(css.indexOf('--studio-vw') > css.indexOf('@import'));
});

test('designCssOf rewrites a media query nested in a media query inside a rule', () => {
  const css = designCssOf('.a { @media (max-width: 500px) { @media (max-width: 450px) { color: red } } }');

  assert.match(css, /@container studio-free-page \(max-width: 500px\)/u);
  assert.match(css, /@container studio-free-page \(max-width: 450px\)/u);
  assert.doesNotMatch(css, /@media/u);
});

test('designCssOf scopes a layer inside a mixed-device media query to the devices it holds on', () => {
  const css = designCssOf('@media (max-width: 500px) { @layer base { .a { color: red } } }');

  assert.doesNotMatch(css, /@media/u);
  assert.match(css, /@container studio-free-page style\(--studio-device: phone\) \{\s*@layer base/u);
});

test("designCssOf narrows a free page's * to the page's own elements, and a named element to the tags the page writes, SDK parts too", () => {
  const css = designCss(
    '* { margin: 0 } *::before, .x :not(a) { top: 0 } p::before, .x a, :is(b, i) { left: 0 } .y, body { color: red }',
    {
      devices: DEVICES,
      freePage: true,
    },
  );

  assert.match(css, /\*:where\(\[data-free-el\]\) \{ margin: 0 \}/u);
  assert.match(css, /\*:where\(\[data-free-el\]\)::before, \.x :not\(a\):where\(\[data-free-el\]\) \{ top: 0 \}/u);
  assert.match(
    css,
    /\bp:where\(\[data-free-el\], \[data-sdk\]\)::before, \.x a:where\(\[data-free-el\], \[data-sdk\]\), :is\(b, i\):where\(\[data-free-el\], \[data-sdk\]\) \{ left: 0 \}/u,
  );
  assert.match(css, /\.y, :host \{ color: red \}/u);
  assert.doesNotMatch(designCssOf('* { margin: 0 }'), /data-free-el/u);
});

test('designCssOf leaves the css of a cut section on its own tag, also where an SDK directive stands on that tag', () => {
  const css = ':host(.x) { padding: 4px }\n:host { color: red }\n:host(.x):hover::before { top: 0 }\n';
  assert.equal(designCss(css, { devices: DEVICES, freePage: true }).trim(), css.trim());
});

test('designCssOf narrows the css of a cut section on its own tag exactly where it narrows the rule of the whole page', () => {
  const narrowed = (selector) =>
    designCss(`${selector} { top: 0 }`, { devices: DEVICES, freePage: true }).includes('data-free-el');
  for (const subject of [
    '*',
    ':not(p)',
    '*:hover',
    ':is(*, p)',
    'p',
    '[title]',
    'p:not(.x)',
    'p:hover',
    '.x',
    'p.x',
    '#x',
    'p.x:not(a)',
  ])
    assert.equal(narrowed(`:host(${subject})`), narrowed(subject), subject);
  assert.equal(narrowed(':host(*)::before'), true);
});

const preludeOf = (query) => designCssOf(`@media ${query} { .a { color: red } }`).split(' {')[0];

test('designCssOf reads a parenthesised or-group like its ungrouped query', () => {
  assert.equal(
    preludeOf('((max-width: 500px) or (orientation: portrait))'),
    '@container studio-free-page ((max-width: 500px)) or (style(--studio-device: phone))',
  );
  assert.equal(
    preludeOf('(((max-width: 500px) or (orientation: landscape)))'),
    '@container studio-free-page ((max-width: 500px)) or (style(--studio-device: desktop))',
  );
});

test('designCssOf negates a conjunction of a frame width and a canvas feature as two alternatives', () => {
  for (const query of [
    'not screen and (max-width: 500px) and (hover: hover)',
    'not (max-width: 500px) and (hover: hover)',
  ]) {
    const css = designCssOf(`@media ${query} { .a { color: red } }`);

    assert.match(css, /@container studio-free-page not \(\(max-width: 500px\)\) \{/u);
    assert.match(css, /@media not \(\(hover: hover\)\) \{/u);
    assert.equal(css.match(/@\w+[^{]*/gu).length, 2);
  }
});

test('designCssOf answers each query of a comma list by itself', () => {
  const css = designCssOf('@media (max-width: 600px), (hover: none) and (orientation: portrait) { .a { color: red } }');

  assert.match(css, /@container studio-free-page \(max-width: 600px\) \{/u);
  assert.match(css, /@container studio-free-page style\(--studio-device: phone\) \{ @media \(hover: none\) \{/u);
});

test('designCssOf evaluates a height range against the frame devices', () => {
  assert.equal(preludeOf('(600px < height <= 900px) and (hover: hover)'), '@media (hover: hover)');
});

test('designCssOf leaves an escaped closing parenthesis in an unquoted url() alone', () => {
  assert.match(designCssOf('.a { background: url(icon\\)50vw.svg) }'), /url\(icon\\\)50vw\.svg\)/u);
});

test('designCssOf rewrites a viewport unit written with a css escape', () => {
  const css = designCssOf('.a { width: 10v\\77 } .b { width: 10\\76 w; height: 5\\76h } .c { width: 10v\\77x }');

  assert.match(css, /\.a \{ width: calc\(10 \* var\(--studio-vw\)\)\}/u);
  assert.match(css, /\.b \{ width: calc\(10 \* var\(--studio-vw\)\); height: calc\(5 \* var\(--studio-vh\)\) \}/u);
  assert.match(css, /\.c \{ width: 10v\\77x \}/u);
});

test('a media rem resolves against the browser default font size it is given', () => {
  const prelude = (query, mediaFontPx) =>
    freePageCssOf(`@media ${query} { .a { color: red } }`, { devices: DEVICES, mediaFontPx }).split(' {')[0];

  assert.equal(prelude('(max-width: 20rem)', 20), '@container studio-free-page (max-width: 400px)');
  assert.equal(prelude('(min-height: 50rem)', 20), '@media not all');
  assert.equal(prelude('(min-height: 50rem)', 16), '@media all');
});
