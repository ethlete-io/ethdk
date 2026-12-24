import { FONTS } from '../src/app/fonts.ts';

export { FONTS };

export const FONTS_DIR = new URL('../src/fonts/', import.meta.url);

export const fontFileOf = (font) => `${font.slug}-latin-wght-normal.woff2`;

export const fontLicenseOf = (font) => `${font.slug}-OFL.txt`;

export const fontNamed = (family) => FONTS.find((font) => font.family === family) ?? null;

const promptLineOf = ({ family, weights: [from, to], headlinesOnly }) =>
  `\`${family}\` (${from}-${to}${headlinesOnly ? ', only for headlines' : ''})`;

const promptNamesOf = (fallback) =>
  FONTS.filter((font) => font.fallback === fallback)
    .map(promptLineOf)
    .join(', ');

export const fontsPrompt = () =>
  [
    '- Use only these fonts (Studio ships them, they work offline; range = possible weights):',
    `  - Sans: ${promptNamesOf('sans-serif')}.`,
    `  - Serif: ${promptNamesOf('serif')}.`,
  ].join('\n');
