import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, BOTH, CASES, pageTurnOf, studioOf } from './fixtures/further-studio.mjs';
import { PICKS } from './fixtures/section-pick.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';

const ROUND = 'pages/start/layouts-round-2';
const WISH = 'Zeig mir die Startseite ruhiger.';
const setOf = (...rows) => ({ name: 'Reihe', fields: { titel: 'Titel' }, rows: rows.map((titel) => ({ titel })) });
const html =
  '<section data-section="liste" data-name="Liste" data-shared><h1>Liste</h1>@for (one of reihe(); track one.titel) {<p>{{ one.titel }}</p>}</section>';
const css = 'section { padding: 24px; } h1 { font-size: 32px; } p { font-size: 20px; }';
const drawnBy = (id, ...rows) => ({
  ...alternativeOf(ROUND, id, { html, css }),
  [`${ROUND}/data/${id}.json`]: JSON.stringify({ sets: { reihe: setOf(...rows) } }),
});

const middleOf = ({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 });
const labelOf = (page, id) => page.locator(`[data-chip="${id}:desktop"] [role="button"]:not([aria-disabled])`);
const selectedIn = (page) =>
  page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).selection()?.id ?? null);

const dragSelectsNothing = async (page, id) => {
  const label = labelOf(page, id);
  await label.waitFor({ timeout: 60_000 });
  const before = await selectedIn(page);
  const grabbed = middleOf(await label.boundingBox());
  await page.mouse.move(grabbed.x, grabbed.y);
  await page.mouse.down();
  await page.mouse.move(grabbed.x + 40, grabbed.y + 40, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.equal(await selectedIn(page), before, 'a drag selects nothing');
};

const barsStandApart = async ({ page, shot }, id) => {
  await labelOf(page, id).click();
  await page.getByRole('button', { name: 'Einfügen', exact: true }).waitFor();
  for (const width of [1280, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await shot(`bars-${width}`);
    const [adopt, zoomOut] = await Promise.all(
      ['Einfügen', 'Verkleinern'].map((name) => page.getByRole('button', { name, exact: true }).boundingBox()),
    );
    assert.ok(adopt.x + adopt.width < zoomOut.x, `${width}: ${adopt.x + adopt.width} is left of ${zoomOut.x}`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
};

const contentsSentDuringTalk = (page) =>
  page.evaluate(async () => {
    const shell = window.ng.getComponent(document.querySelector('et-studio-shell'));
    const remote = window.ng.getComponent(document.querySelector('et-canvas')).bridge();
    const { setContent } = remote;
    let sent = 0;
    remote.setContent = (...content) => {
      sent++;
      setContent(...content);
    };
    for (let at = 0; at < 10; at++) {
      shell.bridge.local$.next({ key: shell.selected(), type: 'text', id: 'talk', text: `Zeile ${at}` });
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    }
    remote.setContent = setContent;

    return sent;
  });

for (const one of CASES.slice(0, 1)) {
  test(
    `${one.id}: two variants of a round draw their own rows, the tree lists only the picked one's set`,
    { timeout: 600_000 },
    async (t) => {
      const studio = await studioOf(t, one);
      const { page, product, box } = studio;
      const group = (name) => page.getByRole('button', { name }).first();
      const stored = async () => (await readdir(join(product, 'data'))).sort();
      await mkdir(join(product, 'data'), { recursive: true });
      await writeFile(join(product, 'data/reihe.json'), JSON.stringify(setOf('Zeile vom Produkt')));
      await studio.script([
        { when: 'So sieht deine Variante gerendert aus', say: 'Passt so.', files: {} },
        {
          when: WISH,
          say: 'Zwei Wege gezeichnet.',
          files: { ...drawnBy('a', 'Zeile vom ersten Weg'), ...drawnBy('b', 'Zeile vom zweiten Weg') },
        },
      ]);
      await studio.take('r1:seite');
      await studio.say(WISH);

      const drawOwnRows = async () => {
        for (const device of BOTH) {
          await studio.shows(`r2:a:${device}`, 'Zeile vom ersten Weg');
          await studio.shows(`r2:b:${device}`, 'Zeile vom zweiten Weg');
          for (const id of ['a', 'b'])
            assert.equal(await box(`r2:${id}:${device}`).locator('p').count(), 1, 'no row of another set');
        }
      };
      await drawOwnRows();
      await group('Dateien').scrollIntoViewIfNeeded();
      assert.equal(await group('Daten').count(), 0, 'the open round lists no set');
      assert.deepEqual(await stored(), ['reihe.json']);
      await studio.shot('1-open-round');

      const label = labelOf(page, 'r2:b');
      const selected = () => selectedIn(page);
      const before = await selected();
      await dragSelectsNothing(page, 'r2:b');

      const pressed = middleOf(await label.boundingBox());
      const other = middleOf(await box('r2:a:desktop').boundingBox());
      await page.mouse.move(pressed.x, pressed.y);
      await page.mouse.down();
      await page.evaluate(
        ({ dx, dy }) => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          view.tx.update((tx) => tx + dx);
          view.ty.update((ty) => ty + dy);
        },
        { dx: pressed.x - other.x, dy: pressed.y - other.y },
      );
      await page.waitForTimeout(200);
      await page.mouse.up();
      await waitFor(async () => (await selected()) !== before, 'a variant is selected');
      assert.equal(await selected(), 'r2:b', 'the pressed variant, not the one the view moved under the pointer');

      await studio.take('r2:b');
      await studio.shows('page:desktop', 'Zeile vom zweiten Weg');
      assert.deepEqual(await stored(), ['reihe-2.json', 'reihe.json']);
      assert.match(await studio.read('data/reihe.json'), /Zeile vom Produkt/u);
      assert.match(await studio.read('data/reihe-2.json'), /Zeile vom zweiten Weg/u);
      await group('Daten').waitFor();
      await group('Daten').scrollIntoViewIfNeeded();
      await studio.shot('2-picked');
      await group('Daten: alle zeigen').click();
      const listedRows = () =>
        page
          .locator('input')
          .evaluateAll((all) => all.map(({ value }) => value).filter((text) => text.startsWith('Zeile')));
      await waitFor(async () => (await listedRows()).length, 'the rows under Daten');
      assert.deepEqual(await listedRows(), ['Zeile vom zweiten Weg'], 'only the set the page reads is listed');
    },
  );
}

const SECTIONS = 'pages/start/new-sections-round-1';
const SECTION_WISH = 'Ergänze einen Abschnitt.';
const BETTER_NAMES = Object.fromEntries(
  Array.from({ length: 20 }, (_, at) => [`components/baustein-${at + 1}`, `Stufe ${String.fromCharCode(65 + at)}`]),
);
const stepsOf = (text) =>
  `<div class="stufen">@for (one of reihe(); track one.titel) {<article class="stufe"><strong>{{ one.titel }}</strong><p>${text}</p></article>}</div>`;
const proposalOf = (id, after, ...rows) => ({
  ...alternativeOf(SECTIONS, id, {
    html: `<h2>Ablauf</h2>${stepsOf('Schritt')}${stepsOf('Weg')}`,
    css: ':host { display: block; padding: 24px; } .stufen { display: grid; gap: 12px; } .stufe { padding: 12px; border: 2px solid rgb(20 90 160); } .stufe strong { font-size: 24px; }',
    more: { section: { id: `neu-${id}`, name: `Neu ${id}`, after } },
  }),
  [`${SECTIONS}/data/${id}.json`]: JSON.stringify({ sets: { reihe: setOf(...rows), rest: setOf('Zeile ungelesen') } }),
});

for (const one of CASES.slice(1)) {
  test(
    `${one.id}: a round of new sections lists no set, the pick brings the one it reads, also under its better names, undo takes it away`,
    { timeout: 270_000 },
    async (t) => {
      const { section: after } = PICKS.find(({ name }) => name === one.id);
      const previous = process.env.FAKE_AGENT_NAMES;
      process.env.FAKE_AGENT_NAMES = JSON.stringify({ names: BETTER_NAMES, same: [] });
      t.after(() => {
        if (previous === undefined) delete process.env.FAKE_AGENT_NAMES;
        else process.env.FAKE_AGENT_NAMES = previous;
      });
      const studio = await studioOf(t, one);
      const { page, product, box } = studio;
      const group = (name) => page.getByRole('button', { name }).first();
      const stored = async () => (await readdir(join(product, 'data'))).sort();
      const drawnRows = (id) =>
        box(id)
          .locator('strong')
          .filter({ hasText: /^Zeile/u })
          .allInnerTexts();
      const drawsTwice = (id, row) =>
        waitFor(async () => (await drawnRows(id)).join() === `${row},${row}`, `${id} draws only ${row}, in both lists`);
      const frameOf = (id, device) => `new:new-sections:r1:${id}:${device}`;
      const roundDraws = async () => {
        for (const device of BOTH)
          for (const [id, row] of [
            ['a', 'Zeile vom ersten Weg'],
            ['b', 'Zeile vom zweiten Weg'],
          ]) {
            await studio.shows(frameOf(id, device), row);
            await drawsTwice(frameOf(id, device), row);
          }
      };
      const explorerShot = async (shot) => {
        await page
          .locator('et-tree')
          .first()
          .evaluate((tree) => {
            for (let at = tree; at; at = at.parentElement) at.scrollTop = at.scrollHeight;
          });
        await studio.shot(shot);
      };
      const listsNoSet = async (shot) => {
        assert.equal(await group('Daten').count(), 0, 'no set is listed');
        assert.deepEqual(await stored(), ['reihe.json']);
        await explorerShot(shot);
      };
      await mkdir(join(product, 'data'), { recursive: true });
      await writeFile(join(product, 'data/reihe.json'), JSON.stringify(setOf('Zeile vom Produkt')));
      await studio.script([
        { when: 'So sieht deine Variante gerendert aus', say: 'Passt so.', files: {} },
        {
          when: SECTION_WISH,
          say: 'Zwei Abschnitte gezeichnet.',
          files: {
            ...proposalOf('a', after, 'Zeile vom ersten Weg'),
            ...proposalOf('b', after, 'Zeile vom zweiten Weg'),
          },
        },
      ]);
      await studio.take('r1:seite');
      await studio.say(SECTION_WISH);
      await roundDraws();
      await listsNoSet('3-open-sections');

      await dragSelectsNothing(page, 'new:new-sections:r1:b');
      await barsStandApart(studio, 'new:new-sections:r1:b');
      assert.equal(await contentsSentDuringTalk(page), 0, 'talk sends the canvas nothing');

      await studio.take('new:new-sections:r1:b');
      await studio.shows('page:desktop', 'Zeile vom zweiten Weg');
      await waitFor(
        async () => /studio-component-stufe-[a-z]\b/u.test(await studio.read('elements/neu-b/neu-b.html')),
        'the better name of the component in the rows',
        60_000,
      );
      for (const device of BOTH) {
        await studio.shows(`page:${device}`, 'Zeile vom zweiten Weg');
        await drawsTwice(`page:${device}`, 'Zeile vom zweiten Weg');
        await studio.shows(frameOf('a', device), 'Zeile vom ersten Weg');
      }
      assert.deepEqual(await stored(), ['reihe-2.json', 'reihe.json']);
      assert.match(await studio.read('data/reihe-2.json'), /Zeile vom zweiten Weg/u);
      await group('Daten').waitFor();
      await explorerShot('4-picked-section');
      await group('Daten: alle zeigen').click();
      const listedRows = () =>
        page
          .locator('input')
          .evaluateAll((all) => all.map(({ value }) => value).filter((text) => text.startsWith('Zeile')));
      await waitFor(async () => (await listedRows()).length, 'the rows under Daten');
      assert.deepEqual(await listedRows(), ['Zeile vom zweiten Weg'], 'only the set the page reads is listed');
      await studio.row('Startseite').first().click();

      await stepButtonsOf(page).undo.click();
      await roundDraws();
      await listsNoSet('5-undone-section');
    },
  );
}

const PRODUCT_ROW = 'Zeile vom Produkt';
const rowsAs = (title) => `@for (one of reihe(); track one.titel) {<b title="${title}">{{ one.titel }}</b>}`;

for (const one of CASES) {
  test(
    `${one.id}: a variant of a further page and of a section draw their own rows, the shared part around them the product's`,
    { timeout: 600_000 },
    async (t) => {
      const studio = await studioOf(t, one, {
        prepare: async (product) => {
          const start = join(product, 'pages/start/layouts-round-1/seite.html');
          const drawn = await readFile(start, 'utf8');
          const read = drawn.replace(/<\/(?:aside|header)>/u, (end) => `${rowsAs('geteilt')}${end}`);
          assert.notEqual(read, drawn, 'a shared part reads the set');
          await writeFile(start, read);
          await mkdir(join(product, 'data'), { recursive: true });
          await writeFile(join(product, 'data/reihe.json'), JSON.stringify(setOf(PRODUCT_ROW)));
        },
      });
      const { page, box, button, row } = studio;
      const [further] = one.pages;
      const { id: section, name } = further.section;
      const textsOf = (frame, title) => box(frame).locator(`b[title="${title}"]`).allTextContents();
      const drawsBoth = async (frame, own) => {
        for (const device of BOTH) {
          await studio.shows(`${frame}:${device}`, own);
          assert.deepEqual(await textsOf(`${frame}:${device}`, 'eigen'), [own], `${frame}:${device}: its own rows`);
          assert.deepEqual(
            await textsOf(`${frame}:${device}`, 'geteilt'),
            [PRODUCT_ROW],
            `${frame}:${device}: the shared part`,
          );
          assert.doesNotMatch(await box(`${frame}:${device}`).innerText(), /Datensatz/u);
        }
      };
      const setsOf = (dir, id, text) => ({
        [`${dir}/data/${id}.json`]: JSON.stringify({ sets: { reihe: setOf(text) } }),
      });
      const turn = pageTurnOf(further);
      const dir = `pages/${further.id}/layouts-round-1`;
      for (const id of ['a', 'b']) {
        turn.files[`${dir}/${id}.html`] = turn.files[`${dir}/${id}.html`].replace(
          '</section>',
          `${rowsAs('eigen')}</section>`,
        );
        Object.assign(turn.files, setsOf(dir, id, `Zeile der Seite ${id}`));
      }
      const wish = 'Etwas Ruhigeres, bitte.';
      const sectionDir = `pages/${further.id}/${section}-round-1`;
      const sectionFiles = ['a', 'b'].map((id) => ({
        ...alternativeOf(sectionDir, id, {
          html: `<h2>Ruhig</h2>${rowsAs('eigen')}`,
          css: 'h2 { font-size: 32px; }',
          more: { replace: true },
        }),
        ...setsOf(sectionDir, id, `Zeile des Abschnitts ${id}`),
      }));
      await studio.script([
        { when: 'So sieht deine Variante gerendert aus', say: 'Passt so.', files: {} },
        turn,
        { when: wish, say: 'Zwei Alternativen gezeichnet.', files: Object.assign({}, ...sectionFiles) },
      ]);
      await studio.shows('r1:seite:desktop', '');
      await studio.take('r1:seite');
      await row(one.startRow).first().waitFor({ timeout: 60_000 });

      await studio.build(further.name);
      for (const id of ['a', 'b']) await drawsBoth(`r1:${id}`, `Zeile der Seite ${id}`);
      await studio.shot('6-further-round');

      await studio.take('r1:b');
      await studio.shows('page:desktop', 'Nur im zweiten Weg');
      await row(name).last().click();
      await button('Durch etwas anderes ersetzen').click();
      await studio.say(wish);
      for (const id of ['a', 'b']) {
        const frame = `section:${section}:r1:${id}`;
        for (const device of BOTH) {
          await studio.shows(`${frame}:${device}`, `Zeile des Abschnitts ${id}`);
          assert.ok((await textsOf(`${frame}:${device}`, 'eigen')).includes(`Zeile des Abschnitts ${id}`));
          assert.deepEqual(await textsOf(`${frame}:${device}`, 'geteilt'), [PRODUCT_ROW], `${frame}: the shared part`);
        }
      }
      await page.waitForTimeout(500);
      await studio.shot('7-section-round');
    },
  );
}
