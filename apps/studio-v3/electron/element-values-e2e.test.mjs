import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { inspecting } from './fixtures/inspecting.mjs';
import { openPrototype } from './fixtures/prototype.mjs';
import { element, openProduct } from './fixtures/split-canvas.mjs';

const component = (id, { name, tag, html, css }) => ({
  [`components/${id}/${id}.json`]: JSON.stringify({ name, tag }),
  [`components/${id}/${id}.html`]: html,
  [`components/${id}/${id}.css`]: css,
});
const FRAME = 'page:desktop';

const PRODUCTS = {
  werkstatt: {
    options: {},
    files: {
      'pages/start/page.html': `<header data-section="kopf" data-name="Kopf"><h1>Holz nach Maß</h1></header>
<section studio-element-leistung data-section="leistung" data-name="Leistung"></section>`,
      'pages/start/page.css':
        'body { font-family: var(--et-font-family); color: var(--et-surface-text); } h1 { margin: 0; padding: var(--space-5); font-family: var(--et-font-family-heading); font-size: var(--font-size-3xl); }',
      ...element('leistung', {
        name: 'Leistung',
        tag: 'section',
        html: `<h2>Unsere Arbeit</h2><div studio-component-posten></div>
<p class="leise">Seit 1982</p><p class="aus">Heute zu</p><p class="naechste">Nächster Termin</p><button et-button type="button" variant="filled">Anfragen</button>`,
        css: `:host { display: grid; gap: var(--space-4); padding: var(--space-6); }
h2 { margin: 0; padding: var(--space-2) 13px; font-size: var(--font-size-2xl); color: var(--et-surface-text-muted); }
p { margin: 0; font-size: var(--font-size-md); }
.leise { color: var(--et-surface-text-subtle); }
.aus { color: var(--et-surface-control-text-disabled); }
.naechste { background: var(--et-surface-next-background); }`,
      }),
      ...component('posten', {
        name: 'Posten',
        tag: 'div',
        html: '<b>Tisch aus Eiche</b><em>Ab 900 Euro</em>',
        css: `:host { display: flex; gap: var(--space-3); padding: var(--space-4); border: 1px solid var(--et-surface-border); }
em { padding: var(--space-1); font-size: 17px; color: rgb(12, 200, 90); }`,
      }),
    },
    onPage: {
      selector: '[studio-element-leistung] h2',
      rows: {
        Schrift: 'Text, 2xl',
        Schriftfarbe: 'Gedämpft',
        Innenabstand: 'Stufe 2 senkrecht, eigener Wert waagerecht',
      },
    },
    inside: {
      selector: '[studio-component-posten] em',
      rows: { Schrift: 'Text, eigener Wert', Schriftfarbe: 'eigener Wert', Innenabstand: 'Stufe 1' },
    },
    roots: [
      {
        selector: '[studio-element-leistung]',
        rows: { Innenabstand: 'Stufe 6', Lücke: 'Stufe 4' },
      },
      {
        selector: '[studio-component-posten]',
        rows: { Linie: 'Rand', Innenabstand: 'Stufe 4', Lücke: 'Stufe 3' },
      },
    ],
    others: [
      { selector: 'h1', rows: { Schrift: 'Überschrift, 3xl', Schriftfarbe: 'Text', Innenabstand: 'Stufe 5' } },
      { selector: '.leise', rows: { Schrift: 'Text, md', Schriftfarbe: 'Text, abgeschwächt' } },
      { selector: '.aus', rows: { Schrift: 'Text, md', Schriftfarbe: 'Text, abgeschwächt' } },
      { selector: '.naechste', rows: { Schrift: 'Text, md', Schriftfarbe: 'Text', Füllung: 'Stufe 1' } },
      {
        selector: 'button',
        rows: { Füllung: 'Primär', Innenabstand: 'Stufe 2 senkrecht, Stufe 4 waagerecht', Lücke: 'eigener Wert' },
      },
    ],
  },
  leitstand: {
    options: { sdkBase: false },
    files: {
      'foundations/colors/colors.json': JSON.stringify({
        round: 1,
        id: 'a',
        name: 'Signal',
        why: 'Klar.',
        colors: {
          primary: '#0b5fff',
          accent: '#c2410c',
          background: '#f4f6f8',
          surface: '#ffffff',
          border: '#c3ccd6',
          text: '#10202f',
          textMuted: '#4c5d6e',
          success: '#15803d',
          warning: '#a16207',
          danger: '#b91c1c',
        },
      }),
      'foundations/spacing/spacing.json': JSON.stringify({
        round: 1,
        id: 'a',
        name: 'Weit',
        why: 'Luftig.',
        base: 5,
        steps: [1, 2, 3, 5, 8, 11, 16],
        radius: { sm: 0, md: 0, lg: 0 },
      }),
      'pages/start/page.html': `<main studio-element-halle data-section="halle" data-name="Halle"></main>
<footer data-section="schicht" data-name="Schicht"><p>Frühschicht bis zwei</p></footer>`,
      'pages/start/page.css':
        'body { font-family: var(--et-font-family); color: var(--et-surface-text); } footer { padding: var(--space-4); } footer p { margin: 0 0 var(--space-3); color: #c2410c; font-size: 21px; }',
      ...element('halle', {
        name: 'Halle',
        tag: 'main',
        html: '<h2>Halle Nord</h2>@for (nummer of [4, 5]; track nummer) {<article studio-component-tor>Rampe {{ nummer }}</article>}',
        css: ':host { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-5); min-height: 600px; } h2 { margin: 0; font-size: var(--font-size-xl); }',
      }),
      ...component('tor', {
        name: 'Tor',
        tag: 'article',
        html: '<h3><ng-content /></h3><p>Frei ab Mittag</p>',
        css: `:host { display: block; padding: var(--space-3); background: var(--et-surface-next-background); }
h3 { margin: 0; font-size: var(--font-size-lg); } p { margin: 0; padding-left: var(--space-2); border-left: 4px solid var(--et-surface-border); color: var(--et-surface-text-muted); font-size: var(--font-size-sm); }`,
      }),
    },
    onPage: {
      selector: 'footer p',
      rows: { Schrift: 'Text, eigener Wert', Schriftfarbe: 'Akzent', Außenabstand: 'Stufe 3 unten' },
    },
    inside: {
      selector: '[studio-component-tor] p',
      rows: { Schrift: 'Text, sm', Schriftfarbe: 'Gedämpft', Linie: 'Rahmen', Innenabstand: 'Stufe 2 links' },
    },
    roots: [
      { selector: '[studio-element-halle]', rows: { Innenabstand: 'Stufe 5', Lücke: 'Stufe 2' } },
      { selector: '[studio-component-tor]', rows: { Füllung: 'Fläche', Innenabstand: 'Stufe 3' } },
    ],
    others: [{ selector: 'h2', rows: { Schrift: 'Text, xl', Schriftfarbe: 'Text' } }],
  },
};

