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
import { SDK_PROMPT, sdkCheckOf, sdkFindingsOf, shownColourRoundsOf, shownLineOf } from './sdk-rules.mjs';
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

const rulesOf = (input) => sdkFindingsOf(input).map((finding) => finding.rule);

test('the prompt lines name the rules the agent can break', () => {
  for (const rule of ['sdk-theming', 'SURFACE-LEVELS', 'CONTRAST']) assert.ok(SDK_PROMPT.includes(rule), rule);
});

test('the palettes the fake agent draws follow the rules, in their round and once picked', async () => {
  for (const file of ['colors-round-1.json', 'colors-round-glass.json']) {
    const { palettes } = JSON.parse(await readFile(new URL(`./fixtures/${file}`, import.meta.url), 'utf8'));
    for (const { id, colors } of palettes) {
      const keys = sdkFindingsOf({ productThemes: themesOf(colors) }).map(({ key }) => key);
      assert.deepEqual(keys, [], `${file} ${id}`);
    }
  }
});

test('a palette that follows the rules has no finding', () => {
  assert.deepEqual(sdkFindingsOf({ productThemes: themesOf(GOOD), css: [] }), []);
});

test('SURFACE-LEVELS: a card surface close to the background hits, a distinct one misses', () => {
  const close = themesOf({ surface: '#fafafa' });
  assert.deepEqual(rulesOf({ productThemes: close }), ['SURFACE-LEVELS']);
  assert.match(sdkFindingsOf({ productThemes: close })[0].text, /light-elevated \(elevation 1\)/u);
  assert.deepEqual(rulesOf({ productThemes: themesOf(GOOD) }), []);
  assert.deepEqual(rulesOf({ productThemes: close, minDeltaE: 1 }), []);
});

test('CONTRAST: weak muted and subtle text hit, readable ones miss', () => {
  const weakText = sdkFindingsOf({ productThemes: themesOf({ textMuted: '#bbbbbb' }) });
  assert.deepEqual(
    weakText.map((finding) => finding.key),
    ['CONTRAST:colorMuted:light', 'CONTRAST:colorMuted:light-elevated'],
  );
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
  assert.deepEqual(
    sdkFindingsOf({ productThemes: subtle('200 200 200') }).map((finding) => finding.key),
    ['CONTRAST:colorSubtle:light'],
  );
  assert.deepEqual(sdkFindingsOf({ productThemes: subtle('110 110 110') }), []);
  assert.deepEqual(rulesOf({ productThemes: themesOf(GOOD) }), []);
});

