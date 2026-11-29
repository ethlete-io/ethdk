import { Problem } from '../problem';
import { ResolvedProduct } from '../resolve-product';
import { stateNamesOf, viewportHeightsOf } from '../sketch/part-definition';

/**
 * A part whose `viewports` are not a literal of positive heights, name a state it does not draw, or draw a window
 * lower than the product's `minWindow`: a picture the app never shows.
 */
export const badViewportsOf = (product: ResolvedProduct): Problem[] => {
  const minHeight = product.config.minWindow?.height ?? null;

  return product.parts.flatMap((part) => {
    const heights = viewportHeightsOf(part.source);
    const states = stateNamesOf(part.source);

    if (heights === null)
      return [
        {
          rule: 'VIEWPORTS',
          file: part.file,
          message:
            'viewports must name each state with a positive height, for example viewports: { capped: { height: 600 } }',
        },
      ];

    return Object.entries(heights).flatMap(([state, height]): Problem[] => [
      ...(states && !states.includes(state)
        ? [
            {
              rule: 'VIEWPORTS',
              file: part.file,
              message: `viewports names "${state}", which is not a state of the part`,
            },
          ]
        : []),
      ...(minHeight !== null && height < minHeight
        ? [
            {
              rule: 'VIEWPORTS',
              file: part.file,
              message: `viewports draws "${state}" in a window ${height}px tall, but the product's minWindow is ${minHeight}px - the app never shows it; draw it at ${minHeight}px or more`,
            },
          ]
        : []),
    ]);
  });
};
