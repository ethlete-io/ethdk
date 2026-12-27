import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const partOf = (id, { html, inputs }) => ({
  [`components/${id}/${id}.json`]: JSON.stringify({ name: 'Zeile', page: 'start' }),
  [`components/${id}/${id}.html`]: html,
  [`components/${id}/${id}.css`]: '',
  [`components/${id}/${id}.component.ts`]: `export class Zeile { ${inputs} }`,
});
const pageOf = (markup, members) => ({
  'pages/start/page.html': `<section data-section="liste" data-name="Liste" style="display: grid; gap: 16px; padding: 24px; justify-items: start">${markup}</section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': `export class Seite { ${members} }`,
});

const PRODUCTS = {
  tischlerei: {
    files: {
      ...pageOf(
        `@for (one of arbeiten; track one.titel; let index = $index) {
          <div studio-component-zeile [titel]="one.titel" [holz]="one.holz" [masse]="one.masse" [platz]="index + 1"></div>
          <button et-button type="button" [size]="one.groesse" [variant]="one.art">{{ one.titel }}</button>
        }`,
        `protected readonly arbeiten = [
          { titel: 'Esstisch', holz: 'Eiche', masse: ['200', '90'], groesse: 'sm', art: 'outline' },
          { titel: 'Regal', holz: 'Esche', masse: ['80'], groesse: 'lg', art: 'filled' },
          { titel: 'Bank', holz: undefined, masse: [], groesse: 'xs', art: 'outline' },
        ];`,
      ),
      ...partOf('zeile', {
        html: '<b>{{ titel() }}</b> {{ holz() }} <i>{{ masse().join("x") }}</i>, <u>{{ platz() }}</u>',
        inputs: "titel = input(''); holz = input<string>(); masse = input<string[]>([]); platz = input(0);",
      }),
    },
    names: ['Esstisch', 'Regal', 'Bank'],
    texts: ['Esstisch Eiche 200x90, 1', 'Regal Esche 80, 1', 'Bank , 1'],
    field: 'holz',
    mixed: 'Regal Ulme 80, 1',
    isSdkToo: true,
  },
  lagerleitstand: {
    files: {
      ...pageOf(
        `@for (halle of hallen; track halle.name) { @for (auftrag of halle.auftraege; track auftrag.nr) {
          @if (auftrag.nr) { <p studio-component-zeile [ort]="halle.name" [kunde]="auftrag.kunde" [nr]="auftrag.nr"></p> }
        } }`,
        `protected readonly hallen = [
          { name: 'Nord', auftraege: [{ nr: 71, kunde: 'Adler' }, { nr: 72, kunde: 'Adler' }] },
          { name: 'Süd', auftraege: [{ nr: 80, kunde: 'Brandt' }] },
        ];`,
      ),
      ...partOf('zeile', {
        html: '{{ ort() }} <b>{{ kunde() }}</b> {{ nr() }}',
        inputs: "ort = input(''); kunde = input(''); nr = input(0);",
      }),
    },
    names: ['Adler · 71', 'Adler · 72'],
    texts: ['Nord Adler 71', 'Nord Adler 72'],
    field: 'kunde',
    mixed: 'Nord Ulme 72',
  },
};

for (const [name, { files, names, texts, field, mixed, isSdkToo }] of Object.entries(PRODUCTS)) {
  test(`${name}: "Eintrag" fills every input the place binds to one row, single fields stay free`, async (t) => {
    const { page, canvas, pick, shot } = await openProduct(t, files);
    const inputs = page.locator('[data-section-stack="eingaben"]');
    const entry = inputs.locator('[data-input-entry] et-select');
    const drawn = () =>
      canvas()
        .locator('[data-frame-box] [data-studio-alone]')
        .evaluateAll((all) => all.map((one) => one.textContent.replace(/\s+/gu, ' ').trim()));
    const shows = async (text) => {
      let last;
      await waitFor(async () => (last = await drawn()).length > 0 && last.every((one) => one === text), text).catch(
        () => assert.deepEqual(last, [text]),
      );
    };
    const isChosen = (text) => waitFor(async () => (await entry.innerText()).trim() === text, `chosen: ${text}`);
    const options = page.locator('et-select-option').filter({ visible: true });
    const choose = async (text) => {
      await entry.click();
      await options.filter({ hasText: text }).click();
    };
    await pick('Zeile');
    await shows(texts[0]);
    await isChosen(names[0]);
    await shot(`${name}-closed`);
    await entry.click();
    await waitFor(async () => (await options.count()) === names.length, 'the entries');
    assert.deepEqual(
      (await options.allInnerTexts()).map((text) => text.trim()),
      names,
    );
    await shot(`${name}-open`);
    await page.keyboard.press('Escape');
    for (const at of [...names.keys()].reverse()) {
      await choose(names[at]);
      await shows(texts[at]);
      await isChosen(names[at]);
    }
    await choose(names[1]);
    await shows(texts[1]);
    await shot(`${name}-chosen`);
    await inputs.locator(`[data-input-field="${field}"] input`).fill('Ulme');
    await shows(mixed);
    await isChosen('');
    await shot(`${name}-by-hand`);
    await choose(names[1]);
    await shows(texts[1]);
    await inputs.getByRole('button', { name: 'Zurücksetzen' }).click();
    await shows(texts[0]);
    await isChosen(names[0]);
    if (!isSdkToo) return;
    await pick('Button');
    await waitFor(async () => (await entry.count()) === 1, 'the choice of an SDK component');
    // Ordering: the component opened before stays in the canvas until the next one is drawn, so its size may still be read.
    const sizeOf = (text) =>
      canvas()
        .locator('body')
        .evaluate((body, wanted) => {
          const all = [...body.querySelectorAll('[data-frame-box] [data-studio-alone]')];
          const isDrawn = all.every((one) => one.textContent.trim() === wanted && one.getBoundingClientRect().height);

          return isDrawn && all.length ? Math.min(...all.map((one) => one.offsetHeight)) : null;
        }, text);
    const start = await waitFor(() => sizeOf(names[0]), 'the SDK component alone');
    await choose('Regal');
    await waitFor(async () => (await sizeOf(names[0])) > start, 'the size of the entry');
    await isChosen('Regal');
    await shot(`${name}-sdk`);
  });
}
