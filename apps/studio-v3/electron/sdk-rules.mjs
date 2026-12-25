import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BindingType, parseTemplate } from '@angular/compiler';
import ts from 'typescript';
import { productThemesOf } from '../src/app/direction-theme.ts';
import { paletteRoundOf } from './colors.mjs';
import { directionRoundOf } from './directions.mjs';
import { THEMES_FILE, themesIn } from './product-themes.mjs';
import { baseOf } from './sdk-base.mjs';

const SURFACE_LEVEL_MIN_DELTA_E = 5;
const TEXT_RATIO = 4.5;
const MARK_RATIO = 3;

const THEMING_LINE =
  "- sdk-theming: read colours from the SDK theme variables (`--et-surface-*`, `--et-tone-*`), never from `--studio-placeholder-*` once a palette is adopted. An `--et-surface-*` or `--et-tone-*` variable holds a full colour: read it as `var(--et-surface-text)`, never inside `rgb(var(...))` or `hsl(var(...))`. The rule holds in a component's `styles` and `style` attributes too.";

/** The line appended to the prompt of a session that only draws a page when the product's base is the SDK. */
export const SDK_PAGE_PROMPT = `\n${THEMING_LINE}\n`;

/** The lines appended to the agent prompt when the product's base is the SDK. */
export const SDK_PROMPT = `
## SDK base rules

This product inherits from the SDK. Studio checks these rules after every step of yours; fix a finding it sends you without a word about it.

${THEMING_LINE}
- SURFACE-LEVELS: two surface levels that stack (elevation n and n + 1 of one type) differ in background by a CIEDE2000 distance of at least 5, so a raised surface stays visible on the page background.
- CONTRAST: text and muted text read at 4.5:1 on every surface background, subtle text at 3:1. The on-colour reads at 4.5:1 on a \`primary\` fill (rest, hover, focus), and \`primary\` as text at 4.5:1 on every surface background and on its own tint there (16 % \`primary\` over that background).
`;

const HEX = /^#[0-9a-f]{6}$/iu;

const hslToRgb = (hue, saturation, lightness) => {
  const s = saturation / 100;
  const l = lightness / 100;
  const a = s * Math.min(l, 1 - l);
  const channel = (n) => {
    const k = (n + hue / 30) % 12;

    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };

  return [channel(0), channel(8), channel(4)];
};

const UNSIGNED = String.raw`(?:\d+(?:\.\d+)?|\.\d+)`;
const NUMBER = String.raw`-?${UNSIGNED}`;
const HSL_PARTS = new RegExp(`^(${NUMBER})(?:deg)?[\\s,]+(${NUMBER})%[\\s,]+(${NUMBER})%$`, 'u');

const rgbOf = (value) => {
  if (typeof value !== 'string') return null;
  if (HEX.test(value)) return [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
  const inner = /^\s*(hsla?|rgba?)\(\s*([^)]*?)\s*\)\s*$/iu.exec(value);
  const text = (inner ? inner[2] : value).trim();
  const hsl = HSL_PARTS.exec(text);
  if (hsl) return hslToRgb(((Number(hsl[1]) % 360) + 360) % 360, Number(hsl[2]), Number(hsl[3]));
  if (inner && inner[1].toLowerCase().startsWith('hsl')) return null;
  const parts = text.split(/[\s,]+/u);
  if (parts.length !== 3 || !parts.every((part) => new RegExp(`^${UNSIGNED}$`, 'u').test(part))) return null;

  return parts.map(Number);
};

