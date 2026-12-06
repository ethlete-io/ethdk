import { describe, expect, it } from 'vitest';
import { ResolvedProduct } from '../resolve-product';
import { buttonLooksOnWrappersOf } from './button-look-on-wrapper';

const productOf = (css: string, name = 'tomflix', origin = 'product', source = ''): ResolvedProduct =>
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
        source,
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

  it('fails an arbitrary-property class in the markup on an element that is not the button', () => {
    const source = `template: \`
      <div class="flex [--et-button-border-radius:999px] md:[--et-button-padding:1.2rem]">
        <button et-button>Filter</button>
      </div>\``;
    const problems = buttonLooksOnWrappersOf(productOf('', 'tomflix', 'product', source));

    expect(problems).toHaveLength(1);
    expect(problems[0]?.file).toBe('search-capsule.ts');
    expect(problems[0]?.message).toContain('<div> (line 2) sets --et-button-border-radius, --et-button-padding');
    expect(problems[0]?.message).toContain('a sketch of components/button');
  });

  it('passes arbitrary-property classes on the button itself or aimed at it, and inherited ones', () => {
    const source = `template: \`
      <button et-button class="[--et-button-border-radius:999px]">a</button>
      <a etButton class="[--et-button-padding:0]">b</a>
      <div class="[&_.et-button]:[--et-button-padding:0] [--et-button-font-size:1rem]"></div>\``;

    expect(buttonLooksOnWrappersOf(productOf('', 'tomflix', 'product', source))).toEqual([]);
  });

  it('passes a product class that the part passes to the SDK button, the tomflix components/button case', () => {
    const product = {
      name: 'tomflix',
      configFile: '/nowhere/.ethlete/design/config.json',
      parts: [
        {
          layer: 'components',
          name: 'button',
          file: 'button.ts',
          css: 'tomflix-button.css',
          cssSource: `@layer components {
  .tfx-button {
    --et-button-border-radius: 0.8rem;
    --et-button-font-weight: 500;
  }

  .tfx-button[data-size='md'] {
    --et-button-padding: 1.1rem 1.6rem;
    --et-button-gap: 0.8rem;
  }
}`,
          source: "button({ ...options, class: classes('tfx-button', options.color) });",
          origin: 'product',
        },
      ],
    } as ResolvedProduct;

    expect(buttonLooksOnWrappersOf(product)).toEqual([]);
    expect(buttonLooksOnWrappersOf(productOf('.tfx-button { --et-button-padding: 0 }'))).toHaveLength(1);
  });

  it('still fails the capsule wrapper when its markup passes another class to the SDK button', () => {
    const source = `<div class="tfx-search-capsule flex rounded-full">
  \${button({ label: 'Filter', class: 'tfx-capsule-button' })}
  <button class="tfx-capsule-icon">A-Z</button>
</div>`;

    expect(buttonLooksOnWrappersOf(productOf(capsule, 'tomflix', 'product', source))).toHaveLength(1);
  });

  it('passes a class on a native button or role=button element', () => {
    const css = '.tfx-pill { --et-button-padding: 0 }';

    expect(
      buttonLooksOnWrappersOf(productOf(css, 'tomflix', 'product', '<button class="tfx-pill">x</button>')),
    ).toEqual([]);
    expect(
      buttonLooksOnWrappersOf(productOf(css, 'tomflix', 'product', '<a role="button" class="tfx-pill">x</a>')),
    ).toEqual([]);
    expect(buttonLooksOnWrappersOf(productOf(css, 'tomflix', 'product', '<div class="tfx-pill">x</div>'))).toHaveLength(
      1,
    );
  });
});
