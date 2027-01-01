import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { designTailwindCssOf } from '../design-tailwind.mts';

const GENERATED = `
@layer theme {
  :root, :host {
    --color-et-tone-fill: var(--et-tone-fill-rest);
  }
}
@layer base {
  :root, .et-color--brand { --et-tone-fill-rest: rgb(1 2 3); }
}
@layer utilities {
  .flex { display: flex; }
  .h-screen { height: 100vh; }
  .group-hover\\:x { &:is(:where(.group):hover *) { color: red; } }
  .a, .b { top: 0; }
  @media (width >= 768px) {
    .md\\:p-10 { padding: 10px; }
  }
  @keyframes spin { from { opacity: 0; } to { opacity: 1; } }
}
@layer properties {
  @supports (x: y) { *, ::before { --tw-x: 0; } }
}
`;

test('designTailwindCssOf scopes theme and utilities to the design host and drops the base layer', () => {
  const css = designTailwindCssOf(GENERATED);

  assert.match(css, /\[data-design-host\] \{\s*--color-et-tone-fill: var\(--et-tone-fill-rest\)/u);
  assert.match(css, /@layer design-utilities \{\s*\[data-design-host\] \.flex \{/u);
  assert.doesNotMatch(css, /@layer utilities/u);
  assert.match(css, /\[data-design-host\] \.a, \[data-design-host\] \.b \{/u);
  assert.match(css, /\[data-design-host\] \.group-hover\\:x \{\s*&:is\(:where\(\.group\):hover \*\)/u);
  assert.doesNotMatch(css, /:root|:host|et-color--brand/u);
  assert.match(css, /@keyframes spin \{\s*from \{/u);
  assert.match(css, /\*, ::before \{ --tw-x: 0; \}/u);
});

test('designTailwindCssOf turns breakpoints into frame container queries and 100vh into the frame height', () => {
  const css = designTailwindCssOf(GENERATED);

  assert.match(css, /@container studio-free-page \(width >= 768px\) \{\s*\[data-design-host\] \.md\\:p-10/u);
  assert.match(css, /height: calc\(100 \* var\(--studio-vh\)\)/u);
  assert.doesNotMatch(css, /@media \(width/u);
});

test('designTailwindCssOf keeps rem and px breakpoints in ascending order of their width', () => {
  const css = designTailwindCssOf(`
@layer utilities {
  .p-4 { padding: 4px; }
  @media (width >= 1024px) {
    .lg\\:p-10 { padding: 10px; }
  }
  @media (width >= 48rem) {
    .min-\\[48rem\\]\\:p-4 { padding: 4px; }
  }
}`);

  assert.ok(
    css.indexOf('min-\\[48rem\\]\\:p-4') < css.indexOf('lg\\:p-10'),
    'the 768px rule comes before the 1024px rule',
  );
  assert.match(css, /@container studio-free-page \(width >= 768px\)/u);
});

test('designTailwindCssOf keeps an arbitrary viewport utility selector as authored and rewrites its declaration', () => {
  const css = designTailwindCssOf('@layer utilities { .h-\\[50vh\\] { height: 50vh; } .w-screen { width: 100vw; } }');

  assert.match(css, /\[data-design-host\] \.h-\\\[50vh\\\] \{\s*height: calc\(50 \* var\(--studio-vh\)\)/u);
  assert.doesNotMatch(css, /\.h-\\\[calc/u);
});

test('designTailwindCssOf reads an escaped quote in a class name as a part of the name, not as the start of a string', () => {
  const css = designTailwindCssOf(`@layer utilities {
  .before\\:content-\\[\\'\\'\\] {
    &::before {
      --tw-content: '';
      content: var(--tw-content);
    }
  }
  .after\\:content-\\[\\'x\\] {
    height: 50vh;
  }
  .flex {
    display: flex;
  }
}`);

  assert.match(css, /\[data-design-host\] \.before\\:content-\\\[\\'\\'\\\] \{/u);
  assert.match(css, /content: var\(--tw-content\)/u);
  assert.match(css, /height: calc\(50 \* var\(--studio-vh\)\)/u);
  assert.match(css, /\[data-design-host\] \.flex \{\s*display: flex/u);
  assert.equal(css.split('{').length, css.split('}').length);
});

test('designTailwindCssOf defines the frame width variable where the design host can read it', () => {
  const css = designTailwindCssOf('@layer utilities { .w-screen { width: 100vw; } }');

  assert.match(css, /width: calc\(100 \* var\(--studio-vw\)\)/u);
  assert.match(
    css,
    /style\(--studio-device: phone\) \{\s*:host, \[data-design-host\] \{ --studio-vw: var\(--studio-screen-vw, 3\.9px\)/u,
  );
});

test('the canvas orders the design utilities after its own utilities, whose revert would cancel them', async () => {
  const canvas = await readFile(new URL('../src/canvas/canvas.css', import.meta.url), 'utf8');

  assert.match(
    canvas,
    /@layer design-modals, design-icon-size, theme, base, components, utilities, design-pictures, design-utilities;/u,
  );
});
