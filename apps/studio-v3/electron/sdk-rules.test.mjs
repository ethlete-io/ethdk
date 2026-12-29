import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { productThemesOf } from '../src/app/direction-theme.ts';
import { adoptOption } from './adopt.mjs';
import { startStateOf } from './product-state.mjs';
import { THEMES_FILE, themesTextOf } from './product-themes.mjs';
import { storeBase } from './sdk-base.mjs';
import {
  markedColourRoundsOf,
  SDK_GAVE_UP_LINE,
  SDK_PROMPT,
  sdkCheckOf,
  sdkFindingsOf,
  weakPairsOf,
} from './sdk-rules.mjs';
import { checkTrackerOf, turnCheckOf } from './turn-check.mjs';

const GOOD = {
  primary: '#1747c0',
  accent: '#0e7490',
  background: '#ffffff',
  surface: '#e8edf5',
  border: '#d0d7e2',
  text: '#111827',
  textMuted: '#4b5563',
  success: '#166534',
  warning: '#92400e',
  danger: '#b91c1c',
};

const themesOf = (colors) => productThemesOf(null, { ...GOOD, ...colors });

const weakKeysOf = (productThemes) => weakPairsOf(productThemes).map(({ key }) => key);

/** What the mark of each palette of `rounds` says, by palette id. */
const marksOf = (rounds) =>
  Object.fromEntries(
    markedColourRoundsOf(rounds).flatMap(({ palettes }) => palettes.map(({ id, weak }) => [id, weak ?? null])),
  );

test('the prompt lines name the rules the agent can break', () => {
  for (const rule of ['sdk-theming', 'CONTRAST']) assert.ok(SDK_PROMPT.includes(rule), rule);
});

test('the palettes the fake agent draws follow the rules, in their round and once picked', async () => {
  for (const file of ['colors-round-1.json', 'colors-round-glass.json']) {
    const { palettes } = JSON.parse(await readFile(new URL(`./fixtures/${file}`, import.meta.url), 'utf8'));
    for (const { id, colors } of palettes) {
      assert.deepEqual(weakKeysOf(themesOf(colors)), [], `${file} ${id}`);
    }
  }
});

test('a palette that follows the rules has no weak pair and no finding', () => {
  assert.deepEqual(weakPairsOf(themesOf(GOOD)), []);
  assert.deepEqual(sdkFindingsOf({ hasPalette: true, css: [] }), []);
});

test('CONTRAST: weak muted and subtle text hit, readable ones miss', () => {
  assert.deepEqual(weakKeysOf(themesOf({ textMuted: '#bbbbbb' })), ['colorMuted:light', 'colorMuted:light-elevated']);
  const subtle = (value) => ({
    colorThemes: [],
    surfaceThemes: [
      {
        name: 'light',
        type: 'light',
        elevation: 0,
        background: '255 255 255',
        color: '0 0 0',
        colorMuted: '0 0 0',
        colorSubtle: value,
      },
    ],
  });
  assert.deepEqual(weakKeysOf(subtle('200 200 200')), ['colorSubtle:light']);
  assert.deepEqual(weakKeysOf(subtle('110 110 110')), []);
  assert.deepEqual(weakKeysOf(themesOf(GOOD)), []);
});

test('sdk-theming: a placeholder and a channel use hit, a bare var() read and a neutral fallback miss', () => {
  const css = (text) => [{ file: 'foundations/x.css', css: text }];
  const placeholder = sdkFindingsOf({
    hasPalette: true,
    css: css('a { color: var(--studio-placeholder-text); }'),
  });
  assert.deepEqual(
    placeholder.map((finding) => finding.rule),
    ['sdk-theming'],
  );
  const channel = sdkFindingsOf({
    hasPalette: true,
    css: css('a { color: rgb(var(--et-surface-text)); b: hsl(var(--et-tone-fill-rest) / 50%); }'),
  });
  assert.equal(channel.length, 2);
  assert.match(channel[0].text, /full colour/u);
  assert.deepEqual(
    sdkFindingsOf({
      hasPalette: true,
      css: css(
        'a { color: var(--et-surface-text); background: color-mix(in srgb, var(--et-surface-text) 8%, transparent); --x: var(--et-tone-fill-rest); }',
      ),
    }),
    [],
  );
  assert.deepEqual(
    sdkFindingsOf({
      colors: null,
      css: css('a { color: var(--studio-placeholder-text, var(--et-surface-text)); }'),
    }),
    [],
  );
  const wrong = sdkFindingsOf({
    colors: null,
    css: css('a { color: var(--studio-placeholder-text, var(--et-surface-border)); }'),
  });
  assert.ok(wrong.some((finding) => /needs the neutral SDK colour/u.test(finding.text)));
});

