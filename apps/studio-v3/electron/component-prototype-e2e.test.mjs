import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn } from './fixtures/explorer-rows.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { element, openProduct } from './fixtures/split-canvas.mjs';

const PRODUCTS = {
  werkstatt: { id: 'auftrag', name: 'Auftrag', tag: 'article', wide: 'Eichentisch', narrow: 'Wandregal' },
  verein: { id: 'kurs', name: 'Kurs', tag: 'li', wide: 'Rudern', narrow: 'Turnen' },
};

/** A page with one component in two places: `wide` stands only on the desktop, `narrow` only on the phone. */
const filesOf = ({ id, name, tag, wide, narrow }) => {
  const place = (section, { title, hiddenAt }) =>
    element(section, {
      name: section,
      tag: 'section',
      html: `<h1>Rundherum</h1><${tag} studio-component-${id} titel="${title}"></${tag}>`,
      css: `:host { display: block; padding: 32px; } @media (${hiddenAt}) { :host { display: none; } }`,
    });

  return {
    'pages/start/page.html': `<section studio-element-breit data-section="breit" data-name="breit" data-only="desktop"></section>
<section studio-element-schmal data-section="schmal" data-name="schmal" data-only="phone"></section>`,
    'pages/start/page.css': 'body { font-family: Arial, sans-serif; }',
    ...place('breit', { title: wide, hiddenAt: 'max-width: 600px' }),
    ...place('schmal', { title: narrow, hiddenAt: 'min-width: 601px' }),
    [`components/${id}/${id}.json`]: JSON.stringify({ name, tag }),
    [`components/${id}/${id}.html`]:
      '<h3>{{ titel() }}</h3><button type="button" (click)="mal.set(mal() + 1)">Merken</button><p class="mal">{{ mal() }}</p>',
    [`components/${id}/${id}.css`]:
      ':host { display: block; padding: 24px; background: rgb(226, 206, 170); } button { padding: 12px; } @media (max-width: 600px) { :host { background: rgb(20, 40, 90); color: white; } }',
    [`components/${id}/${id}.component.ts`]: `import { signal } from '@angular/core';\nexport class ${name} { public titel = input.required<string>(); protected mal = signal(0); }`,
  };
};

for (const [key, product] of Object.entries(PRODUCTS))
  test(
    `${key}: a component opened without a round is used in the prototype, on each device from its own place`,
    { timeout: 280_000 },
    async (t) => {
      const app = await openProduct(t, filesOf(product));
      const { page, canvas, framesOf, shot, errors } = app;
      await waitFor(() => canvas()?.locator('[data-frame-id="page:phone"][data-ready]').count(), 'the page');
      await componentRowsIn(page, product.name).first().click();
      const own = (
        await waitFor(async () => {
          const frames = (await framesOf()).filter(({ id, ready }) => id.startsWith('component') && ready);

          return frames.length === 2 && frames;
        }, 'the component stands alone on both devices')
      ).map(({ id, text }) => [id, text]);
      assert.ok(
        own.every(([id]) => !/:r\d+:/u.test(id)),
        `no round: ${JSON.stringify(own)}`,
      );

      for (const [device, title] of [
        ['desktop', product.wide],
        ['phone', product.narrow],
      ])
        assert.ok(
          own.some(([id, text]) => id.endsWith(device) && text.includes(title)),
          `the canvas shows ${title} on the ${device}: ${JSON.stringify(own)}`,
        );

      const seen = async (device, { title, background }) => {
        const screen = await openPrototype({ page, canvas: canvas() }, device);
        const one = screen.locator(`[studio-component-${product.id}]`).filter({ visible: true });
        await waitFor(
          async () => (await one.locator('h3').allInnerTexts()).join() === title,
          `${title} on ${device}`,
          20_000,
        ).catch(async (error) => {
          await shot(`${key}-component-${device}-error`);
          throw new Error(`${error.message}, but it shows: ${await screen.innerText()}`);
        });
        assert.equal(await screen.getByText('Rundherum').filter({ visible: true }).count(), 0, 'nothing around it');
        assert.equal(await one.evaluate((element) => getComputedStyle(element).backgroundColor), background);
        await one.getByRole('button', { name: 'Merken' }).click();
        await waitFor(async () => (await one.locator('.mal').innerText()) === '1', `a click on the ${device} counts`);
        await shot(`${key}-component-${device}`);
      };
      await seen('desktop', { title: product.wide, background: 'rgb(226, 206, 170)' });
      await seen('phone', { title: product.narrow, background: 'rgb(20, 40, 90)' });
      await leavePrototype({ page, canvas: canvas() });
      assert.deepEqual(errors, []);
    },
  );