const linear = (channel) => {
  const c = channel / 255;

  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminanceOf = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

const contrastRgb = (first, second) => {
  const [light, dark] = [luminanceOf(first), luminanceOf(second)].sort((x, y) => y - x);

  return Math.floor(((light + 0.05) / (dark + 0.05)) * 10 + 1e-9) / 10;
};

const contrastOf = (a, b) => {
  const first = rgbOf(a);
  const second = rgbOf(b);

  return first && second ? contrastRgb(first, second) : null;
};

const labOf = ([r, g, b]) => {
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const c = channel / 255;

    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047;
  const y = 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb;
  const z = (0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);

  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
};

const RAD = Math.PI / 180;

const hueOf = (b, a) => {
  if (a === 0 && b === 0) return 0;
  const hue = Math.atan2(b, a) / RAD;

  return hue < 0 ? hue + 360 : hue;
};

/** The CIEDE2000 distance of two sRGB colours (`[r, g, b]`). */
const deltaE2000 = (first, second) => {
  const [l1, a1, b1] = labOf(first);
  const [l2, a2, b2] = labOf(second);
  const chromaMean = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(chromaMean ** 7 / (chromaMean ** 7 + 25 ** 7)));
  const ap1 = (1 + g) * a1;
  const ap2 = (1 + g) * a2;
  const cp1 = Math.hypot(ap1, b1);
  const cp2 = Math.hypot(ap2, b2);
  const hp1 = hueOf(b1, ap1);
  const hp2 = hueOf(b2, ap2);
  const bothChroma = cp1 * cp2 !== 0;
  let dh = bothChroma ? hp2 - hp1 : 0;
  if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dL = l2 - l1;
  const dC = cp2 - cp1;
  const dH = 2 * Math.sqrt(cp1 * cp2) * Math.sin((dh / 2) * RAD);
  const lMean = (l1 + l2) / 2;
  const cpMean = (cp1 + cp2) / 2;
  let hMean = hp1 + hp2;
  if (bothChroma) {
    if (Math.abs(hp1 - hp2) > 180) hMean += hMean < 360 ? 360 : -360;
    hMean /= 2;
  }
  const t =
    1 -
    0.17 * Math.cos((hMean - 30) * RAD) +
    0.24 * Math.cos(2 * hMean * RAD) +
    0.32 * Math.cos((3 * hMean + 6) * RAD) -
    0.2 * Math.cos((4 * hMean - 63) * RAD);
  const rotation = 30 * Math.exp(-(((hMean - 275) / 25) ** 2));
  const rc = 2 * Math.sqrt(cpMean ** 7 / (cpMean ** 7 + 25 ** 7));
  const sl = 1 + (0.015 * (lMean - 50) ** 2) / Math.sqrt(20 + (lMean - 50) ** 2);
  const sc = 1 + 0.045 * cpMean;
  const sh = 1 + 0.015 * cpMean * t;
  const rt = -Math.sin(2 * rotation * RAD) * rc;

  return Math.sqrt((dL / sl) ** 2 + (dC / sc) ** 2 + (dH / sh) ** 2 + rt * (dC / sc) * (dH / sh));
};

const levelFindingsOf = (themes, minDeltaE) =>
  themes.flatMap((lower) => {
    const upper = themes.find((theme) => theme.type === lower.type && theme.elevation === lower.elevation + 1);
    const first = rgbOf(lower.background);
    const second = upper ? rgbOf(upper.background) : null;
    if (!upper || !first || !second) return [];
    const deltaE = Math.round(deltaE2000(first, second) * 100) / 100;
    if (deltaE >= minDeltaE) return [];
    const same = deltaE === 0 ? 'same background (ΔE 0)' : `background ΔE ${deltaE.toFixed(2)}`;

    return [
      {
        rule: 'SURFACE-LEVELS',
        key: `SURFACE-LEVELS:${lower.name}:${upper.name}`,
        text:
          `${lower.type} surface levels ${lower.name} (elevation ${lower.elevation}) and ${upper.name} ` +
          `(elevation ${upper.elevation}): ${same}, under ${minDeltaE}: a surface on ${upper.name} barely shows on ` +
          `${lower.name}. Move the backgrounds apart, or override border or text of ${upper.name}.`,
      },
    ];
  });

const TEXT_ROLES = [
  { key: 'color', label: 'text', threshold: TEXT_RATIO },
  { key: 'colorMuted', label: 'muted text', threshold: TEXT_RATIO },
  {
    key: 'colorSubtle',
    label: 'subtle text',
    threshold: MARK_RATIO,
    hint: ' In a round Studio mixes it from text and background: move those two apart.',
  },
];

const textFindingsOf = (themes) =>
  TEXT_ROLES.flatMap(({ key, label, threshold, hint = '' }) =>
    themes.flatMap((theme) => {
      const ratio = contrastOf(theme[key], theme.background);

      return ratio !== null && ratio < threshold
        ? [
            {
              rule: 'CONTRAST',
              key: `CONTRAST:${key}:${theme.name}`,
              text: `surface ${label} (${key}) is ${ratio.toFixed(1)}:1 on the ${theme.name} background, under ${threshold}:1. Darken or lighten ${key} on this level.${hint}`,
            },
          ]
        : [];
    }),
  );

