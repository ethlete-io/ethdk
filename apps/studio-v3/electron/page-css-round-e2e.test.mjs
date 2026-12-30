import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { launchCanvasApp, studioDirOf, waitFor } from './fixtures/canvas-app.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { startStateOf } from './product-state.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const LOOK = {
  colors: Object.fromEntries(
    'primary accent background surface border text textMuted success warning danger'
      .split(' ')
      .map((key, at) => [
        key,
        `#${'7a4a21 2f5d50 faf6ef f1e9dc d8c9b2 2a2018 6b5a48 2f7d4a a86a12 b3362d'.split(' ')[at]}`,
      ]),
  ),
  typography: { heading: { font: 'Inter', weight: 600 }, body: { font: 'Inter' } },
  spacing: { base: 5, steps: [1, 2, 3, 5, 8, 13, 20], radius: { sm: 0, md: 2, lg: 24 } },
  icons: { set: 'material-sharp' },
};
const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24"><path d="M0 0h90v24H0z" fill="#8a5a2b"/></svg>';

/** `tagRule` names bare tags that the page writes and that an SDK part also draws inside itself. */
const PRODUCTS = [
  {
    id: 'arztpraxis',
    content: `<h1 data-probe="title">Termin</h1><et-form-field data-probe="field"><et-label>Tag</et-label><et-select placeholder="Alle"><et-select-option value="1">Montag</et-select-option></et-select></et-form-field><et-form-field data-probe="second"><et-label>Dauer</et-label><et-number-input stepper /></et-form-field><button et-button data-probe="button" type="button">Buchen</button>`,
    css: '* { margin: 0; padding: 0; } et-form-field { width: 240px; }',
    tagRule: 'button, input, svg, i { min-height: 70px; }',
    sectionCss: '* { margin: 0; padding: 0; } et-form-field { width: 310px; }',
    sectionTagRule: 'button, input, svg, i { min-height: 90px; }',
    expected: { field: 240, button: 70 },
    expectedInSection: { field: 310, button: 90 },
  },
  {
    id: 'frachtboerse',
    content: `<p data-probe="title">Ladung</p><div class="suche"><et-form-field class="ziel" data-probe="field"><et-label>Tonnen</et-label><et-number-input stepper /></et-form-field></div><button et-button class="los" data-probe="button" type="button">Bieten</button>`,
    css: '*, *::before { box-sizing: border-box; padding: 0; } .suche > et-form-field:nth-of-type(1) { width: 420px; } .los { min-height: 64px; }',
    tagRule: 'input, button { margin-top: 9px; } input[type] { min-width: 380px; }',
    sectionCss:
      '*, *::before { padding: 0; } .suche > et-form-field:nth-of-type(1) { width: 280px; } .los { min-height: 82px; }',
    sectionTagRule: 'input, button { margin-top: 15px; } input[type] { min-width: 250px; }',
    expected: { field: 420, button: 64 },
    expectedInSection: { field: 280, button: 82 },
  },
];

const seenIn = (frame) =>
  frame.evaluate((element) => {
    const lookOf = (node) => {
      const { width, height, minWidth, minHeight, paddingLeft, paddingTop, marginTop } = getComputedStyle(node);

      return { width, height, minWidth, minHeight, paddingLeft, paddingTop, marginTop };
    };

    return {
      written: Object.fromEntries(
        [...element.querySelectorAll('[data-probe]')].map((node) => [node.dataset.probe, lookOf(node)]),
      ),
      inside: [...element.querySelectorAll('et-form-field :is(button, input, svg, i)')].map((node) => ({
        tag: node.tagName,
        ...lookOf(node),
      })),
    };
  });

const roundOf = (dir, { html, css, tagRule }) =>
  Object.fromEntries(
    [
      ['a', 'Entwurf', `${css} ${tagRule}`],
      ['b', 'Ohne', css],
    ].flatMap(([id, name, text]) => [
      [`${dir}/${id}.json`, JSON.stringify({ name, why: 'Passt.', recommended: id === 'a' })],
      [`${dir}/${id}.html`, html],
      [`${dir}/${id}.css`, text],
    ]),
  );

const canvasOf = (page, product) => {
  const root = page.frameLocator('iframe').first();
  const frameOf = async (box, shot) => {
    const frame = root.locator(`${box}[data-frame-box$="desktop"]`).first();
    await frame
      .locator('[data-probe="button"]')
      .first()
      .waitFor({ timeout: 60_000 })
      .catch(async (error) => {
        const boxes = await root
          .locator('[data-frame-box]')
          .evaluateAll((all) => all.map((one) => one.dataset.frameBox));
        const { errors, layoutRounds, sectionRounds } = await startStateOf(product);
        const refused = JSON.stringify([...layoutRounds, ...sectionRounds]).match(/"refusals":\[[^\]]+\]/gu);
        throw new Error(`no ${box}, only ${boxes}; ${[...errors, ...(refused ?? [])]}`, { cause: error });
      });
    await page.waitForTimeout(1_500);
    if (shotDir && shot) {
      await mkdir(shotDir, { recursive: true });
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await page.waitForTimeout(1_000);
      await page.screenshot({ path: join(shotDir, `${shot}.png`) });
    }

    return frame;
  };

  return async ({ round, picked, name, step, expected }) => {
    const before = await seenIn(await frameOf(`${round}[data-frame-box*="r1:a"]`, `${name}-1-round`));
    const without = await seenIn(await frameOf(`${round}[data-frame-box*="r1:b"]`));
    assert.ok(before.inside.length > 1, 'the SDK parts draw elements of their own');
    assert.deepEqual(before.inside, without.inside, `${name}: a rule on a bare tag stays out of an SDK part`);
    assert.notDeepEqual(before.written.button, without.written.button, `${name}: it reaches the tag the page writes`);
    const { refusal } = await adoptOption(product, step);
    assert.equal(refusal, undefined);
    let after = null;
    const frame = await frameOf(picked, `${name}-2-picked`);
    await waitFor(
      async () => JSON.stringify((after = await seenIn(frame))) === JSON.stringify(before),
      'the same look after the pick',
      20_000,
    ).catch(() => assert.deepEqual(after, before, `${name}: pick against round`));
    const { field, button, title } = before.written;
    assert.deepEqual({ field: parseFloat(field.width), button: parseFloat(button.height) }, expected, name);
    assert.ok(parseFloat(button.paddingLeft) > 0, `${name}: a reset leaves the SDK button its padding`);
    assert.equal(title.paddingLeft, '0px');
  };
};

