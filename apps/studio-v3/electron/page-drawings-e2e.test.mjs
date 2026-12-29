import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { BOTH, element, openProduct, squeezed } from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const PAGE = 'pages/start/page';
const PRODUCTS = {
  tischlerei: {
    files: {
      [`${PAGE}.html`]: `<header data-section="kopf" data-name="Kopf"><h1>Holz nach Maß</h1></header>
<section studio-element-anfrage data-section="anfrage" data-name="Anfrage" [ort]="ort()"></section>
@if (gesendet()) {<p data-section="dank" data-name="Dank">Danke, bis bald</p>}`,
      [`${PAGE}.css`]: 'body { background: rgb(250, 244, 232); color: rgb(38, 30, 24); } h1, p { padding: 24px; }',
      [`${PAGE}.component.ts`]:
        "export class Seite { protected gesendet = signal(false); protected ort = signal('Werkstatt'); }",
      ...element('anfrage', {
        name: 'Anfrage',
        tag: 'section',
        html: '<p>{{ ort() }}: {{ holz() }}</p>@if (offen()) {<p>Tiefe in cm</p>}<button id="masse" type="button" (click)="offen.set(true)">Angaben</button>',
        css: ':host { display: block; padding: 32px; font-size: 24px; background: rgb(226, 206, 170); }',
        source:
          "export class Anfrage { public ort = input.required<string>(); protected holz = signal('Eiche'); protected offen = signal(false); }",
      }),
      [`${PAGE}.drawings.html`]: `<page data-drawing="Gesendet" [gesendet]="true" [ort]="'Hof'"></page>
<page data-drawing="Esche, offen" data-press="masse"><section studio-element-anfrage [holz]="'Esche'"></section></page>`,
    },
    drawn: {
      page: 'Holz nach Maß Werkstatt: Eiche Angaben',
      gesendet: 'Holz nach Maß Hof: Eiche Angaben Danke, bis bald',
      'esche-offen': 'Holz nach Maß Werkstatt: Esche Tiefe in cm Angaben',
    },
    names: ['Gesendet', 'Esche, offen'],
    outlined: {
      last: ['Holz nach Maß Werkstatt: Esche', 'Möbel nach Maß Werkstatt: Esche'],
      rows: [
        'Kopf',
        'Holz nach Maß',
        'Anfrage',
        'Werkstatt: Eiche',
        'Angaben',
        'Tiefe in cm',
        'Dank',
        'Danke, bis bald',
      ],
      changed: ['Holz nach Maß', 'Möbel nach Maß'],
    },
    markup: ['Holz nach', 'Möbel nach', 'Holz nach', 'Möbel nach'],
    source: ['elements/anfrage/anfrage.component.ts', "signal('Eiche')", "signal('Buche')", 'Eiche', 'Buche'],
    broken: ['[gesendet]="true"', '[verschickt]="true"', 'gesendet', 'verschickt'],
  },
  lagerleitstand: {
    files: {
      [`${PAGE}.html`]: `<main data-section="halle" data-name="Halle"><h2>Halle {{ halle() }}</h2>@for (tor of tore(); track tor) {<div>Tor {{ tor }}</div>} @empty {<div>Kein Tor frei</div>}</main>
<footer studio-element-schicht data-section="schicht" data-name="Schicht"></footer>`,
      [`${PAGE}.css`]:
        'body { background: rgb(16, 22, 30); color: rgb(220, 230, 240); } main { padding: 32px; } h2 { font-size: 32px; }',
      [`${PAGE}.component.ts`]:
        "export class Seite { protected halle = signal('Nord'); protected tore = signal([1, 2]); }",
      ...element('schicht', {
        name: 'Schicht',
        tag: 'footer',
        html: 'Schicht {{ name() }}',
        css: ':host { display: block; padding: 32px; background: rgb(40, 60, 80); }',
        source: "export class Schicht { protected name = signal('früh'); }",
      }),
      [`${PAGE}.drawings.html`]: `<page data-drawing="Nichts frei" [tore]="[]"></page>
<page data-drawing="Süd, nachts" [halle]="'Süd'"><footer studio-element-schicht [name]="'nachts'"></footer></page>`,
    },
    drawn: {
      page: 'Halle Nord Tor 1 Tor 2 Schicht früh',
      'nichts-frei': 'Halle Nord Kein Tor frei Schicht früh',
      'sued-nachts': 'Halle Süd Tor 1 Tor 2 Schicht nachts',
    },
    names: ['Nichts frei', 'Süd, nachts'],
    outlined: {
      last: ['Halle Süd', 'Lager Süd'],
      rows: ['Halle', 'Halle Nord', 'Tor 1', 'Tor 2', 'Kein Tor frei', 'Schicht', 'Schicht früh'],
      changed: ['Halle Nord', 'Lager Nord'],
    },
    markup: ['Halle {{', 'Lager {{', 'Halle', 'Lager'],
    source: [`${PAGE}.component.ts`, 'signal([1, 2])', 'signal([1, 3])', 'Tor 2', 'Tor 3'],
    broken: ['[tore]="[]"', '[rampen]="[]"', 'nichts-frei', 'rampen'],
  },
};