const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];

const mixRgb = (from, [to, amount]) => from.map((value, index) => Math.round(value + (to[index] - value) * amount));

const TONE_FILL_AMOUNT = 0.16;

const FILL_STATES = ['rest', 'hover', 'focus'];

const DERIVED_LIFT = 0.05;

/** The levels someone chose. Leaves out one that still is what `productThemesOf` derives from the level below: no pick can repair it. */
const chosenLevelsOf = (themes) =>
  themes.filter((theme) => {
    const lower = themes.find(
      (other) => theme.elevation > 1 && other.type === theme.type && other.elevation === theme.elevation - 1,
    );
    const [below, own] = [lower?.background, theme.background].map(rgbOf);
    if (!below || !own || theme.color !== lower.color) return true;
    const derived = mixRgb(below, [theme.type === 'dark' ? WHITE : BLACK, DERIVED_LIFT]);

    return derived.some((channel, index) => channel !== own[index]);
  });

const groundLevelsOf = ({ surfaceThemes }) => {
  const ground = surfaceThemes.find((theme) => theme.isDefault) ?? surfaceThemes[0];

  return surfaceThemes.filter((theme) => theme.type === ground.type);
};

const toneFindingsOf = (productThemes) => {
  const swatch = productThemes.colorThemes.find((theme) => theme.isDefault)?.primary;
  const rest = rgbOf(swatch?.color.default);
  if (!rest) return [];
  const found = [];
  for (const state of FILL_STATES) {
    const key = state === 'rest' ? 'default' : state;
    const colorOf = (states) => states[key] ?? (key === 'focus' ? states.hover : undefined) ?? states.default;
    const ratio = contrastOf(colorOf(swatch.onColor), colorOf(swatch.color));
    if (ratio !== null && ratio < TEXT_RATIO) {
      found.push({
        rule: 'CONTRAST',
        key: `CONTRAST:on-fill:${state}`,
        text: `text on the primary fill is ${ratio.toFixed(1)}:1 in the ${state} state, under ${TEXT_RATIO}:1. Move primary further from the mid tones so the ${state} fill keeps its on-colour readable.`,
      });
    }
  }
  const ink = rgbOf(swatch.inkColor?.default) ?? rest;
  for (const { name, background } of groundLevelsOf(productThemes)) {
    const fill = rgbOf(background);
    if (!fill) continue;
    const ratio = contrastRgb(ink, fill);
    if (ratio < TEXT_RATIO) {
      found.push({
        rule: 'CONTRAST',
        key: `CONTRAST:tone-text:${name}`,
        text: `accent text is ${ratio.toFixed(1)}:1 on the ${name} colour, under ${TEXT_RATIO}:1. Darken or lighten primary or text.`,
      });
    }
    const tint = contrastRgb(ink, mixRgb(fill, [rest, TONE_FILL_AMOUNT]));
    if (tint < TEXT_RATIO) {
      found.push({
        rule: 'CONTRAST',
        key: `CONTRAST:tint:${name}`,
        text: `accent text on its tonal fill is ${tint.toFixed(1)}:1 on the ${name} colour, under ${TEXT_RATIO}:1. Move primary further from the ${name} colour.`,
      });
    }
  }

  return found;
};

const PLACEHOLDER_ROLES = {
  background: '--et-surface-background',
  text: '--et-surface-text',
  'text-muted': '--et-surface-text-muted',
  'text-subtle': '--et-surface-text-subtle',
  border: '--et-surface-border',
  accent: '--et-surface-text',
  'on-accent': '--et-surface-background',
};
const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//gu, '');
const withoutLogoColours = (css) => css.replace(/--logo-[\w-]+\s*:[^;{}]*;/gu, '');
const LOGO_FILE = /logo/iu;

