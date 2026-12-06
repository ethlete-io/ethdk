import { describe, expect, it } from 'vitest';
import { ResolvedProduct } from '../resolve-product';
import { buttonLooksOnWrappersOf } from './button-look-on-wrapper';

const productOf = (css: string, name = 'tomflix', origin = 'product'): ResolvedProduct =>
  ({
    name,
    configFile: '/nowhere/.ethlete/design/config.json',
    parts: [
      {
        layer: 'components',
        name: 'search-capsule',
        file: 'search-capsule.ts',
        css: 'search-capsule.css',
        cssSource: css,
        source: '',
        origin,
      },
    ],
  }) as ResolvedProduct;

const capsule = `@layer components {
  .tfx-search-capsule {
    --et-tone-text-rest: var(--et-surface-text);
    --et-button-border-radius: 999px;
    --et-button-font-size: 1.4rem;
    --et-button-padding: 1.2rem 1.6rem;
    --et-icon-button-size: 4.4rem;
  }
}`;

describe('buttonLooksOnWrappersOf', () => {
  it('fails a wrapper that sets non-inherited SDK button properties, naming the button part', () => {
    const problems = buttonLooksOnWrappersOf(productOf(capsule));

    expect(problems).toHaveLength(1);
    expect(problems[0]?.rule).toBe('BUTTON-LOOK-ON-WRAPPER');
    expect(problems[0]?.message).toContain(
      '.tfx-search-capsule (line 2) sets --et-button-border-radius, --et-button-padding',
    );
    expect(problems[0]?.message).toContain('a sketch of components/button');
    expect(problems[0]?.file).toBe('search-capsule.css');
  });

  it('fails a descendant selector whose subject is not the button', () => {
    expect(buttonLooksOnWrappersOf(productOf('.et-button .tfx-label { --et-button-padding: 0 }'))).toHaveLength(1);
    expect(buttonLooksOnWrappersOf(productOf(':root { --et-button-border-radius: 0 }'))).toHaveLength(1);
  });

  it('passes values set on the button itself, also nested and through :where()', () => {
    const css = `.tfx-capsule .et-button { --et-button-border-radius: 999px; }
      .tfx-capsule :where(.et-icon-button) { --et-button-padding: 0; }
      button[et-button] { --et-button-line-height: 2rem; }
      .et-button { &:where([data-size='xs']) { --et-button-padding: 0; } }
      .tfx-capsule { .et-button { --et-button-gap: 0; } }`;

    expect(buttonLooksOnWrappersOf(productOf(css))).toEqual([]);
  });

  it('passes inherited button properties, the sdk product and parts from the base', () => {
    expect(
      buttonLooksOnWrappersOf(productOf('.tfx-a { --et-button-font-size: 1rem; --et-icon-button-size: 4rem }')),
    ).toEqual([]);
    expect(buttonLooksOnWrappersOf(productOf(capsule, 'sdk'))).toEqual([]);
    expect(buttonLooksOnWrappersOf(productOf(capsule, 'tomflix', 'base'))).toEqual([]);
  });
});
