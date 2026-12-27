import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn } from './fixtures/explorer-rows.mjs';
import { inspecting } from './fixtures/inspecting.mjs';
import { openPrototype } from './fixtures/prototype.mjs';
import {
  CLUB,
  copyOf,
  element as sectionOf,
  openProduct,
  roundShown,
  SHOP,
  writeRound,
} from './fixtures/split-canvas.mjs';

const CASES = [
  {
    name: 'a page with a column beside the content',
    files: SHOP,
    section: { id: 'regal', name: 'Regal' },
    element: { selector: '[studio-element-regal] h2', name: 'Frisch geröstet' },
    component: { selector: '[studio-component-sorte]', name: 'Nyeri', at: 0.5 },
    inside: { selector: '[studio-component-sorte] span', name: '17 Euro' },
  },
  {
    name: 'a page of full-width sections',
    files: CLUB,
    section: { id: 'verein', name: 'Verein' },
    element: { selector: '[studio-element-verein] p', name: 'Training am Dienstag um 18 Uhr' },
    component: { selector: '[studio-component-spiel]', name: 'Gegen Süd', at: 0.8 },
    inside: { selector: '[studio-component-spiel] b', name: 'Gegen Süd' },
  },
];

for (const { name, files, section, element, component, inside } of CASES) {
  test(`${name}: Ctrl and the pointer outline the innermost element`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { page, canvas, shot } = app;
    const { placed, inFrame, move, pointIn, shows, isGone, staysAway } = inspecting(app);
    const short = section.id;
    await canvas().locator('[data-frame-id="page:desktop"][data-ready]').waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1_500);
    const field = page.getByLabel('Nachricht an den Agent');

    for (const [device, scale] of [
      ['desktop', 0.5],
      ['desktop', 1],
      ['phone', 1],
    ]) {
      const frameId = `page:${device}`;
      await placed(frameId, { scale });
      await page.waitForTimeout(400);
      const at = (selector) => inFrame(frameId, selector);
      const hovered = [
        ['element', at(element.selector), element.name, {}],
        ['component', at(component.selector), component.name, { across: component.at, down: 0.5 }],
        ['inside', at(inside.selector), inside.name, {}],
        ['empty', at(`[data-section="${section.id}"]`), section.name, { across: 0.5, down: 0.02 }],
      ];
      await field.focus();
      await move(await pointIn(at(element.selector)));
      await staysAway('without Ctrl');
      await page.keyboard.down('Control');
      for (const [what, locator, label, spot] of hovered) {
        await move(await pointIn(locator, spot));
        await shows(locator, label);
        await shot(`${short}-${device}-${scale * 100}-${what}`);
      }
      await page.keyboard.up('Control');
      await isGone('after the release with the focus in Studio');
    }

    await placed('page:desktop', { scale: 0.5 });
    const target = inFrame('page:desktop', element.selector);
    await move(await pointIn(target));
    await page.keyboard.down('Control');
    await shows(target, element.name);
    await page.locator('nav[aria-label="Explorer"]').hover();
    await isGone('once the pointer leaves the canvas');
    await move(await pointIn(target));
    await shows(target, element.name);
    await page.keyboard.up('Control');
    await isGone('after the release');

    const canvasFocus = () => canvas().evaluate(() => document.hasFocus());
    await page.locator('et-canvas iframe').evaluate((frame) => frame.focus());
    assert.equal(await canvasFocus(), true, 'the canvas holds the focus');
    await page.keyboard.down('Control');
    await shows(target, element.name);
    assert.equal(await canvasFocus(), true, 'the canvas still holds the focus');
    await page.keyboard.up('Control');
    await isGone('after the release with the focus in the canvas');

    await field.focus();
    await page.keyboard.down('Control');
    await shows(target, element.name);
    const before = await target.boundingBox();
    await page.mouse.wheel(0, -120);
    await waitFor(async () => (await target.boundingBox()).width > before.width * 1.05, 'Ctrl and the wheel zoom');
    await page.keyboard.up('Control');
    await isGone('after the zoom');

    await page.getByRole('button', { name: 'Kommentar (C)' }).click();
    await page.keyboard.down('Control');
    await move(await pointIn(target));
    await staysAway('with the comment tool');
    await page.keyboard.up('Control');
    await page.getByRole('button', { name: 'Bewegen (V)' }).click();

    await move(await pointIn(target));
    await page.keyboard.down('Control');
    await shows(target, element.name);
    await page.mouse.down({ button: 'middle' });
    const from = await pointIn(target);
    await page.mouse.move(from.x + 40, from.y + 30, { steps: 4 });
    await staysAway('while the canvas is dragged');
    await page.mouse.up({ button: 'middle' });
    await page.keyboard.up('Control');

    await placed('page:desktop', { scale: 0.5 });
    await page.waitForTimeout(400);
    const drawn = await target.evaluate((element) => {
      const page = element.closest('[data-frame-box]');

      return [...page.querySelectorAll(element.localName)].indexOf(element);
    });
    const tag = await target.evaluate((element) => element.localName);
    const used = (await openPrototype({ page, canvas: canvas() })).locator(tag).nth(drawn);
    await used.scrollIntoViewIfNeeded();
    await page.keyboard.down('Control');
    await move(await pointIn(used));
    await staysAway('in the prototype');
    await page.keyboard.up('Control');
    assert.deepEqual(app.errors, []);
  });
}

