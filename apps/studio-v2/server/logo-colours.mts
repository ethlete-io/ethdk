import { COLOURS_PART, LOGO_PART } from '../src/app/foundations.mts';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mergedNamesOf } from './merged-parts.mts';
import { cssBlocksOf, cssOf, declarationValueOf } from './source-css.mts';

const LOGO_COLOUR_DECLARATION = /--logo-[\w-]+\s*:[^;{}]*;?/gu;

export const logoColourGuidance =
  'This product has no colours yet: each foundations/logo direction proposes its own colours and draws with them, ' +
  'never with placeholders. Declare them on the :host of the exported mark (e.g. LogoMark), not of the drawing, ' +
  'so the mark keeps them wherever it renders alone: --logo-background, --logo-text and --logo-accent ' +
  '(more --logo-<name> where the logo needs them), each a plain #rrggbb colour, and use only var(--logo-*) in its ' +
  'rules; the directions may differ in their colours. After the user picks a direction, wait prints the create ' +
  'command of foundations/colors, which starts from the picked colours.';

export type LogoColour = { name: string; value: string; rgb: Rgb | null };
export type Rgb = readonly [number, number, number];

export const rgbOf = (value: string): Rgb | null => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/iu.exec(value.trim())?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;
    return [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16)) as unknown as Rgb;
  }
  const channels = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)$/iu.exec(value.trim());

  return channels ? [Number(channels[1]), Number(channels[2]), Number(channels[3])] : null;
};

export const logoColoursOf = (css: string): LogoColour[] => {
  const seen = new Set<string>();

  return cssBlocksOf(css).declarations.flatMap((declaration) => {
    const name = /^--logo-([\w-]+)\s*:/u.exec(declaration)?.[1];
    const value = declarationValueOf(declaration)?.trim();
    if (!name || !value || seen.has(`${name}:${value}`)) return [];
    seen.add(`${name}:${value}`);

    return [{ name, value, rgb: rgbOf(value) }];
  });
};

export const withoutLogoColours = (css: string) => css.replace(LOGO_COLOUR_DECLARATION, '');

export const hasMergedColours = (designRoot: string, product: string) =>
  mergedNamesOf(designRoot, product).some(({ part, isTheme }) => isTheme || part === COLOURS_PART);

export type PickedLogo = { file: string; key: string; colours: LogoColour[] };

/**
 * The colours of the logo the user picked: the picked direction of an open foundations/logo sketch, else the merged
 * logo; null without a pick or without `--logo-*` colours.
 */
export const pickedLogoOf = (designRoot: string, product: string): PickedLogo | null => {
  const sketches = join(designRoot, product, 'sketches');
  const picked = (existsSync(sketches) ? readdirSync(sketches) : []).flatMap((sketch) => {
    const file = join(sketches, sketch, 'sketch.json');
    if (!existsSync(file)) return [];
    const json = JSON.parse(readFileSync(file, 'utf8')) as {
      target?: string;
      direction?: { variant?: string; decidedAt?: string };
    };
    const variant = json.direction?.variant;
    return json.target === LOGO_PART && variant
      ? [
          {
            file: join(sketches, sketch, variant, 'direction.component.ts'),
            key: `${sketch} ${variant} ${json.direction?.decidedAt ?? ''}`,
            decidedAt: json.direction?.decidedAt ?? '',
          },
        ]
      : [];
  });
  const merged = mergedNamesOf(designRoot, product).find(({ part }) => part === LOGO_PART);
  const mergedLogo = merged ? { file: merged.file, key: `merged ${merged.mergedAt ?? ''}` } : null;
  const logo = picked[0] && !(merged && (merged.mergedAt ?? '') >= picked[0].decidedAt) ? picked[0] : mergedLogo;
  if (!logo || !existsSync(logo.file)) return null;
  const colours = logoColoursOf(cssOf(readFileSync(logo.file, 'utf8')).join('\n'));

  return colours.length ? { ...logo, colours } : null;
};

const BRAND_TONE_NAMES = ['brand-secondary', 'brand-tertiary', 'brand-quaternary'];
const brandToneName = (at: number) => BRAND_TONE_NAMES[at] ?? `brand-${at + 2}`;

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const STATUS: readonly { name: string; rgb: Rgb }[] = [
  { name: 'success', rgb: [46, 160, 96] },
  { name: 'warning', rgb: [222, 160, 40] },
  { name: 'error', rgb: [214, 58, 72] },
];