test('no base, no check; with the SDK base the check reads the product folder', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studio-v3-rules-'));
  try {
    const folder = join(root, 'shop');
    await mkdir(join(folder, 'foundations', 'colors'), { recursive: true });
    await writeFile(
      join(folder, 'foundations', 'colors', 'colors.json'),
      JSON.stringify({ round: 1, colors: { ...GOOD, textMuted: '#bbbbbb' } }),
    );
    assert.deepEqual(await sdkCheckOf({ root, productId: 'shop', folder }), []);
    await storeBase(root, 'shop', 'sdk');
    assert.deepEqual(await sdkCheckOf({ root, productId: 'shop', folder }), [], 'no themes file, no picked colours');
    await writeFile(join(folder, THEMES_FILE), themesTextOf(productThemesOf(null, { ...GOOD, textMuted: '#bbbbbb' })));
    assert.deepEqual(await sdkCheckOf({ root, productId: 'shop', folder }), [], 'weak contrast is no finding');
    await writeFile(join(folder, 'foundations', 'x.css'), 'a { color: var(--studio-placeholder-text); }');
    assert.deepEqual(
      (await sdkCheckOf({ root, productId: 'shop', folder })).map((finding) => finding.key),
      ['sdk-theming:--studio-placeholder-text'],
    );
    await storeBase(root, 'shop', null);
    assert.deepEqual(await sdkCheckOf({ root, productId: 'shop', folder }), []);
  } finally {
    await rm(root, { recursive: true });
  }
});

test("sdk-theming reads a component's literal styles and style attribute, not only .css", async () => {
  const root = await mkdtemp(join(tmpdir(), 'studio-v3-rules-'));
  try {
    const folder = join(root, 'shop');
    await mkdir(join(folder, 'components', 'card'), { recursive: true });
    await writeFile(
      join(folder, 'components', 'card', 'card.component.ts'),
      '@Component({ template: `<p style="color: var(--studio-placeholder-text)"></p>`, styles: `a { color: var(--studio-placeholder-border); }` })',
    );
    await storeBase(root, 'shop', 'sdk');
    const found = await sdkCheckOf({ root, productId: 'shop', folder });
    assert.deepEqual(found.map((finding) => finding.key).sort(), [
      'sdk-theming:--studio-placeholder-border',
      'sdk-theming:--studio-placeholder-text',
    ]);
  } finally {
    await rm(root, { recursive: true });
  }
});

test('sdk-theming: a logo declares its own colours from placeholders before a palette exists', () => {
  const logo = [{ file: 'foundations/logo/logo.css', css: ':host { --logo-text: var(--studio-placeholder-text); }' }];
  assert.deepEqual(sdkFindingsOf({ css: logo }), []);
  const other = [{ file: 'components/x/x.css', css: ':host { --x: var(--studio-placeholder-text); }' }];
  assert.equal(sdkFindingsOf({ css: other }).length, 1);
  assert.equal(sdkFindingsOf({ hasPalette: true, css: logo }).length, 1);
});

test('CONTRAST: tone text and tint are checked', () => {
  const keys = (colors) => weakKeysOf(themesOf(colors));
  assert.deepEqual(
    keys({ ...GOOD, primary: '#8a8a8a', text: '#bbbbbb' }).filter((key) => key.includes('tint')),
    ['tint:light', 'tint:light-elevated'],
  );
  assert.deepEqual(keys(GOOD), []);
});

test('HSL colours take part in the contrast check', () => {
  const themes = {
    colorThemes: [],
    surfaceThemes: [
      {
        name: 'light',
        type: 'light',
        elevation: 0,
        background: '0 0% 100%',
        color: '0 0% 100%',
        colorMuted: 'hsl(0 0% 100%)',
      },
      {
        name: 'light-elevated',
        type: 'light',
        elevation: 1,
        background: '0 0% 100%',
        color: '0 0% 0%',
        colorMuted: '0 0% 0%',
      },
    ],
  };
  assert.deepEqual(weakKeysOf(themes), ['color:light', 'colorMuted:light']);
});