const reading = (app) => {
  const { page, canvas } = app;
  const { pointIn, move, inFrame } = inspecting(app);
  const at = (selector) => inFrame(FRAME, selector);
  const field = () =>
    canvas().evaluate(() => {
      const one = document.querySelector('[data-element-values]');
      if (!one) return null;
      const rows = [...one.querySelectorAll('dt')].map((dt) => [dt.innerText, dt.nextElementSibling.innerText]);

      return { rows: Object.fromEntries(rows), box: one.getBoundingClientRect().toJSON() };
    });
  const press = async (locator, { key, ...spot } = {}) => {
    await move(await pointIn(locator, spot));
    if (key) await page.keyboard.down(key);
    await page.mouse.down();
    await page.mouse.up();
    if (key) await page.keyboard.up(key);
  };
  const reads = async (rows, what) => {
    let last;
    await waitFor(
      async () => (last = JSON.stringify((await field())?.rows)) === JSON.stringify(rows),
      what,
      10_000,
    ).catch(() => assert.deepEqual(last && JSON.parse(last), rows, what));
  };
  const isGone = (what) => waitFor(async () => (await field()) === null, `no field: ${what}`, 5_000);
  /** The field stands inside the window and covers neither the element nor its name tag. */
  const standsBeside = async (locator, what) => {
    let last;
    await waitFor(
      async () => {
        last = await locator.evaluate((element) => {
          const boxOf = (one) => one?.getBoundingClientRect().toJSON() ?? null;
          const field = document.querySelector('[data-element-values]');
          const box = boxOf(field);
          const covers = (other) =>
            !!box &&
            !!other &&
            box.left < other.right &&
            other.left < box.right &&
            box.top < other.bottom &&
            other.top < box.bottom;
          const mark = boxOf(element);
          const tag = boxOf(document.querySelector('[data-inspect-label]'));
          const middle = box && document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);

          return {
            box,
            mark,
            tag,
            isInside:
              !!box && box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight - 66,
            isFree: !covers(mark) && !covers(tag),
            isNear:
              !!box &&
              box.left - mark.right < 40 &&
              mark.left - box.right < 40 &&
              box.top - mark.bottom < 40 &&
              mark.top - box.bottom < 40,
            takesPointer: !!middle && field.contains(middle),
            isCut:
              !!field && [...field.querySelectorAll('dt, dd')].some((one) => one.scrollWidth > one.clientWidth + 1),
          };
        });

        return last.isInside && last.isFree && last.isNear && !last.takesPointer && !last.isCut;
      },
      what,
      5_000,
    ).catch(() => assert.fail(`${what}: ${JSON.stringify(last)}`));
  };

  return {
    at,
    field,
    press,
    reads,
    isGone,
    standsBeside,
    inspect: (one, spot) => press(one, { key: 'Control', ...spot }),
  };
};