const toLinear = (channel: number) => {
  const share = channel / 255;
  return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (share: number) => {
  const encoded = share <= 0.0031308 ? share * 12.92 : 1.055 * share ** (1 / 2.4) - 0.055;
  return encoded * 255;
};
export type Oklch = { l: number; c: number; h: number };
const oklchOf = ([r, g, b]: Rgb): Oklch => {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const lab = [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ] as const;

  return { l: lab[0], c: Math.hypot(lab[1], lab[2]), h: ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360 };
};
const rgbOfOklch = ({ l, c, h }: Oklch): Rgb | null => {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const lc = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mc = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const sc = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc,
    -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc,
    -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc,
  ];
  if (linear.some((channel) => channel < -0.002 || channel > 1.002)) return null;

  return linear.map((channel) =>
    Math.round(Math.min(255, Math.max(0, fromLinear(Math.min(1, Math.max(0, channel)))))),
  ) as unknown as Rgb;
};
const hueDistance = (from: number, to: number) => {
  const gap = Math.abs(from - to) % 360;
  return gap > 180 ? 360 - gap : gap;
};
const deltaE = (from: Oklch, to: Oklch) => {
  const point = ({ l, c, h }: Oklch) =>
    [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)] as const;
  const [fl, fa, fb] = point(from);
  const [tl, ta, tb] = point(to);

  return Math.hypot(fl - tl, fa - ta, fb - tb);
};

/** A status colour counts as the brand's twin below this hue gap (degrees) while both are chromatic. */
export const STATUS_MIN_HUE_GAP = 40;
/** ...and below this OKLab distance, so a dark or pale brand of the same hue still counts as distinct. */
export const STATUS_MIN_DELTA_E = 0.12;
const MIN_CHROMA = 0.04;
const MAX_HUE_SHIFT = 60;

const tooClose = (status: Oklch, other: Oklch) =>
  other.c >= MIN_CHROMA &&
  hueDistance(status.h, other.h) < STATUS_MIN_HUE_GAP &&
  deltaE(status, other) < STATUS_MIN_DELTA_E;

/**
 * Moves a status colour away from the colours it must not be mistaken for: the smallest hue rotation (same lightness
 * and chroma, within the sRGB gamut) that leaves it distinct from each of them; unchanged when it already is.
 */
export const statusAwayFrom = (status: Rgb, others: readonly Rgb[]): Rgb => {
  const from = oklchOf(status);
  const against = others.map(oklchOf);
  if (!against.some((other) => tooClose(from, other))) return status;
  const nearest = against.filter((other) => tooClose(from, other))[0]!;
  const sign = ((from.h - nearest.h + 540) % 360) - 180 >= 0 ? 1 : -1;
  for (let shift = 5; shift <= MAX_HUE_SHIFT; shift += 5) {
    for (const direction of [sign, -sign]) {
      const candidate = { ...from, h: (from.h + direction * shift + 360) % 360 };
      const rgb = rgbOfOklch(candidate);
      if (rgb && !against.some((other) => tooClose(candidate, other))) return rgb;
    }
  }

  return status;
};

const mixChannel = (from: number, to: number, share: number) => Math.round(from + (to - from) * share);
const mix = ([r, g, b]: Rgb, [toR, toG, toB]: Rgb, share: number): Rgb => [
  mixChannel(r, toR, share),
  mixChannel(g, toG, share),
  mixChannel(b, toB, share),
];
const channels = (rgb: Rgb) => rgb.join(' ');
const luminance = ([r, g, b]: Rgb) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const linear = (channel: number) => {
  const share = channel / 255;
  return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
};
const relativeLuminance = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const onColourOf = (rgb: Rgb) => {
  const lit = relativeLuminance(rgb);
  return (lit + 0.05) / 0.05 > 1.05 / (lit + 0.05) ? BLACK : WHITE;
};

const swatchOf = (rgb: Rgb, background: Rgb) => {
  const on = onColourOf(rgb);
  return (
    `{ color: { default: '${channels(rgb)}', hover: '${channels(mix(rgb, WHITE, 0.12))}', ` +
    `focus: '${channels(mix(rgb, WHITE, 0.12))}', active: '${channels(mix(rgb, BLACK, 0.15))}', ` +
    `disabled: '${channels(mix(rgb, background, 0.6))}' }, onColor: { default: '${channels(on)}' } }`
  );
};

