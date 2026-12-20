import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { freePageCssOf } from '../src/app/free-page.ts';
import { freePageNodesOf } from '../src/app/free-section.ts';

const SCOPE = '[data-studio-section="p1"]';
const scoped = (css) => freePageCssOf(css, { scope: SCOPE, suffix: 'p1' });
const bodyOf = (html) => new JSDOM(html).window.document.body;

test('freePageCssOf scopes every rule and maps :root, html and body onto the page root and body', () => {
  const css = scoped(':root { --a: 1px; } html, body { margin: 0; } body.dark .x > a { color: red }');

  assert.match(css, /:where\(\[data-studio-section="p1"\]\) \[data-free-root\] \{ --a: 1px; \}/u);
  assert.match(css, /\[data-free-root\], :where\(\[data-studio-section="p1"\]\) div:where\(\[data-free-body\]\) \{/u);
  assert.match(css, /div:where\(\[data-free-body\]\)\.dark \.x > a \{ color: red \}/u);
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
