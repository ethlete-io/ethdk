import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const productOf = ({ markup, inputs, html, drawings }) => ({
  'pages/start/page.html': `<section data-section="liste" data-name="Liste" style="padding: 24px">${markup}</section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  'components/zeile/zeile.json': JSON.stringify({ name: 'Zeile', page: 'start' }),
  'components/zeile/zeile.html': html,
  'components/zeile/zeile.css': '',
  'components/zeile/zeile.component.ts': `export class Zeile { ${inputs} }`,
  ...(drawings && { 'components/zeile/zeile.drawings.html': drawings }),
});

const PRODUCTS = {
  tischlerei: {
    files: productOf({
      markup: '<div studio-component-zeile titel="Esstisch"></div>',
      html: '<b>{{ titel().trim() }}</b> {{ holz() }}',
      inputs: "titel = input(''); holz = input('Eiche');",
      drawings: `<div data-drawing="Langer Titel" style="width: 180px"><div studio-component-zeile titel="Ausziehbarer Esstisch"></div></div>
<div data-drawing="Auf Stein" style="padding: 32px; background: #ddd; color: #111"><div studio-component-zeile titel="Bank"></div></div>
<div studio-component-zeile data-drawing="Allein" titel="Regal"></div>`,
    }),
    drawn: [
      ['Langer Titel', 'Ausziehbarer Esstisch Eiche'],
      ['Auf Stein', 'Bank Eiche'],
      ['Allein', 'Regal Eiche'],
    ],
    broken: ['titel="Regal"', '[titel]="$any(null)"'],
    fields: { titel: 'Ausziehbarer Esstisch', holz: 'Eiche' },
    change: ['holz', 'Ulme'],
    tried: 'Ausziehbarer Esstisch Ulme',
  },
  lagerleitstand: {
    files: productOf({
      markup: '<div style="height: 90px"><p studio-component-zeile [nr]="71" style="height: 100%"></p></div>',
      html: 'Auftrag {{ nr().toFixed(0) }}',
      inputs: 'nr = input.required<number>();',
      drawings: `<div data-drawing="In Halle Nord" style="height: 240px; width: 300px"><p studio-component-zeile [nr]="80" style="height: 100%"></p></div>
<div data-drawing="Kaputt"><p studio-component-zeile [nr]="$any(null)"></p></div>
<div data-drawing="Leer"><p studio-component-zeile [nr]="0"></p></div>`,
    }),
    drawn: [
      ['In Halle Nord', 'Auftrag 80'],
      ['Kaputt', null],
      ['Leer', 'Auftrag 0'],
    ],
    broken: ['[nr]="0"', '[nr]="$any(null)"'],
    fields: { nr: '80' },
    change: ['nr', '95'],
    tried: 'Auftrag 95',
    height: 240,
  },
};

for (const [name, { files, drawn, broken, fields, change, tried, height }] of Object.entries(PRODUCTS)) {
  test(`${name}: an opened component shows the drawings of its file, by name and in order`, async (t) => {
    const { page, product, canvas, pick, framesOf, shot } = await openProduct(t, files);
    const read = () =>
      canvas()
        .locator('et-design-component-site[data-frame-id^="drawing-"]')
        .evaluateAll((all) =>
          all.map((site) => {
            const alone = site.querySelector('[data-studio-alone]');

            return {
              error: site.querySelector('[data-design-error]')?.textContent ?? null,
              text: site.querySelector('[data-design-error]')
                ? null
                : (alone?.textContent.replace(/\s+/gu, ' ').trim() ?? ''),
              height: alone?.offsetHeight ?? 0,
            };
          }),
        );
    const shows = async (texts) => {
      let last;
      const textsOf = () => last.map(({ text }) => text);
      await waitFor(async () => {
        last = await read();

        return JSON.stringify(textsOf()) === JSON.stringify(texts);
      }, 'the drawings').catch(() => assert.deepEqual(textsOf(), texts, last.map(({ error }) => error).join('\n')));
    };
    await pick('Zeile');
    await shows(drawn.map(([, text]) => text));
    for (const [title] of drawn) {
      await waitFor(async () => (await page.getByText(title, { exact: true }).count()) > 0, `the name ${title}`);
    }
    await shot(`${name}-drawings`);
    if (height) assert.equal((await read())[0].height, height);
    const texts = drawn.map(([, text]) => text);
    const field = (key) => page.locator(`[data-section-stack="eingaben"] [data-input-field="${key}"] input`);
    for (const [key, value] of Object.entries(fields)) {
      await waitFor(async () => (await field(key).inputValue()) === value, `${key} of the first drawing`);
    }
    const names = () =>
      page.locator('[data-chip] [role="button"]').evaluateAll((all) =>
        all.map((name) => {
          const { left, right, top } = name.getBoundingClientRect();

          return { text: name.textContent.trim(), left, right, top, isCut: name.scrollWidth > name.clientWidth };
        }),
      );
    const namesAreReadable = async (at) => {
      await page.waitForTimeout(400);
      const shown = await names();
      const frames = await framesOf();
      const offset = await page.locator('iframe[title="Canvas"]').evaluate((one) => one.getBoundingClientRect().left);
      assert.deepEqual(
        shown.map(({ text, isCut }) => [text, isCut]),
        drawn.map(([text]) => [text, false]),
        at,
      );
      for (const [index, { text, left, right, top }] of shown.entries()) {
        const next = shown[index + 1];
        assert.ok(Math.abs(frames[index].box.left + offset - left) < 3, `${text} stands over its drawing, ${at}`);
        if (next?.top === top) assert.ok(right < next.left, `${text} ends before the next name, ${at}`);
      }
    };
    const zoom = async (name, times) => {
      for (let time = 0; time < times; time++) await page.getByRole('button', { name, exact: true }).click();
    };
    await namesAreReadable('fitted');
    await zoom('Verkleinern', 3);
    await namesAreReadable('zoomed out');
    await zoom('Vergrößern', 6);
    await namesAreReadable('zoomed in');
    await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
    await field(change[0]).fill(change[1]);
    await shows([tried, ...texts.slice(1)]);
    await shot(`${name}-tried`);
    const component = join(product, 'components/zeile');
    const template = files['components/zeile/zeile.drawings.html'];
    const generated = async () =>
      (await readdir(join(component, 'drawings'))).filter((name) => !/-level-\d+$/u.test(name)).length;
    const step = (name) =>
      page.locator('[data-canvas-header]').getByRole('button', { name, exact: true }).click({ timeout: 30_000 });
    await writeFile(join(component, 'zeile.drawings.html'), template.split('\n').slice(1).join('\n'));
    await shows(texts.slice(1));
    assert.equal(await generated(), 2);
    await step('Rückgängig');
    await shows(texts);
    assert.equal(await generated(), 3);
    await step('Wiederholen');
    await shows(texts.slice(1));
    assert.equal(await generated(), 2);
    await step('Rückgängig');
    await shows(texts);
    await writeFile(join(component, 'zeile.drawings.html'), template.replace(...broken));
    await shows([...texts.slice(0, -1), null]);
    await writeFile(join(component, 'zeile.drawings.html'), template);
    await shows(texts);
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
    await namesAreReadable('at 1024 px');
    await shot(`${name}-1024`);
  });
}

const WIDTHS = {
  'craftsman, its own markup': {
    html: '<b>{{ titel() }}</b><i>breit</i>',
    css: ':host { display: block; padding-left: 10vw; } i { display: none; } @media (min-width: 700px) { i { display: inline; } }',
  },
  'control room, with SDK components': {
    html: '<button et-button type="button">{{ titel() }}</button><i>breit</i>',
    css: ':host { display: flex; padding-left: 10vw; } i { display: none; } @media (min-width: 700px) { i { display: block; } }',
  },
};

for (const [name, { html, css }] of Object.entries(WIDTHS)) {
  test(`${name}: a drawing is seen on the screen it names, never on one as wide as its own element`, async (t) => {
    const files = {
      ...productOf({
        markup: '<div studio-component-zeile titel="Platz"></div>',
        html,
        inputs: "titel = input('');",
        drawings: `<div data-drawing="Eng" data-screen-width="320"><div studio-component-zeile titel="Eng"></div></div>
<div data-drawing="Weit" data-screen-width="800"><div studio-component-zeile titel="Weit"></div></div>
<div data-drawing="Passend" style="width: 320px"><div studio-component-zeile titel="Passend"></div></div>
<div data-drawing="Frei"><div studio-component-zeile titel="Frei"></div></div>`,
      }),
      'components/zeile/zeile.css': css,
    };
    const { canvas, pick, shot } = await openProduct(t, files);
    await pick('Zeile');
    const read = () =>
      canvas()
        .locator('et-design-component-site[data-frame-id^="drawing-"] [data-studio-alone]')
        .evaluateAll((all) =>
          all.map((one) => {
            const component = one.querySelector('[studio-component-zeile]');

            return [
              one.dataset.drawing,
              getComputedStyle(component.querySelector('i')).display !== 'none',
              Math.round(parseFloat(getComputedStyle(component).paddingLeft)),
            ];
          }),
        );
    const wanted = [
      ['Eng', false, 32],
      ['Weit', true, 80],
      ['Passend', true, 128],
      ['Frei', true, 128],
    ];
    let last;
    await waitFor(async () => JSON.stringify((last = await read())) === JSON.stringify(wanted), 'the widths').catch(
      () => assert.deepEqual(last, wanted),
    );
    await shot(`widths-${name.split(',')[0].replace(' ', '-')}`);
  });
}

const PLACE_WIDTHS = {
  shop: {
    files: productOf({
      markup: '<article studio-component-zeile titel="Huila" [neu]="false"></article>',
      inputs: 'titel = input.required<string>(); neu = input(false);',
      html: '<div class="innen"><b>{{ titel() }}</b><p>Aus Hochlagen, langsam geröstet</p>@if (neu()) {<i>Neu</i>}</div>',
      drawings: `<div data-drawing="Nebeneinander" style="width: 720px"><article studio-component-zeile titel="Huila"></article></div>
<div data-drawing="Untereinander" style="width: 260px"><article studio-component-zeile titel="Huila"></article></div>`,
    }),
    css: ':host { display: block; container-type: inline-size; } .innen { display: flex; gap: 24px; padding: 24px; background: rgb(226, 206, 170); color: rgb(38, 30, 24); } @container (max-width: 400px) { .innen { flex-direction: column; } }',
    drawn: [
      ['Nebeneinander', 720, 'row'],
      ['Untereinander', 260, 'column'],
    ],
  },
  'control room': {
    files: productOf({
      markup: '<button type="button" studio-component-zeile [nr]="71"></button>',
      inputs: 'nr = input.required<number>();',
      html: '<span class="innen"><strong>Auftrag {{ nr() }}</strong><small>Halle Nord, Tor 4</small></span>',
      drawings: `<div data-drawing="Eine Zeile" data-screen-width="900"><button type="button" studio-component-zeile [nr]="71"></button></div>
<div data-drawing="Zwei Zeilen" data-screen-width="340"><button type="button" studio-component-zeile [nr]="71"></button></div>`,
    }),
    css: ':host { display: block; width: 100%; padding: 16px; background: rgb(20, 40, 90); color: white; } .innen { display: flex; flex-direction: column; gap: 8px; } @media (min-width: 600px) { .innen { flex-direction: row; } }',
    drawn: [
      ['Eine Zeile', 900, 'row'],
      ['Zwei Zeilen', 340, 'column'],
    ],
  },
};

for (const [name, { files, css, drawn }] of Object.entries(PLACE_WIDTHS)) {
  test(`${name}: a drawing at a second width stands beside the usual one, each at its own width`, async (t) => {
    const { page, canvas, pick, shot } = await openProduct(t, { ...files, 'components/zeile/zeile.css': css });
    await pick('Zeile');
    const read = () =>
      canvas()
        .locator('et-design-component-site[data-frame-id^="drawing-"] [data-studio-alone]:not([data-drawing=""])')
        .evaluateAll((all) =>
          all.map((one) => [
            one.dataset.drawing,
            one.querySelector('[studio-component-zeile]').offsetWidth,
            getComputedStyle(one.querySelector('.innen')).flexDirection,
          ]),
        );
    let last;
    await waitFor(async () => JSON.stringify((last = await read())) === JSON.stringify(drawn), 'both widths').catch(
      () => assert.deepEqual(last, drawn),
    );
    for (const [title] of drawn) await page.getByText(title, { exact: true }).first().waitFor();
    await page.waitForTimeout(400);
    const [one, other] = await canvas()
      .locator('et-design-component-site[data-frame-id^="drawing-"] [data-studio-alone]:not([data-drawing=""])')
      .evaluateAll((all) =>
        all.map((drawing) => {
          const { left, right, top, bottom } = drawing.getBoundingClientRect();

          return {
            left,
            right,
            top,
            bottom,
            isInView: left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight,
          };
        }),
      );
    assert.ok(one.isInView && other.isInView, JSON.stringify([one, other]));
    assert.ok(one.right <= other.left || one.bottom <= other.top, 'the drawings stand apart');
    await shot(`part-widths-${name.replace(' ', '-')}`);
  });
}

const NARROW = {
  shop: {
    around: [
      '<ul data-drawing="Normal" data-screen-width="768" style="margin: 0; padding: 8px; list-style: none; background: rgb(38, 30, 24)">',
      '</ul>',
    ],
    use: '<li studio-component-zeile style="width: 200px"></li>',
    css: ':host { display: block; box-sizing: border-box; height: 120px; padding-left: 10vw; background: rgb(226, 206, 170); } i { display: none; } @media (min-width: 768px) { i { display: inline; } }',
  },
  'control room': {
    around: [
      '<div data-drawing="Normal" data-screen-width="1000" style="display: flex; justify-content: center">',
      '</div>',
    ],
    use: '<button type="button" studio-component-zeile></button>',
    css: ':host { width: 160px; box-sizing: border-box; padding: 16px 0 16px 10vw; border: 0; background: rgb(20, 40, 90); color: white; } i { display: none; } @media (min-width: 900px) { i { display: block; } }',
  },
};

for (const [name, { around, use, css }] of Object.entries(NARROW)) {
  test(`${name}: a narrow component on a wide screen has a small frame with four equal margins`, async (t) => {
    const { canvas, pick, shot } = await openProduct(t, {
      ...productOf({ markup: use, html: '<b>A</b><i>breit</i>', inputs: '', drawings: around.join(use) }),
      'components/zeile/zeile.css': css,
    });
    await pick('Zeile');
    const read = () =>
      canvas()
        .locator('[data-frame-box^="drawing-"]')
        .first()
        .evaluate((frame) => {
          const component = frame.querySelector('[data-studio-alone] [studio-component-zeile]');
          const [outer, inner] = [frame, component].map((one) => one.getBoundingClientRect());
          const scale = inner.width / component.offsetWidth;
          const border = frame.clientLeft;

          return {
            margins: [
              inner.left - outer.left,
              inner.top - outer.top,
              outer.right - inner.right,
              outer.bottom - inner.bottom,
            ].map((margin) => Math.round(margin / scale - border)),
            isWide: getComputedStyle(component.querySelector('i')).display !== 'none',
            vw: Math.round(parseFloat(getComputedStyle(component).paddingLeft) * 10),
          };
        });
    const wanted = { margins: [24, 24, 24, 24], isWide: true, vw: name === 'shop' ? 768 : 1000 };
    let last;
    await waitFor(async () => JSON.stringify((last = await read())) === JSON.stringify(wanted), 'the frame').catch(() =>
      assert.deepEqual(last, wanted),
    );
    await shot(`narrow-${name.replace(' ', '-')}`);
  });
}