test('a finding moving between files keeps its key', () => {
  const css = (file) => [{ file, css: 'a { color: var(--studio-placeholder-text); }' }];
  const keysOf = (file) => sdkFindingsOf({ hasPalette: true, css: css(file) }).map((finding) => finding.key);
  assert.deepEqual(keysOf('a.css'), keysOf('b.css'));
});

test('CONTRAST tint: tone text is measured on its tonal fill, so a readable palette passes', () => {
  const palette = {
    primary: '#111111',
    background: '#ffffff',
    surface: '#bbbbbb',
    text: '#444444',
    textMuted: '#444444',
  };
  const keys = weakKeysOf(themesOf(palette));
  assert.ok(!keys.some((key) => key.includes('tint')), keys.join());
});

test('HSL with a leading-dot hue is parsed', () => {
  const themes = {
    colorThemes: [],
    surfaceThemes: [
      {
        name: 'light',
        type: 'light',
        elevation: 0,
        background: '.5 0% 100%',
        color: '.5 0% 100%',
        colorMuted: '0 0% 0%',
      },
    ],
  };
  assert.deepEqual(weakKeysOf(themes), ['color:light']);
});

test('sdk-theming ignores prose and string literals and reads style contexts only', () => {
  const file = 'components/help/help.component.ts';
  const prose = {
    file,
    css: '@Component({ template: `<p>Use <code>rgb(var(--et-tone-text))</code></p>`, }) const example = "hsl(var(--et-surface-text))";',
  };
  assert.deepEqual(sdkFindingsOf({ css: [prose] }), []);
  const styled = {
    file,
    css: '@Component({ template: `<p style="color: rgb(var(--et-tone-text))"></p>`, styles: [`a { b: hsl(var(--et-surface-border)); } [x] {}`] })',
  };
  assert.deepEqual(
    sdkFindingsOf({ css: [styled] })
      .map((finding) => finding.key)
      .sort(),
    ['sdk-theming:channel:--et-surface-border', 'sdk-theming:channel:--et-tone-text'],
  );
});

test('sdk-theming reads a single-quoted style binding and skips data-style', () => {
  const file = 'components/help/help.component.ts';
  const single = {
    file,
    css: `@Component({ template: \`<p [style.color]='"rgb(var(--et-tone-text))"'></p>\` })`,
  };
  assert.deepEqual(
    sdkFindingsOf({ css: [single] }).map((finding) => finding.key),
    ['sdk-theming:channel:--et-tone-text'],
  );
  const inert = {
    file,
    css: '@Component({ template: `<p data-style="color: rgb(var(--et-tone-text))"></p>` })',
  };
  assert.deepEqual(sdkFindingsOf({ css: [inert] }), []);
});

test('sdk-theming reads bind-style and ignores literal example text', () => {
  const file = 'components/help/help.component.ts';
  const bound = {
    file,
    css: '@Component({ template: `<p bind-style="\'color: rgb(var(--et-tone-text))\'"></p>` })',
  };
  assert.deepEqual(
    sdkFindingsOf({ css: [bound] }).map((finding) => finding.key),
    ['sdk-theming:channel:--et-tone-text'],
  );
  const literal = {
    file,
    css: `@Component({ template: \`<code>[style.color]='rgb(var(--et-tone-text))'</code>\` })`,
  };
  assert.deepEqual(sdkFindingsOf({ css: [literal] }), []);
});

test('sdk-theming reads a style attribute next to a binding that contains >', () => {
  const file = 'components/help/help.component.ts';
  for (const attributes of [
    '[hidden]="count > 5" style="color: rgb(var(--et-tone-text))"',
    '[hidden]="count > 5" [style.color]="\'rgb(var(--et-tone-text))\'"',
  ]) {
    const css = { file, css: `@Component({ template: \`<p ${attributes}></p>\` })` };
    assert.deepEqual(
      sdkFindingsOf({ css: [css] }).map((finding) => finding.key),
      ['sdk-theming:channel:--et-tone-text'],
      attributes,
    );
  }
});

