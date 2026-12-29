import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const BOTH = ['desktop', 'phone'];

const component = (id, { name, tag, html, css, source }) => ({
  [`components/${id}/${id}.json`]: JSON.stringify({ name, tag }),
  [`components/${id}/${id}.html`]: html,
  [`components/${id}/${id}.css`]: `:host { display: block; padding: 20px; font-size: 22px; } ${css}`,
  [`components/${id}/${id}.component.ts`]: source,
});
const startPage = (html, css) => ({
  'pages/start/page.html': html,
  'pages/start/page.css': css,
  'pages/start/page.component.ts': 'export class Seite {}',
});
const secondPage = (id, { name, html, css = '' }) => ({
  [`pages/${id}/page.json`]: JSON.stringify({ free: true, name, split: true }),
  [`pages/${id}/content.html`]: html,
  [`pages/${id}/content.css`]: css,
});

const PRODUCTS = [
  {
    name: 'workshop: folded to no height',
    id: 'termin',
    row: 'Termin',
    tag: 'p',
    first: 'Montag um acht',
    words: 'Dienstag um neun',
    page: 'kontakt',
    field: 'text',
    own: '30 Minuten',
    files: {
      ...startPage(
        '<main data-section="zeiten" data-name="Zeiten"><h1>Zeiten</h1><div class="falte"><div class="innen"><p studio-component-termin text="Montag um acht"></p></div></div></main>',
        '.falte { display: grid; grid-template-rows: 0fr; } .innen { overflow: hidden; min-height: 0; }',
      ),
      ...component('termin', {
        name: 'Termin',
        tag: 'p',
        html: '<b>{{ text() }}</b>',
        css: 'b { color: rgb(20, 90, 60); }',
        source: "export class Termin { public text = input.required<string>(); public dauer = input('30 Minuten'); }",
      }),
      ...secondPage('kontakt', {
        name: 'Kontakt',
        html: '<section data-section="anfahrt" data-name="Anfahrt"><h1>Anfahrt</h1><div class="halt"><p studio-component-termin text="Dienstag um neun"></p></div></section>',
      }),
    },
  },
  {
    name: 'choir: laid over the page but not visible',
    id: 'probe',
    row: 'Probe',
    tag: 'article',
    first: 'Bass im Keller',
    words: 'Alt im Saal',
    page: 'stimmen',
    field: 'ort',
    own: 'Zwei Stunden',
    files: {
      ...startPage(
        '<header data-section="kopf" data-name="Kopf"><h1>Chor am Fluss</h1><aside class="lade"><article studio-component-probe ort="Bass im Keller"></article></aside></header>',
        'body { background: rgb(24, 20, 40); color: white; } .lade { position: fixed; inset: 0 0 auto auto; width: 280px; visibility: hidden; }',
      ),
      ...component('probe', {
        name: 'Probe',
        tag: 'article',
        html: '<strong>{{ ort() }}</strong>',
        css: ':host { background: rgb(90, 40, 120); }',
        source: "export class Probe { public ort = input.required<string>(); public dauer = input('Zwei Stunden'); }",
      }),
      ...secondPage('stimmen', {
        name: 'Stimmen',
        html: '<section data-section="plan" data-name="Plan"><h1>Plan</h1><div class="halt"><article studio-component-probe ort="Alt im Saal"></article></div></section>',
      }),
    },
  },
];

const framesShown = (canvas) =>
  canvas()
    .locator('[data-frame-box]')
    .evaluateAll((frames) =>
      frames.map((frame) => ({
        id: frame.dataset.frameBox,
        text: frame.querySelector('[data-design-host]')?.innerText.trim() || null,
        note: frame.querySelector('[data-alone-missing]')?.textContent.trim() ?? null,
      })),
    );
const expectDrawn = async (canvas, texts) => {
  let last = null;
  await waitFor(
    async () => {
      last = await framesShown(canvas);

      return (
        last.length === texts.length &&
        last.every(({ id, text, note }, at) => id.startsWith('drawing-') && text === texts[at] && note === null)
      );
    },
    'the drawings of the uses',
    30_000,
  ).catch(() => assert.deepEqual(last, texts));
};