test('Ctrl and the pointer outline an element of a draft', { timeout: 300_000 }, async (t) => {
  const app = await openProduct(t, SHOP);
  const { page } = app;
  const { placed, inFrame, move, pointIn, shows, isGone } = inspecting(app);
  const copy = copyOf(SHOP, 'regal');
  await writeRound(app.product, 'regal-round-1', {
    a: { ...copy, recommended: true },
    b: { files: { ...copy.files, html: `<h3>Andere Fassung</h3>${copy.files.html}` } },
  });
  await app.pick('Regal');
  await roundShown(app, { id: 'regal', alternatives: ['a', 'b'], devices: ['desktop'] });
  const frameId = 'section:regal:r1:b:desktop';
  await placed(frameId, { scale: 0.5 });
  await page.waitForTimeout(1_000);
  const heading = inFrame(frameId, '[studio-element-regal] h3');
  await page.keyboard.down('Control');
  await move(await pointIn(heading));
  await shows(heading, 'Andere Fassung');
  await page.keyboard.up('Control');
  await isGone('after the release');
});

const OWN = 'Komponente';
const part = (id, { html, ...meta }) => ({
  [`components/${id}/${id}.json`]: JSON.stringify(meta),
  [`components/${id}/${id}.html`]: html,
  [`components/${id}/${id}.css`]: ':host { display: block; padding: 24px; }',
});
const SIGNED = {
  werkstatt: {
    files: {
      'pages/start/page.html': '<section studio-element-annahme data-section="annahme" data-name="Annahme"></section>',
      'pages/start/page.css': '',
      ...sectionOf('annahme', {
        name: 'Annahme',
        tag: 'section',
        html: '<h2>Rad abgeben</h2><p etTooltip="Auch samstags">Bis 18 Uhr</p><div studio-component-auftrag></div><button et-button type="button">Termin</button>',
        css: ':host { display: grid; gap: 24px; justify-items: start; padding: 48px; }',
      }),
      ...part('auftrag', {
        name: 'Auftrag',
        tag: 'div',
        html: '<h3>Kette gerissen</h3><button et-button type="button">Rückruf</button>',
      }),
    },
    section: { selector: '[studio-element-annahme]', name: 'Annahme' },
    component: { selector: '[studio-component-auftrag]', name: 'Auftrag' },
    marks: [
      ['[studio-element-annahme] h2', 'Rad abgeben', null],
      ['[studio-element-annahme] p', 'Bis 18 Uhr', null],
      ['[studio-element-annahme] > button', 'Termin', 'SDK'],
    ],
    inside: [
      ['[studio-component-auftrag] h3', 'Kette gerissen', null],
      ['[studio-component-auftrag] button', 'Rückruf', 'SDK'],
    ],
  },
  leitstand: {
    files: {
      'pages/start/page.html': '<main studio-element-halle data-section="halle" data-name="Halle"></main>',
      'pages/start/page.css': '',
      ...sectionOf('halle', {
        name: 'Halle',
        tag: 'main',
        html: '<h1>Halle Nord</h1><ul><li studio-component-tor></li></ul><et-tab-group><et-tab label="Offen">Drei Tore</et-tab><et-tab label="Zu">Neun Tore</et-tab></et-tab-group>',
        css: ':host { display: block; padding: 32px; } ul { margin: 24px 0; padding: 0; list-style: none; }',
      }),
      ...part('tor', {
        name: 'Tor',
        tag: 'li',
        html: '<b>Rampe 5</b><p>Frei ab Mittag</p><button et-button type="button">Sperren</button>',
      }),
    },
    section: { selector: '[studio-element-halle]', name: 'Halle' },
    component: { selector: '[studio-component-tor]', name: 'Tor' },
    marks: [['[studio-element-halle] h1', 'Halle Nord', null]],
    inside: [
      ['[studio-component-tor] p', 'Frei ab Mittag', null],
      ['[studio-component-tor] button', 'Sperren', 'SDK'],
    ],
  },
};

for (const [name, { files, section, component, marks, inside }] of Object.entries(SIGNED))
  test(`${name}: the label shows the sign of a component and of an SDK part`, { timeout: 300_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { page, canvas, pick, shot } = app;
    const { placed, inFrame, move, pointIn, shows } = inspecting(app);
    const signs = async (frameId, all) => {
      await page.getByLabel('Nachricht an den Agent').focus();
      await page.keyboard.down('Control');
      for (const [selector, label, sign, spot] of all) {
        const locator = inFrame(frameId, selector);
        await move(await pointIn(locator, spot));
        const seen = await shows(locator, label);
        assert.equal(seen.sign, sign, `${label} in ${frameId}`);
        assert.equal(seen.label.height, 20, `${label} stays one line`);
        await shot(`sign-${name}-${frameId.replaceAll(':', '-')}-${label}`);
      }
      await page.keyboard.up('Control');
    };
    const corner = { across: 0.5, down: 0.02 };
    const own = [component.selector, component.name, OWN, { across: 0.9, down: 0.05 }];
    const aloneFrame = async (selector) => {
      const site = canvas().locator(
        `et-design-component-site[data-frame-id^="drawing-"]:has(${selector}[data-studio-alone])`,
      );
      await site.first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(1_000);

      return site.first().getAttribute('data-frame-id');
    };
    await canvas().locator('[data-frame-id="page:phone"][data-ready]').waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await page.waitForTimeout(1_500);
    for (const [device, scale] of [
      ['desktop', 0.4],
      ['desktop', 1.5],
      ['phone', 1],
    ]) {
      await placed(`page:${device}`, { scale });
      await page.waitForTimeout(400);
      await signs(`page:${device}`, [[section.selector, section.name, null, corner], ...marks, own, ...inside]);
    }

    await pick(section.name);
    await page.waitForTimeout(500);
    await pick(section.name);
    await signs(await aloneFrame(section.selector), [...marks, own]);
    await page.keyboard.press('Escape');
    await componentRowsIn(page, component.name).first().click();
    await signs(await aloneFrame(component.selector), inside);
    assert.deepEqual(app.errors, []);
  });