for (const [name, { options, files, onPage, inside, roots, others }] of Object.entries(PRODUCTS))
  test(
    `${name}: the marked element shows its values by the names of the foundations`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files, options);
      const { page, canvas, shot } = app;
      const { placed } = inspecting(app);
      const { at, field, press, reads, isGone, standsBeside, inspect } = reading(app);
      await canvas().locator(`[data-frame-id="${FRAME}"][data-ready]`).waitFor({ timeout: 60_000 });
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1_500);
      await placed(FRAME, { scale: 0.8 });
      await page.waitForTimeout(400);

      await inspect(at(onPage.selector));
      await reads(onPage.rows, 'an element of the page');
      await standsBeside(at(onPage.selector), 'an element of the page');
      await shot(`element-values-${name}-page`);
      await inspect(at(inside.selector));
      await reads(inside.rows, 'an element inside the component');
      await standsBeside(at(inside.selector), 'an element inside the component');
      await shot(`element-values-${name}-inside`);

      for (const scale of [0.4, 1, 1.7]) {
        await placed(FRAME, { scale, x: 300, y: 80 });
        await inspect(at(inside.selector));
        await reads(inside.rows, `at ${scale}`);
        await standsBeside(at(inside.selector), `at ${scale}`);
      }
      await placed(FRAME, { scale: 0.8 });
      await inspect(at(inside.selector));
      const { x, y } = await inspecting(app).pointIn(at(inside.selector));
      await page.mouse.move(x, y);
      for (const [across, down] of [
        [90, 60],
        [-160, -40],
        [40, 120],
      ]) {
        await page.mouse.wheel(across, down);
        await page.waitForTimeout(300);
        await standsBeside(at(inside.selector), `after panning by ${across}, ${down}`);
      }

      for (const { selector, rows } of others) {
        await inspect(at(selector));
        await reads(rows, selector);
      }

      for (const { selector, rows } of roots) {
        const root = at(selector);
        await inspect(root, { across: 0.004, down: 0.03 });
        await reads(rows, `Ctrl and a click on ${selector}`);
        await page.keyboard.press('Escape');
        await isGone(`Escape leaves ${selector}`);
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await press(root, { across: 0.004, down: 0.03 });
        await page.waitForTimeout(500);
        assert.equal(await field(), null, `a plain click on ${selector} shows no values`);
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
      }

      await inspect(at(onPage.selector));
      await reads(onPage.rows, 'before the prototype');
      await openPrototype({ page, canvas: canvas() });
      await isGone('a page is operated');
      assert.deepEqual(app.errors, []);
    },
  );
