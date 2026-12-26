import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { designClassOf, freePageNamesOf } from './design-component.mjs';
import { bitmapDiffOf } from './fixtures/bitmap-diff.mjs';
import { splitFilesOf } from './split-page.mjs';
import { finishedSplitOf, splitOf } from './split-start-page.mjs';
import { dataSetIdsIn } from './data-loops.mjs';
import { readInFrame } from './fixtures/read-in-frame.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_V3_SPLIT_SHOTS'];
const DEVICES = ['desktop', 'phone'];
const SIDES = ['whole', 'split'];
const GROWTH = 600;

const press = (selector) => async (page, host) => host.locator(selector).first().click({ timeout: 5000 });
const keys =
  (...all) =>
  async (page) => {
    for (const key of all) await page.keyboard.press(key);
  };
const typed = (text) => async (page) => page.keyboard.type(text, { delay: 20 });
const choose = (selector, value) => async (page, host) => host.locator(selector).first().selectOption(value);

/** `[name, action, selector, text]`: after the action the whole page shows `text` at `selector`; `desktop` is a step only the wide page has. */
const STEPS = {
  'kaffee-shop': [
    ['button in a row', press('.karte:nth-child(1) button'), '.zaehler', /^1$/u],
    ['button in another row', press('.karte:nth-child(4) button'), '.korbzeile p', /2 × Kaffee für 30,40 €/u],
    ['focus in another section', press('.kopf .rund'), '.treffer', /6 von 6/u],
    ['typed value', typed('ken'), '.treffer', /1 von 6/u],
    ['value typed away', keys('Backspace', 'Backspace', 'Backspace'), '.regal small', /\(6\)/u],
    ['radio another section shows', press('.wahl:has-text("Gemahlen")'), '.karte .preis', /gemahlen/u],
    ['radio of a list', press('.wahl:has-text("Hell")'), '.treffer', /2 von 6/u],
    ['keys on a range', keys('Tab', 'Tab', ...Array(8).fill('ArrowLeft')), '.leer', /Keine Sorte/u],
    ['native details', press('.mehr summary'), '.mehr summary', /Preis und Mahlgrad/u],
    ['button that disables itself', press('.korbzeile button'), '.korbzeile p', /Noch nichts drin/u],
  ],
  tischlerei: [
    { desktop: ['link of the page', press('.kopf a[href="#fragen"]'), '.kopf [aria-current="true"]', /Fragen/u] },
    ['label of a radio on the page', press('label[for="w-kueche"]'), '.hinweis-kueche', /Grundriss/u],
    ['button in a row', press('.angebot:nth-child(3) button'), '.gewaehlt h3', /Treppen/u],
    ['choice another section shows', choose('select', 'moebel'), '.gewaehlt h3', /Einzelmöbel/u],
    ['button after the choice', press('.angebot:nth-child(1) button'), '.gewaehlt h3', /Küchen/u],
    [
      'submit of an empty form, typed into the field it focuses',
      async (page, host) => (await press('button[type="submit"]')(page, host), await typed('Mira Haas')(page)),
      '.gewaehlt h3',
      /Küchen/u,
    ],
    [
      'typed address',
      async (page) => (await keys('Tab')(page), await typed('mira@example.org')(page)),
      '.anfrage',
      /./u,
    ],
    ['submit', press('button[type="submit"]'), '.danke', /zu Küchen/u],
    ['choice after the submit', choose('select', 'treppe'), '.gewaehlt h3', /Treppen/u],
    ['native details', press('.frage:nth-of-type(2) summary'), '.frage:nth-of-type(2) p', /trocken gelagert/u],
    { desktop: ['focus in another section', press('.kopf button.knopf'), '.gewaehlt h3', /Treppen/u] },
  ],
  sportverein: [
    ['button in a list', press('.mannschaften button:nth-child(2)'), '.platz-kachel strong', /^4\.$/u],
    ['label of a radio on the page', press('label[for="o-heim"]'), '.spiel.heim', /TSV Lindach II/u],
    ['native details', press('.gruppe:nth-of-type(3) summary'), '.gruppe:nth-of-type(3) p', /17:30/u],
    ['button after the details', press('.mannschaften button:nth-child(3)'), '.fuss', /Sa, 9\. Januar, 11:00/u],
    ['bound details closed by hand', press('.gruppe:nth-of-type(3) summary'), '.gruppe:nth-of-type(3) summary', /./u],
    {
      desktop: [
        'pointer on a table row',
        async (page, host) => host.locator('.tabelle tbody tr').nth(1).hover(),
        '.tabelle',
        /./u,
      ],
    },
    ['another label', press('label[for="o-aus"]'), '.spiel.auswaerts', /TSG Ahorn/u],
    ['back to the first', press('.mannschaften button:nth-child(1)'), '.platz-kachel strong', /^2\.$/u],
  ],
  lagerleitstand: [
    ['button in a row', press('button.nr:text-is("A-4714")'), '.einzelheit h2', /A-4714/u],
    ['button of a list', press('.leiste nav button:nth-child(4)'), '.stand p', /2 Aufträge angezeigt/u],
    { desktop: ['focus in another section', press('.suchknopf'), 'h1', /Verspätet/u] },
    { phone: ['focus by hand', press('.filterfeld'), 'h1', /Verspätet/u] },
    ['typed value', typed('Haas'), '.stand p', /1 Aufträge angezeigt/u],
    ['typed on to nothing', typed('x'), 'tbody', /Kein Auftrag passt zu „Haasx“/u],
    ['value typed away', keys('Control+a', 'Backspace'), '.stand p', /2 Aufträge/u],
    ['radio a rule of another section reads', press('.dichte label:nth-of-type(2)'), '.auftraege', /./u],
    ['row of the filtered list', press('button.nr:text-is("A-4715")'), '.einzelheit', /90 % gepackt/u],
  ],
};

