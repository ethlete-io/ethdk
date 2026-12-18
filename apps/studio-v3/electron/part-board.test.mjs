import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { directionStyleOf, headingStyleOfChat, siteStyleOf, siteStyleOfChat } from '../src/app/direction-theme.ts';
import { boardOf, sectionPickableOf, statesOf, tagOf } from '../src/app/explorer-tree.ts';
import { partRecordsOf, partsWithReasonOf } from './parts.mjs';

const section = (id, name, html) => ({ id, name, purpose: name, html, css: '', why: '' });
const part = (ref, text = 'x') => `<studio-part ref="${ref}">${text}</studio-part>`;
const heroHtml = (secondary = true) =>
  `<section>${part('primary-button', 'Los')}${secondary ? part('secondary-button', 'Mehr') : ''}</section>`;
const page = {
  replies: [],
  sections: [
    section('hero', 'Bühne', heroHtml()),
    section('benefits', 'Vorteile', `<section>${part('card')}${part('card')}${part('card')}</section>`),
    section('faq', 'Fragen', '<section><h2>Fragen</h2></section>'),
  ],
};
const stored = {
  parts: {
    'primary-button': { kind: 'button', appearance: { variant: 'filled', size: 'md' } },
    'secondary-button': { kind: 'button', appearance: { variant: 'outline', size: 'md' } },
    card: { kind: 'card', appearance: { variant: 'outlined' } },
  },
  settledAt: {},
};

const board = (p, parts = partRecordsOf(stored, p), base = null) => boardOf({ parts, partRounds: [], page: p, base });

test('only parts a page uses get an entry, with usage per section', () => {
  const entries = board(page);
  assert.deepEqual(entries.map((entry) => entry.id).sort(), ['card', 'primary-button', 'secondary-button']);
  const card = entries.find((entry) => entry.id === 'card');
  assert.deepEqual(card.pages, [
    {
      name: 'Startseite',
      total: 3,
      sections: [{ pageId: 'start', sectionId: 'benefits', section: 'Vorteile', count: 3, countLabel: ' 3×' }],
    },
  ]);
});

test('usage counts follow a dropped or replaced section', () => {
  const without = { ...page, sections: page.sections.filter((s) => s.id !== 'benefits') };
  assert.equal(
    board(without).find((entry) => entry.id === 'card'),
    undefined,
  );
  const replaced = {
    ...page,
    sections: page.sections.map((s) => (s.id === 'hero' ? { ...s, html: heroHtml(false) } : s)),
  };
  assert.equal(
    board(replaced).find((entry) => entry.id === 'secondary-button'),
    undefined,
  );
});

test('no page, no entries', () => {
  assert.deepEqual(boardOf({ parts: [], partRounds: [], page: null, base: 'sdk' }), []);
});

test('tags come from the records only on the SDK base', () => {
  assert.equal(tagOf({ inherited: true }, 'sdk'), 'geerbt');
  assert.equal(tagOf({ inherited: false }, 'sdk'), 'überschrieben');
  assert.equal(tagOf({ inherited: true }, null), null);
  assert.equal(tagOf({ inherited: false }, null), null);
});

test('an overridden part shows its stored reason, only with the base', () => {
  const text = partsWithReasonOf(JSON.stringify(stored), {
    partId: 'primary-button',
    reason: 'Marke braucht Outline',
    page,
  });
  const parts = partRecordsOf(JSON.parse(text) && { parts: JSON.parse(text).parts, settledAt: {} }, page);
  const sdk = board(page, parts, 'sdk').find((entry) => entry.id === 'primary-button');
  assert.equal(sdk.tag, 'überschrieben');
  assert.equal(sdk.reason, 'Marke braucht Outline');
  const plain = board(page, parts, null).find((entry) => entry.id === 'primary-button');
  assert.equal(plain.tag, null);
  assert.equal(plain.reason, null);
});

test('buttons have four states, cards one', () => {
  assert.deepEqual(statesOf('button'), ['default', 'hover', 'focus', 'disabled']);
  assert.deepEqual(statesOf('card'), ['default']);
});

test('a usage jump only reaches a section the walk can select', () => {
  const pickable = (walk, id) => sectionPickableOf({ walk, page, id });
  const walking = { current: 'hero', done: {} };
  assert.equal(pickable(walking, 'hero'), true);
  assert.equal(pickable(walking, 'benefits'), false);
  assert.equal(pickable({ current: 'benefits', done: { hero: 1 } }, 'hero'), true);
  assert.equal(pickable({ current: null, done: {} }, 'faq'), true);
  assert.equal(pickable({ current: null, done: {} }, 'nope'), false);
  assert.equal(pickable(null, 'hero'), false);
});