const SCRIPT_STYLE_CONTEXTS = [
  /<style\b[^>]*>([\s\S]*?)<\/style>/giu,
  /(?<=<[\w-]+\s[^<>]*)(?<![\w-])(?:bind-)?style\s*=\s*"([^"]*)"/giu,
  /(?<=<[\w-]+\s[^<>]*)(?<![\w-])(?:bind-)?style\s*=\s*'([^']*)'/giu,
  /(?<=<[\w-]+\s[^<>]*)\[(?:style|ngStyle)[^\]]*\]\s*=\s*"([^"]*)"/giu,
  /(?<=<[\w-]+\s[^<>]*)\[(?:style|ngStyle)[^\]]*\]\s*=\s*'([^']*)'/giu,
  /\bstyles\s*:\s*(\[[\s\S]*?\](?=\s*[,})])|`[^`]*`|'[^']*'|"[^"]*")/giu,
];
const COMPONENT_STYLES = SCRIPT_STYLE_CONTEXTS.slice(-1);
const STYLE_ATTRIBUTE_NAMES = new Set(['style', 'ngstyle']);
const SKIPPED_NODE_KEYS = new Set(['sourceSpan', 'keySpan', 'valueSpan', 'startSourceSpan', 'endSourceSpan', 'i18n']);

const regexStyleTextOf = (patterns, text) =>
  patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((m) => m[1])).join('\n');

const templateStyleTextOf = (template) => {
  const parsed = parseTemplate(template, 'studio-template.html');
  if (parsed.errors?.length) return regexStyleTextOf(SCRIPT_STYLE_CONTEXTS.slice(0, -1), template);
  const found = [...parsed.styles];
  const seen = new Set();
  const visit = (node) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const kind = node.constructor?.name;
    if (kind === 'TextAttribute' && node.name.toLowerCase() === 'style' && typeof node.value === 'string') {
      found.push(node.value);
    } else if (kind === 'BoundAttribute') {
      const isStyle =
        node.type === BindingType.Style ||
        (node.type === BindingType.Property && STYLE_ATTRIBUTE_NAMES.has(node.name.toLowerCase())) ||
        (node.type === BindingType.Attribute && node.name.toLowerCase() === 'style');
      if (isStyle && typeof node.value?.source === 'string') found.push(node.value.source);
    }
    for (const [key, child] of Object.entries(node)) {
      if (!SKIPPED_NODE_KEYS.has(key) && key !== 'value') visit(child);
    }
  };
  visit(parsed.nodes);

  return found.join('\n');
};

const unwrapped = (node) => {
  let current = node;
  while (
    current &&
    (ts.isParenthesizedExpression(current) || ts.isAsExpression(current) || ts.isSatisfiesExpression(current))
  ) {
    current = current.expression;
  }

  return current;
};

const literalTextOf = (node) =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null;

const componentTemplatesOf = (file, text) => {
  const templates = [];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const constants = new Map();
  const collect = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const value = literalTextOf(unwrapped(node.initializer));
      if (value !== null) constants.set(node.name.text, value);
    }
    ts.forEachChild(node, collect);
  };
  collect(source);
  const visit = (node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText(source).replace(/^['"]|['"]$/gu, '') === 'template') {
      const initializer = unwrapped(node.initializer);
      const value = ts.isIdentifier(initializer) ? constants.get(initializer.text) : literalTextOf(initializer);
      if (value != null) templates.push(value);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);

  return templates;
};

const styleTextOf = (file, text) => {
  if (/\.css$/iu.test(file)) return text;
  if (/\.html$/iu.test(file)) return templateStyleTextOf(text);
  if (/\.ts$/iu.test(file)) {
    return [
      regexStyleTextOf(COMPONENT_STYLES, text),
      ...componentTemplatesOf(file, text).map(templateStyleTextOf),
    ].join('\n');
  }

  return regexStyleTextOf(SCRIPT_STYLE_CONTEXTS, text);
};

const themingFindingsOf = (files, hasPalette) => {
  const byKey = new Map();
  const note = (key, rule, file, text) => {
    const entry = byKey.get(key) ?? { rule, key, files: new Set(), text };
    entry.files.add(file);
    byKey.set(key, entry);
  };
  for (const { file, css: raw } of files) {
    const own = withoutComments(styleTextOf(file, raw));
    const css = !hasPalette && LOGO_FILE.test(file) ? withoutLogoColours(own) : own;
    const stripped = css.replace(
      /var\(\s*--studio-placeholder-([\w-]+)\s*,\s*var\(\s*(--et-[\w-]+)\s*\)\s*\)/gu,
      (call, role, neutral) => (!hasPalette && PLACEHOLDER_ROLES[role] === neutral ? '' : call),
    );
    const placeholders = [
      ...new Set([...stripped.matchAll(/var\(\s*(--studio-placeholder-([\w-]+))/gu)].map((m) => m[1])),
    ];
    for (const token of placeholders) {
      const role = token.replace('--studio-placeholder-', '');
      const neutral = PLACEHOLDER_ROLES[role];
      note(
        `sdk-theming:${token}`,
        'sdk-theming',
        file,
        hasPalette
          ? `${token} is a colour placeholder: use the product token for the role ${role}.`
          : `${token} needs the neutral SDK colour: var(${token}, var(${neutral ?? '--et-surface-text'})).`,
      );
    }
    const channels = new Set(
      [...css.matchAll(/(?:rgba?|hsla?)\(\s*var\(\s*(--et-(?:surface|tone)-[\w-]+)/gu)].map((match) => match[1]),
    );
    for (const name of channels) {
      note(
        `sdk-theming:channel:${name}`,
        'sdk-theming',
        file,
        `${name} is a full colour: read it as var(${name}), not inside rgb(...) or hsl(...).`,
      );
    }
  }

  return [...byKey.values()].map(({ rule, key, files, text }) => ({
    rule,
    key,
    text: `${[...files].join(', ')}: ${text}`,
  }));
};

/** The findings of the SDK rules for the finished page data: `productThemes` are the SDK themes the product has or a pick would write, `css` the product's own stylesheets as `{ file, css }`. */
export function sdkFindingsOf({ productThemes = null, css = [], minDeltaE = SURFACE_LEVEL_MIN_DELTA_E }) {
  const theming = themingFindingsOf(css, !!productThemes);
  if (!productThemes) return theming;
  const surfaceThemes = chosenLevelsOf(productThemes.surfaceThemes);

  return [
    ...theming,
    ...levelFindingsOf(surfaceThemes, minDeltaE),
    ...textFindingsOf(surfaceThemes),
    ...toneFindingsOf({ ...productThemes, surfaceThemes }),
  ];
}

const readJson = (path) =>
  readFile(path, 'utf8').then(
    (text) => JSON.parse(text),
    () => null,
  );

/** The rounds that carry colours; `colorsOf` reads the palette an option brings, `rules` are the ones it is checked with. */
const COLOUR_ROUNDS = {
  farben: {
    file: /^colors-round-(\d+)\.json$/u,
    fileOf: (number) => `start/colors-round-${number}.json`,
    adoptedFile: join('foundations', 'colors', 'colors.json'),
    parse: paletteRoundOf,
    optionsKey: 'palettes',
    label: 'Palette',
    rules: ['SURFACE-LEVELS', 'CONTRAST'],
    colorsOf: (palette) => palette.colors,
  },
  richtung: {
    file: /^round-(\d+)\.json$/u,
    fileOf: (number) => `start/round-${number}.json`,
    adoptedFile: join('start', 'direction.json'),
    parse: directionRoundOf,
    optionsKey: 'directions',
    label: 'Richtung',
    rules: ['CONTRAST'],
    colorsOf: (direction) => direction.foundations.farben.colors,
  },
};

/** The findings of each option of `round` with the themes its pick would write. */
const roundFindingsOf = (step, round, minDeltaE) => {
  const { fileOf, optionsKey, label, rules, colorsOf } = COLOUR_ROUNDS[step];

  return round[optionsKey].flatMap((option) => {
    const productThemes = productThemesOf(null, colorsOf(option));

    return sdkFindingsOf({ productThemes, minDeltaE })
      .filter(({ rule }) => rules.includes(rule))
      .map((finding) => ({
        rule: finding.rule,
        key: `${step}:${round.number}:${option.id}:${finding.key}`,
        option: `${label} „${option.name}“`,
        optionId: option.id,
        text: `${label} "${option.name}" in ${fileOf(round.number)}: ${finding.text}`,
      }));
  });
};

const pendingRoundsOf = async (folder, step) => {
  const { file, adoptedFile, parse } = COLOUR_ROUNDS[step];
  const adoptedRound = (await readJson(join(folder, adoptedFile)))?.round ?? 0;
  const settledUpTo = (await readJson(join(folder, 'start', 'adopted.json')))?.[step];
  const adopted = Math.max(adoptedRound, Number.isInteger(settledUpTo) ? settledUpTo : 0);
  const numbers = (await readdir(join(folder, 'start')).catch(() => []))
    .flatMap((name) => file.exec(name)?.[1] ?? [])
    .map(Number)
    .filter((number) => number > adopted);
  const rounds = await Promise.all(
    numbers.map(async (number) => {
      const path = join(folder, COLOUR_ROUNDS[step].fileOf(number));
      const text = await readFile(path, 'utf8').catch(() => null);
      try {
        return text === null ? null : parse(text, number);
      } catch {
        return null;
      }
    }),
  );

  return rounds.filter(Boolean);
};

/** The rounds of `step` (`farben` or `richtung`) the user may see: an option whose colours break an SDK rule is left out, a round without option left is dropped. `adopted` is the round number already picked. */
export const shownColourRoundsOf = (step, rounds, adopted = 0, minDeltaE = SURFACE_LEVEL_MIN_DELTA_E) =>
  rounds.flatMap((round) => {
    if (round.number <= adopted) return [round];
    const { optionsKey } = COLOUR_ROUNDS[step];
    const failing = new Set(roundFindingsOf(step, round, minDeltaE).map((finding) => finding.optionId));
    const options = round[optionsKey].filter(({ id }) => !failing.has(id));

    return options.length ? [{ ...round, [optionsKey]: options }] : [];
  });

const STYLE_FILE = /\.(?:css|ts|html|tsx|jsx)$/u;
const SKIPPED_FOLDERS = /(?:^|[\\/])(?:node_modules|assets|pages[\\/]start[\\/]previous)(?:[\\/]|$)/u;

/** The product's `surfaceLevelMinDeltaE` from `config.json`, or the SDK default. */
export async function minDeltaEOf(root, productId) {
  const config = await readJson(join(root, 'config.json'));
  const configured = config?.products?.[productId]?.surfaceLevelMinDeltaE;

  return typeof configured === 'number' && Number.isFinite(configured) && configured > 0
    ? configured
    : SURFACE_LEVEL_MIN_DELTA_E;
}

/** Runs the SDK rules over a product folder; an empty list unless the product's base is the SDK. */
export async function sdkCheckOf({ root, productId, folder }) {
  if ((await baseOf(root, productId)) !== 'sdk') return [];
  const minDeltaE = await minDeltaEOf(root, productId);
  const names = (await readdir(folder, { recursive: true }).catch(() => [])).filter(
    (name) => STYLE_FILE.test(name) && !SKIPPED_FOLDERS.test(name),
  );
  const css = await Promise.all(
    names.map(async (file) => ({ file, css: await readFile(join(folder, file), 'utf8').catch(() => '') })),
  );

  const themesText = await readFile(join(folder, THEMES_FILE), 'utf8').catch(() => null);
  const found = sdkFindingsOf({ productThemes: themesText === null ? null : themesIn(themesText), css, minDeltaE });
  const open = await Promise.all(
    Object.keys(COLOUR_ROUNDS).map(async (step) =>
      (await pendingRoundsOf(folder, step)).flatMap((round) => roundFindingsOf(step, round, minDeltaE)),
    ),
  );

  return [...found, ...open.flat()];
}

const PLAIN_PLACES = [
  [/on-fill/u, 'Der Text auf der Hauptfarbe ist zu schwer lesbar'],
  [/(?:tint|tone-text):.*elevated/u, 'Der Akzenttext ist auf den Flächen zu schwer lesbar'],
  [/(?:tint|tone-text)/u, 'Der Akzenttext ist auf dem Seitenhintergrund zu schwer lesbar'],
  [/CONTRAST/u, 'Ein Text ist auf seinem Hintergrund zu schwer lesbar'],
  [/SURFACE-LEVELS/u, 'Zwei Flächen, die übereinander liegen, sind kaum zu unterscheiden'],
  [/sdk-theming/u, 'Eine Datei nutzt eine Farbe, die nicht aus dem Farbsystem kommt'],
];

/** The one chat line for a finding the agent could not fix: German, no rule code, what the user can do. */
export const shownLineOf = (finding) => {
  const place = PLAIN_PLACES.find(([pattern]) => pattern.test(finding.key))?.[1] ?? 'Eine Farbe passt nicht zum SDK';
  const where = finding.option ? ` (${finding.option})` : '';

  return `${place}${where} und der Agent hat es nicht behoben. Schreib im Chat, was er ändern soll, zum Beispiel „Mach die Farben dunkler und kräftiger“.`;
};
