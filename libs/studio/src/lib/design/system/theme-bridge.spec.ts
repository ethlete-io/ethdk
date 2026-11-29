import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { changesOnlyThemeBridge, foundationTokensOf } from './theme-bridge';

const STUDIO_PATCH = readFileSync(join(__dirname, '__fixtures__/studio-styles-b966.patch'), 'utf8');
const TOKENS = new Set(['--text', '--text-muted', '--state-hover', '--state-hover-selected', '--state-press']);

const patchOf = (body: string) =>
  `diff --git a/styles.css b/styles.css\n--- a/styles.css\n+++ b/styles.css\n@@ -1,4 +1,5 @@\n${body}`;

describe('changesOnlyThemeBridge', () => {
  it('accepts the @theme state fills Studio added in 82e64993c4', () => {
    expect(changesOnlyThemeBridge({ patch: STUDIO_PATCH, tokens: TOKENS })).toBe(true);
  });

  it('refuses the same lines when a referenced token is no foundation token', () => {
    expect(changesOnlyThemeBridge({ patch: STUDIO_PATCH, tokens: new Set(['--state-hover']) })).toBe(false);
  });

  it('accepts @source line changes', () => {
    expect(
      changesOnlyThemeBridge({ patch: "-@source inline('w-12');\n+@source inline('w-12 w-128');\n", tokens: TOKENS }),
    ).toBe(true);
  });

  it.each([
    ['a literal colour', '+  --color-x: #ff0000;'],
    ['a colour function', '+  --color-x: oklch(0.6 0.1 200);'],
    ['a literal mixed in', '+  --color-x: color-mix(in oklab, var(--state-hover), red);'],
    ['an unknown token', '+  --color-x: var(--brand);'],
  ])('refuses an @theme entry with %s', (_, line) => {
    const patch = patchOf(` @theme inline {\n   --color-text: var(--text);\n${line}\n }\n`);

    expect(changesOnlyThemeBridge({ patch, tokens: TOKENS })).toBe(false);
  });

  it('refuses a bridge-shaped declaration outside @theme and a new rule', () => {
    expect(
      changesOnlyThemeBridge({ patch: patchOf(' :root {\n+  --color-x: var(--text);\n }\n'), tokens: TOKENS }),
    ).toBe(false);
    expect(
      changesOnlyThemeBridge({
        patch: patchOf(' @theme inline {\n   --color-text: var(--text);\n }\n+.x { color: var(--text); }\n'),
        tokens: TOKENS,
      }),
    ).toBe(false);
  });

  it('accepts a removed and a changed bridge entry', () => {
    const patch = patchOf(
      ' @theme inline {\n-  --color-a: var(--text);\n-  --color-b: var(--text);\n+  --color-b: var(--text-muted);\n }\n',
    );

    expect(changesOnlyThemeBridge({ patch, tokens: TOKENS })).toBe(true);
  });
});

describe('foundationTokensOf', () => {
  it('collects the custom properties of foundations parts only', () => {
    const tokens = foundationTokensOf({
      parts: [
        { layer: 'foundations', source: "const t = { '--a': 1 };", cssSource: ':root { --state-hover: 8%; }' },
        { layer: 'components', source: '', cssSource: ':root { --b: 1px; }' },
      ] as never,
    });

    expect([...tokens].sort()).toEqual(['--a', '--state-hover']);
  });
});