for (const one of PRODUCTS) {
  test(
    `${one.id}: the css of a page and of a section looks the same in its round as after the pick`,
    { timeout: 300_000 },
    async (t) => {
      const dir = await studioDirOf(t, 'studio-page-css-round-');
      const project = join(dir, 'project');
      const folder = join(project, '.ethlete/design', one.id);
      await mkdir(folder, { recursive: true });
      await writeFile(
        join(project, '.ethlete/design/config.json'),
        JSON.stringify({ products: { [one.id]: { base: '@ethlete/components' } } }),
      );
      await writeFiles(folder, {
        'product.json': JSON.stringify({ name: one.id }),
        'start/logo-round-1.json': JSON.stringify({
          replies: ['Ruhiger'],
          logos: ['a', 'b', 'c'].map((id) => ({
            id,
            name: `Zeichen ${id}`,
            why: 'Passt.',
            colors: { primary: '#8a5a2b', background: '#ffffff', text: '#1a1a1a' },
            recommended: id === 'a',
          })),
        }),
        ...Object.fromEntries(
          ['a', 'b', 'c'].flatMap((id) => ['', '-small'].map((size) => [`start/logo-round-1-${id}${size}.svg`, LOGO])),
        ),
      });
      assert.equal((await adoptOption(folder, { step: 'logo', round: 1, id: 'a' })).refusal, undefined);
      await writeFiles(folder, {
        ...roundOf('pages/start/layouts-round-1', {
          html: `<main><section data-section="inhalt" data-name="Inhalt">${one.content}</section></main>`,
          css: one.css,
          tagRule: one.tagRule,
        }),
        ...Object.fromEntries(
          ['a', 'b'].map((id) => [
            `pages/start/layouts-round-1/${id}.json`,
            JSON.stringify({ name: id, why: 'Passt.', recommended: id === 'a', foundations: LOOK }),
          ]),
        ),
      });
      assert.deepEqual((await startStateOf(folder)).errors, []);
      const { page } = await launchCanvasApp(t, { dir, project });
      await page.locator('et-select').first().click({ timeout: 90_000 });
      await page.locator('et-select-option').filter({ hasText: one.id }).click();
      await page.locator('nav[aria-label="Explorer"] [title="Startseite"]').first().click({ timeout: 30_000 });
      const samePick = canvasOf(page, folder);
      await samePick({
        round: '[data-frame-box]',
        picked: '[data-frame-box^="page:"]',
        name: `${one.id}-page`,
        step: { step: 'startseite', round: 1, id: 'a' },
        expected: one.expected,
      });
      await writeFiles(
        folder,
        roundOf('pages/start/inhalt-round-1', {
          html: one.content,
          css: one.sectionCss,
          tagRule: one.sectionTagRule,
        }),
      );
      await samePick({
        round: '[data-frame-box^="section:"]',
        picked: '[data-frame-box^="page:"]',
        name: `${one.id}-section`,
        step: { step: 'startseite', section: 'inhalt', round: 1, id: 'a', pageId: 'start' },
        expected: one.expectedInSection,
      });
    },
  );

  test(
    `${one.id}: the css of a component looks the same in its round as after the pick`,
    { timeout: 300_000 },
    async (t) => {
      const { page, product, pick } = await openProduct(t, {
        'pages/start/page.html': `<section data-section="inhalt" data-name="Inhalt"><div studio-component-${one.id}></div></section>`,
        'pages/start/page.css': '',
        'pages/start/page.component.ts': 'export class Seite {}',
        [`components/${one.id}/${one.id}.json`]: JSON.stringify({ name: one.id, tag: 'div' }),
        [`components/${one.id}/${one.id}.html`]: one.content,
        [`components/${one.id}/${one.id}.css`]: ':host { display: block; }',
      });
      await pick(one.id);
      await writeFiles(
        product,
        roundOf(`components/${one.id}/${one.id}-round-1`, { html: one.content, css: one.css, tagRule: one.tagRule }),
      );
      await canvasOf(
        page,
        product,
      )({
        round: `[data-frame-box^="component:${one.id}:"]`,
        picked: `[data-frame-box^="drawing-${one.id}-"]`,
        name: `${one.id}-component`,
        step: { step: 'startseite', section: one.id, component: true, round: 1, id: 'a', pageId: 'start' },
        expected: one.expected,
      });
    },
  );
}
