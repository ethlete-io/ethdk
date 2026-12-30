import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { componentRowsIn } from './fixtures/explorer-rows.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';

const PARTS = {
  lagerleitstand: {
    section: { id: 'kennzahlen', label: 'Kennzahlen', tag: 'section', inputs: '[zahlIn]="(a) => 2"' },
    component: { id: 'kennzahl', tag: 'div', inputs: ['text="Offen" [titel]="2"', 'text="Zu spät" [titel]="3"'] },
    ground: ':host { background: rgb(24, 58, 44); color: rgb(250, 240, 200); color-scheme: dark; }',
  },
  tischlerei: {
    section: { id: 'fragen', label: 'Fragen', tag: 'section', inputs: '' },
    component: {
      id: 'frage',
      tag: 'details',
      inputs: [
        'text="Wie lange dauert ein Möbelstück?" text2="Vom Aufmaß bis zum Einbau rechnen wir sechs bis zehn Wochen, bei Küchen etwas länger." open',
        'text="Wie lange?" text2="Sechs Wochen."',
      ],
    },
    ground: ':host { background: rgb(250, 226, 190); color: rgb(90, 30, 10); color-scheme: light; }',
  },
};
/** The first case has the inputs of the first use on the page. */
const CASE_NAMES = ['Wie dort', 'Anders'];

const drawingsOf = (attribute, { tag, inputs }) =>
  CASE_NAMES.map(
    (name, index) =>
      `<div data-drawing="${name}"><${tag} ${attribute} ${[inputs].flat()[index] ?? inputs}></${tag}></div>`,
  ).join('\n');

/** What each of `parts` stands on, and what it takes from the elements around it. */
const standingOf = (parts) =>
  parts
    .filter((part) => part.checkVisibility())
    .map((part) => {
      let around = part.parentElement;
      while (around && /^rgba\(.*, 0\)$/u.test(getComputedStyle(around).backgroundColor)) around = around.parentElement;
      const { color, colorScheme, fontFamily } = getComputedStyle(part.parentElement);

      return { ground: around && getComputedStyle(around).backgroundColor, color, colorScheme, fontFamily };
    });

/** Each of `parts` at `width` px, by default its own, and not stretched by the row it stands in. */
const sizesOf = (parts, width) =>
  parts
    .filter((part) => part.checkVisibility())
    .map((part) => {
      const { fontFamily, fontSize, lineHeight } = getComputedStyle(part);
      const style = part.getAttribute('style');
      Object.assign(part.style, {
        boxSizing: 'border-box',
        alignSelf: 'start',
        maxWidth: 'none',
        width: `${width ?? part.offsetWidth}px`,
      });
      const size = { width: part.offsetWidth, height: part.offsetHeight };
      if (style === null) part.removeAttribute('style');
      else part.setAttribute('style', style);

      return { size, text: { fontFamily, fontSize, lineHeight } };
    });

for (const one of CASES.filter(({ id }) => PARTS[id]))
  for (const isOnOwnGround of [false, true]) {
    const { section, component, ground } = PARTS[one.id];

    test(
      `${one.id}: a part with cases stands alone on ${isOnOwnGround ? 'the ground of its section' : 'the ground of its page'}`,
      { timeout: 300_000 },
      async (t) => {
        const studio = await studioOf(t, one, {
          prepare: async (product) => {
            await adoptOption(product, { step: 'startseite', round: 1, id: 'seite' });
            const files = join(product, 'elements', section.id, section.id);
            const attribute = `studio-element-${section.id}`;
            const [, look] = (await readFile(join(product, 'pages/start/page.html'), 'utf8'))
              .split(` ${attribute} `)[1]
              .match(/\bclass="([^"]*)"/u);
            await writeFile(`${files}.drawings.html`, drawingsOf(`${attribute} class="${look}"`, section));
            await writeFile(
              join(product, 'components', component.id, `${component.id}.drawings.html`),
              drawingsOf(`studio-component-${component.id}`, component),
            );
            if (isOnOwnGround) await appendFile(`${files}.css`, `\n${ground}\n`);
          },
        });
        const { page, product, box, row, fit, file } = studio;
        const canvas = () => page.frames().find((frame) => frame.url().includes('canvas.html'));
        await waitFor(async () => (await box('page:desktop').locator('[data-ready]').count()) > 0, 'the page', 90_000);
        const onPage = async (attribute) => {
          const used = box('page:desktop').locator(`[${attribute}]`);
          const [standing] = await used.evaluateAll(standingOf);
          assert.ok(standing, `${attribute} stands on the page`);

          return { standing, looks: (await used.evaluateAll(sizesOf))[0] };
        };
        const expected = {
          section: await onPage(`studio-element-${section.id}`),
          component: await onPage(`studio-component-${component.id}`),
        };
        const alone = async (attribute, { looks }) => {
          const drawn = canvas().locator(`[data-drawing] [${attribute}], [data-drawing][${attribute}]`);
          await waitFor(async () => (await drawn.evaluateAll(standingOf)).length >= 2, `${attribute} alone`, 60_000);
          const [same, ...others] = await drawn.evaluateAll(sizesOf, looks.size.width);
          assert.deepEqual(same, looks, `${attribute} has the size and the text it has on the page`);
          for (const { text } of others) assert.deepEqual(text, looks.text);

          return drawn.evaluateAll(standingOf);
        };
        const sizes = () =>
          canvas()
            .locator('[data-drawing]')
            .evaluateAll((all) =>
              all.filter((one) => one.checkVisibility()).map((one) => `${one.offsetWidth}x${one.offsetHeight}`),
            );
        const name = isOnOwnGround ? 'own' : 'page';

        const { name: label } = JSON.parse(
          await readFile(join(product, 'components', component.id, `${component.id}.json`), 'utf8'),
        );
        await componentRowsIn(page, label).first().click();
        const components = await alone(`studio-component-${component.id}`, expected.component);
        await fit();
        await file(`part-ground-${name}-component`);
        t.diagnostic(`component ${await sizes()} ${JSON.stringify([expected.component, ...components])}`);

        await page.getByText('Startseite', { exact: true }).first().click();
        await row(section.label).first().click();
        await page.waitForTimeout(1_200);
        await row(section.label).first().click();
        const sections = await alone(`studio-element-${section.id}`, expected.section);
        await fit();
        await file(`part-ground-${name}-section`);
        t.diagnostic(`section ${await sizes()} ${JSON.stringify([expected.section, ...sections])}`);

        for (const standing of components) assert.deepEqual(standing, expected.component.standing);
        for (const standing of sections) assert.deepEqual(standing, expected.section.standing);
      },
    );
  }
