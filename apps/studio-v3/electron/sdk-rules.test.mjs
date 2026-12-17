import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { storeBase } from './sdk-base.mjs';
import {
  findingTrackerOf,
  fixMessageOf,
  SDK_PROMPT,
  SDK_RULES,
  sdkCheckOf,
  sdkFindingsOf,
  shownLineOf,
} from './sdk-rules.mjs';

const GOOD = {
  primary: '#1a56db',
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
    ['CONTRAST:colorMuted'],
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
    ['CONTRAST:colorSubtle'],
  );
  assert.deepEqual(sdkFindingsOf({ colors: subtle('110 110 110') }), []);
  assert.deepEqual(rulesOf({ colors: { colors: GOOD } }), []);
});

test('sdk-theming: a placeholder and a bare channel read hit, rgb(var()) and a neutral fallback miss', () => {
  const css = (text) => [{ file: 'foundations/x.css', css: text }];
  const placeholder = sdkFindingsOf({
    colors: { colors: GOOD },
    css: css('a { color: var(--studio-placeholder-text); }'),
  });
  assert.deepEqual(
    placeholder.map((finding) => finding.rule),
    ['sdk-theming'],
  );
  const channel = sdkFindingsOf({ colors: { colors: GOOD }, css: css('a { color: var(--et-surface-text); }') });
  assert.match(channel[0].text, /colour channels/u);
  assert.deepEqual(
    sdkFindingsOf({
      colors: { colors: GOOD },
      css: css('a { color: rgb(var(--et-surface-text)); --x: var(--et-tone-fill-rest); }'),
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
  assert.equal(shownLineOf(third.show[0]), 'SDK-Regel CONTRAST nicht behoben: text too light');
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