const writeFiles = async (product, files) => {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(product, path)), { recursive: true });
    await writeFile(join(product, path), text);
  }
};

/** A project with the fixture `id` as two products: its page whole, and cut into its own files. */
const projectOf = async (dir, id) => {
  const design = join(dir, 'project/.ethlete/design');
  const source = join(checkedInCase, '.ethlete/design/tomflix');
  const file = join(PAGES, id, 'pages/start/layouts-round-1/seite');
  const [html, css, component] = await Promise.all(
    ['html', 'css', 'component.ts'].map((extension) => readFile(`${file}.${extension}`, 'utf8')),
  );
  const page = { html, css, source: component };
  const sets = dataSetIdsIn(join(PAGES, id));
  const cut = splitFilesOf(page, { sets });
  assert.deepEqual([cut.reasons, cut.crossing], [[], []], id);
  const picked = finishedSplitOf(splitOf(page, { sets }), undefined);
  const own = { 'pages/start/page.component.ts': component };
  const files = {
    whole: {
      ...own,
      'pages/start/page.json': '{ "free": true }',
      'pages/start/page.html': html,
      'pages/start/page.css': css,
    },
    split: { ...own, ...picked.files },
  };
  for (const side of SIDES) {
    const product = join(design, side);
    await cp(join(PAGES, id), product, { recursive: true });
    await rm(join(product, 'pages'), { recursive: true });
    for (const shared of ['start', 'assets/fonts'])
      await cp(join(source, shared), join(product, shared), { recursive: true });
    await writeFiles(product, { ...files[side], 'product.json': JSON.stringify({ name: side }) });
  }
  const products = Object.fromEntries(SIDES.map((side) => [side, { base: '@ethlete/components' }]));
  await writeFile(join(design, 'config.json'), JSON.stringify({ products }));

  return join(dir, 'project');
};

const stateOf = (canvas, selector) =>
  readInFrame(canvas, selector, (element) => {
    const { activeElement } = element.getRootNode();
    const controls = [...element.querySelectorAll('input, select, textarea, button, details, a')].map((control) =>
      [
        control.localName,
        control.value,
        control.checked && 'checked',
        control.open && 'open',
        control.disabled && 'disabled',
        control === activeElement && 'focus',
        control.getAttribute('aria-current') ?? control.getAttribute('aria-pressed'),
      ]
        .filter(Boolean)
        .join(' '),
    );

    const hovered = [...element.querySelectorAll(':hover')].map(
      (each) => `hover ${each.localName} ${getComputedStyle(each).backgroundColor}`,
    );

    return { text: element.innerText.replace(/\s+/gu, ' ').trim(), controls: [...controls, ...hovered] };
  });

const bitmapOf = async (png) => {
  // The outermost pixels belong to the outline Studio draws around the frame.
  const { width, height } = await sharp(png).metadata();
  const inner = { left: 2, top: 2, width: width - 4, height: height - 4 };
  const { data, info } = await sharp(png).extract(inner).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

  return { width: info.width, height: info.height, bitmap: data };
};

