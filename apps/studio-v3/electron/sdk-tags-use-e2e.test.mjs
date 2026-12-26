import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct, squeezed } from './fixtures/split-canvas.mjs';
import { toldAgent } from './fixtures/told-agent.mjs';

const piece = (dir, id, { name, tag, html, css, source }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify({ name, tag }),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: css,
  [`${dir}/${id}/${id}.component.ts`]: source,
});
/** A page with one section, which shows the component `one` twice. */
const productOf = ({ section, one, colored }) => {
  const names = `export class ${one.name} { public titel = input.required<string>(); }`;
  const sectionSource = `export class ${section.name} { protected readonly zeilen = ${JSON.stringify(one.rows)}; }`;
  const rows = `@for (zeile of zeilen; track zeile) {<${one.tag} studio-component-${one.id} [titel]="zeile"></${one.tag}>}`;
  const css = ':host { display: block; padding: 32px; }';
  const parts = {
    section: {
      name: section.name,
      tag: 'section',
      html: `<h2>${section.name}</h2>${rows}${colored}`,
      css,
      source: sectionSource,
    },
    one: { name: one.name, tag: one.tag, html: one.html, css, source: names },
  };

  return {
    'pages/start/page.html': `<section studio-element-${section.id} data-section="${section.id}" data-name="${section.name}"></section>`,
    'pages/start/page.css': '',
    ...piece('elements', section.id, parts.section),
    ...piece('components', one.id, parts.one),
  };
};

const COLORED =
  '<div class="flaeche" etProvideColor="accent"><button et-button class="erbt" type="button">Erbt</button></div><button et-button class="eigen" color="accent" type="button">Eigen</button><button et-button class="grund" type="button">Grund</button>';
const PRODUCTS = {
  werkstatt: {
    section: { id: 'lager', name: 'Lager' },
    one: {
      id: 'auftrag',
      name: 'Auftrag',
      tag: 'article',
      rows: ['Tisch', 'Regal'],
      html: '<b>{{ titel() }}</b><button et-button class="los" type="button" variant="tonal">Öffnen</button>',
    },
    colored: `${COLORED}<button et-button class="doppelt" etProvideColor="accent" type="button">Doppelt</button>`,
  },
  verein: {
    section: { id: 'kurse', name: 'Kurse' },
    one: {
      id: 'kurs',
      name: 'Kurs',
      tag: 'div',
      rows: ['Yoga', 'Rudern'],
      html: '<et-card class="los" variant="outlined"><b>{{ titel() }}</b></et-card>',
    },
    colored: COLORED.replaceAll('<button et-button', '<button et-button size="sm"'),
  },
};

for (const [name, product] of Object.entries(PRODUCTS)) {
  test(
    `${name}: SDK tags in a section and its component take a colour, a comment there names the component or the section, and the component draws alone`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, productOf(product));
      const { page, canvas, pick, shot, errors } = app;
      const { section, one } = product;
      const box = canvas().locator('[data-frame-box="page:desktop"]');
      await waitFor(async () => (await box.locator('.los').count()) === 2, 'the page').catch(async (error) => {
        throw new Error([error.message, await canvas().locator('body').innerText(), ...errors].join('\n'));
      });
      await page.waitForTimeout(1500);
      await shot(`${name}-page`);
      const fill = (at) =>
        at.evaluate((element) => getComputedStyle(element).getPropertyValue('--et-tone-fill').trim());
      const [erbt, eigen, grund] = await Promise.all(['.erbt', '.eigen', '.grund'].map((at) => fill(box.locator(at))));
      assert.equal(erbt, eigen);
      assert.notEqual(erbt, grund);
      const both = box.locator('.doppelt');
      if (await both.count()) assert.equal(await fill(both), eigen);

      const assertPlaceAt = async (selector, place) => {
        const target = await box.locator(selector).first().boundingBox();
        await page.getByRole('button', { name: 'Kommentar (C)' }).click();
        await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
        await page.getByText(`Desktop · ${place}`, { exact: true }).waitFor({ timeout: 10_000 });
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
      };
      await assertPlaceAt('.los', one.name);
      await assertPlaceAt('.grund', section.name);

      await pick(one.name);
      const alone = canvas().locator('[data-studio-alone]').first();
      await waitFor(async () => (await alone.locator('.los').count()) === 1, 'the component alone', 30_000);
      assert.equal(await alone.locator('.los').isVisible(), true);
      assert.ok((await alone.innerText()).includes(one.rows[0]));
      await page.waitForTimeout(1000);
      await shot(`${name}-component-alone`);
      assert.deepEqual(errors, []);
    },
  );
}

const SDK_NAME = /\bet(?:-[a-z]|[A-Z])[\w-]*/u;

for (const [name, product] of Object.entries(PRODUCTS)) {
  test(
    `${name}: a comment on an SDK tag shows the person only the section, the agent is told the tag`,
    { timeout: 300_000 },
    async (t) => {
      const text = 'Das hier ruhiger.';
      const agent = await toldAgent([{ when: text, say: 'Gut.', files: {} }]);
      const app = await openProduct(t, productOf(product)).finally(() => t.after(agent.clear));
      const { page, canvas, shot } = app;
      const { section } = product;
      const button = canvas().locator('[data-frame-box="page:desktop"] .grund');
      await button.waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1500);
      const assertNoSdkName = async (when) => {
        const shown = squeezed(await page.locator('body').innerText());
        assert.equal(SDK_NAME.exec(shown)?.[0], undefined, `${when}: ${shown}`);
      };

      const target = await button.boundingBox();
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
      const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
      await field.fill(text, { timeout: 10_000 });
      await assertNoSdkName('the open comment');
      await page.getByText(`Desktop · ${section.name}`, { exact: true }).waitFor({ timeout: 10_000 });
      await field.press('Enter');
      await page.getByRole('button', { name: '1 Kommentar senden' }).click();
      await waitFor(async () => (await agent.turns()).includes(text), 'the agent is told the comment');
      await page.getByText(`· ${section.name}: ${text}`).first().waitFor({ timeout: 10_000 });
      await shot(`${name}-comment-sent`);
      await assertNoSdkName('the sent comment');
      const told = `Bereich ${section.name} · et-button, Punkt`;
      assert.ok((await agent.turns()).includes(told), `${told} is missing in: ${await agent.turns()}`);
    },
  );
}
