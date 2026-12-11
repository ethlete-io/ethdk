export type GeneratedSizeFormat = 'webp' | 'avif' | 'png' | 'jpeg';

export interface GeneratedSize {
  width: number;
  height: number;
  bytes: Buffer;
}

export const generateSizes = async (
  source: Buffer,
  widths: number[],
  format: GeneratedSizeFormat = 'webp',
): Promise<GeneratedSize[]> => {
  const { default: sharp } = await import('sharp');
  const { width: sourceWidth = 0 } = await sharp(source).metadata();
  const targets = [...new Set(widths.map((width) => Math.min(Math.round(width), sourceWidth)))].filter(
    (width) => width > 0,
  );

  return Promise.all(
    targets.map(async (width) => {
      const { data, info } = await sharp(source)
        .resize({ width, withoutEnlargement: true })
        .toFormat(format)
        .toBuffer({ resolveWithObject: true });

      return { width: info.width, height: info.height, bytes: data };
    }),
  );
};
