import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { storeBase } from './sdk-base.mjs';
import {
  findingTrackerOf,
  fixMessageOf,
  fixSendOf,
  SDK_PROMPT,
  SDK_RULES,
  sdkCheckOf,
  sdkFindingsOf,
  shownColorRoundsOf,
  shownLineOf,
} from './sdk-rules.mjs';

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

const rulesOf = (input) => sdkFindingsOf(input).map((finding) => finding.rule);

test('the prompt lines name all four rules', () => {
  for (const rule of SDK_RULES) assert.ok(SDK_PROMPT.includes(rule), rule);
});

test('a palette that follows the rules has no finding', () => {
  assert.deepEqual(sdkFindingsOf({ colors: { colors: GOOD }, css: [] }), []);
});

test('SURFACE-LEVELS: a card surface close to the background hits, a distinct one misses', () => {
  const close = { colors: { ...GOOD, surface: '#fafafa' } };
  assert.deepEqual(rulesOf({ colors: close }), ['SURFACE-LEVELS']);
  assert.match(sdkFindingsOf({ colors: close })[0].text, /light-elevated \(elevation 1\)/u);
  assert.deepEqual(rulesOf({ colors: { colors: GOOD } }), []);
  assert.deepEqual(rulesOf({ colors: close, minDeltaE: 1 }), []);
});

test('SURFACE-NAMES: a wrongly named surface theme hits, SDK names miss', () => {
  const themes = (names) => ({
    surfaceThemes: [
      {
        name: names[0],
        type: 'dark',
        elevation: 0,
        background: '10 10 10',
        color: '240 240 240',
        colorMuted: '200 200 200',
      },
      {
        name: names[1],
        type: 'dark',
        elevation: 1,
        background: '40 40 40',
        color: '240 240 240',
        colorMuted: '200 200 200',
      },
    ],
  });
  const hit = sdkFindingsOf({ colors: themes(['dark', 'card']) });
  assert.deepEqual(
    hit.map((finding) => finding.rule),
    ['SURFACE-NAMES'],
  );
  assert.match(hit[0].text, /named dark-elevated/u);
  assert.deepEqual(sdkFindingsOf({ colors: themes(['dark', 'dark-elevated']) }), []);
});

