import { parse, type AtRule, type Container, type Document, type Root, type Rule } from 'postcss';
import { designCssOf } from './src/app/design-css.ts';
import { DESIGN_DEVICES } from './src/app/design-devices.ts';

export const DESIGN_HOST = '[data-design-host]';

const insideKeyframes = (rule: Rule) => {
  for (let parent: Container | Document | undefined = rule.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule' && /keyframes$/u.test((parent as AtRule).name)) return true;
  }

  return false;
};

const nestedInRule = (rule: Rule) => {
  for (let parent: Container | Document | undefined = rule.parent; parent; parent = parent.parent) {
    if (parent.type === 'rule') return true;
  }

  return false;
};

const scopeUtilities = (layer: AtRule) => {
  layer.walkRules((rule) => {
    if (nestedInRule(rule) || insideKeyframes(rule)) return;
    rule.selectors = rule.selectors.map((selector) => `${DESIGN_HOST} ${selector}`);
  });
};

const REM_PX = 16;

const minWidthPxOf = (media: AtRule) => {
  const match = /^\(\s*(?:min-)?width\s*(?:>=|:)\s*(\d*\.?\d+)(px|rem|em)\s*\)$/u.exec(media.params.trim());
  if (!match) return null;

  return Number(match[1]) * (match[2] === 'px' ? 1 : REM_PX);
};

const sortedByMinWidth = (layer: AtRule) => {
  const medias = (layer.nodes ?? []).filter(
    (node): node is AtRule => node.type === 'atrule' && node.name === 'media' && minWidthPxOf(node) !== null,
  );
  const sorted = [...medias].sort((a, b) => (minWidthPxOf(a) ?? 0) - (minWidthPxOf(b) ?? 0));
  medias.forEach((slot, index) => {
    const next = sorted[index];
    if (next && next !== slot) slot.replaceWith(next.clone());
  });
};

const scopeTheme = (layer: AtRule) => {
  layer.walkRules((rule) => {
    if (rule.selectors.some((selector) => selector === ':root' || selector === ':host')) rule.selector = DESIGN_HOST;
  });
};

/**
 * The stylesheet Tailwind generated from a product's design templates, as the canvas frames need it: its theme and
 * utilities apply inside `[data-design-host]` only (Studio's own Tailwind sheet keeps its theme), its preflight and
 * theme-class rules are dropped, its utilities move to `@layer design-utilities`, and it goes through `designCssOf` for frame breakpoints and viewport units.
 */
export const designTailwindCssOf = (css: string) => {
  const root: Root = parse(css);
  root.walkAtRules('layer', (layer) => {
    if (!layer.nodes) return;
    if (layer.params === 'base') layer.remove();
    else if (layer.params === 'theme') scopeTheme(layer);
    else if (layer.params === 'utilities') {
      sortedByMinWidth(layer);
      scopeUtilities(layer);
      layer.params = 'design-utilities';
    }
  });

  return designCssOf(root.toString(), { devices: DESIGN_DEVICES });
};
