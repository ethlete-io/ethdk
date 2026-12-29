import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BindingType, parseTemplate } from '@angular/compiler';
import ts from 'typescript';
import { productThemesOf } from '../src/app/direction-theme.ts';
import { COLOR_LABELS, levelLabelOf } from '../src/app/farben-themes.ts';
import { isGeneratedDrawing } from './page-files.mjs';
import { THEMES_FILE, themesIn } from './product-themes.mjs';
import { baseOf } from './sdk-base.mjs';

const TEXT_RATIO = 4.5;
const MARK_RATIO = 3;

const THEMING_LINE =
  "- sdk-theming: read colours from the SDK theme variables (`--et-surface-*`, `--et-tone-*`), never from `--studio-placeholder-*` once a palette is adopted. An `--et-surface-*` or `--et-tone-*` variable holds a full colour: read it as `var(--et-surface-text)`, never inside `rgb(var(...))` or `hsl(var(...))`. The rule holds in a component's `styles` and `style` attributes too.";

/** The line appended to the prompt of a session that only draws a page when the product's base is the SDK. */
export const SDK_PAGE_PROMPT = `\n${THEMING_LINE}\n`;

/** The lines appended to the agent prompt when the product's base is the SDK. */
export const SDK_PROMPT = `
## SDK base rules

This product inherits from the SDK. Studio checks sdk-theming after every step of yours; fix a finding it sends you without a word about it.

${THEMING_LINE}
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

const TEXT_ROLES = [
  { key: 'color', text: 'Text', threshold: TEXT_RATIO },
  { key: 'colorMuted', text: 'gedämpfter Text', threshold: TEXT_RATIO },
  { key: 'colorSubtle', text: 'blasser Text', threshold: MARK_RATIO },
];

const weakTextsOf = (themes, groundOf) =>
  TEXT_ROLES.flatMap(({ key, text, threshold }) =>
    themes.flatMap((theme) => {
      const ratio = contrastOf(theme[key], theme.background);

      return ratio !== null && ratio < threshold
        ? [{ key: `${key}:${theme.name}`, text, ground: groundOf(theme) }]
        : [];
    }),
  );

const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];

const mixRgb = (from, [to, amount]) => from.map((value, index) => Math.round(value + (to[index] - value) * amount));

const TONE_FILL_AMOUNT = 0.16;

const FILL_STATES = ['rest', 'hover', 'focus'];

const DERIVED_LIFT = 0.05;

/** The levels someone chose. Leaves out one that still is what `productThemesOf` derives from the level below: nobody chose it. */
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

const weakTonesOf = (productThemes, groundOf) => {
  const main = productThemes.colorThemes.find((theme) => theme.isDefault);
  const swatch = main?.primary;
  const rest = rgbOf(swatch?.color.default);
  if (!rest) return [];
  const name = COLOR_LABELS[main.name] ?? main.name;
  const found = [];
  for (const state of FILL_STATES) {
    const key = state === 'rest' ? 'default' : state;
    const colorOf = (states) => states[key] ?? (key === 'focus' ? states.hover : undefined) ?? states.default;
    const ratio = contrastOf(colorOf(swatch.onColor), colorOf(swatch.color));
    if (ratio !== null && ratio < TEXT_RATIO) found.push({ key: `on-fill:${state}`, text: 'Text', ground: name });
  }
  const ink = rgbOf(swatch.inkColor?.default) ?? rest;
  for (const theme of groundLevelsOf(productThemes)) {
    const fill = rgbOf(theme.background);
    if (!fill) continue;
    if (contrastRgb(ink, fill) < TEXT_RATIO)
      found.push({ key: `tone-text:${theme.name}`, text: name, ground: groundOf(theme) });
    if (contrastRgb(ink, mixRgb(fill, [rest, TONE_FILL_AMOUNT])) < TEXT_RATIO)
      found.push({ key: `tint:${theme.name}`, text: name, ground: 'Tönung' });
  }

  return found;
};

/** The pairs of `productThemes` that read badly, each as the `text` and the `ground` the colour view names. */
export const weakPairsOf = (productThemes) => {
  const surfaceThemes = chosenLevelsOf(productThemes.surfaceThemes);
  const isMixed = productThemes.surfaceThemes.some(({ type }) => type !== productThemes.surfaceThemes[0].type);
  const groundOf = (theme) => levelLabelOf(theme, isMixed);

  return [...weakTextsOf(surfaceThemes, groundOf), ...weakTonesOf({ ...productThemes, surfaceThemes }, groundOf)];
};

const LIST = new Intl.ListFormat('de');

const weakMarkOf = (productThemes) =>
  [...Map.groupBy(weakPairsOf(productThemes), ({ text }) => text)]
    .map(([text, pairs]) => `${text} auf ${LIST.format(new Set(pairs.map(({ ground }) => ground)))}`)
    .map((line) => line[0].toUpperCase() + line.slice(1))
    .join('\n');

/** The colour rounds with `weak` on each palette that has a weak pair: what its mark says. */
export const markedColourRoundsOf = (rounds) =>
  rounds.map((round) => ({
    ...round,
    palettes: round.palettes.map((palette) => {
      const weak = weakMarkOf(productThemesOf(null, palette.colors));

      return weak ? { ...palette, weak } : palette;
    }),
  }));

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

/** The findings of the SDK rules for a product's own stylesheets `css` (`{ file, css }`); `hasPalette` once its colours are picked. */
export const sdkFindingsOf = ({ hasPalette = false, css = [] }) => {
  const byKey = new Map();
  const note = (key, rule, file, text) => {
    const entry = byKey.get(key) ?? { rule, key, files: new Set(), text };
    entry.files.add(file);
    byKey.set(key, entry);
  };
  for (const { file, css: raw } of css) {
    const own = withoutComments(styleTextOf(file, raw));
    const read = !hasPalette && LOGO_FILE.test(file) ? withoutLogoColours(own) : own;
    const stripped = read.replace(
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
      [...read.matchAll(/(?:rgba?|hsla?)\(\s*var\(\s*(--et-(?:surface|tone)-[\w-]+)/gu)].map((match) => match[1]),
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

const STYLE_FILE = /\.(?:css|ts|html|tsx|jsx)$/u;
const SKIPPED_FOLDERS = /(?:^|[\\/])(?:node_modules|assets|pages[\\/]start[\\/]previous)(?:[\\/]|$)/u;

/** Runs the SDK rules over a product folder; an empty list unless the product's base is the SDK. */
export async function sdkCheckOf({ root, productId, folder }) {
  if ((await baseOf(root, productId)) !== 'sdk') return [];
  const names = (await readdir(folder, { recursive: true }).catch(() => [])).filter(
    (name) => STYLE_FILE.test(name) && !SKIPPED_FOLDERS.test(name) && !isGeneratedDrawing(name),
  );
  const css = await Promise.all(
    names.map(async (file) => ({ file, css: await readFile(join(folder, file), 'utf8').catch(() => '') })),
  );

  const themesText = await readFile(join(folder, THEMES_FILE), 'utf8').catch(() => null);

  return sdkFindingsOf({ hasPalette: themesText !== null && !!themesIn(themesText), css });
}

/** The one chat line for a finding the agent could not fix: German, no rule code, only what one sees. */
export const SDK_GAVE_UP_LINE = 'Eine Datei nutzt eine Farbe, die nicht aus dem Farbsystem kommt.';