const [TISCHLEREI, LAGER] = [PRODUCTS.tischlerei.files, PRODUCTS.lagerleitstand.files];
/** Parts that take what a drawing sets as `input()`: one the page binds itself, one it leaves at its default. */
const WITH_INPUTS = {
  tischlerei: {
    files: {
      ...TISCHLEREI,
      'elements/anfrage/anfrage.component.ts':
        "export class Anfrage { public ort = input.required<string>(); public holz = input('Eiche'); protected offen = signal(false); }",
      [`${PAGE}.drawings.html`]: `<page data-drawing="Hof"><section studio-element-anfrage [ort]="'Hof'"></section></page>
<page data-drawing="Esche" data-press="masse"><section studio-element-anfrage [holz]="'Esche'"></section></page>`,
    },
    drawn: {
      page: 'Holz nach Maß Werkstatt: Eiche Angaben',
      hof: 'Holz nach Maß Hof: Eiche Angaben',
      esche: 'Holz nach Maß Werkstatt: Esche Tiefe in cm Angaben',
    },
  },
  lagerleitstand: {
    files: {
      ...LAGER,
      [`${PAGE}.html`]: LAGER[`${PAGE}.html`].replace('data-name="Schicht"', '$& [halle]="halle()"'),
      'elements/schicht/schicht.html': 'Schicht {{ name() }} in {{ halle() }}, {{ leute() }} Leute',
      'elements/schicht/schicht.component.ts':
        "export class Schicht { public halle = input.required<string>(); public name = input('früh'); public leute = input(4, { transform: (zahl: number) => zahl * 2 }); }",
      [`${PAGE}.drawings.html`]: `<page data-drawing="Anderswo"><footer studio-element-schicht [halle]="'West'"></footer></page>
<page data-drawing="Nachts" [halle]="'Süd'"><footer studio-element-schicht [name]="'nachts'" [leute]="0"></footer></page>`,
    },
    drawn: {
      page: 'Halle Nord Tor 1 Tor 2 Schicht früh in Nord, 4 Leute',
      anderswo: 'Halle Nord Tor 1 Tor 2 Schicht früh in West, 4 Leute',
      nachts: 'Halle Süd Tor 1 Tor 2 Schicht nachts in Süd, 0 Leute',
    },
  },
};

const fakeAgent = fileURLToPath(new URL('../e2e/fake-agent.mjs', import.meta.url));

const agentOf = async (t, scriptOf) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-page-drawings-agent-'));
  const [bin, script, log] = ['bin', 'script.json', 'turns.log'].map((name) => join(dir, name));
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${fakeAgent}" "$@"\n`);
  await chmod(join(bin, 'claude'), 0o755);
  await writeFile(script, JSON.stringify(scriptOf((gate) => join(dir, gate))));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    FAKE_AGENT_PROJECT: dir,
    FAKE_AGENT_SCRIPT: script,
    FAKE_AGENT_TURN_LOG: log,
    STUDIO_V3_RECORD: '',
  });
  t.after(async () => {
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
  });

  return { turns: () => readFile(log, 'utf8').catch(() => '') };
};

