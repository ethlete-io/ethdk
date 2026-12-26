const COLORS = 'primary accent background surface border text textMuted success warning danger'.split(' ');
const lookOf = (hexes, font, set) => ({
  colors: {
    ...Object.fromEntries(hexes.split(' ').map((hex, at) => [COLORS[at], `#${hex}`])),
    material: { alpha: 1, blur: 0, edge: 0 },
  },
  typography: { heading: { font, weight: 600 }, body: { font: 'Inter' } },
  spacing: { base: 4, steps: [1, 2, 3, 4, 6, 8, 12], radius: { sm: 2, md: 6, lg: 12 } },
  icons: { set },
});
const LOOKS = [
  lookOf('7a4a21 2f5d50 faf6ef f1e9dc d8c9b2 2a2018 6b5a48 2f7d4a a86a12 b3362d', 'Fraunces', 'material-sharp'),
  lookOf('38d6c4 ffb020 0b0f14 141b23 2a3644 eef3f7 9fb0c0 3ddc84 ffc53d ff5c5c', 'Jost', 'material-rounded-fill'),
];
/** The reply that plans a first page round of the variants `a`, `b` and `c`. */
export const ROUND_BRIEF = JSON.stringify({
  variants: ['a', 'b', 'c'].map((id, at) => ({
    id,
    name: `Entwurf ${id}`,
    direction: `Idee ${id}`,
    why: 'Passt.',
    recommended: at === 0,
    foundations: LOOKS[at % 2],
  })),
});
