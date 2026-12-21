import assert from 'node:assert/strict';
import { test } from 'node:test';
import { designCssOf as designCss } from '../src/app/design-css.ts';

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

  assert.match(css, /@container studio-free-page \(max-width: 700px\) \{\s*\.a \{ width: 50cqw \}/u);
  assert.match(css, /@container studio-free-page \(min-width: 40rem\) \{ @media \(hover: hover\) \{/u);
  assert.match(css, /@container studio-free-page \(min-width: 1px\) \{\s*@supports \(display: grid\) \{\s*\.c/u);
});

test('designCssOf expresses vh, vmin and vmax against the frame height variable, signs kept', () => {
  const css = designCssOf(
    '.a { height: 100vh; margin: -2.5dvh; min-height: calc(50svh - 8px); width: 10vmin; top: 5vmax }',
  );

  assert.match(css, /height: calc\(100 \* var\(--studio-vh\)\)/u);
  assert.match(css, /margin: calc\(-2\.5 \* var\(--studio-vh\)\)/u);
  assert.match(css, /calc\(calc\(50 \* var\(--studio-vh\)\) - 8px\)/u);
  assert.match(css, /width: calc\(10 \* min\(1cqw, var\(--studio-vh\)\)\)/u);
  assert.match(css, /top: calc\(5 \* max\(1cqw, var\(--studio-vh\)\)\)/u);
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
