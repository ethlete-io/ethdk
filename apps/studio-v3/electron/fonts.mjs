/** The fonts Studio bundles (OFL, from Fontsource, latin subset, variable weight) in `src/fonts/`. */
export const FONTS = [
  { family: 'Inter', slug: 'inter', fallback: 'sans-serif', weights: [100, 900] },
  { family: 'Jost', slug: 'jost', fallback: 'sans-serif', weights: [100, 900] },
  { family: 'Figtree', slug: 'figtree', fallback: 'sans-serif', weights: [300, 900] },
  { family: 'DM Sans', slug: 'dm-sans', fallback: 'sans-serif', weights: [100, 1000] },
  { family: 'Nunito', slug: 'nunito', fallback: 'sans-serif', weights: [200, 1000] },
  { family: 'Space Grotesk', slug: 'space-grotesk', fallback: 'sans-serif', weights: [300, 700] },
  { family: 'Source Sans 3', slug: 'source-sans-3', fallback: 'sans-serif', weights: [200, 900] },
  { family: 'Fraunces', slug: 'fraunces', fallback: 'serif', weights: [100, 900] },
  { family: 'Source Serif 4', slug: 'source-serif-4', fallback: 'serif', weights: [200, 900] },
  { family: 'Lora', slug: 'lora', fallback: 'serif', weights: [400, 700] },
  { family: 'Playfair Display', slug: 'playfair-display', fallback: 'serif', weights: [400, 900] },
];

export const FONTS_DIR = new URL('../src/fonts/', import.meta.url);

export const fontFileOf = (font) => `${font.slug}-latin-wght-normal.woff2`;

export const fontLicenseOf = (font) => `${font.slug}-OFL.txt`;

export const fontNamed = (family) => FONTS.find((font) => font.family === family) ?? null;