test('the board pads with Tailwind spacing, since the --space-* scale only exists inside a site frame', () => {
  const source = readFileSync(new URL('../src/app/part-board.component.ts', import.meta.url), 'utf8');
  assert.ok(!source.includes('--space-'));
  assert.match(source, /data-part-board/u);
  assert.match(source, /class="[^"]*\bp-6\b[^"]*" data-part-board/u);
});

test('the board takes the product theme the page frame gets, not the Studio theme', () => {
  const direction = {
    colors: { primary: '#2f5539', background: '#dde6d6', text: '#1d2a22' },
    radius: 8,
    fonts: { body: 'Inter', heading: 'Inter' },
  };
  const palette = { ...direction.colors, surface: '#e8efe2', border: '#b9c8b0', textMuted: '#4a564e' };
  const chat = { adopted: direction, colors: { colors: palette }, typography: null, spacing: null };
  const style = siteStyleOfChat(chat);
  assert.deepEqual(style, siteStyleOf(direction, { palette, typography: null, spacing: null }));
  assert.equal(style['--et-tone-fill-rest'], 'rgb(47 85 57)');
  assert.equal(style['--et-surface-background'], 'rgb(221 230 214)');
  assert.deepEqual(siteStyleOfChat({ ...chat, adopted: null }), {});
  const source = readFileSync(new URL('../src/app/part-board.component.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /'\[style\]'/u);
  assert.match(source, /\[attr\.data-cell\]="[^"]*"\s+\[style\]="themeStyle\(\)"/u);
});

const light = {
  colors: { primary: '#2f5539', background: '#ffffff', text: '#1d2a22' },
  radius: 8,
  fonts: { body: 'Inter', heading: 'Serif' },
};
const darkOne = { ...light, colors: { primary: '#2f5539', background: '#101010', text: '#eeeeee' } };

test('a cell takes the colour scheme of the product, not the Studio dark one', () => {
  assert.equal(directionStyleOf(light)['color-scheme'], 'light');
  assert.equal(directionStyleOf(darkOne)['color-scheme'], 'dark');
});

test('the card sample titles in the heading font and weight of the page', () => {
  const pairing = {
    heading: { font: 'Fraunces', fallback: 'serif', weight: 600 },
    body: { font: 'Inter', fallback: 'sans-serif', weight: 400 },
  };
  assert.deepEqual(headingStyleOfChat({ adopted: light, typography: pairing }), {
    fontFamily: "'Fraunces', serif",
    fontWeight: 600,
  });
  assert.deepEqual(headingStyleOfChat({ adopted: light, typography: null }), {
    fontFamily: "ui-serif, Georgia, 'Times New Roman', serif",
    fontWeight: null,
  });
  assert.deepEqual(headingStyleOfChat({ adopted: null, typography: null }), { fontFamily: null, fontWeight: null });
});

const SDK_CSS = [
  'libs/core/src/lib/theming/color-interactive-styles.component.css',
  'libs/components/src/lib/button/button.component.css',
  'libs/components/src/lib/focus-ring/focus-ring-styles.component.css',
]
  .map((path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8'))
  .join('\n');

const channelsOf = (value) => {
  const scale = value.startsWith('color(') ? 255 : 1;

  return value
    .match(/-?\d*\.?\d+/gu)
    .slice(0, 3)
    .map((n) => Number(n) * scale);
};

const lumaOf = (value) => {
  const [r, g, b] = channelsOf(value).map((c) => {
    const channel = c / 255;

    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrastOf = (a, b) => {
  const [hi, lo] = [lumaOf(a), lumaOf(b)].sort((x, y) => y - x);

  return (hi + 0.05) / (lo + 0.05);
};

const filledContrastsOf = async (primary) => {
  const style = directionStyleOf({ ...light, colors: { primary, background: '#ffffff', text: '#1d2a22' } });
  const vars = Object.entries(style)
    .filter(([name]) => name.startsWith('--'))
    .map(([name, value]) => `${name}:${value}`)
    .join(';');
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage();
    await page.setContent(
      `<style>${SDK_CSS}</style><div style="background:#fff;padding:40px;${vars}">` +
        '<button class="et-button et-color-interactive" data-variant="filled" data-size="md" ' +
        'style="--et-button-padding:12px 24px;--et-button-font-size:14px">Los</button></div>',
    );
    const button = page.locator('button');
    const read = () =>
      button.evaluate((element) => {
        const computed = getComputedStyle(element);

        return { background: computed.backgroundColor, color: computed.color };
      });
    const result = {};

    await page.mouse.move(0, 0);
    result.rest = await read();
    await button.hover();
    result.hover = await read();
    await page.mouse.move(0, 0);
    await page.keyboard.press('Tab');
    result.focus = await read();
    await page.keyboard.press('Shift+Tab');
    await button.hover();
    await page.mouse.down();
    result.active = await read();
    await page.mouse.up();

    return result;
  } finally {
    await browser.close();
  }
};

const contrastsOf = (states) =>
  Object.fromEntries(
    Object.entries(states).map(([state, { background, color }]) => [state, contrastOf(background, color)]),
  );

for (const [primary, pressed] of [
  ['#808080', true],
  // A press is momentary and the SDK press mix lowers label contrast by design (decision B1828).
  ['#767676', false],
]) {
  test(`a filled button keeps 4.5:1 label contrast on rest, hover${pressed ? ', focus and pointer down' : ' and focus'} (${primary})`, async () => {
    const contrasts = contrastsOf(await filledContrastsOf(primary));

    for (const state of pressed ? ['rest', 'hover', 'focus', 'active'] : ['rest', 'hover', 'focus']) {
      assert.ok(contrasts[state] >= 4.5, `${primary} ${state}: ${contrasts[state].toFixed(2)}:1`);
    }
  });
}

test('a pressed filled button shows a visibly different fill than at rest (Timetrack green)', async () => {
  const { rest, active } = await filledContrastsOf('#3dd68c');
  const delta = Math.max(...channelsOf(rest.background).map((c, i) => Math.abs(c - channelsOf(active.background)[i])));

  assert.ok(delta >= 4, `${rest.background} -> ${active.background}: channel delta ${delta.toFixed(1)}`);
});

test('a focused filled button on a dark product keeps its focus ring visible against the canvas', async () => {
  const style = directionStyleOf(darkOne);
  const vars = Object.entries(style)
    .filter(([name]) => name.startsWith('--') || name === 'color-scheme')
    .map(([name, value]) => `${name}:${value}`)
    .join(';');
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage();
    await page.setContent(
      `<style>${SDK_CSS}</style><div style="background:#101010;padding:40px;${vars}">` +
        '<button class="et-button et-color-interactive et-focus-ring" data-variant="filled">Los</button></div>',
    );
    await page.keyboard.press('Tab');
    const ring = await page.locator('button').evaluate((element) => getComputedStyle(element).outlineColor);
    const ringContrast = contrastOf(ring, 'rgb(16 16 16)');

    assert.ok(ringContrast >= 3, `ring ${ring}: ${ringContrast.toFixed(2)}:1`);
  } finally {
    await browser.close();
  }
});

test('a board preview is not a size container, so its cell can size to the part', () => {
  const board = readFileSync(new URL('../src/app/part-board.component.ts', import.meta.url), 'utf8');
  assert.match(board, /contained="false"/u);
  const free = readFileSync(new URL('../src/app/free-section.component.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(free, /class: 'block @container'/u);
});

test('a state cell grows to hold a part wider than its share of the board', async () => {
  const source = readFileSync(new URL('../src/app/part-board.component.ts', import.meta.url), 'utf8');
  const template = source.match(/protected columns\(entry: BoardEntry\) \{\s*return `([^`]+)`/u)[1];
  const columns = template.replace('${this.states(entry).length}', '4');
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 400 } });
    await page.setContent(
      `<div style="width:600px"><div style="display:grid;gap:16px;grid-template-columns:${columns}">` +
        '<span></span>' +
        Array.from(
          { length: 4 },
          () =>
            '<div class="cell" style="display:flex;padding:12px"><button style="white-space:nowrap">Team anmelden mit langem Text</button></div>',
        ).join('') +
        '</div></div>',
    );
    const overflow = await page.$$eval('.cell', (cells) => cells.map((cell) => cell.scrollWidth - cell.clientWidth));
    assert.deepEqual(overflow, [0, 0, 0, 0]);
  } finally {
    await browser.close();
  }
});
