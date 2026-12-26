export type SourcePlace = { file: string; offset: number };

/** On the canvas, the place of an element in the design's templates; the product's files never carry it. */
export const SOURCE_PLACE_ATTRIBUTE = 'data-studio-at';

export const sourcePlaceTextOf = ({ file, offset }: SourcePlace) => `${file}:${offset}`;

export const sourcePlaceOfText = (text: string): SourcePlace | null => {
  const [, file, offset] = /^(.+):(\d+)$/u.exec(text) ?? [];

  return file && offset ? { file, offset: Number(offset) } : null;
};