test('sdk-theming ignores style text inside another attribute value', () => {
  const css = {
    file: 'components/help/help.component.ts',
    css: `@Component({ template: \`<p data-message='bind-style="color: rgb(var(--et-tone-text))"'></p>\` })`,
  };
  assert.deepEqual(sdkFindingsOf({ css: [css] }), []);
});

test('sdk-theming reads [style] and [ngStyle] bindings', () => {
  for (const binding of ['[style]', '[ngStyle]']) {
    const css = {
      file: 'components/help/help.component.ts',
      css: `@Component({ template: \`<p ${binding}="{ color: 'rgb(var(--et-surface-text))' }"></p>\` })`,
    };
    assert.deepEqual(
      sdkFindingsOf({ css: [css] }).map((finding) => finding.key),
      ['sdk-theming:channel:--et-surface-text'],
      binding,
    );
  }
});

test('CONTRAST tint: a tonal label under 4.5:1 hits even above 3:1', () => {
  const palette = {
    primary: '#5e5e5e',
    background: '#ffffff',
    surface: '#e6e6e6',
    text: '#000000',
    textMuted: '#000000',
  };
  const keys = weakKeysOf(themesOf(palette));
  assert.ok(keys.includes('tint:light-elevated'), keys.join());
});

const channelKeysOf = (file, css) => sdkFindingsOf({ css: [{ file, css }] }).map((finding) => finding.key);
const BAD_STYLE = 'style="color: rgb(var(--et-tone-text))"';

test('sdk-theming still finds a violation in a template with a parse error', () => {
  for (const markup of [
    `<p ${BAD_STYLE}></p></div>`,
    `<p ${BAD_STYLE}></p>@if (x) {<i></i>`,
    `<p ${BAD_STYLE}></p><b></i>`,
  ]) {
    assert.deepEqual(channelKeysOf('a.html', markup), ['sdk-theming:channel:--et-tone-text'], markup);
    assert.deepEqual(
      channelKeysOf('a.component.ts', `@Component({ template: \`${markup}\` })`),
      ['sdk-theming:channel:--et-tone-text'],
      markup,
    );
  }
});

test('sdk-theming reads a template held in a same-file const, parentheses or a plain template literal', () => {
  const keys = ['sdk-theming:channel:--et-tone-text'];
  assert.deepEqual(
    channelKeysOf('a.ts', `const MARKUP = '<p ${BAD_STYLE}></p>';\n@Component({ template: MARKUP })`),
    keys,
  );
  assert.deepEqual(channelKeysOf('a.ts', `@Component({ template: ('<p ${BAD_STYLE}></p>') })`), keys);
  assert.deepEqual(channelKeysOf('a.ts', `@Component({ template: (\`<p ${BAD_STYLE}></p>\` as string) })`), keys);
});

test('sdk-theming matches the style attribute of a plain html file case-insensitively', () => {
  assert.deepEqual(channelKeysOf('a.html', '<p STYLE="color: rgb(var(--et-tone-text))"></p>'), [
    'sdk-theming:channel:--et-tone-text',
  ]);
});

const TEETIME = {
  primary: '#4e6b45',
  accent: '#b5733a',
  background: '#f6f4ee',
  surface: '#e8e3d5',
  border: '#d3ccbb',
  text: '#23281f',
  textMuted: '#555c4e',
  success: '#3f7a3a',
  warning: '#a35f00',
  danger: '#b3261e',
};

test('the press state is not held to the text ratio, rest, hover and focus are', () => {
  const [main, ...others] = themesOf(GOOD).colorThemes;
  const weak = (...states) => {
    const color = { ...main.primary.color, ...Object.fromEntries(states.map((state) => [state, '150 150 150'])) };
    const onColor = { default: '255 255 255' };
    const colorThemes = [{ ...main, primary: { ...main.primary, color, onColor } }, ...others];

    return weakKeysOf({ ...themesOf(GOOD), colorThemes });
  };
  assert.deepEqual(weak('active'), []);
  assert.deepEqual(weak('hover', 'focus'), ['on-fill:hover', 'on-fill:focus']);
  assert.ok(weak('default').includes('on-fill:rest'));
});

test('the give-up line is German, names no rule code and gives the person no task', () => {
  assert.match(SDK_GAVE_UP_LINE, /^Eine Datei nutzt eine Farbe/u);
  assert.doesNotMatch(SDK_GAVE_UP_LINE, /Schreib im Chat|dunkler|sdk-theming|SDK-Regel/u);
});

