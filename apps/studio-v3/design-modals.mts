import type { Root } from 'postcss';

const BACKDROP = /(^|[\s,>+~(])?::backdrop\b/gu;
const POPOVER_KIND = /(?<!\\)\[\s*popover\s*([~|^$*]?=[^\]]*)\]/giu;

export const reachFrameModals = (root: Root) => {
  root.walkRules((rule) => {
    if (rule.selector.includes(':modal'))
      rule.selector = rule.selector.replace(/:modal\b/gu, ':is(:modal, [data-studio-modal]:where([open]))');
    rule.selector = rule.selector.replace(
      POPOVER_KIND,
      ':is([popover$1]:where(:not([data-studio-popover])), [data-studio-popover$1])',
    );
    rule.selector = rule.selector.replace(/:popover-open\b/gu, ':is(:popover-open, [data-studio-opening])');
    if (!rule.selector.includes('::backdrop')) return;
    const inFrame = rule.selector.replace(BACKDROP, (_, before: string | undefined) =>
      before === undefined ? ' + studio-backdrop' : `${before}* + studio-backdrop`,
    );
    rule.selector = `${rule.selector}, ${inFrame}`;
  });
};
