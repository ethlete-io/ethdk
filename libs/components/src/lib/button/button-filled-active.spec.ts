import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(import.meta.url).replace(/[^/]+$/, 'button.component.css'), 'utf8');

describe('button filled active', () => {
  // A pressed filled button mixes 96% of the primary colour with its active fill, and a disabled button never does.
  it('mixes 96% primary with the active fill behind a guard that skips disabled buttons and pressed buttons with a non-filled look', () => {
    expect(css).toMatch(
      /&:not\(\[disabled\], \[aria-disabled='true'\], \[data-pressed='true'\]:not\(\[data-pressed-variant='filled'\]\)\):active\s*\{\s*--_et-button-background:\s*color-mix\(\s*in srgb,\s*var\(--et-tone-fill-rest\) 96%,\s*var\(--et-tone-fill-active, var\(--et-tone-fill-rest\)\)\s*\)/,
    );
  });
});
