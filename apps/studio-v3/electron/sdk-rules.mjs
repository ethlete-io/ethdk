import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { baseOf } from './sdk-base.mjs';

export const SDK_RULES = ['sdk-theming', 'SURFACE-LEVELS', 'SURFACE-NAMES', 'CONTRAST'];

export const SURFACE_LEVEL_MIN_DELTA_E = 5;
const TEXT_RATIO = 4.5;
const MARK_RATIO = 3;
const MAX_FIXES = 2;

/** The lines appended to the agent prompt when the product's base is the SDK. */
export const SDK_PROMPT = `
## SDK base rules

This product inherits from the SDK. Studio checks these rules after every step of yours; fix a finding it sends you without a word about it.

- sdk-theming: read colours from the SDK theme variables (\`--et-surface-*\`, \`--et-tone-*\`), never from \`--studio-placeholder-*\` once a palette is adopted. An \`--et-surface-*\` or \`--et-tone-*\` variable holds colour channels: read it only inside \`rgb(var(...))\` or \`hsl(var(...))\`.
- SURFACE-LEVELS: two surface levels that stack (elevation n and n + 1 of one type) differ in background by a CIEDE2000 distance of at least 5, so a card on the page background stays visible.
- SURFACE-NAMES: a surface theme is named \`<type>\` at elevation 0, \`<type>-elevated\` at +1, \`<type>-elevated-<n>\` above, \`<type>-sunken\` below 0.
- CONTRAST: text and muted text read at 4.5:1 on every surface background, subtle text at 3:1.
`;

const HEX = /^#[0-9a-f]{6}$/iu;

