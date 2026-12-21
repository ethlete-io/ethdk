import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { freePageCssOf } from '../src/app/free-page.ts';
import { freePageNodesOf } from '../src/app/free-section.ts';

const SCOPE = '[data-studio-section="p1"]';
const PHONE = { width: 390, height: 844 };
const scoped = (css, viewport = PHONE) => freePageCssOf(css, { scope: SCOPE, suffix: 'p1', viewport });
const bodyOf = (html) => new JSDOM(html).window.document.body;

test('freePageCssOf scopes every rule and maps :root, html and body onto the page root and body', () => {
  const css = scoped(':root { --a: 1px; } html, body { margin: 0; } body.dark .x > a { color: red }');

  assert.match(css, /:where\(\[data-studio-section="p1"\]\) \[data-free-root\] \{ --a: 1px; \}/u);
  assert.match(css, /\[data-free-root\], :where\(\[data-studio-section="p1"\]\) div:where\(\[data-free-body\]\) \{/u);
  assert.match(css, /div:where\(\[data-free-body\]\)\.dark \.x > a:where\(\[data-free-el\]\) \{ color: red \}/u);
  assert.doesNotMatch(css, /(^|\n)\s*(html|body|:root)\b/u);
});

test('freePageCssOf turns width media queries into studio-free-page container queries and vw into cqw', () => {
  const css = scoped(
    '@media screen and (max-width: 700px) { .a { width: 50vw } } @media (hover: hover) { .b:hover { color: blue } }',
  );

  assert.match(css, /@container studio-free-page \(max-width: 700px\) \{/u);
  assert.match(css, /width: 50cqw/u);
  assert.match(css, /@media \(hover: hover\) \{/u);
  assert.match(css, /:where\(\[data-studio-section="p1"\]\) \.b:hover/u);
});

test("freePageCssOf scopes a * or bare-tag subject to the page's own elements, a class, id or attribute subject as written", () => {
  const css = scoped(
    '* { margin: 0 } p::before, .a > li:hover::after { content: "" } .b, #c, [d] span.e { color: red }',
  );

  assert.match(css, /\) \*:where\(\[data-free-el\]\) \{/u);
  assert.match(css, /\) p:where\(\[data-free-el\]\)::before, /u);
  assert.match(css, /\.a > li:hover:where\(\[data-free-el\]\)::after \{/u);
  assert.match(
    css,
    /\) \.b, :where\(\[data-studio-section="p1"\]\) #c, :where\(\[data-studio-section="p1"\]\) \[d\] span\.e \{/u,
  );
});

test('freePageCssOf answers height and orientation features against the viewport and nests the rest', () => {
  const css = (query, viewport) => scoped(`@media ${query} { .a { color: red } }`, viewport).split(' {')[0];

  assert.equal(css('(max-width: 600px) and (orientation: portrait)'), '@container studio-free-page (max-width: 600px)');
  assert.equal(css('(max-width: 600px) and (orientation: portrait)', { width: 1280, height: 800 }), '@media not all');
  assert.equal(css('(min-height: 700px)'), '@media all');
  assert.equal(css('(600px < height <= 900px) and (hover: hover)'), '@media (hover: hover)');
  assert.equal(css('(min-aspect-ratio: 16/9)'), '@media not all');
  assert.equal(
    scoped('@media (min-width: 900px) and (hover: hover) { .a { color: red } }'),
    '@container studio-free-page (min-width: 900px) { @media (hover: hover) {:where([data-studio-section="p1"]) .a { color: red }\n}}\n',
  );
  assert.equal(
    scoped('@media (max-width: 600px), (hover: none) and (orientation: portrait) { .a { color: red } }')
      .match(/@\w+[^{]*/gu)
      .join('|'),
    '@container studio-free-page (max-width: 600px) |@media (hover: none) ',
  );
  assert.equal(css('print and (orientation: landscape)'), '@media not all');
  assert.equal(css('not all and (orientation: portrait)'), '@media not all');
  assert.equal(css('not (orientation: landscape)'), '@media all');
});

test('freePageCssOf keeps a hoisted keyframes block only when a width feature against vh holds on the frame', () => {
  const css = (query, viewport) =>
    scoped(`@media ${query} { @keyframes spin { to { opacity: 0 } } .a { animation: spin 1s } }`, viewport);

  assert.doesNotMatch(css('(width >= 100vh)'), /@keyframes|spin/u);
  assert.match(css('(width >= 100vh)', { width: 1280, height: 800 }), /@keyframes spin-p1/u);
});

test('freePageCssOf compares a width feature in vh with the frame height, not the canvas', () => {
  const css = (query) => scoped(`@media ${query} { .a { color: red } }`).split(' {')[0];

  assert.equal(css('(min-width: 100vh)'), '@media not all');
  assert.equal(css('(max-width: 100vh)'), '@media all');
  assert.equal(css('(min-width: 50vw)'), '@media all');
});

test('freePageCssOf reads media rem and em against the browser default font size', () => {
  const css = (query, mediaFontPx) =>
    freePageCssOf(`@media ${query} { .a { color: red } }`, {
      scope: SCOPE,
      suffix: 'p1',
      viewport: PHONE,
      mediaFontPx,
    }).split(' {')[0];

  assert.equal(css('(max-width: 20rem)', 20), '@container studio-free-page (max-width: 400px)');
  assert.equal(css('(max-width: 20rem)', 16), '@container studio-free-page (max-width: 320px)');
  assert.equal(css('(min-height: 50rem)', 20), '@media not all');
  assert.equal(css('(min-height: 50rem)', 16), '@media all');
});

test('freePageCssOf renames keyframes per page, keeps font faces and drops imports', () => {
  const css = scoped(
    '@import url(x.css); @keyframes fade { from { opacity: 0 } to { opacity: 1 } } .c { animation: fade 1s } @font-face { font-family: X; src: url("a.woff2"); }',
  );

  assert.match(css, /@keyframes fade-p1 \{ from \{ opacity: 0 \} to \{ opacity: 1 \} \}/u);
  assert.match(css, /animation: fade-p1 1s/u);
  assert.match(css, /@font-face \{ font-family: X; src: url\("a\.woff2"\); \}/u);
  assert.doesNotMatch(css, /@import/u);
});

test('freePageNodesOf keeps elements as themselves, a studio-part as its part and drops scripts and handlers', () => {
  const nodes = freePageNodesOf(
    bodyOf(
      '<header data-section="kopf" onclick="x()"><studio-part ref="go" class="cta">Los</studio-part><script>alert(1)</script><svg viewBox="0 0 1 1"><path d="M0"/></svg><a href="javascript:x()">y</a></header>',
    ),
  );
  const [header] = nodes;

  assert.equal(header.kind, 'raw');
  assert.deepEqual(header.attributes, [['data-section', 'kopf']]);
  assert.deepEqual(
    header.children.map((child) => child.kind + ':' + (child.tag ?? child.ref)),
    ['part:go', 'raw:svg', 'raw:a'],
  );
  assert.equal(header.children[0].className, 'cta');
  assert.equal(header.children[1].namespace, 'svg');
  assert.equal(header.children[1].children[0].namespace, 'svg');
  assert.deepEqual(header.children[2].attributes, []);
});

test('a studio-part keeps the device it declares with data-only, like any element of the page', () => {
  const [part, plain] = freePageNodesOf(
    bodyOf('<studio-part ref="navi" data-only="phone">Menü</studio-part><nav data-only="desktop">Start</nav>'),
  );

  assert.equal(part?.kind, 'part');
  assert.equal(part.only, 'phone');
  assert.deepEqual(plain.attributes, [['data-only', 'desktop']]);
});

test('every Studio element keeps the device it declares with data-only', () => {
  const nodes = freePageNodesOf(
    bodyOf(
      '<studio-icon name="menu" data-only="phone"></studio-icon><studio-logo data-only="desktop"></studio-logo>' +
        '<studio-media kind="video" label="Clip" data-only="phone"></studio-media>' +
        '<studio-media kind="image" label="Bild" asset="bild-a" purpose="Bild" aspect="2:3" data-only="desktop"></studio-media>' +
        '<studio-repeat set="liste" data-only="phone"><studio-field name="titel"></studio-field></studio-repeat>',
    ),
  );

  assert.deepEqual(
    nodes.map((node) => [node.kind, node.only]),
    [
      ['icon', 'phone'],
      ['logo', 'desktop'],
      ['media', 'phone'],
      ['media', 'desktop'],
      ['repeat', 'phone'],
    ],
  );
});

test('one bad studio element is skipped, its children and the rest of the page stay, and the error is reported', () => {
  const errors = [];
  const nodes = freePageNodesOf(
    bodyOf(
      '<p>vor</p><studio-part><span>innen</span></studio-part><studio-icon name="m" color="red"></studio-icon><p>nach</p>',
    ),
    (message) => errors.push(message),
  );

  assert.deepEqual(
    nodes.map((node) => node.tag),
    ['p', 'span', 'p'],
  );
  assert.equal(errors.length, 2);
  assert.match(errors[0], /<studio-part> braucht "ref"/u);
  assert.match(errors[1], /Attribut "color"/u);
});

test('freePageCssOf rewrites a media query nested in a media query inside a rule', () => {
  const css = scoped('.a { @media (max-width: 500px) { @media (max-width: 450px) { color: red } } }');

  assert.match(css, /@container studio-free-page \(max-width: 450px\)/u);
  assert.doesNotMatch(css, /@media/u);
});

test('freePageCssOf reads a parenthesised or-group like its ungrouped query', () => {
  const css = (query, viewport) => scoped(`@media ${query} { .a { color: red } }`, viewport).split(' {')[0];

  assert.equal(css('((max-width: 500px) or (orientation: portrait))'), '@media all');
  assert.equal(
    css('(((max-width: 500px) or (orientation: landscape)))'),
    '@container studio-free-page (max-width: 500px)',
  );
  assert.equal(
    css('((min-width: 900px) or (orientation: landscape))'),
    '@container studio-free-page (min-width: 900px)',
  );
  assert.equal(css('((min-width: 900px) or (orientation: landscape))', { width: 1280, height: 800 }), '@media all');
  assert.equal(css('(max-width: 500px)'), '@container studio-free-page (max-width: 500px)');
});

test('freePageCssOf negates a conjunction of a frame width and a canvas feature as two alternatives', () => {
  const css = scoped('@media not screen and (max-width: 500px) and (hover: hover) { .a { color: red } }');

  assert.match(css, /@container studio-free-page not \(\(max-width: 500px\)\) \{/u);
  assert.match(css, /@media not \(\(hover: hover\)\) \{/u);
  assert.equal(
    scoped('@media not (max-width: 500px) and (hover: hover) { .a { color: red } }').match(/@\w+[^{]*/gu)?.length,
    2,
  );
});

test('freePageCssOf leaves an escaped closing parenthesis in an unquoted url() alone', () => {
  assert.match(scoped('.a { background: url(icon\\)50vw.svg) }'), /url\(icon\\\)50vw\.svg\)/u);
});

test('freePageCssOf rewrites a viewport unit written with a css escape', () => {
  assert.match(scoped('.a { width: 10v\\77 }'), /width: 10cqw/u);
  assert.match(scoped('.a { width: 10\\76 w; height: 5\\76h }', PHONE), /width: 10cqw/u);
  assert.match(
    freePageCssOf('.a { width: 10v\\77 }', { scope: null, suffix: 'p', viewport: PHONE }),
    /calc\(10 \* var\(--studio-vw\)\)/u,
  );
  assert.match(scoped('.a { width: 10v\\77x }'), /width: 10v\\77x/u);
});
