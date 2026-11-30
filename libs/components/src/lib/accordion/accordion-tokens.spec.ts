import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// jsdom drops the component stylesheet whole (`@layer`, nesting), so the source text is the only place the
// hover rules are observable from a spec.
const css = readFileSync(fileURLToPath(import.meta.url).replace(/[^/]+$/, 'accordion.component.css'), 'utf8');

describe('accordion.component.css hover tokens', () => {
  it('lets --et-accordion-header-hover: transparent drop the tint', () => {
    expect(css).toMatch(/&:hover\s*\{\s*background: var\(\s*--et-accordion-header-hover,/);
  });

  it('decorates the title text through --et-accordion-header-hover-text-decoration, none by default', () => {
    expect(css).toContain('text-decoration: var(--et-accordion-header-hover-text-decoration, none)');
  });

  it('applies the decoration to the label of an enabled hovered header only', () => {
    expect(css).toMatch(
      /&:hover\s*\{[^}]*&:not\(\[aria-disabled='true'\]\)\s*\{[^}]*\.et-accordion-label\s*\{\s*text-decoration: var\(--et-accordion-header-hover-text-decoration, none\)/s,
    );
  });
});

describe('accordion.component.css hover changes one thing', () => {
  // A hover changes either the background or the border, never both.
  it('keeps the border at its rest colour while the header shows its hover background', () => {
    expect(css).not.toMatch(/:has\(\.et-accordion-trigger:hover/);
    expect(css.match(/--_et-accordion-border-color:/g)).toHaveLength(1);
  });
});