const rgbOf = (value) => {
  if (typeof value !== 'string') return null;
  if (HEX.test(value)) return [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
  const parts = value.trim().split(/\s+/u);
  if (parts.length !== 3 || !parts.every((part) => /^\d+(?:\.\d+)?$/u.test(part))) return null;

  return parts.map(Number);
};

const linear = (channel) => {
  const c = channel / 255;

  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminanceOf = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

const contrastOf = (a, b) => {
  const first = rgbOf(a);
  const second = rgbOf(b);
  if (!first || !second) return null;
  const [light, dark] = [luminanceOf(first), luminanceOf(second)].sort((x, y) => y - x);

  return Math.floor(((light + 0.05) / (dark + 0.05)) * 10 + 1e-9) / 10;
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

const contrastFindingsOf = (themes) =>
  TEXT_ROLES.flatMap(({ key, label, threshold }) => {
    const levels = themes.flatMap((theme) => {
      const ratio = contrastOf(theme[key], theme.background);

      return ratio !== null && ratio < threshold ? [`${theme.name} ${ratio.toFixed(1)}:1`] : [];
    });

    return levels.length
      ? [
          {
            rule: 'CONTRAST',
            key: `CONTRAST:${key}`,
            text: `surface ${label} (${key}) under ${threshold}:1 on its background: ${levels.join('; ')}. Darken or lighten ${key} on these levels.`,
          },
        ]
      : [];
  });

const CHANNEL_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla']);

const isChannelPlace = (css, index) => {
  let depth = 0;
  for (let at = index - 1; at >= 0; at--) {
    const char = css[at];
    if (char === ')') depth++;
    else if (char === '(' && depth) depth--;
    else if (char === '(') {
      const name = /[\w-]*$/u.exec(css.slice(Math.max(0, at - 16), at))?.[0] ?? '';
      if (name !== 'var') return CHANNEL_FUNCTIONS.has(name);
    } else if (!depth && (char === ':' || char === ';' || char === '{' || char === '}')) {
      return char === ':' && /(?:^|[\s;{])--[\w-]+\s*$/u.test(css.slice(Math.max(0, at - 120), at));
    }
  }

  return false;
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

const themingFindingsOf = (files, hasPalette) =>
  files.flatMap(({ file, css: raw }) => {
    const css = withoutComments(raw);
    const found = [];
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
      found.push({
        rule: 'sdk-theming',
        key: `sdk-theming:${file}:${token}`,
        text: hasPalette
          ? `${file}: ${token} is a colour placeholder: use the product token for the role ${role}.`
          : `${file}: ${token} needs the neutral SDK colour: var(${token}, var(${neutral ?? '--et-surface-text'})).`,
      });
    }
    const channels = new Set();
    for (const { 1: name, index } of stripped.matchAll(/var\(\s*(--et-(?:surface|tone)-[\w-]+)/gu)) {
      if (!new RegExp(`${name}\\s*:`, 'u').test(css) && !isChannelPlace(stripped, index)) channels.add(name);
    }
    if (channels.size) {
      found.push({
        rule: 'sdk-theming',
        key: `sdk-theming:${file}:channels`,
        text: `${file}: ${[...channels].join(', ')} are colour channels: read them only inside rgb(var(...)).`,
      });
    }

    return found;
  });

/** The findings of the four SDK rules for the finished page data: `colors` is `colors.json`, `css` the product's own stylesheets as `{ file, css }`. */
export function sdkFindingsOf({ colors = null, css = [], minDeltaE = SURFACE_LEVEL_MIN_DELTA_E }) {
  const themes = surfaceThemesOf(colors);

  return [
    ...themingFindingsOf(css, !!colors?.colors),
    ...levelFindingsOf(themes, minDeltaE),
    ...nameFindingsOf(themes),
    ...contrastFindingsOf(themes),
  ];
}

const readJson = (path) =>
  readFile(path, 'utf8').then(
    (text) => JSON.parse(text),
    () => null,
  );

const SKIPPED_FOLDERS = /(?:^|[\\/])(?:node_modules|assets)(?:[\\/]|$)/u;

/** Runs the SDK rules over a product folder; an empty list unless the product's base is the SDK. */
export async function sdkCheckOf({ root, productId, folder }) {
  if ((await baseOf(root, productId)) !== 'sdk') return [];
  const config = await readJson(join(root, 'config.json'));
  const configured = config?.products?.[productId]?.surfaceLevelMinDeltaE;
  const minDeltaE =
    typeof configured === 'number' && Number.isFinite(configured) && configured > 0
      ? configured
      : SURFACE_LEVEL_MIN_DELTA_E;
  const names = (await readdir(folder, { recursive: true }).catch(() => [])).filter(
    (name) => name.endsWith('.css') && !SKIPPED_FOLDERS.test(name),
  );
  const css = await Promise.all(
    names.map(async (file) => ({ file, css: await readFile(join(folder, file), 'utf8').catch(() => '') })),
  );

  return sdkFindingsOf({
    colors: await readJson(join(folder, 'foundations', 'colors', 'colors.json')),
    css,
    minDeltaE,
  });
}

/** Tracks findings across agent steps: a finding goes to the agent for `MAX_FIXES` steps, then shows once; one that disappears starts over. */
export function findingTrackerOf() {
  const asked = new Map();
  const shown = new Set();

  return {
    step(findings) {
      const keys = new Set(findings.map((finding) => finding.key));
      for (const key of [...asked.keys()]) if (!keys.has(key)) asked.delete(key);
      for (const key of [...shown]) if (!keys.has(key)) shown.delete(key);
      const fix = [];
      const show = [];
      for (const finding of findings) {
        if (shown.has(finding.key)) continue;
        const count = asked.get(finding.key) ?? 0;
        if (count >= MAX_FIXES) {
          shown.add(finding.key);
          show.push(finding);
        } else {
          asked.set(finding.key, count + 1);
          fix.push(finding);
        }
      }

      return { fix, show };
    },
  };
}

/** The silent message that sends findings back to the agent. */
export const fixMessageOf = (findings) =>
  `Studio hat bei der Prüfung der SDK-Regeln gefunden:\n${findings.map((finding) => `- ${finding.rule}: ${finding.text}`).join('\n')}\nKorrigiere die Dateien und antworte nicht darauf.`;

/** The one chat line for a finding the agent could not fix. */
export const shownLineOf = (finding) => `SDK-Regel ${finding.rule} nicht behoben: ${finding.text}`;