test('sdk-theming: a placeholder and a channel use hit, a bare var() read and a neutral fallback miss', () => {
  const css = (text) => [{ file: 'foundations/x.css', css: text }];
  const placeholder = sdkFindingsOf({
    productThemes: themesOf(GOOD),
    css: css('a { color: var(--studio-placeholder-text); }'),
  });
  assert.deepEqual(
    placeholder.map((finding) => finding.rule),
    ['sdk-theming'],
  );
  const channel = sdkFindingsOf({
    productThemes: themesOf(GOOD),
    css: css('a { color: rgb(var(--et-surface-text)); b: hsl(var(--et-tone-fill-rest) / 50%); }'),
  });
  assert.equal(channel.length, 2);
  assert.match(channel[0].text, /full colour/u);
  assert.deepEqual(
    sdkFindingsOf({
      productThemes: themesOf(GOOD),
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
      JSON.stringify({ round: 1, colors: { ...GOOD, surface: '#fafafa' } }),
    );
    assert.deepEqual(await sdkCheckOf({ root, productId: 'shop', folder }), []);
    await storeBase(root, 'shop', 'sdk');
    assert.deepEqual(await sdkCheckOf({ root, productId: 'shop', folder }), [], 'no themes file, no picked colours');
    await writeFile(join(folder, THEMES_FILE), themesTextOf(productThemesOf(null, { ...GOOD, surface: '#fafafa' })));
    assert.deepEqual(
      (await sdkCheckOf({ root, productId: 'shop', folder })).map((finding) => finding.key),
      ['SURFACE-LEVELS:light:light-elevated'],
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
  assert.equal(sdkFindingsOf({ productThemes: themesOf(GOOD), css: logo }).length, 1);
});

test('CONTRAST: tone text and tint are checked', () => {
  const keys = (colors) => sdkFindingsOf({ productThemes: themesOf(colors) }).map((finding) => finding.key);
  assert.deepEqual(
    keys({ ...GOOD, primary: '#8a8a8a', text: '#bbbbbb' }).filter((key) => key.includes('tint')),
    ['CONTRAST:tint:light', 'CONTRAST:tint:light-elevated'],
  );
  assert.deepEqual(keys(GOOD), []);
});

test('HSL colours take part in the contrast and level checks', () => {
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
  const keys = sdkFindingsOf({ productThemes: themes }).map((finding) => finding.key);
  assert.deepEqual(keys, ['SURFACE-LEVELS:light:light-elevated', 'CONTRAST:color:light', 'CONTRAST:colorMuted:light']);
});

test('a contrast failure moving to another surface, or a finding moving between files, keeps its key', () => {
  const css = (file) => [{ file, css: 'a { color: var(--studio-placeholder-text); }' }];
  const keysOf = (file) =>
    sdkFindingsOf({ productThemes: themesOf(GOOD), css: css(file) }).map((finding) => finding.key);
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
  const keys = sdkFindingsOf({ productThemes: themesOf(palette) }).map((finding) => finding.key);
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
  assert.deepEqual(
    sdkFindingsOf({ productThemes: themes }).map((finding) => finding.key),
    ['CONTRAST:color:light'],
  );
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
  const keys = sdkFindingsOf({ productThemes: themesOf(palette) }).map((finding) => finding.key);
  assert.ok(keys.includes('CONTRAST:tint:light-elevated'), keys.join());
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

    return sdkFindingsOf({ productThemes: { ...themesOf(GOOD), colorThemes } }).map(({ key }) => key);
  };
  assert.deepEqual(weak('active'), []);
  assert.deepEqual(weak('hover', 'focus'), ['CONTRAST:on-fill:hover', 'CONTRAST:on-fill:focus']);
  assert.ok(weak('default').includes('CONTRAST:on-fill:rest'));
});

test('a shown line is German, names no rule code and says what the user can do', () => {
  const line = shownLineOf({
    rule: 'CONTRAST',
    key: 'CONTRAST:tint:light-elevated',
    text: 'accent text on its tonal fill is 3.8:1',
  });
  assert.match(line, /Akzenttext ist auf den Flächen/u);
  assert.match(line, /Schreib im Chat/u);
  assert.doesNotMatch(line, /CONTRAST|SDK-Regel|:1/u);
});

test('the colour round shown to the user leaves out a palette that breaks a rule', () => {
  const round = {
    number: 1,
    note: '',
    replies: [],
    palettes: [
      { id: 'a', name: 'Salbei und Ocker', colors: TEETIME },
      { id: 'b', name: 'Klar', colors: GOOD },
      { id: 'c', name: 'Auch klar', colors: { ...GOOD, primary: '#0b3a8f' } },
    ],
  };
  assert.deepEqual(
    shownColourRoundsOf('farben', [round])[0].palettes.map((palette) => palette.id),
    ['b', 'c'],
  );
  assert.deepEqual(shownColourRoundsOf('farben', [{ ...round, palettes: [round.palettes[0]] }]), []);
  assert.equal(shownColourRoundsOf('farben', [round], 1)[0].palettes.length, 3);
});

test('a failing palette of the open round goes back to the agent and then shows once', async () => {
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
    const findings = await sdkCheckOf({ root, productId: 'shop', folder });
    assert.ok(findings.length > 0);
    assert.ok(findings.every((finding) => finding.optionId === 'a'));
    const check = () => turnCheckOf({ tracker, userTurn: 1, questionErrors: [], refusals: [], findings });
    const tracker = checkTrackerOf();
    const repairs = [check(), check(), check()];
    assert.ok(repairs.every(({ giveUp }) => !giveUp.length));
    assert.match(repairs[0].message, /Palette "a" in start\/colors-round-1\.json/u);
    const last = check();
    assert.equal(last.message, null);
    assert.equal(last.giveUp.length, findings.length);
    assert.deepEqual(check(), { message: null, giveUp: [], released: [] });
  } finally {
    await rm(root, { recursive: true });
  }
});

const GOOD2 = { ...GOOD, primary: '#0b3a8f' };

const colorRoundsFolder = async (rounds, { adopted = null, upTo = null, config = null } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-v3-rules-'));
  const folder = join(root, 'shop');
  await mkdir(join(folder, 'start'), { recursive: true });
  const palette = (id, colors) => ({ id, name: id, why: 'x', colors });
  for (const [number, palettes] of Object.entries(rounds)) {
    await writeFile(
      join(folder, 'start', `colors-round-${number}.json`),
      JSON.stringify({
        replies: ['x'],
        palettes: [...palettes, ['filler', GOOD2]].map(([id, colors]) => palette(id, colors)),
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
  if (config) await writeFile(join(root, 'config.json'), JSON.stringify({ products: { shop: config } }));
  await storeBase(root, 'shop', 'sdk');

  return { root, folder };
};

test('a colour round the user settled by adopting from an earlier round is not checked again', async () => {
  const { root, folder } = await colorRoundsFolder({ 1: [['b', GOOD]], 2: [['a', TEETIME]] }, { adopted: 1, upTo: 2 });
  try {
    const findings = await sdkCheckOf({ root, productId: 'shop', folder });

    assert.deepEqual(
      findings.filter((finding) => finding.optionId),
      [],
    );
  } finally {
    await rm(root, { recursive: true });
  }
});

test('an open colour round is checked with the product surfaceLevelMinDeltaE', async () => {
  const { root, folder } = await colorRoundsFolder({ 1: [['b', GOOD]] }, { config: { surfaceLevelMinDeltaE: 100 } });
  try {
    const findings = await sdkCheckOf({ root, productId: 'shop', folder });

    assert.ok(findings.some((finding) => finding.rule === 'SURFACE-LEVELS' && finding.optionId === 'b'));
  } finally {
    await rm(root, { recursive: true });
  }
});

/** Passes on its own, and the subtle text Studio mixes from its text and background is under 3:1. */
const WEAK_ONCE_PICKED = { ...GOOD, text: '#4d4d4d', textMuted: '#4b5563' };

const FOUNDATIONS = {
  typography: { heading: { font: 'Inter', weight: 600 }, body: { font: 'Inter' } },
  spacing: { base: 4, steps: [1, 2, 3, 4, 6, 10, 16], radius: { sm: 4, md: 8, lg: 12 } },
  icons: { set: 'lucide' },
};

const directionsFolder = async (t, palettes) => {
  const { root, folder } = await colorRoundsFolder({});
  t.after(() => rm(root, { recursive: true }));
  const directions = Object.entries(palettes).map(([id, colors]) => ({
    ...{ id, name: `Weg ${id}`, why: 'x', sample: { brand: 'Marke' } },
    foundations: { ...FOUNDATIONS, colors },
  }));
  const file = join(folder, 'start', 'round-1.json');
  await writeFile(file, JSON.stringify({ replies: ['x'], directions }));

  return { folder, file, check: () => sdkCheckOf({ root, productId: 'shop', folder }) };
};

test('a direction is checked before the pick with the themes its pick writes, and the pick adds no finding', async (t) => {
  const { folder, check } = await directionsFolder(t, { schwach: WEAK_ONCE_PICKED, gut: GOOD });
  const before = await check();
  assert.ok(before.length > 0, 'the round has a finding before the pick');
  assert.ok(before.every(({ optionId, key }) => optionId === 'schwach' && key.startsWith('richtung:1:schwach:')));
  assert.match(before[0].text, /Richtung "Weg schwach" in start\/round-1\.json: .*move those two apart/u);
  assert.match(shownLineOf(before[0]), /\(Richtung „Weg schwach“\)/u);
  const { rounds } = await startStateOf(folder);
  const shown = shownColourRoundsOf('richtung', rounds);
  assert.deepEqual(
    shown[0].directions.map(({ id }) => id),
    ['gut'],
  );
  assert.equal(shownColourRoundsOf('richtung', rounds, 1)[0].directions.length, 2, 'a picked round shows whole');

  await adoptOption(folder, { step: 'richtung', round: 1, id: 'schwach' });
  const after = await check();
  assert.deepEqual(
    after.map(({ key }) => `richtung:1:schwach:${key}`),
    before.map(({ key }) => key),
  );
});

test('a direction that passes before the pick has no finding once picked', async (t) => {
  const { folder, check } = await directionsFolder(t, { gut: GOOD, zwei: GOOD2 });
  assert.deepEqual(await check(), []);
  await adoptOption(folder, { step: 'richtung', round: 1, id: 'gut' });
  assert.deepEqual(await check(), []);
});

test('a palette of a later colour round is checked with the subtle text its pick writes', async (t) => {
  const { root, folder } = await colorRoundsFolder({ 1: [['schwach', WEAK_ONCE_PICKED]] });
  t.after(() => rm(root, { recursive: true }));
  const findings = await sdkCheckOf({ root, productId: 'shop', folder });
  assert.ok(findings.length > 0);
  assert.ok(findings.every(({ key }) => key.startsWith('farben:1:schwach:CONTRAST:colorSubtle:')));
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
  test(`a flat ${name} direction shows, and only an unreadable one beside it goes back to the agent`, async (t) => {
    const { folder, check } = await directionsFolder(t, { flach: flat, erhaben: GOOD });
    const { rounds } = await startStateOf(folder);
    assert.deepEqual(shownColourRoundsOf('richtung', rounds), rounds);
    assert.deepEqual(await check(), []);

    const unreadable = { ...flat, text: flat.background };
    const other = await directionsFolder(t, { flach: flat, unlesbar: unreadable });
    const [round] = shownColourRoundsOf('richtung', (await startStateOf(other.folder)).rounds);
    assert.deepEqual(
      round.directions.map(({ id }) => id),
      ['flach'],
    );
    const findings = await other.check();
    assert.ok(findings.length > 0);
    assert.ok(findings.every(({ rule, optionId }) => rule === 'CONTRAST' && optionId === 'unlesbar'));
  });
}