/**
 * The first direction of foundations/colors for an SDK product, built from the picked logo's colours: the surface
 * themes from --logo-background and --logo-text, the brand theme from --logo-accent, one theme per further colour.
 */
export const coloursSeedOf = (selector: string, colours: readonly LogoColour[]) => {
  const rgbOfRole = (role: string) => colours.find(({ name }) => name === role)?.rgb ?? null;
  const background = rgbOfRole('background') ?? WHITE;
  const text = rgbOfRole('text') ?? (luminance(background) > 0.5 ? BLACK : WHITE);
  const accent =
    rgbOfRole('accent') ?? colours.find(({ rgb, name }) => rgb && !['background', 'text'].includes(name))?.rgb ?? text;
  const type = luminance(background) > 0.5 ? 'light' : 'dark';
  const surface = (name: string, elevation: number, rgb: Rgb) =>
    `  { name: '${name}', type: '${type}', elevation: ${elevation},${elevation === 0 ? ' isDefault: true,' : ''} ` +
    `background: '${channels(rgb)}', color: '${channels(text)}', colorMuted: '${channels(mix(text, rgb, 0.25))}', ` +
    `colorSubtle: '${channels(mix(text, rgb, 0.4))}', border: '${channels(mix(text, rgb, 0.84))}' },`;
  const extra = colours.filter(
    ({ name, rgb }) => rgb && !['background', 'text', 'accent'].includes(name),
  ) as (LogoColour & { rgb: Rgb })[];
  const brandColours = [accent, ...extra.map(({ rgb }) => rgb)];
  const separated = STATUS.reduce<{ name: string; rgb: Rgb }[]>(
    (done, { name, rgb }) => [
      ...done,
      {
        name,
        rgb: statusAwayFrom(rgb, [
          ...brandColours,
          ...done.filter((item) => item.name !== 'success').map((item) => item.rgb),
        ]),
      },
    ],
    [],
  );
  const themes = [
    `  { name: 'brand', isDefault: true, primary: ${swatchOf(accent, background)} },`,
    ...extra.map(({ rgb }, at) => `  { name: '${brandToneName(at)}', primary: ${swatchOf(rgb, background)} },`),
    ...separated.map(
      ({ name, rgb }) => `  { name: '${name}', type: '${name}', primary: ${swatchOf(rgb, background)} },`,
    ),
  ];

  return `import { Component } from '@angular/core';
import type { ColorTheme, SurfaceTheme } from '@ethlete/core';

export const surfaceThemes: SurfaceTheme[] = [
${surface(`${type}-sunken`, -1, mix(background, type === 'dark' ? BLACK : text, type === 'dark' ? 0.35 : 0.04))}
${surface(type, 0, background)}
${surface(`${type}-elevated`, 1, mix(background, text, 0.06))}
${surface(`${type}-elevated-2`, 2, mix(background, text, 0.12))}
];

export const colorThemes: ColorTheme[] = [
${themes.join('\n')}
];

const rgb = (value: string) => \`rgb(\${value})\`;

@Component({
  selector: '${selector}',
  template: \`
    @for (surface of surfaces; track surface.name) {
      <section class="surface" [style.background]="rgb(surface.background)" [style.color]="rgb(surface.color)">
        <strong>{{ surface.name }}</strong>
        <span [style.color]="rgb(surface.colorMuted ?? surface.color)">Gedämpft</span>
        <div class="chips">
          @for (theme of themes; track theme.name) {
            <span class="chip" [style.background]="rgb(theme.primary.color.default)" [style.color]="rgb(theme.primary.onColor.default)">{{ theme.name }}</span>
          }
        </div>
      </section>
    }
  \`,
  styles: \`
    :host { display: grid; gap: 12px; }
    .surface { display: grid; gap: 8px; padding: 16px; border-radius: 8px; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .chip { padding: 4px 10px; border-radius: 999px; font-size: 12px; }
  \`,
})
export default class DirectionComponent {
  protected readonly rgb = rgb;
  protected readonly surfaces = surfaceThemes;
  protected readonly themes = colorThemes;
}

export const switches = {} as const;
`;
};