test('the colour round shown to the user keeps every palette and marks the weak one with its texts and grounds', () => {
  const round = {
    number: 1,
    note: '',
    replies: [],
    palettes: [
      { id: 'a', name: 'Salbei und Ocker', colors: TEETIME },
      { id: 'b', name: 'Klar', colors: GOOD },
      { id: 'c', name: 'Matt', colors: { ...GOOD, textMuted: '#bbbbbb' } },
    ],
  };
  const [shown] = markedColourRoundsOf([round]);
  assert.deepEqual(
    shown.palettes.map(({ id, name, colors }) => ({ id, name, colors })),
    round.palettes,
  );
  const marks = marksOf([round]);
  assert.match(marks.a, /^Primär auf Tönung$/mu);
  assert.equal(marks.b, null);
  assert.equal(marks.c, 'Gedämpfter Text auf Grund und Stufe 1');
});

test('a finding the agent does not fix goes back to it three times and then shows once', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studio-v3-rules-'));
  try {
    const folder = join(root, 'shop');
    await mkdir(join(folder, 'start'), { recursive: true });
    const palette = (id, colors) => ({ id, name: id, why: 'x', colors });
    await writeFile(
      join(folder, 'start', 'colors-round-1.json'),
      JSON.stringify({ replies: ['Wärmer'], palettes: [palette('a', TEETIME), palette('b', GOOD)] }),
    );
    await storeBase(root, 'shop', 'sdk');
    assert.deepEqual(await sdkCheckOf({ root, productId: 'shop', folder }), [], 'the weak palette is no finding');
    await writeFile(join(folder, 'x.css'), 'a { color: var(--studio-placeholder-text); }');
    const findings = await sdkCheckOf({ root, productId: 'shop', folder });
    assert.equal(findings.length, 1);
    const check = () => turnCheckOf({ tracker, userTurn: 1, questionErrors: [], refusals: [], findings });
    const tracker = checkTrackerOf();
    const repairs = [check(), check(), check()];
    assert.ok(repairs.every(({ giveUp }) => !giveUp.length));
    assert.match(repairs[0].message, /--studio-placeholder-text/u);
    const last = check();
    assert.equal(last.message, null);
    assert.deepEqual(last.giveUp, [SDK_GAVE_UP_LINE]);
    assert.deepEqual(check(), { message: null, giveUp: [], released: [] });
  } finally {
    await rm(root, { recursive: true });
  }
});

const GOOD2 = { ...GOOD, primary: '#0b3a8f' };

const colorRoundsFolder = async (rounds, { adopted = null, upTo = null } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-v3-rules-'));
  const folder = join(root, 'shop');
  await mkdir(join(folder, 'start'), { recursive: true });
  const palette = (id, colors) => ({ id, name: id, why: 'x', colors });
  for (const [number, palettes] of Object.entries(rounds)) {
    await writeFile(
      join(folder, 'start', `colors-round-${number}.json`),
      JSON.stringify({
        replies: ['x'],
        palettes: palettes.map(([id, colors]) => palette(id, colors)),
      }),
    );
  }
  if (adopted) {
    await mkdir(join(folder, 'foundations', 'colors'), { recursive: true });
    await writeFile(
      join(folder, 'foundations', 'colors', 'colors.json'),
      JSON.stringify({ round: adopted, ...palette('b', GOOD) }),
    );
    await writeFile(join(folder, THEMES_FILE), themesTextOf(productThemesOf(null, GOOD)));
  }
  if (upTo) await writeFile(join(folder, 'start', 'adopted.json'), JSON.stringify({ farben: upTo }));
  await storeBase(root, 'shop', 'sdk');

  return { root, folder };
};

test('a colour round the user settled by adopting from an earlier round is not checked again', async () => {
  const { root, folder } = await colorRoundsFolder({ 1: [['b', GOOD]], 2: [['a', TEETIME]] }, { adopted: 1, upTo: 2 });
  try {
    assert.deepEqual(await sdkCheckOf({ root, productId: 'shop', folder }), []);
  } finally {
    await rm(root, { recursive: true });
  }
});

