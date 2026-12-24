export const maskOf = (svg: string | undefined): Record<string, string> | null =>
  svg
    ? {
        'mask-image': `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`,
        'mask-size': 'contain',
        'mask-repeat': 'no-repeat',
        'mask-position': 'center',
      }
    : null;