const pagesOf = ({ page, canvas }) => {
  const pages = page.locator('et-tree[aria-label="Seiten"]');
  const labels = async () => (await pages.locator('.et-tree-node-label').allInnerTexts()).map(squeezed);
  const marked = async () =>
    (await pages.locator('[aria-selected="true"] .et-tree-node-label').allInnerTexts()).map(squeezed).join();
  const row = (label) => pages.locator('.et-tree-node-label').filter({ hasText: label });
  const unfold = async (label) => {
    await pages
      .locator('[role="treeitem"]')
      .filter({ has: page.getByText(label, { exact: true }) })
      .focus();
    await page.keyboard.press('ArrowRight');
  };
  const frames = () =>
    canvas()
      .locator('[data-frame-box]')
      .evaluateAll((boxes) => boxes.map((box) => box.dataset.frameBox).sort());
  const are = async (read, wanted, what) => {
    let last;
    await waitFor(async () => JSON.stringify((last = await read())) === JSON.stringify(wanted), what, 30_000).catch(
      () => assert.deepEqual(last, wanted, what),
    );
  };

  return { labels, marked, row, unfold, frames, are };
};

const isInView = async ({ page, canvas }, frameId) => {
  const chip = await page.locator(`[data-chip="${frameId}"]`).boundingBox();
  const shown = await (await canvas().frameElement()).boundingBox();

  return !!chip && !!shown && chip.y >= shown.y && chip.y < shown.y + shown.height / 4;
};