/** Passes on its own, and the subtle text Studio mixes from its text and background is under 3:1. */
const WEAK_ONCE_PICKED = { ...GOOD, text: '#4d4d4d', textMuted: '#4b5563' };

const checkPalettes = async (t, palettes) => {
  const { root, folder } = await colorRoundsFolder({ 1: Object.entries(palettes) });
  t.after(() => rm(root, { recursive: true }));

  return { folder, check: () => sdkCheckOf({ root, productId: 'shop', folder }) };
};

test('a palette is marked with the themes its pick writes, before and after the pick, and is no finding', async (t) => {
  const { folder, check } = await checkPalettes(t, { schwach: WEAK_ONCE_PICKED, gut: GOOD });
  const marks = async () => marksOf((await startStateOf(folder)).colorRounds);
  const before = await marks();
  assert.match(before.schwach, /^Blasser Text auf /u);
  assert.equal(before.gut, null);
  assert.deepEqual(await check(), []);

  await adoptOption(folder, { step: 'farben', round: 1, id: 'schwach' });
  assert.deepEqual(await marks(), before);
  assert.deepEqual(await check(), []);
});

test('a palette without a mark has no finding once picked', async (t) => {
  const { folder, check } = await checkPalettes(t, { gut: GOOD, zwei: GOOD2 });
  assert.deepEqual(marksOf((await startStateOf(folder)).colorRounds), { gut: null, zwei: null });
  assert.deepEqual(await check(), []);
  await adoptOption(folder, { step: 'farben', round: 1, id: 'gut' });
  assert.deepEqual(await check(), []);
});

test('a palette is measured with the subtle text its pick writes', () => {
  const keys = weakKeysOf(themesOf(WEAK_ONCE_PICKED));
  assert.ok(keys.length > 0);
  assert.ok(
    keys.every((key) => key.startsWith('colorSubtle:')),
    keys.join(),
  );
});

const FLAT_LIGHT = {
  ...GOOD,
  primary: '#111111',
  background: '#ffffff',
  surface: '#ffffff',
  border: '#000000',
  text: '#000000',
  textMuted: '#333333',
};
const FLAT_DARK = {
  ...GOOD,
  primary: '#ffd400',
  background: '#0a0a0a',
  surface: '#0a0a0a',
  border: '#f5f5f5',
  text: '#f5f5f5',
  textMuted: '#bdbdbd',
};

for (const [name, flat] of Object.entries({ 'black on white': FLAT_LIGHT, dark: FLAT_DARK })) {
  test(`a flat ${name} palette shows without a mark, and only an unreadable one beside it carries one`, async (t) => {
    const { folder, check } = await checkPalettes(t, { flach: flat, erhaben: GOOD });
    const { colorRounds } = await startStateOf(folder);
    assert.deepEqual(markedColourRoundsOf(colorRounds), colorRounds);
    assert.deepEqual(await check(), []);

    const unreadable = { ...flat, text: flat.background };
    const other = await checkPalettes(t, { flach: flat, unlesbar: unreadable });
    const marks = marksOf((await startStateOf(other.folder)).colorRounds);
    assert.equal(marks.flach, null);
    assert.match(marks.unlesbar, /^Text auf Grund/mu);
    assert.deepEqual(await other.check(), []);
  });
  test(`a picked flat ${name} palette with readable text sends the agent nothing`, async (t) => {
    const { root, folder } = await colorRoundsFolder({ 1: [['flach', flat]] });
    t.after(() => rm(root, { recursive: true }));
    const check = async () => {
      const findings = await sdkCheckOf({ root, productId: 'shop', folder });
      const { message, giveUp } = turnCheckOf({
        tracker: checkTrackerOf(),
        userTurn: 1,
        questionErrors: [],
        refusals: [],
        findings,
      });

      return { findings, message, giveUp };
    };
    const clean = { findings: [], message: null, giveUp: [] };
    const { colorRounds } = await startStateOf(folder);
    assert.deepEqual(markedColourRoundsOf(colorRounds), colorRounds);
    assert.deepEqual(await check(), clean, 'the open round');

    await adoptOption(folder, { step: 'farben', round: 1, id: 'flach' });
    assert.match(await readFile(join(folder, THEMES_FILE), 'utf8'), /elevated/u);
    assert.deepEqual(await check(), clean, 'the picked palette');
  });
}
