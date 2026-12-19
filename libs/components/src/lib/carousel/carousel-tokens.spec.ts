import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// jsdom drops the component stylesheet whole (`@layer`, nesting), so the source text is the only place the
// token reads are observable from a spec.
const read = (file: string) =>
  readFileSync(fileURLToPath(import.meta.url).replace(/[^/]+$/, file), 'utf8')
    .replace(/\s+/g, ' ')
    .replace(/\( /g, '(')
    .replace(/ \)/g, ')');
const carouselCss = read('carousel.component.css');
const autoplayCss = read('carousel-autoplay-styles.component.css');

const ACTIVE = 'light-dark(var(--et-tone-text), var(--et-tone-fill))';

describe('carousel tokens', () => {
  it('sizes both dimensions of the navigation icons from a 14px token', () => {
    expect(carouselCss).toContain(
      "@property --et-carousel-control-icon-size { syntax: '<length>'; inherits: true; initial-value: 14px; }",
    );
    expect(carouselCss).toContain(
      '.et-carousel-control-icon { inline-size: var(--et-carousel-control-icon-size); block-size: var(--et-carousel-control-icon-size);',
    );
  });

  it('tints the inactive dot and its hover from --et-carousel-dot-color and --et-carousel-dot-hover', () => {
    expect(carouselCss).toContain('background: var(--et-carousel-dot-color, color-mix(');
    expect(carouselCss).toContain('background: var(--et-carousel-dot-hover, color-mix(');
  });

  it('draws the active dot and the countdown fill from --et-carousel-dot-active only', () => {
    expect(carouselCss).toContain(`background: var(--et-carousel-dot-active, ${ACTIVE});`);
    expect(autoplayCss).toContain(`background: var(--et-carousel-dot-active, ${ACTIVE});`);
    expect(`${carouselCss}\n${autoplayCss}`).not.toContain(`background: ${ACTIVE};`);
  });

  it('draws the countdown ring track from --et-carousel-dot-ring-track-color', () => {
    expect(autoplayCss).toMatch(
      /border: var\(--et-carousel-dot-ring-width\) solid var\(--et-carousel-dot-ring-track-color,/,
    );
  });

  it('colours the controls row from --et-carousel-controls-background and --et-carousel-control-color', () => {
    expect(carouselCss).toContain('background: var(--et-carousel-controls-background, transparent);');
    expect(carouselCss).toMatch(
      /\.et-carousel \.et-carousel-control \{ color: var\(--et-carousel-control-color, var\(--et-tone-text\)\);/,
    );
  });

  it('insets the overlaid control bar and the pause corner by --et-carousel-controls-inset', () => {
    expect(carouselCss).toContain('inset-block-end: var(--et-carousel-controls-inset);');
    expect(carouselCss).toContain('inset-block-start: var(--et-carousel-controls-inset);');
    expect(carouselCss).toContain('background: var(--et-carousel-controls-background, color-mix(');
  });

  it('registers --et-carousel-track-inset at 0px and pads and scroll-pads a horizontal track by it', () => {
    expect(carouselCss).toContain(
      "@property --et-carousel-track-inset { syntax: '<length>'; inherits: true; initial-value: 0px; }",
    );
    expect(carouselCss).toContain(
      'padding-inline: var(--et-carousel-track-inset); scroll-padding-inline: var(--et-carousel-track-inset);',
    );
  });
});
