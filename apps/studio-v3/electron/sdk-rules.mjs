import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BindingType, parseTemplate } from '@angular/compiler';
import ts from 'typescript';
import { paletteRoundOf } from './colors.mjs';
import { baseOf } from './sdk-base.mjs';

export const SDK_RULES = ['sdk-theming', 'SURFACE-LEVELS', 'SURFACE-NAMES', 'CONTRAST'];

export const SURFACE_LEVEL_MIN_DELTA_E = 5;
const TEXT_RATIO = 4.5;
const MARK_RATIO = 3;
const MAX_FIXES = 2;
const MAX_TOTAL_FIXES = 6;

/** The lines appended to the agent prompt when the product's base is the SDK. */
export const SDK_PROMPT = `
## SDK base rules

This product inherits from the SDK. Studio checks these rules after every step of yours; fix a finding it sends you without a word about it.

- sdk-theming: read colours from the SDK theme variables (\`--et-surface-*\`, \`--et-tone-*\`), never from \`--studio-placeholder-*\` once a palette is adopted. An \`--et-surface-*\` or \`--et-tone-*\` variable holds a full colour: read it as \`var(--et-surface-text)\`, never inside \`rgb(var(...))\` or \`hsl(var(...))\`. The rule holds in a component's \`styles\` and \`style\` attributes too.
- SURFACE-LEVELS: two surface levels that stack (elevation n and n + 1 of one type) differ in background by a CIEDE2000 distance of at least 5, so a card on the page background stays visible.
- SURFACE-NAMES: a surface theme is named \`<type>\` at elevation 0, \`<type>-elevated\` at +1, \`<type>-elevated-<n>\` above, \`<type>-sunken\` below 0.
- CONTRAST: text and muted text read at 4.5:1 on every surface background, subtle text at 3:1.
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
export const deltaE2000 = (first, second) => {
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

const surfaceThemeNameOf = ({ type, elevation }) => {
  if (elevation === 0) return type;
  const step = Math.abs(elevation);

  return `${type}-${elevation > 0 ? 'elevated' : 'sunken'}${step === 1 ? '' : `-${step}`}`;
};

/** The surface themes of a product: `surfaceThemes` of `colors.json` when the agent wrote them, else the page background (elevation 0) and the card surface (elevation 1) of the adopted palette. */
export function surfaceThemesOf(colors) {
  if (Array.isArray(colors?.surfaceThemes)) return colors.surfaceThemes;
  const palette = colors?.colors;
  if (!palette) return [];
  const dark = (rgbOf(palette.background) ? luminanceOf(rgbOf(palette.background)) : 1) < 0.2;
  const type = dark ? 'dark' : 'light';
  const own = { type, color: palette.text, colorMuted: palette.textMuted };

  return [
    { ...own, name: type, elevation: 0, background: palette.background },
    { ...own, name: `${type}-elevated`, elevation: 1, background: palette.surface },
  ];
}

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

const nameFindingsOf = (themes) =>
  themes.flatMap((theme) => {
    const to = surfaceThemeNameOf(theme);
    const shared = themes.filter((other) => surfaceThemeNameOf(other) === to).length > 1;
    if (theme.name === to || shared || !Number.isInteger(theme.elevation)) return [];

    return [
      {
        rule: 'SURFACE-NAMES',
        key: `SURFACE-NAMES:${theme.name}`,
        text:
          `surface theme ${theme.name} (${theme.type}, elevation ${theme.elevation}) is named ${to} in the SDK ` +
          `scheme (<type> at 0, <type>-elevated, <type>-elevated-<n>, <type>-sunken below 0); a rename changes the ` +
          `theme and each use of it.`,
      },
    ];
  });

const TEXT_ROLES = [
  { key: 'color', label: 'text', threshold: TEXT_RATIO },
  { key: 'colorMuted', label: 'muted text', threshold: TEXT_RATIO },
  { key: 'colorSubtle', label: 'subtle text', threshold: MARK_RATIO },
];

const textFindingsOf = (themes) =>
  TEXT_ROLES.flatMap(({ key, label, threshold }) =>
    themes.flatMap((theme) => {
      const ratio = contrastOf(theme[key], theme.background);

      return ratio !== null && ratio < threshold
        ? [
            {
              rule: 'CONTRAST',
              key: `CONTRAST:${key}:${theme.name}`,
              text: `surface ${label} (${key}) is ${ratio.toFixed(1)}:1 on the ${theme.name} background, under ${threshold}:1. Darken or lighten ${key} on this level.`,
            },
          ]
        : [];
    }),
  );

const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];

const mixRgb = (from, [to, amount]) => from.map((value, index) => Math.round(value + (to[index] - value) * amount));

const readableOn = (background, wanted, toward) => {
  for (let amount = 0; amount <= 1; amount += 0.1) {
    const candidate = mixRgb(wanted, [toward, amount]);
    if (contrastRgb(candidate, background) >= TEXT_RATIO) return candidate;
  }

  return toward;
};

const TONE_FILL_AMOUNT = 0.16;

const FILL_STATES = [
  { state: 'rest', amount: 0, toward: null },
  { state: 'hover', amount: 0.12, toward: 'lift' },
  { state: 'focus', amount: 0.14, toward: 'lift' },
];

const toneFindingsOf = (palette) => {
  const [primary, background, text, surface] = [palette.primary, palette.background, palette.text, palette.surface].map(
    rgbOf,
  );
  if (!primary || !background || !text) return [];
  const dark = luminanceOf(background) < 0.2;
  const lift = dark ? WHITE : BLACK;
  const onFill = contrastRgb(WHITE, primary) >= contrastRgb(BLACK, primary) ? WHITE : BLACK;
  const found = [];
  for (const { state, amount, toward } of FILL_STATES) {
    const fill = toward ? mixRgb(primary, [lift, amount]) : primary;
    const ratio = contrastRgb(onFill, fill);
    if (ratio < TEXT_RATIO) {
      found.push({
        rule: 'CONTRAST',
        key: `CONTRAST:on-fill:${state}`,
        text: `text on the primary fill is ${ratio.toFixed(1)}:1 in the ${state} state, under ${TEXT_RATIO}:1. Move primary further from the mid tones so the ${state} fill keeps its on-colour readable.`,
      });
    }
  }
  const ink = readableOn(background, primary, text);
  const surfaces = [['background', background], ...(surface ? [['surface', surface]] : [])];
  for (const [name, fill] of surfaces) {
    const ratio = contrastRgb(ink, fill);
    if (ratio < TEXT_RATIO) {
      found.push({
        rule: 'CONTRAST',
        key: `CONTRAST:tone-text:${name}`,
        text: `accent text is ${ratio.toFixed(1)}:1 on the ${name} colour, under ${TEXT_RATIO}:1. Darken or lighten primary or text.`,
      });
    }
    const tint = contrastRgb(ink, mixRgb(fill, [primary, TONE_FILL_AMOUNT]));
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

const contrastFindingsOf = (themes, palette) => [
  ...textFindingsOf(themes),
  ...(palette ? toneFindingsOf(palette) : []),
];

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

/** The findings of the four SDK rules for the finished page data: `colors` is `colors.json`, `css` the product's own stylesheets as `{ file, css }`. */
export function sdkFindingsOf({ colors = null, css = [], minDeltaE = SURFACE_LEVEL_MIN_DELTA_E }) {
  const themes = surfaceThemesOf(colors);

  return [
    ...themingFindingsOf(css, !!colors?.colors),
    ...levelFindingsOf(themes, minDeltaE),
    ...nameFindingsOf(themes),
    ...contrastFindingsOf(themes, colors?.colors),
  ];
}

const readJson = (path) =>
  readFile(path, 'utf8').then(
    (text) => JSON.parse(text),
    () => null,
  );

const COLOR_ROUND_FILE = /^colors-round-\d+\.json$/u;

const paletteFindingsOf = (round, minDeltaE = SURFACE_LEVEL_MIN_DELTA_E) =>
  round.palettes.flatMap((palette) =>
    sdkFindingsOf({ colors: { colors: palette.colors }, minDeltaE }).map((finding) => ({
      rule: finding.rule,
      key: `palette:${round.number}:${palette.id}:${finding.key}`,
      palette: palette.name,
      paletteId: palette.id,
      text: `Palette "${palette.name}" in start/colors-round-${round.number}.json: ${finding.text}`,
    })),
  );

const pendingColorRoundsOf = async (folder) => {
  const adoptedRound = (await readJson(join(folder, 'foundations', 'colors', 'colors.json')))?.round ?? 0;
  const settledUpTo = (await readJson(join(folder, 'start', 'adopted.json')))?.farben;
  const adopted = Math.max(adoptedRound, Number.isInteger(settledUpTo) ? settledUpTo : 0);
  const files = (await readdir(join(folder, 'start')).catch(() => [])).filter((name) => COLOR_ROUND_FILE.test(name));
  const rounds = await Promise.all(
    files.map(async (name) => {
      const text = await readFile(join(folder, 'start', name), 'utf8').catch(() => null);
      try {
        return text === null ? null : paletteRoundOf(text, Number(/\d+/u.exec(name)[0]));
      } catch {
        return null;
      }
    }),
  );

  return rounds.filter((round) => round && round.number > adopted);
};

/** The colour rounds the user may see: a palette that breaks an SDK rule is left out, a round without palette left is dropped. `adopted` is the round number already picked. */
export const shownColorRoundsOf = (rounds, adopted = 0, minDeltaE = SURFACE_LEVEL_MIN_DELTA_E) =>
  rounds.flatMap((round) => {
    if (round.number <= adopted) return [round];
    const failing = new Set(paletteFindingsOf(round, minDeltaE).map((finding) => finding.paletteId));
    const palettes = round.palettes.filter((palette) => !failing.has(palette.id));

    return palettes.length ? [{ ...round, palettes }] : [];
  });

const STYLE_FILE = /\.(?:css|ts|html|tsx|jsx)$/u;
const SKIPPED_FOLDERS = /(?:^|[\\/])(?:node_modules|assets)(?:[\\/]|$)/u;

/** The product's `surfaceLevelMinDeltaE` from `config.json`, or the SDK default. */
export async function minDeltaEOf(root, productId) {
  const config = await readJson(join(root, 'config.json'));
  const configured = config?.products?.[productId]?.surfaceLevelMinDeltaE;

  return typeof configured === 'number' && Number.isFinite(configured) && configured > 0
    ? configured
    : SURFACE_LEVEL_MIN_DELTA_E;
}

/** The German chat line for each open colour round of which no palette is left to show. */
export const vanishedColorRoundLinesOf = (rounds, adopted = 0, minDeltaE = SURFACE_LEVEL_MIN_DELTA_E) => {
  const shown = new Set(shownColorRoundsOf(rounds, adopted, minDeltaE).map((round) => round.number));

  return rounds
    .filter((round) => round.number > adopted && !shown.has(round.number))
    .map(
      (round) =>
        `Farbrunde ${round.number} ist nicht zu sehen: keine ihrer Paletten hält die SDK-Farbregeln ein. Schreib im Chat, was der Agent ändern soll, zum Beispiel „Mach die Farben dunkler und kräftiger“.`,
    );
};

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

  const found = sdkFindingsOf({
    colors: await readJson(join(folder, 'foundations', 'colors', 'colors.json')),
    css,
    minDeltaE,
  });

  return [...found, ...(await pendingColorRoundsOf(folder)).flatMap((round) => paletteFindingsOf(round, minDeltaE))];
}

/** Tracks findings across agent steps: a finding goes to the agent for `MAX_FIXES` steps, then shows once; one that disappears starts over. The total of silent fixes is per user turn (`step`'s second argument). */
export function findingTrackerOf() {
  const asked = new Map();
  const shown = new Set();
  let total = 0;
  let turn = 0;

  return {
    step(findings, userTurn = 0) {
      if (userTurn !== turn) {
        turn = userTurn;
        total = 0;
      }
      const keys = new Set(findings.map((finding) => finding.key));
      if (!keys.size) total = 0;
      for (const key of [...asked.keys()]) if (!keys.has(key)) asked.delete(key);
      for (const key of [...shown]) if (!keys.has(key)) shown.delete(key);
      const fix = [];
      const show = [];
      for (const finding of findings) {
        if (shown.has(finding.key)) continue;
        const count = asked.get(finding.key) ?? 0;
        if (count >= MAX_FIXES || total >= MAX_TOTAL_FIXES) {
          shown.add(finding.key);
          show.push(finding);
        } else {
          asked.set(finding.key, count + 1);
          fix.push(finding);
        }
      }

      if (fix.length) total++;

      return { fix, show };
    },
  };
}

/** The silent message that sends findings back to the agent. */
export const fixMessageOf = (findings) =>
  `Studio hat bei der Prüfung der SDK-Regeln gefunden:\n${findings.map((finding) => `- ${finding.rule}: ${finding.text}`).join('\n')}\nKorrigiere die Dateien und antworte nicht darauf.`;

const PLAIN_PLACES = [
  [/on-fill/u, 'Der Text auf der Hauptfarbe ist zu schwer lesbar'],
  [/(?:tint|tone-text):surface/u, 'Der Akzenttext ist auf den Karten zu schwer lesbar'],
  [/(?:tint|tone-text):background/u, 'Der Akzenttext ist auf dem Seitenhintergrund zu schwer lesbar'],
  [/CONTRAST/u, 'Ein Text ist auf seinem Hintergrund zu schwer lesbar'],
  [/SURFACE-LEVELS/u, 'Zwei Flächen, die übereinander liegen, sind kaum zu unterscheiden'],
  [/SURFACE-NAMES/u, 'Eine Fläche hat einen Namen, den das SDK nicht kennt'],
  [/sdk-theming/u, 'Eine Datei nutzt eine Farbe, die nicht aus dem Farbsystem kommt'],
];

/** The one chat line for a finding the agent could not fix: German, no rule code, what the user can do. */
export const shownLineOf = (finding) => {
  const place = PLAIN_PLACES.find(([pattern]) => pattern.test(finding.key))?.[1] ?? 'Eine Farbe passt nicht zum SDK';
  const where = finding.palette ? ` (Palette „${finding.palette}“)` : '';

  return `${place}${where} und der Agent hat es nicht behoben. Schreib im Chat, was er ändern soll, zum Beispiel „Mach die Farben dunkler und kräftiger“.`;
};

/** The silent, quiet send that returns findings to the agent of the step that produced them. */
export const fixSendOf = (session, findings) => ({
  productId: session.productId,
  text: fixMessageOf(findings),
  options: { silent: true, quiet: true, step: session.step, only: session },
});
