import type { Root } from 'postcss';

const BACKDROP = /(^|[\s,>+~(])?::backdrop\b/gu;

/** Lets a stylesheet of the design style the modals `keepModalsInFrames` holds in their canvas frame, by the `:modal` and `::backdrop` it was written with. */
export const reachFrameModals = (root: Root) => {
  root.walkRules((rule) => {
    if (rule.selector.includes(':modal'))
      rule.selector = rule.selector.replace(/:modal\b/gu, ':is(:modal, [data-studio-modal])');
    if (!rule.selector.includes('::backdrop')) return;
    const inFrame = rule.selector.replace(BACKDROP, (_, before: string | undefined) =>
      before === undefined ? ' + studio-backdrop' : `${before}* + studio-backdrop`,
    );
    rule.selector = `${rule.selector}, ${inFrame}`;
  });
};