for (const { name, id, row, tag, first, words, page: pageId, field, own, files } of PRODUCTS) {
  test(`${name}: the component comes from the page that shows it`, { timeout: 300_000 }, async (t) => {
    const { page, product, canvas, pick, shot } = await openProduct(t, files);
    await pick(row);
    await expectDrawn(canvas, [first, words]);
    await shot(`component-page-${id}`);
    const input = page.locator(`[data-section-stack="eingaben"] [data-input-field="${field}"] input`);
    assert.equal(await input.inputValue(), first);
    await input.fill('Ausprobiert');
    await expectDrawn(canvas, ['Ausprobiert', words]);
    await page.getByRole('button', { name: 'Zurücksetzen' }).click();
    await expectDrawn(canvas, [first, words]);
    const template = join(product, `components/${id}/${id}.html`);
    await writeFile(template, `${await readFile(template, 'utf8')}<i> neu</i>`);
    await expectDrawn(canvas, [`${first} neu`, `${words} neu`]);
  });

  test(
    `${name}: a round asked for in the component's own view shows it from that page and leaves its inputs alone`,
    { timeout: 300_000 },
    async (t) => {
      const { page, product, canvas, pick, shot } = await openProduct(t, files);
      await pick(row);
      await expectDrawn(canvas, [first, words]);
      const input = page.locator('[data-section-stack="eingaben"] [data-input-field="dauer"] input');
      assert.equal(await input.inputValue(), own);
      const part = join(product, 'components', id, id);
      const dir = join(product, 'components', id, `${id}-round-1`);
      await mkdir(dir, { recursive: true });
      for (const variant of ['erste', 'zweite']) {
        const source = (await readFile(`${part}.component.ts`, 'utf8')).replace(own, 'Anders');
        await writeFile(join(dir, `${variant}.component.ts`), source);
        await writeFile(join(dir, `${variant}.html`), `${await readFile(`${part}.html`, 'utf8')}<i> ${variant}</i>`);
        await writeFile(join(dir, `${variant}.css`), await readFile(`${part}.css`, 'utf8'));
      }
      for (const variant of ['erste', 'zweite']) {
        const meta = { name: variant, why: 'Weil.', recommended: variant === 'erste' };
        await writeFile(join(dir, `${variant}.json`), JSON.stringify(meta));
      }
      const wanted = ['erste', 'zweite'].flatMap((variant) =>
        BOTH.map((device) => ({
          id: `component:${id}:r1:${variant}:${device}`,
          text: `${first} ${variant}`,
          note: null,
        })),
      );
      let last = null;
      await waitFor(
        async () => {
          last = (await framesShown(canvas)).filter((frame) => frame.id.includes(':r1:'));

          return JSON.stringify(last) === JSON.stringify(wanted);
        },
        'the variants',
        60_000,
      ).catch(async () => {
        await shot(`component-page-${id}-round-error`);
        assert.deepEqual(last, wanted);
      });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      assert.equal(await input.inputValue(), own);
      await page.getByRole('button', { name: 'Einpassen' }).click();
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await shot(`component-page-${id}-round-fitted`);
      await page.evaluate((wantedId) => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        const frame = view
          .layoutAt()(1)
          .frames.find((one) => one.id === wantedId);
        view.scale.set(1);
        view.tx.set(40 - frame.x);
        view.ty.set(60 - frame.y);
      }, wanted[0].id);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await shot(`component-page-${id}-round-100`);
    },
  );

  test(`${name}: with every place closed each use is drawn itself`, { timeout: 300_000 }, async (t) => {
    const { canvas, pick, shot } = await openProduct(t, {
      ...files,
      [`pages/${pageId}/content.css`]: '.halt { display: none; }',
    });
    await pick(row);
    await expectDrawn(canvas, [first, words]);
    await shot(`component-page-${id}-closed`);
  });

  test(
    `${name}: a use in a branch not taken and in a row not there shows something real`,
    { timeout: 300_000 },
    async (t) => {
      const place = (value) => `<${tag} studio-component-${id} ${value}></${tag}>`;
      const { canvas, pick, shot } = await openProduct(t, {
        ...files,
        'data/orte.json': JSON.stringify({
          name: 'Orte',
          fields: { id: 'Kennung', lage: 'Lage' },
          rows: [{ id: 'a', lage: 'Am Hafen' }],
        }),
        'pages/start/page.html': `<main data-section="alles" data-name="Alles"><h1>Alles</h1>
@if (gewaehlt(); as eins) { ${place(`[${field}]="eins.wort + ' ab acht'"`)} }
@if (gewaehlt()) { ${place(`[${field}]="gewaehlt().ende"`)} }
@switch (stand()) { @case ('zu') { ${place(`${field}="Zugemacht"`)} } @default { <i>offen</i> } }
@for (one of leer(); track one.id) { ${place(`[${field}]="one.lage"`)} }
@for (one of nirgends(); track one.id) { ${place(`[${field}]="one.unbekannt.lang + '!'"`)} }</main>`,
        'pages/start/page.component.ts': `import { signal } from '@angular/core';
export class Seite {
  gewaehlt = signal<{ wort: string; ende: string } | null>(null);
  alle = [{ wort: 'Freitag', ende: 'Bis zehn' }];
  stand = signal('auf');
  leer = signal<{ id: string; lage: string }[]>([]);
  nirgends = signal<{ id: string; unbekannt: { lang: string } }[]>([]);
}`,
      });
      await pick(row);
      await expectDrawn(canvas, ['Freitag ab acht', 'Bis zehn', 'Zugemacht', 'Am Hafen', words]);
      await shot(`component-page-${id}-branches`);
    },
  );
}