test('CONTRAST: weak muted and subtle text hit, readable ones miss', () => {
  const weakText = sdkFindingsOf({ colors: { colors: { ...GOOD, textMuted: '#bbbbbb' } } });
  assert.deepEqual(
    weakText.map((finding) => finding.key),
    ['CONTRAST:colorMuted:light', 'CONTRAST:colorMuted:light-elevated'],
  );
  const subtle = (value) => ({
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
    sdkFindingsOf({ colors: subtle('200 200 200') }).map((finding) => finding.key),
    ['CONTRAST:colorSubtle:light'],
  );
  assert.deepEqual(sdkFindingsOf({ colors: subtle('110 110 110') }), []);
  assert.deepEqual(rulesOf({ colors: { colors: GOOD } }), []);
});

test('sdk-theming: a placeholder and a channel use hit, a bare var() read and a neutral fallback miss', () => {
  const css = (text) => [{ file: 'foundations/x.css', css: text }];
  const placeholder = sdkFindingsOf({
    colors: { colors: GOOD },
    css: css('a { color: var(--studio-placeholder-text); }'),
  });
  assert.deepEqual(
    placeholder.map((finding) => finding.rule),
    ['sdk-theming'],
  );
  const channel = sdkFindingsOf({
    colors: { colors: GOOD },
    css: css('a { color: rgb(var(--et-surface-text)); b: hsl(var(--et-tone-fill-rest) / 50%); }'),
  });
  assert.equal(channel.length, 2);
  assert.match(channel[0].text, /full colour/u);
  assert.deepEqual(
    sdkFindingsOf({
      colors: { colors: GOOD },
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
    assert.deepEqual(
      (await sdkCheckOf({ root, productId: 'shop', folder })).map((finding) => finding.rule),
      ['SURFACE-LEVELS'],
    );
    await storeBase(root, 'shop', null);
    assert.deepEqual(await sdkCheckOf({ root, productId: 'shop', folder }), []);
  } finally {
    await rm(root, { recursive: true });
  }
});

test('a finding goes back silently twice, then shows once as one line', () => {
  const tracker = findingTrackerOf();
  const finding = { rule: 'CONTRAST', key: 'CONTRAST:color', text: 'text too light' };
  const first = tracker.step([finding]);
  assert.deepEqual([first.fix.length, first.show.length], [1, 0]);
  assert.match(fixMessageOf(first.fix), /CONTRAST: text too light/u);
  const second = tracker.step([finding]);
  assert.deepEqual([second.fix.length, second.show.length], [1, 0]);
  const third = tracker.step([finding]);
  assert.deepEqual([third.fix.length, third.show.length], [0, 1]);
  assert.match(
    shownLineOf(third.show[0]),
    /^Ein Text ist auf seinem Hintergrund zu schwer lesbar und der Agent hat es nicht behoben\./u,
  );
  assert.deepEqual(tracker.step([finding]), { fix: [], show: [] });
});

test('a finding that is fixed starts over and a new one is counted on its own', () => {
  const tracker = findingTrackerOf();
  const a = { rule: 'CONTRAST', key: 'a', text: 'a' };
  const b = { rule: 'CONTRAST', key: 'b', text: 'b' };
  tracker.step([a]);
  tracker.step([a, b]);
  assert.deepEqual(tracker.step([]), { fix: [], show: [] });
  assert.equal(tracker.step([a]).fix.length, 1);
  assert.equal(tracker.step([a, b]).fix.length, 2);
  const last = tracker.step([a, b]);
  assert.deepEqual([last.fix.length, last.show.length], [1, 1]);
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
  assert.deepEqual(sdkFindingsOf({ colors: null, css: logo }), []);
  const other = [{ file: 'components/x/x.css', css: ':host { --x: var(--studio-placeholder-text); }' }];
  assert.equal(sdkFindingsOf({ colors: null, css: other }).length, 1);
  assert.equal(sdkFindingsOf({ colors: { colors: GOOD }, css: logo }).length, 1);
});

test('CONTRAST: the on-fill colour of a mid-tone primary hits in a state, tone text and tint are checked', () => {
  const keys = (colors) => sdkFindingsOf({ colors: { colors } }).map((finding) => finding.key);
  const hit = keys({ ...GOOD, primary: '#777777' });
  assert.ok(hit.includes('CONTRAST:on-fill:hover'), hit.join());
  assert.ok(!hit.includes('CONTRAST:on-fill:rest'));
  assert.deepEqual(
    keys({ ...GOOD, primary: '#8a8a8a', text: '#bbbbbb' }).filter((key) => key.includes('tint')),
    ['CONTRAST:tint:background', 'CONTRAST:tint:surface'],
  );
  assert.deepEqual(keys(GOOD), []);
});

test('HSL colours take part in the contrast and level checks', () => {
  const themes = {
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
  const keys = sdkFindingsOf({ colors: themes }).map((finding) => finding.key);
  assert.deepEqual(keys, ['SURFACE-LEVELS:light:light-elevated', 'CONTRAST:color:light', 'CONTRAST:colorMuted:light']);
});

test('a contrast failure moving to another surface, or a finding moving between files, keeps its count', () => {
  const tracker = findingTrackerOf();
  const css = (file) => [{ file, css: 'a { color: var(--studio-placeholder-text); }' }];
  const keyOf = (file) => sdkFindingsOf({ colors: { colors: GOOD }, css: css(file) });
  assert.equal(tracker.step(keyOf('a.css')).fix.length, 1);
  assert.equal(tracker.step(keyOf('b.css')).fix.length, 1);
  assert.equal(tracker.step(keyOf('a.css')).show.length, 1);
});

test('the tracker stops sending fixes after six fix steps in a row, whatever the findings', () => {
  const tracker = findingTrackerOf();
  for (let at = 0; at < 6; at++) {
    assert.equal(tracker.step([{ rule: 'CONTRAST', key: `k${at}`, text: 't' }]).fix.length, 1);
  }
  const over = tracker.step([{ rule: 'CONTRAST', key: 'k6', text: 't' }]);
  assert.deepEqual([over.fix.length, over.show.length], [0, 1]);
});

test('a fix goes back quietly to the step that produced the finding', () => {
  const finding = { rule: 'CONTRAST', key: 'k', text: 't' };
  const session = { productId: 'shop', step: 'farben' };
  const send = fixSendOf(session, [finding]);
  assert.deepEqual(send.options, { silent: true, quiet: true, step: 'farben', only: session });
  assert.equal(send.productId, 'shop');
  assert.equal(send.text, fixMessageOf([finding]));
});

test('the total of silent fixes is counted per user turn', () => {
  const tracker = findingTrackerOf();
  for (let at = 0; at < 6; at++) {
    assert.equal(tracker.step([{ rule: 'CONTRAST', key: `k${at}`, text: 't' }], 1).fix.length, 1);
  }
  const same = tracker.step([{ rule: 'CONTRAST', key: 'k6', text: 't' }], 1);
  assert.deepEqual([same.fix.length, same.show.length], [0, 1]);
  const later = tracker.step([{ rule: 'CONTRAST', key: 'k7', text: 't' }], 2);
  assert.deepEqual([later.fix.length, later.show.length], [1, 0]);
});

test('CONTRAST tint: tone text is measured on its tonal fill, so a readable palette passes', () => {
  const palette = {
    primary: '#111111',
    background: '#ffffff',
    surface: '#bbbbbb',
    text: '#444444',
    textMuted: '#444444',
  };
  const keys = sdkFindingsOf({ colors: { colors: palette } }).map((finding) => finding.key);
  assert.ok(!keys.some((key) => key.includes('tint')), keys.join());
});

test('HSL with a leading-dot hue is parsed', () => {
  const themes = {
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
    sdkFindingsOf({ colors: themes }).map((finding) => finding.key),
    ['CONTRAST:color:light'],
  );
});

test('sdk-theming ignores prose and string literals and reads style contexts only', () => {
  const file = 'components/help/help.component.ts';
  const prose = {
    file,
    css: '@Component({ template: `<p>Use <code>rgb(var(--et-tone-text))</code></p>`, }) const example = "hsl(var(--et-surface-text))";',
  };
  assert.deepEqual(sdkFindingsOf({ colors: null, css: [prose] }), []);
  const styled = {
    file,
    css: '@Component({ template: `<p style="color: rgb(var(--et-tone-text))"></p>`, styles: [`a { b: hsl(var(--et-surface-border)); } [x] {}`] })',
  };
  assert.deepEqual(
    sdkFindingsOf({ colors: null, css: [styled] })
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
    sdkFindingsOf({ colors: null, css: [single] }).map((finding) => finding.key),
    ['sdk-theming:channel:--et-tone-text'],
  );
  const inert = {
    file,
    css: '@Component({ template: `<p data-style="color: rgb(var(--et-tone-text))"></p>` })',
  };
  assert.deepEqual(sdkFindingsOf({ colors: null, css: [inert] }), []);
});

test('sdk-theming reads bind-style and ignores literal example text', () => {
  const file = 'components/help/help.component.ts';
  const bound = {
    file,
    css: '@Component({ template: `<p bind-style="\'color: rgb(var(--et-tone-text))\'"></p>` })',
  };
  assert.deepEqual(
    sdkFindingsOf({ colors: null, css: [bound] }).map((finding) => finding.key),
    ['sdk-theming:channel:--et-tone-text'],
  );
  const literal = {
    file,
    css: `@Component({ template: \`<code>[style.color]='rgb(var(--et-tone-text))'</code>\` })`,
  };
  assert.deepEqual(sdkFindingsOf({ colors: null, css: [literal] }), []);
});

test('sdk-theming reads a style attribute next to a binding that contains >', () => {
  const file = 'components/help/help.component.ts';
  for (const attributes of [
    '[hidden]="count > 5" style="color: rgb(var(--et-tone-text))"',
    '[hidden]="count > 5" [style.color]="\'rgb(var(--et-tone-text))\'"',
  ]) {
    const css = { file, css: `@Component({ template: \`<p ${attributes}></p>\` })` };
    assert.deepEqual(
      sdkFindingsOf({ colors: null, css: [css] }).map((finding) => finding.key),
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
  assert.deepEqual(sdkFindingsOf({ colors: null, css: [css] }), []);
});

test('sdk-theming reads [style] and [ngStyle] bindings', () => {
  for (const binding of ['[style]', '[ngStyle]']) {
    const css = {
      file: 'components/help/help.component.ts',
      css: `@Component({ template: \`<p ${binding}="{ color: 'rgb(var(--et-surface-text))' }"></p>\` })`,
    };
    assert.deepEqual(
      sdkFindingsOf({ colors: null, css: [css] }).map((finding) => finding.key),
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
  const keys = sdkFindingsOf({ colors: { colors: palette } }).map((finding) => finding.key);
  assert.ok(keys.includes('CONTRAST:tint:surface'), keys.join());
});

const channelKeysOf = (file, css) =>
  sdkFindingsOf({ colors: null, css: [{ file, css }] }).map((finding) => finding.key);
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
  const keys = sdkFindingsOf({ colors: { colors: TEETIME }, css: [] }).map((finding) => finding.key);
  assert.ok(!keys.includes('CONTRAST:on-fill:active'));
  assert.deepEqual(keys, ['CONTRAST:tint:background', 'CONTRAST:tint:surface']);
  const pale = sdkFindingsOf({ colors: { colors: { ...GOOD, primary: '#808080' } }, css: [] }).map(
    (finding) => finding.key,
  );
  assert.ok(pale.includes('CONTRAST:on-fill:hover') && pale.includes('CONTRAST:on-fill:focus'));
});

test('a shown line is German, names no rule code and says what the user can do', () => {
  const line = shownLineOf({
    rule: 'CONTRAST',
    key: 'CONTRAST:tint:surface',
    text: 'accent text on its tonal fill is 3.8:1',
  });
  assert.match(line, /Akzenttext ist auf den Karten/u);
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
    shownColorRoundsOf([round])[0].palettes.map((palette) => palette.id),
    ['b', 'c'],
  );
  assert.deepEqual(shownColorRoundsOf([{ ...round, palettes: [round.palettes[0]] }]), []);
  assert.equal(shownColorRoundsOf([round], 1)[0].palettes.length, 3);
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
    assert.ok(findings.every((finding) => finding.paletteId === 'a'));
    const tracker = findingTrackerOf();
    assert.equal(tracker.step(findings).fix.length, findings.length);
    assert.match(fixMessageOf(findings), /Palette "a" in start\/colors-round-1\.json/u);
    tracker.step(findings);
    assert.equal(tracker.step(findings).show.length, findings.length);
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
      findings.filter((finding) => finding.paletteId),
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

    assert.ok(findings.some((finding) => finding.rule === 'SURFACE-LEVELS' && finding.paletteId === 'b'));
  } finally {
    await rm(root, { recursive: true });
  }
});
