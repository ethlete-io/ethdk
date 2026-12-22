import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { chromium } from 'playwright';
import { cellColumnsOf, naturalCellWidthOf } from '../src/app/board-cells.ts';
import { directionStyleOf, headingStyleOfChat, siteStyleOf, siteStyleOfChat } from '../src/app/direction-theme.ts';
import { boardOf, sectionPickableOf, statesOf, tagOf } from '../src/app/explorer-tree.ts';
import { writeSplitSections } from './fixtures/split-parts-page.mjs';
import { partsWithReasonOf } from './parts.mjs';
import { startStateOf } from './product-state.mjs';

const section = (id, name, html) => ({ id, name, purpose: name, html, css: '', why: '' });
const part = (ref, text = 'x') => `<studio-part ref="${ref}">${text}</studio-part>`;
const heroHtml = (secondary = true) =>
  `<section>${part('primary-button', 'Los')}${secondary ? part('secondary-button', 'Mehr') : ''}</section>`;
const sections = [
  section('hero', 'Bühne', heroHtml()),
  section('benefits', 'Vorteile', `<section>${part('card')}${part('card')}${part('card')}</section>`),
  section('faq', 'Fragen', '<section><h2>Fragen</h2></section>'),
];
const stored = {
  parts: {
    'primary-button': { kind: 'button', appearance: { variant: 'filled', size: 'md' } },
    'secondary-button': { kind: 'button', appearance: { variant: 'outline', size: 'md' } },
    card: { kind: 'card', appearance: { variant: 'outlined' } },
  },
  settledAt: {},
};

const dir = mkdtempSync(join(tmpdir(), 'studio-v3-part-board-'));
after(() => rmSync(dir, { recursive: true, force: true }));

/** The state Studio reads from a split start page of `list` in the folder `name`, with `partsFile` as its parts.json. */
const splitStateOf = async (name, list, partsFile = JSON.stringify(stored)) => {
  const product = join(dir, name);
  writeSplitSections(product, list);
  writeFileSync(join(product, 'parts.json'), partsFile);
  const state = await startStateOf(product);
  assert.deepEqual(state.errors, []);
  assert.equal(state.page.split, true);

  return state;
};

const board = ({ parts, page }, base = null) => boardOf({ parts, partRounds: [], page, base });

test('only parts a page uses get an entry, with usage per section', async () => {
  const entries = board(await splitStateOf('used', sections));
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

test('usage counts follow a dropped or replaced section', async () => {
  const without = await splitStateOf(
    'dropped',
    sections.filter((s) => s.id !== 'benefits'),
  );
  assert.equal(
    board(without).find((entry) => entry.id === 'card'),
    undefined,
  );
  const replaced = await splitStateOf(
    'replaced',
    sections.map((s) => (s.id === 'hero' ? { ...s, html: heroHtml(false) } : s)),
  );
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

test('an overridden part shows its stored reason, only with the base', async () => {
  const { page } = await splitStateOf('reason', sections);
  const state = await splitStateOf(
    'reason-stored',
    sections,
    partsWithReasonOf(JSON.stringify(stored), { partId: 'primary-button', reason: 'Marke braucht Outline', page }),
  );
  const sdk = board(state, 'sdk').find((entry) => entry.id === 'primary-button');
  assert.equal(sdk.tag, 'überschrieben');
  assert.equal(sdk.reason, 'Marke braucht Outline');
  const plain = board(state, null).find((entry) => entry.id === 'primary-button');
  assert.equal(plain.tag, null);
  assert.equal(plain.reason, null);
});

test('buttons have four states, cards one', () => {
  assert.deepEqual(statesOf('button'), ['default', 'hover', 'focus', 'disabled']);
  assert.deepEqual(statesOf('card'), ['default']);
});

test('a usage jump reaches any section of the page and nothing else', async () => {
  const { page } = await splitStateOf('jump', sections);
  assert.equal(sectionPickableOf({ page, id: 'hero' }), true);
  assert.equal(sectionPickableOf({ page, id: 'faq' }), true);
  assert.equal(sectionPickableOf({ page, id: 'nope' }), false);
  assert.equal(sectionPickableOf({ page: null, id: 'hero' }), false);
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

const HAUPTBUTTON =
  '<button class="et-button et-color-interactive et-focus-ring" data-variant="filled" ' +
  'style="--et-button-padding:12px 18px;--et-button-font-size:14px;white-space:nowrap;display:inline-flex;gap:8px">' +
  'Team anmelden<svg width="16" height="16"></svg></button>';

const boardLayoutOf = async (boardWidth, states) => {
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const cell = (state) =>
      `<div class="cell" data-state="${state}" style="display:flex;align-items:flex-start;padding:12px">` +
      `<div class="preview" style="container-type:inline-size;width:100%">${HAUPTBUTTON}</div></div>`;
    await page.setContent(
      `<style>${SDK_CSS}</style><div class="board" style="width:${boardWidth}px;overflow:auto;padding:24px">` +
        '<div style="display:grid;grid-template-columns:8rem minmax(0,1fr);gap:16px"><span>Aktuell</span>' +
        '<div class="cells" style="display:grid;gap:16px">' +
        states
          .map((state) => `<div style="display:flex;flex-direction:column;min-width:0">${cell(state)}</div>`)
          .join('') +
        '</div></div></div>',
    );
    const width = await page.$$eval(
      '.cell',
      (cells, source) => {
        const measure = new Function(`return ${source}`)();
        const setStyle = (element, style) => {
          for (const [key, value] of Object.entries(style)) element.style[key] = value ?? '';
        };

        return Math.max(...cells.map((cell) => measure(cell, setStyle)));
      },
      naturalCellWidthOf.toString(),
    );
    await page.$eval('.cells', (cells, columns) => (cells.style.gridTemplateColumns = columns), cellColumnsOf(width));
    await page.locator('[data-state="focus"] button').focus();

    return await page.evaluate(() => {
      const board = document.querySelector('.board');
      const cells = [...document.querySelectorAll('.cell')].map((cell) => {
        const box = cell.getBoundingClientRect();
        const button = cell.querySelector('button');
        const ring = getComputedStyle(button);
        const reach = parseFloat(ring.outlineWidth) + parseFloat(ring.outlineOffset);
        const part = button.getBoundingClientRect();

        return {
          state: cell.dataset.state,
          overflow: Math.max(0, Math.round(part.right + reach - box.right), Math.round(box.left - part.left + reach)),
          top: Math.round(box.top),
        };
      });

      return { scroll: board.scrollWidth - board.clientWidth, cells };
    });
  } finally {
    await browser.close();
  }
};

test('a state cell holds the Hauptbutton with its focus ring, and the board never scrolls sideways', async () => {
  for (const boardWidth of [785, 560, 360]) {
    const { scroll, cells } = await boardLayoutOf(boardWidth, ['default', 'hover', 'focus', 'disabled']);

    for (const cell of cells)
      assert.equal(cell.overflow, 0, `board ${boardWidth}px, ${cell.state}: ${cell.overflow}px`);
    assert.equal(scroll, 0, `board ${boardWidth}px scrolls sideways by ${scroll}px`);
  }
});

test('state cells wrap to fewer columns when the part is too wide for one row', async () => {
  const wide = await boardLayoutOf(1200, ['default', 'hover', 'focus', 'disabled']);
  const narrow = await boardLayoutOf(360, ['default', 'hover', 'focus', 'disabled']);

  assert.equal(new Set(wide.cells.map((cell) => cell.top)).size, 1);
  assert.equal(new Set(narrow.cells.map((cell) => cell.top)).size, 4);
});