for (const [name, { files, drawn, names, outlined, markup, source, broken }] of Object.entries(PRODUCTS)) {
  test(`${name}: the page stands in each of its conditions below itself and takes every change`, async (t) => {
    const { page, product, canvas, shot } = await openProduct(t, files);
    const idOf = (id, device) => (id === 'page' ? `page:${device}` : `page-drawing-${id}:${device}`);
    const textsNow = async () => {
      const shown = await canvas()
        .locator('et-design-component-site[data-frame-id]')
        .evaluateAll((sites) =>
          sites.map((site) => {
            const error = site.querySelector('[data-design-error]')?.textContent;

            return [
              site.dataset.frameId,
              error ? `Fehler: ${error}` : (site.querySelector('[data-design-host]')?.innerText ?? ''),
            ];
          }),
        );

      return Object.fromEntries(shown.map(([id, text]) => [id, squeezed(text)]));
    };
    const stands = async (texts, what) => {
      const wanted = Object.fromEntries(
        Object.entries(texts).flatMap(([id, text]) => BOTH.map((device) => [idOf(id, device), text])),
      );
      let last = {};
      const isThere = async () => {
        last = await textsNow();

        return Object.entries(wanted).every(([id, text]) => last[id] === text);
      };
      await waitFor(isThere, what, 60_000).catch(() => assert.deepEqual(last, wanted, what));
    };
    const edit = async (file, [from, to]) => {
      const text = await readFile(join(product, file), 'utf8');
      assert.ok(text.includes(from), `${file}: ${from}`);
      await writeFile(join(product, file), text.replace(from, to));
    };
    const changed = (texts, [from, to]) =>
      Object.fromEntries(Object.entries(texts).map(([id, text]) => [id, text.replace(from, to)]));

    await stands(drawn, 'the conditions');
    const tops = await Promise.all(
      Object.keys(drawn).map((id) =>
        canvas()
          .locator(`[data-frame-box="${idOf(id, 'desktop')}"]`)
          .evaluate((box) => box.getBoundingClientRect().top),
      ),
    );
    assert.deepEqual(
      tops,
      [...new Set(tops)].sort((a, b) => a - b),
      'below each other, in order',
    );
    for (const one of names) assert.ok(await page.getByText(one, { exact: true }).first().isVisible(), one);
    await shot(`page-drawings-${name}`);

    await edit(`${PAGE}.html`, markup.slice(0, 2));
    const relabelled = changed(drawn, markup.slice(2));
    await stands(relabelled, 'after the markup');
    await edit(source[0], source.slice(1, 3));
    const rewritten = changed(relabelled, source.slice(3));
    await stands(rewritten, 'after the class');

    const [good, bad, id, member] = broken;
    await edit(`${PAGE}.drawings.html`, [good, bad]);
    await stands({ ...rewritten, [id]: `Fehler: Nicht zu setzen: ${member} (Seite)` }, 'an unknown member');
  });

  test(`${name}: a condition is opened on the left and runs in the prototype`, async (t) => {
    const { page, product, canvas, shot } = await openProduct(t, files);
    const [, second] = names;
    const id = Object.keys(drawn)[2];
    const pages = page.locator('et-tree[aria-label="Seiten"]');
    const marked = () => pages.locator('[aria-selected="true"] .et-tree-node-label').allInnerTexts();
    const labels = async () => (await pages.locator('.et-tree-node-label').allInnerTexts()).map(squeezed);
    const isMarked = (label) => async () => (await marked()).map(squeezed).join() === label;
    const frame = canvas().locator(`[data-frame-box="page-drawing-${id}:desktop"]`);
    await waitFor(() => frame.locator('[data-ready]').count(), 'the frames', 60_000);
    const [before] = await labels();
    await pages.locator('[aria-expanded="false"]').first().focus();
    await page.keyboard.press('ArrowRight');
    await waitFor(async () => (await labels()).length === 3, 'the page unfolds', 20_000);
    assert.deepEqual(await labels(), [before, ...names]);

    await pages.locator('.et-tree-node-label').filter({ hasText: second }).click();
    await waitFor(isMarked(second), 'the row is marked', 20_000);
    await waitFor(
      () => isInView({ page, canvas }, `page-drawing-${id}:desktop`),
      'its name and the top of its frame are in view',
      20_000,
    );
    await page.waitForTimeout(800);
    await shot(`page-drawings-row-${name}`);

    const button = page.getByRole('button', { name: 'Prototyp', exact: true });
    const screen = canvas().locator('[data-screen] [data-design-host]');
    const runs = async (text, what) => {
      let last = '';
      await waitFor(async () => (last = squeezed(await screen.innerText())) === text, what, 20_000).catch(() =>
        assert.equal(last, text, what),
      );
    };
    await button.click();
    await runs(drawn[id], 'the prototype starts in the condition');
    await page.getByRole('button', { name: 'Smartphone' }).click();
    await runs(drawn[id], 'also on the phone');
    await button.click();

    const file = join(product, `${PAGE}.drawings.html`);
    const text = await readFile(file, 'utf8');
    await writeFile(file, text.split('\n')[0]);
    await waitFor(async () => (await labels()).length === 2, 'no dead row', 20_000);
    await waitFor(isMarked(before), 'the page is marked', 20_000);
    await button.click();
    await runs(drawn.page, 'the prototype starts as the page');
  });

  test(`${name}: „Aufbau“ lists the page itself and what its conditions add, whichever was drawn last`, async (t) => {
    const { page, product, canvas, shot } = await openProduct(t, files);
    const { are } = pagesOf({ page, canvas });
    const outline = page.locator('et-tree[aria-label="Aufbau"]');
    const closed = outline.locator('.et-tree-node[aria-expanded="false"] .et-tree-node-chevron');
    const rows = async () => {
      // The tree may open a row by itself between the count and the click; the next read tries again.
      if (await closed.count())
        await closed
          .first()
          .click({ timeout: 1_000 })
          .catch(() => null);

      return (await outline.locator('.et-tree-node-label').allInnerTexts()).map(squeezed);
    };
    const last = canvas().locator(`[data-frame-id="page-drawing-${Object.keys(drawn)[2]}:phone"] [data-design-host]`);
    const isDrawn = (text) => async () =>
      (await last.count()) === 1 && squeezed(await last.innerText()).startsWith(text);
    await waitFor(isDrawn(outlined.last[0]), 'the last condition', 60_000);
    await page.waitForTimeout(1_500);
    await are(rows, outlined.rows, 'the rows of the page');
    await shot(`page-drawings-outline-${name}`);

    const [from, to] = markup;
    const [before, after] = outlined.changed;
    const text = await readFile(join(product, `${PAGE}.html`), 'utf8');
    await writeFile(join(product, `${PAGE}.html`), text.replace(from, to));
    await waitFor(isDrawn(outlined.last[1]), 'the change in the last condition', 60_000);
    await page.waitForTimeout(1_500);
    const changed = outlined.rows.map((row) => (row === before ? after : row));
    await are(rows, changed, 'the rows of the changed page');
  });

  test(`${name}: a section comes into view while a condition throws`, async (t) => {
    const path = `${PAGE}.drawings.html`;
    const [file, value, call, good, bad] =
      name === 'tischlerei'
        ? ['elements/anfrage/anfrage.html', '{{ ort() }}', '{{ ort().toUpperCase() }}', `[ort]="'Hof'"`, '[ort]="null"']
        : [`${PAGE}.html`, '{{ halle() }}', '{{ halle().toUpperCase() }}', '[tore]="[]"', '[halle]="null"'];
    assert.ok(files[file].includes(value) && files[path].includes(good));
    const { page, canvas, shot } = await openProduct(t, {
      ...files,
      [file]: files[file].replace(value, call),
      [path]: files[path].replace(good, bad),
    });
    const error = canvas().locator('[data-frame-id^="page-drawing-"] [data-design-error]');
    await waitFor(
      async () => (await error.count()) && (await error.first().textContent()).includes('toUpperCase'),
      'the condition shows its error',
      60_000,
    );
    const [, key] = Object.keys(files)
      .join()
      .match(/elements\/([a-z]+)/u);
    const sections = canvas().locator(`[data-frame-id^="page"] [data-section="${key}"]`);
    await sections.first().waitFor();
    const moveAway = () => {
      const view = window.ng.getComponent(document.querySelector('et-canvas'));
      if (view.fittedKey() !== view.fitKey()) return false;
      view.zoomBy(1);
      view.ty.set(-20_000);

      return true;
    };
    await waitFor(() => page.evaluate(moveAway), 'the view is fitted and moved away', 20_000);
    const isShown = async () => {
      const area = await page.locator('et-canvas').boundingBox();
      const boxes = await Promise.all((await sections.all()).map((section) => section.boundingBox()));

      return boxes.some((box) => box && box.y < area.y + area.height && box.y + box.height > area.y);
    };
    await waitFor(async () => !(await isShown()), 'the section is out of view', 10_000);
    await sectionRowsIn(page, JSON.parse(files[`elements/${key}/${key}.json`]).name)
      .first()
      .click();
    await waitFor(isShown, 'the section is in view', 15_000);
    await shot(`page-drawings-section-beside-error-${name}`);
  });

  test(`${name}: a condition of another page opens that page and stands in view`, async (t) => {
    const { page, canvas, shot } = await openProduct(t, {
      ...files,
      'pages/team/page.json': JSON.stringify({ free: true, name: 'Team', split: true }),
      'pages/team/content.html': '<section data-section="leute" data-name="Leute"><h1>{{ wort() }}</h1></section>',
      'pages/team/content.css': '',
      'pages/team/content.component.ts': "export class Seite { protected wort = signal('Alle da'); }",
      'pages/team/content.drawings.html': `<page data-drawing="Einer fehlt" [wort]="'Einer fehlt noch'"></page>
<page data-drawing="Niemand da" [wort]="'Heute frei'"></page>`,
    });
    const pages = page.locator('et-tree[aria-label="Seiten"]');
    const row = (label) => pages.locator('.et-tree-node-label').filter({ hasText: label });
    await waitFor(() => canvas().locator('[data-ready]').count(), 'the start page', 60_000);
    await pages
      .locator('[role="treeitem"]')
      .filter({ has: page.getByText('Team', { exact: true }) })
      .focus();
    await page.keyboard.press('ArrowRight');
    await waitFor(() => row('Niemand da').count(), 'the page unfolds', 20_000);
    const { labels, unfold, frames, are } = pagesOf({ page, canvas });
    await unfold('Startseite');
    const rows = ['Startseite', ...names, 'Team', 'Einer fehlt', 'Niemand da'];
    await are(labels, rows, 'each page holds its own conditions');
    const framesOf = (ids) =>
      ['page', ...ids.map((id) => `page-drawing-${id}`)]
        .flatMap((id) => BOTH.map((device) => `${id}:${device}`))
        .sort();
    await are(frames, framesOf(Object.keys(drawn).slice(1)), 'the frames of the start page');

    await row('Niemand da').click();
    await are(frames, framesOf(['einer-fehlt', 'niemand-da']), 'the frames of the other page');
    const site = canvas().locator('[data-frame-id="page-drawing-niemand-da:desktop"] [data-design-host]');
    await waitFor(
      async () => (await site.count()) && squeezed(await site.innerText()) === 'Heute frei',
      'it is drawn',
      30_000,
    );
    await waitFor(() => isInView({ page, canvas }, 'page-drawing-niemand-da:desktop'), 'it is in view', 20_000);
    await page.waitForTimeout(800);
    assert.ok(await isInView({ page, canvas }, 'page-drawing-niemand-da:desktop'), 'it stays in view');
    const marked = await pages.locator('[aria-selected="true"] .et-tree-node-label').allInnerTexts();
    assert.deepEqual(marked.map(squeezed), ['Niemand da']);
    await shot(`page-drawings-other-page-${name}`);
  });

  test(
    `${name}: the agent is told the condition a message and a comment are about`,
    { timeout: 300_000 },
    async (t) => {
      const agent = await agentOf(t, () => [{ when: ['Passt', 'das'], files: {}, say: 'Gut.' }]);
      const app = await openProduct(t, files);
      const { page, product, canvas, shot } = app;
      const [, second] = names;
      const id = Object.keys(drawn)[2];
      const { row, unfold, marked, are } = pagesOf(app);
      const frame = (device) => canvas().locator(`[data-frame-box="page-drawing-${id}:${device}"]`);
      const context = () =>
        page
          .locator('et-chat-panel')
          .getByText(/^Im Kontext:/u)
          .innerText();
      const send = async (text, name = 'Senden') => {
        await page.locator('et-chat-panel textarea').last().fill(text);
        await page.getByRole('button', { name, exact: true }).click();
        await waitFor(async () => (await agent.turns()).includes(text), `the agent is told: ${text}`, 60_000);

        return (await agent.turns())
          .trim()
          .split('\n')
          .map((turn) => JSON.parse(turn))
          .map(String)
          .find((turn) => turn.includes(text));
      };
      await waitFor(() => frame('desktop').locator('[data-ready]').count(), 'the frames', 60_000);
      const ofPage = await context();
      assert.match(ofPage, /^Im Kontext: Startseite(?: \([^)]*\))?$/u);

      await unfold('Startseite');
      await row(second).click();
      await are(marked, second, 'the condition is marked');
      await page.waitForTimeout(800);
      await shot(`page-drawings-context-${name}`);
      const wanted = `Startseite „${second}“`;
      assert.equal(await context(), `Im Kontext: ${wanted}`);
      const told = await send('Passt das im Zustand?');
      assert.ok(told.includes(wanted), told);

      await row('Startseite').click();
      await are(context, ofPage, 'the page itself again');
      const plain = await send('Passt das auf der Seite?');
      assert.ok(!plain.includes(wanted), plain);

      await unfold('Startseite');
      await row(second).click();
      await are(marked, second, 'the condition is marked again');
      await page.waitForTimeout(800);
      const devices = { desktop: ['Desktop', 1280], phone: ['Mobil', 390] };
      for (const device of BOTH) {
        const box = await frame(device).boundingBox();
        await page.getByRole('button', { name: 'Kommentar (C)' }).click();
        await page.mouse.click(box.x + box.width / 2, box.y + 24);
        const field = page.getByRole('textbox', { name: 'Kommentar', exact: true });
        await field.fill(`Enger auf ${device}`);
        await field.press('Enter');
        const pin = page.locator(`[data-pin][title="Enger auf ${device}"]`);
        await pin.waitFor();
        const at = await pin.boundingBox();
        assert.ok(at.x + at.width > box.x && at.x < box.x + box.width, `the pin stands on ${device}`);
      }
      await shot(`page-drawings-comments-${name}`);
      const drafts = await Promise.all(
        (await readdir(join(product, 'comments'))).map(async (file) =>
          JSON.parse(await readFile(join(product, 'comments', file), 'utf8')),
        ),
      );
      assert.deepEqual(drafts.map(({ device }) => device).sort(), BOTH);
      const message = await send('Passt das so?', '2 Kommentare senden');
      for (const device of BOTH) {
        const line = message.split('\n').find((one) => one.endsWith(`Enger auf ${device}`));
        const [label, width] = devices[device];
        assert.ok(line?.includes(`Zu aktueller Stand „${second} · ${label}“`), line ?? message);
        assert.ok(line.includes(`Breite ${width}`), line);
      }
    },
  );

  test(`${name}: a click on a section in a condition keeps the condition`, { timeout: 300_000 }, async (t) => {
    const agent = await agentOf(t, () => [{ when: 'Passt das', files: {}, say: 'Gut.' }]);
    const app = await openProduct(t, files);
    const { page, canvas, shot } = app;
    const [, second] = names;
    const id = Object.keys(drawn)[2];
    const [, sectionId, section] = /data-section="([^"]+)" data-name="([^"]+)"/u.exec(files[`${PAGE}.html`]);
    const { row, unfold, marked, are } = pagesOf(app);
    const context = () =>
      page
        .locator('et-chat-panel')
        .getByText(/^Im Kontext:/u)
        .innerText();
    const partMarked = async () =>
      (
        await page.locator('et-tree[aria-label="Aufbau"] [aria-selected="true"] .et-tree-node-label').allInnerTexts()
      ).map(squeezed);
    const clickIn = async (frame) => {
      const box = await canvas().locator(`[data-frame-box="${frame}"] [data-section="${sectionId}"]`).boundingBox();
      await page.mouse.click(box.x + box.width - 6, box.y + 6);
    };
    await waitFor(
      () => canvas().locator(`[data-frame-box="page-drawing-${id}:desktop"] [data-ready]`).count(),
      'the frames',
      60_000,
    );
    await unfold('Startseite');
    const wanted = `Startseite „${second}“ › ${section}`;
    for (const device of BOTH) {
      await row(second).click();
      await are(marked, second, 'the condition is marked');
      await page.waitForTimeout(800);
      await clickIn(`page-drawing-${id}:${device}`);
      await are(context, `Im Kontext: ${wanted}`, `the context names both on ${device}`);
      await are(marked, second, 'the condition stays marked');
      await are(partMarked, [section], 'the section is marked');
      await shot(`h76-${name}-${device}`);
    }
    await page.locator('et-chat-panel textarea').last().fill('Passt das hier?');
    await page.getByRole('button', { name: 'Senden', exact: true }).click();
    await waitFor(async () => (await agent.turns()).includes('Passt das hier?'), 'the agent is told', 60_000);
    assert.ok((await agent.turns()).includes(wanted), await agent.turns());

    await row('Startseite').click();
    await page.getByRole('button', { name: 'Prototyp', exact: true }).waitFor();
    await page.locator('et-tree[aria-label="Aufbau"] .et-tree-node-label').filter({ hasText: section }).first().click();
    await are(context, `Im Kontext: Startseite › ${section}`, 'a section of the page itself names no condition');
  });

  test(`${name}: a stop, undo and redo take the conditions along`, { timeout: 300_000 }, async (t) => {
    const path = `${PAGE}.drawings.html`;
    const [first] = files[path].split('\n');
    const half = `${first}\n<page data-drawing="Halb fertig"></page>\n`;
    await agentOf(t, (gate) => [
      {
        when: 'Baue um',
        steps: [{ starts: [path], files: { [path]: half } }, { gate: gate('never') }],
        files: {},
        say: 'Nie.',
      },
      { when: 'Nimm den letzten weg', files: { [path]: first }, say: 'Ist weg.' },
    ]);
    const app = await openProduct(t, files);
    const { page, product, canvas, shot } = app;
    const [one, second] = names;
    const [, firstId, id] = Object.keys(drawn);
    const { row, unfold, labels, marked, frames, are } = pagesOf(app);
    const { undoOnce, redo } = stepButtonsOf(page);
    const read = () => readFile(join(product, path), 'utf8');
    const framesOf = (...ids) =>
      ['page', ...ids.map((each) => `page-drawing-${each}`)]
        .flatMap((each) => BOTH.map((device) => `${each}:${device}`))
        .sort();
    const send = async (text) => {
      await page.locator('et-chat-panel textarea').last().fill(text);
      await page.getByRole('button', { name: 'Senden', exact: true }).click();
    };
    const drawnAgain = async () => {
      const host = canvas().locator(`[data-frame-id="page-drawing-${id}:desktop"] [data-design-host]`);
      await are(async () => ((await host.count()) ? squeezed(await host.innerText()) : ''), drawn[id], 'it is drawn');
    };
    await waitFor(() => canvas().locator('[data-ready]').count(), 'the frames', 60_000);
    await unfold('Startseite');
    const before = ['Startseite', one, second];
    await are(labels, before, 'the rows');

    await send('Baue um');
    await are(read, half, 'the agent wrote half of its work');
    await page.waitForTimeout(2_000);
    assert.deepEqual(await labels(), before, 'no half work on the left');
    assert.deepEqual(await frames(), framesOf(firstId, id), 'no half work on the canvas');
    await page.getByRole('button', { name: 'Stoppen', exact: true }).click();
    const field = page.locator('et-chat-panel textarea').last();
    await are(() => field.inputValue(), 'Baue um', 'the stopped message is back in the field');
    await are(read, files[path], 'the file as it was before');
    await are(labels, before, 'the rows after the stop');
    await are(frames, framesOf(firstId, id), 'the frames after the stop');
    await drawnAgain();
    await shot(`page-drawings-stopped-${name}`);

    await row(second).click();
    await are(marked, second, 'the condition is marked');
    await send('Nimm den letzten weg');
    await are(labels, before.slice(0, 2), 'the row goes');
    await are(frames, framesOf(firstId), 'the frames go');
    await are(marked, 'Startseite', 'the mark goes to the page');

    await undoOnce();
    await are(labels, before, 'the row is back');
    await are(frames, framesOf(firstId, id), 'the frames are back');
    await drawnAgain();
    await shot(`page-drawings-undone-${name}`);
    await are(marked, second, 'the mark is back');

    await redo.click();
    await are(labels, before.slice(0, 2), 'the row goes again');
    await are(frames, framesOf(firstId), 'the frames go again');
    await are(marked, 'Startseite', 'the mark goes again');
  });
}

for (const [name, { files, drawn }] of Object.entries(WITH_INPUTS))
  test(`${name}: a condition sets an input() of a part, also one the page binds`, async (t) => {
    const { canvas, shot } = await openProduct(t, files);
    const textOf = async (id, device) => {
      const frame = id === 'page' ? `page:${device}` : `page-drawing-${id}:${device}`;
      const site = canvas().locator(`[data-frame-id="${frame}"]`);
      if (!(await site.count())) return null;
      const error = site.locator('[data-design-error]');

      return (await error.count())
        ? `Fehler: ${await error.first().textContent()}`
        : squeezed(await site.locator('[data-design-host]').first().innerText());
    };
    for (const [id, text] of Object.entries(drawn))
      for (const device of BOTH) {
        let last = null;
        await waitFor(async () => (last = await textOf(id, device)) === text, `${id} on ${device}`, 60_000).catch(
          () => null,
        );
        await shot(`page-drawings-inputs-${name}`);
        assert.equal(last, text, `${id} on ${device}`);
      }
  });
