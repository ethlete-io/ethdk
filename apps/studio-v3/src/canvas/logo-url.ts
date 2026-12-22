const DEFAULT_HEIGHT_PX = 40;

/** The logo SVG with a natural size of 40px height at its viewBox ratio, which an `<img>` shows while no css sizes it. */
export const sizedLogoOf = (svg: string) => {
  const [, , width = 0, height = 0] =
    /\sviewBox\s*=\s*["']([^"']+)["']/iu
      .exec(svg)?.[1]
      ?.trim()
      .split(/[\s,]+/u)
      .map(Number) ?? [];
  if (!(width > 0 && height > 0)) return svg;
  const size = ` width="${(width / height) * DEFAULT_HEIGHT_PX}" height="${DEFAULT_HEIGHT_PX}"`;

  return svg.replace(/<svg\b[^>]*/iu, (open) =>
    open.replaceAll(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/giu, '').replace(/^<svg/iu, (tag) => tag + size),
  );
};
