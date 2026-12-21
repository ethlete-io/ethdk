import assert from 'node:assert/strict';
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
  assert.match(css, /\[data-design-host\] \.flex \{/u);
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