/** Opens the start page of `product` afresh, its `device` frame alone at scale 1 and in operate mode, and yields it after every step. */
async function* walkOf(page, product, device, steps, height) {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.reload();
  const option = page.locator('et-select-option').filter({ hasText: product }).first();
  await waitFor(async () => {
    if (!(await option.isVisible())) await page.locator('et-select').first().click({ timeout: 5000 });
    await option.click({ timeout: 5000 });

    return true;
  }, `the product ${product} in the list`);
  await page.getByText('Startseite', { exact: true }).first().click({ timeout: 30_000 });
  const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
  const { selector } = designClassOf(freePageNamesOf(product, 'start'));
  const drawn = `[data-frame-id="page:${device}"][data-ready] ${selector}`;
  const frame = () => canvas().locator(drawn);
  await waitFor(() => frame().count(), `${product} ${device} painted`, 60_000);
  assert.equal(await canvas().locator('[data-design-error], [data-section-error]').count(), 0, `${product} error`);
  const box = canvas().locator(`[data-frame-box="page:${device}"]`);
  await waitFor(
    async () => {
      const { x, y, width, height } = await box.boundingBox();
      await page.mouse.dblclick(x + width / 2, y + Math.min(height * 0.75, 450));
      await new Promise((resolve) => setTimeout(resolve, 500));

      return (await box.getAttribute('data-operating')) !== null;
    },
    `${product} ${device} operating`,
    20_000,
  );
  const full =
    height ??
    GROWTH +
      (await box.evaluate((element) =>
        Math.max(
          element.offsetHeight,
          ...[...element.querySelectorAll('[data-frame-scroll]')].map((each) => each.scrollHeight),
        ),
      ));
  await page.locator('iframe[src*="canvas.html"]').evaluate((iframe) => {
    iframe.popover = 'manual';
    iframe.showPopover();
    iframe.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;max-width:none;border:0;margin:0;padding:0';
  });
  await page.setViewportSize({ width: 1400, height: full + 100 });
  await box.evaluate(async (element, full) => {
    await document.fonts.ready;
    element.parentElement.setAttribute('data-shot-stage', '');
    element.setAttribute('data-shot', '');
    document.head.appendChild(document.createElement('style')).textContent =
      `[data-shot-stage] { transform: none !important; }
[data-shot-stage] [data-frame-box]:not([data-shot]) { display: none !important; }
[data-shot] { left: 0 !important; top: 0 !important; transform: none !important; height: ${full}px !important; }`;
  }, full);
  const seen = async (name) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    assert.notEqual(await box.getAttribute('data-operating'), null, `${product} ${device} ${name}: still operating`);
    const state = await stateOf(canvas(), drawn);
    // Chromium drops the hover at some point while it takes a picture, so the pointer leaves the page before it.
    await page.mouse.move(5, full + 90);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const png = await box.screenshot({ animations: 'disabled' });

    return { name, height: full, png, ...state, bitmap: await bitmapOf(png) };
  };
  yield await seen('start');
  for (const [name, act, at, text] of steps) {
    const failed = await act(page, frame()).then(
      () => null,
      (error) => error.message.split('\n')[0],
    );
    const state = await seen(name);
    const shown = await frame()
      .locator(at)
      .first()
      .innerText({ timeout: 5000 })
      .catch(() => '(nothing)');
    yield { ...state, failed, shown: shown.replace(/\s+/gu, ' ').trim(), expected: text };
  }
}

const differenceOf = (whole, split) => {
  const { pixels, size, box } = bitmapDiffOf(whole.bitmap, split.bitmap);

  return [
    split.failed && `failed: ${split.failed}`,
    whole.text !== split.text && 'text',
    whole.controls.length !== split.controls.length && 'number of controls and hovered elements',
    ...whole.controls.flatMap((control, index) =>
      control === split.controls[index] ? [] : [`${control} <> ${split.controls[index]}`],
    ),
    size && `size ${size}`,
    pixels && `${pixels} px at ${[box.left, box.top, box.right, box.bottom]}`,
  ].filter(Boolean);
};

for (const [id, all] of Object.entries(STEPS))
  test(`${id} does the same in every step, whole and cut into its sections`, { timeout: 300_000 }, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-split-fixtures-'));
    if (shotDir) await mkdir(shotDir, { recursive: true });
    const { page } = await launchCanvasApp(t, { dir, project: await projectOf(dir, id), exactPixels: true });
    t.after(() => rm(dir, { recursive: true, force: true }));
    await page.locator('et-select').first().waitFor({ timeout: 90_000 });
    // A reload before the window has loaded aborts Studio's own `loadURL`, and Studio then exits.
    await page.waitForFunction(() => document.readyState === 'complete');
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    const found = [];
    const idle = [];
    for (const device of DEVICES) {
      const steps = all.flatMap((step) => (Array.isArray(step) ? [step] : device in step ? [step[device]] : []));
      const seen = { whole: [], split: [] };
      for (const side of SIDES)
        for await (const step of walkOf(page, side, device, steps, seen.whole[0]?.height)) {
          seen[side].push(step);
          if (shotDir) await writeFile(join(shotDir, `${id}-${device}-${seen[side].length - 1}-${side}.png`), step.png);
        }
      for (const [index, whole] of seen.whole.entries()) {
        const at = `${device} ${whole.name}`;
        const before = seen.whole[index - 1];
        if (before) {
          if (whole.failed || !whole.expected.test(whole.shown)) idle.push([at, whole.failed, whole.shown]);
          const isChanged =
            whole.text !== before.text ||
            whole.controls.join() !== before.controls.join() ||
            bitmapDiffOf(before.bitmap, whole.bitmap).pixels > 0;
          if (!isChanged) idle.push([at, 'the whole page did not change']);
        }
        const difference = differenceOf(whole, seen.split[index]);
        t.diagnostic(`${at}: ${difference.join(' | ') || '0 px'}`);
        if (difference.length) found.push([at, ...difference]);
      }
    }
    assert.deepEqual({ idle, found, errors }, { idle: [], found: [], errors: [] });
  });
