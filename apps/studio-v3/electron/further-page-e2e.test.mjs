import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { sectionRowsIn } from './fixtures/explorer-rows.mjs';
import { BOTH, CLUB, element, openProduct, paintedOf, SHOP, WIDTHS } from './fixtures/further-canvas.mjs';
import { differentPixels } from './fixtures/split-canvas.mjs';

/** The pages whose links are marked, per navigation of the page on `device`. */
const marksOn = ({ frameOf }, device) =>
  frameOf(device).evaluate((frame) =>
    [...frame.querySelectorAll('nav')]
      .filter((nav) => nav.querySelector('[data-page]'))
      .map((nav) =>
        [...nav.querySelectorAll('[data-page]')]
          .filter((link) => link.classList.contains('aktiv') || link.getAttribute('aria-current') === 'page')
          .map((link) => link.dataset.page)
          .join(' '),
      ),
  );

const CASES = [
  {
    name: 'shop',
    files: SHOP,
    frame: { kopf: BOTH, fuss: BOTH },
    texts: { start: 'Frisch geröstet', team: 'Wir rösten' },
    rows: ['Kopf', 'Leute', 'Fuss'],
    own: 'Leute',
    navs: 2,
  },
  {
    name: 'club',
    files: CLUB,
    frame: { kopf: BOTH, fuss: BOTH, leiste: ['phone'] },
    texts: { start: 'Gegen Nord', team: 'Der Kader' },
    rows: ['Kopf', 'Kader', 'Fuss'],
    phoneRows: ['Kopf', 'Kader', 'Fuss', 'Leiste'],
    own: 'Kader',
    navs: 2,
    lateBinding: true,
  },
];

for (const { name, files, frame, texts, rows, phoneRows = rows, own, navs, lateBinding = false } of CASES) {
  test(
    `a further page shows the frame of the start page with its own link marked (${name})`,
    { timeout: 420_000 },
    async (t) => {
      const app = await openProduct(t, files);
      await app.shows(texts.start);
      const areMarked = async (pageId) => {
        for (const device of BOTH) {
          const marks = await marksOn(app, device);
          assert.deepEqual([device, marks], [device, Array(navs).fill(pageId)]);
        }
      };
      const sectionsUnderTeam = async () => {
        const rows = await app.page
          .locator('et-tree')
          .filter({ hasText: 'Startseite' })
          .locator('.et-tree-node')
          .evaluateAll((nodes) =>
            nodes.map((node) => ({
              level: Number(node.ariaLevel),
              title: node.querySelector('.et-tree-node-label [title]')?.getAttribute('title'),
            })),
          );
        const [outline, ...under] = rows.slice(
          rows.findIndex(({ level, title }) => level === 1 && title === 'Team') + 1,
        );
        const end = under.findIndex(({ level }) => level < 3);
        if (outline?.title !== 'Aufbau') return [];

        return under
          .slice(0, end < 0 ? undefined : end)
          .filter(({ level }) => level === 3)
          .map(({ title }) => title);
      };
      const paintedFrame = async () => {
        const painted = {};
        const seen = await app.page.evaluate(() => {
          const { scale, tx, ty } = window.ng.getComponent(document.querySelector('et-canvas'));

          return { scale: scale(), tx: tx(), ty: ty() };
        });
        for (const [id, devices] of Object.entries(frame))
          for (const device of devices) painted[`${id} ${device}`] = await paintedOf(app, { device, id });
        await app.page.evaluate((view) => {
          const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
          for (const [name, value] of Object.entries(view)) canvas[name].set(value);
        }, seen);

        return painted;
      };
      const activate = async (index, pageId) => {
        for (const device of BOTH)
          await app.frameOf(device).evaluate((element, next) => {
            const bar = element.querySelector('[studio-element-leiste]');
            window.ng.getComponent(bar).aktiv.set(next);
            window.ng.applyChanges(bar);
          }, index);
        await app.page.waitForTimeout(500);
        await areMarked(pageId);
      };

      await areMarked('start');
      await app.shot(`${name}-start`);
      const onStart = await paintedFrame();
      if (lateBinding) for (const index of [1, 2, 0]) await activate(index, 'start');

      await app.open('Team', texts.team);
      await areMarked('team');
      await waitFor(
        async () => (await sectionsUnderTeam()).join() === rows.join(),
        `the tree lists ${rows.join(', ')} under Team`,
        10_000,
      );
      await app.shot(`${name}-team`);
      const onTeam = await paintedFrame();
      for (const device of BOTH)
        assert.equal(await app.frameOf(device).evaluate((element) => element.clientWidth), WIDTHS[device]);
      const counts = Object.fromEntries(
        Object.keys(onStart).map((key) => [key, differentPixels(onStart[key], onTeam[key])]),
      );
      assert.deepEqual(counts, Object.fromEntries(Object.keys(counts).map((key) => [key, 0])));
      for (const [label, listed] of [
        ['Mobil', phoneRows],
        ['Desktop', rows],
      ]) {
        await app.page.getByRole('radio', { name: label, exact: true }).click();
        await waitFor(
          async () => (await sectionsUnderTeam()).join() === listed.join(),
          `${label} lists ${listed.join(', ')} under Team`,
          10_000,
        );
      }
      if (lateBinding) for (const index of [1, 2, 0]) await activate(index, 'team');
      await sectionRowsIn(app.page, own, 'Team').click();
      await app.page.getByText(`Team › ${own}`).waitFor({ timeout: 10_000 });

      const file = join(app.product, 'pages/start/page.html');
      const html = await readFile(file, 'utf8');
      await writeFile(
        file,
        html.replace(
          '</footer>',
          '</footer>\n<footer data-section="hinweis" data-shared data-name="Hinweis">Neu im Rahmen</footer>',
        ),
      );
      await app.shows('Neu im Rahmen');
      await app.shows(texts.team);
      await areMarked('team');
      await app.shot(`${name}-team-new-frame`);
      await app.open('Startseite', texts.start);
      await app.shows('Neu im Rahmen');
      await areMarked('start');
      await app.shot(`${name}-start-new-frame`);

      await app.open('Team', texts.team);
      const round = join(app.product, 'pages/start/kopf-round-1');
      await mkdir(round, { recursive: true });
      for (const id of ['a', 'b']) {
        const { html, css, source } = Object.fromEntries(
          ['html', 'css', 'component.ts'].map((ending) => [
            ending === 'component.ts' ? 'source' : ending,
            files[`elements/kopf/kopf.${ending}`],
          ]),
        );
        await writeFile(join(round, `${id}.html`), `<em>Kopf ${id}</em>${html}`);
        await writeFile(join(round, `${id}.css`), css);
        await writeFile(join(round, `${id}.component.ts`), source);
        await writeFile(
          join(round, `${id}.json`),
          JSON.stringify({ name: id.toUpperCase(), why: 'Weil.', recommended: id === 'a' }),
        );
      }
      await sectionRowsIn(app.page, 'Kopf', 'Team').click();
      const drawn = app.canvas().locator('[data-frame-box="section:kopf:r1:b:desktop"]');
      await waitFor(async () => (await drawn.innerText()).includes('Kopf b'), 'the header round on the further page');
      const isMarked = async () =>
        (
          await drawn
            .locator('[studio-element-kopf] nav .aktiv, [data-section="kopf"] nav .aktiv')
            .evaluateAll((links) => links.map((link) => link.dataset.page))
        ).join() === 'team';
      await waitFor(isMarked, 'the round marks the link of the further page', 10_000);
      await app.shot(`${name}-team-round`);
      await app.page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        view.scale.set(0.35);
        view.tx.set(60);
        view.ty.set(80);
      });
      await app.page.locator('[data-chip="section:kopf:r1:b:desktop"] [role="button"]').click();
      await app.page.getByRole('button', { name: 'Übernehmen' }).click();
      await app.shows('Kopf b');
      await app.shows(texts.team);
      await areMarked('team');
      await app.shot(`${name}-team-picked`);
      await app.open('Startseite', texts.start);
      await app.shows('Kopf b');
      await areMarked('start');
    },
  );
}

const TWO_SECTIONS = [
  {
    name: 'shop',
    files: {
      ...SHOP,
      'pages/start/page.html': SHOP['pages/start/page.html'].replace('studio-element-regal', 'class="karte" $&'),
      'pages/start/page.css': `${SHOP['pages/start/page.css']} .karte { border-top: 14px dashed rgb(200, 60, 30); padding: 12px 60px; letter-spacing: 1px; }`,
      ...element('anfahrt', {
        tag: 'section',
        html: '<h2>So findest du uns</h2><p>Hafenstraße 12</p>',
        css: ':host { display: block; padding: 40px 32px; background: rgb(236, 222, 200); } h2 { font-size: 36px; margin: 0 0 12px; } p { font-size: 22px; margin: 0; }',
      }),
      'pages/team/content.html': `${SHOP['pages/team/content.html'].replace('class="leute"', 'class="leute karte"')}\n<section class="karte" studio-element-anfahrt data-section="anfahrt" data-name="Anfahrt"></section>\n`,
    },
    texts: { start: 'Frisch geröstet', team: 'So findest du uns' },
    onStart: ['kopf', 'regal', 'fuss'],
    frame: { kopf: BOTH, fuss: BOTH },
    own: ['leute', 'anfahrt'],
    element: 'anfahrt',
  },
  {
    name: 'club',
    files: {
      ...CLUB,
      'pages/start/page.html': CLUB['pages/start/page.html'].replace('studio-element-spieltag', 'class="kasten" $&'),
      'pages/start/page.css': `${CLUB['pages/start/page.css']} .kasten { border-top: 10px double rgb(20, 40, 90); text-align: center; } @media (max-width: 600px) { .kasten { padding-top: 70px; } }`,
      'pages/team/content.html': `${CLUB['pages/team/content.html'].replace('class="kader"', 'class="kader kasten"')}\n<section class="trainer kasten" data-section="trainer" data-name="Trainer"><h2>Das Trainerteam</h2><p>Kim und Alex</p></section>\n`,
      'pages/team/content.css': `${CLUB['pages/team/content.css']} .trainer { padding: 32px; background: rgb(214, 236, 255); } .trainer h2 { font-size: 36px; margin: 0 0 12px; } .trainer p { font-size: 22px; margin: 0; }`,
    },
    texts: { start: 'Gegen Nord', team: 'Das Trainerteam' },
    onStart: ['kopf', 'spieltag', 'fuss'],
    frame: { kopf: BOTH, fuss: BOTH, leiste: ['phone'] },
    own: ['kader', 'trainer'],
  },
];

for (const { name, files, texts, onStart, frame, own, element: placed } of TWO_SECTIONS) {
  test(
    `a further page moves and drops its own sections, the frame and the start page stay (${name})`,
    { timeout: 420_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const [first, last] = own;
      const button = (label) => app.page.getByRole('button', { name: label, exact: true });
      const paint = async (sections) => {
        const painted = {};
        for (const [id, devices] of Object.entries(sections))
          for (const device of devices) painted[`${id} ${device}`] = await paintedOf(app, { device, id });

        return painted;
      };
      const assertSame = async (before, sections, what) => {
        const after = await paint(sections);
        for (const key of Object.keys(before))
          assert.equal(differentPixels(before[key], after[key]), 0, `${what}: ${key}`);
      };
      const shoot = async (state) => {
        await app.page.evaluate(() => {
          const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
          canvas.scale.set(0.5);
          canvas.tx.set(60);
          canvas.ty.set(80);
        });
        await app.page.waitForTimeout(500);
        await app.shot(`own-${name}-${state}`);
      };
      const pickUnderTeam = (id) => sectionRowsIn(app.page, `${id[0].toUpperCase()}${id.slice(1)}`, 'Team').click();
      const ownOrderIs = async (wanted) => {
        for (const device of BOTH)
          await waitFor(
            async () =>
              (
                await app
                  .frameOf(device)
                  .evaluate((box) => [...box.querySelectorAll('[data-section]')].map((one) => one.dataset.section))
              )
                .filter((id) => own.includes(id))
                .join() === wanted.join(),
            `${device} shows ${wanted.join(', ')}`,
          );
      };
      const startSections = Object.fromEntries(onStart.map((id) => [id, BOTH]));
      const startFile = () => readFile(join(app.product, 'pages/start/page.html'), 'utf8');

      await app.shows(texts.start);
      const startHtml = await startFile();
      const startBefore = await paint(startSections);
      await app.open('Team', texts.team);
      const frameBefore = await paint(frame);

      await pickUnderTeam('kopf');
      await app.page.getByText('Team › Kopf').waitFor({ timeout: 10_000 });
      await app.page.waitForTimeout(500);
      for (const label of ['Nach oben', 'Nach unten', 'Weglassen']) assert.equal(await button(label).count(), 0, label);
      await shoot('header');

      await pickUnderTeam(first);
      await button('Nach unten').waitFor({ timeout: 10_000 });
      assert.deepEqual([await button('Nach oben').isEnabled(), await button('Nach unten').isEnabled()], [false, true]);
      await pickUnderTeam(last);
      await waitFor(() => button('Nach oben').isEnabled(), 'the last section can move up');
      assert.equal(await button('Nach unten').isEnabled(), false);
      await shoot('before');
      await button('Nach oben').click();
      await ownOrderIs([last, first]);
      await shoot('moved');
      await assertSame(frameBefore, frame, 'the frame after the move');

      await pickUnderTeam(last);
      await waitFor(() => button('Weglassen').isEnabled(), 'the section can be dropped');
      await button('Weglassen').click();
      await ownOrderIs([first]);
      await pickUnderTeam(first);
      await button('Weglassen').waitFor({ timeout: 10_000 });
      assert.equal(await button('Weglassen').isEnabled(), false);
      await shoot('dropped');
      await assertSame(frameBefore, frame, 'the frame after the drop');
      if (placed) assert.equal(existsSync(join(app.product, 'elements', placed)), false);

      assert.equal(await startFile(), startHtml);
      await app.open('Startseite', texts.start);
      await assertSame(startBefore, startSections, 'the start page');
      await shoot('start');
    },
  );
}

const roundOf = (dir, css, alternatives) =>
  Object.fromEntries(
    Object.entries(alternatives).flatMap(([id, { html, ...more }]) => [
      [`${dir}/${id}.html`, html],
      [`${dir}/${id}.css`, css],
      [
        `${dir}/${id}.json`,
        JSON.stringify({ name: `Alternative ${id}`, why: 'Weil.', recommended: id === 'a', ...more }),
      ],
    ]),
  );

for (const { name, files, texts, onStart, frame, own } of TWO_SECTIONS) {
  test(
    `a further page takes a replaced and a new section of its own, the frame and the start page stay (${name})`,
    { timeout: 600_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const [first, last] = own;
      const paint = async (sections, view = app) => {
        const painted = {};
        for (const [id, devices] of Object.entries(sections))
          for (const device of devices) painted[`${id} ${device}`] = await paintedOf(view, { device, id });

        return painted;
      };
      const assertSame = (before, after, what) => {
        for (const key of Object.keys(before))
          assert.equal(differentPixels(before[key], after[key]), 0, `${what}: ${key}`);
      };
      const overview = async (state) => {
        await app.page.evaluate(() => {
          const canvas = window.ng.getComponent(document.querySelector('et-canvas'));
          canvas.scale.set(0.35);
          canvas.tx.set(60);
          canvas.ty.set(80);
        });
        await app.page.waitForTimeout(500);
        await app.shot(`round-${name}-${state}`);
      };
      const read = (path) => readFile(join(app.product, path), 'utf8');
      const pickUnderTeam = async (id) => {
        const row = sectionRowsIn(app.page, `${id[0].toUpperCase()}${id.slice(1)}`, 'Team');
        if (frame[id]?.join() === 'phone') {
          assert.equal(await row.count(), 0, `Desktop lists no ${id}`);
          await app.page.getByRole('radio', { name: 'Mobil', exact: true }).click();
        }
        await row.click();
      };
      const roundBoxes = () =>
        app
          .canvas()
          .locator('[data-frame-box*=":r"]')
          .evaluateAll((boxes) =>
            boxes.filter((box) => box.querySelector('[data-ready]')).map((box) => box.dataset.frameBox),
          );
      const writeUnder = async (section, round) => {
        for (const [path, text] of Object.entries(round)) {
          await mkdir(dirname(join(app.product, path)), { recursive: true });
          await writeFile(join(app.product, path), text);
        }
        await pickUnderTeam(section);
      };
      const assertDrawn = async (view, id, background) => {
        for (const device of BOTH) {
          const shown = await view
            .frameOf(device)
            .locator(`[studio-element-${id}]`)
            .evaluate((section) => {
              const { backgroundColor, borderTopWidth, paddingLeft, letterSpacing, textAlign } =
                getComputedStyle(section);

              return { backgroundColor, borderTopWidth, paddingLeft, letterSpacing, textAlign };
            });
          assert.deepEqual(
            shown,
            {
              backgroundColor: background,
              borderTopWidth: '0px',
              paddingLeft: '32px',
              letterSpacing: 'normal',
              textAlign: 'start',
            },
            `${id} on ${device} has the look it was drawn with`,
          );
        }
      };
      const pickRound = async (state, id, { alternatives, background }) => {
        const boxes = await waitFor(async () => {
          const drawn = await roundBoxes();

          return drawn.length === alternatives * 2 ? drawn : null;
        }, `the round ${state} paints`);
        const prefix = boxes.find((box) => box.endsWith(':b:desktop')).replace(/:desktop$/u, '');
        const frameOf = (device) => app.canvas().locator(`[data-frame-box="${prefix}:${device}"]`);
        const drawn = await paint({ [id]: BOTH }, { ...app, frameOf });
        await overview(`${state}-shown`);
        await assertDrawn({ frameOf }, id, background);
        await app.page.locator(`[data-chip="${prefix}:desktop"] [role="button"]`).click();
        await app.page.getByRole('button', { name: 'Übernehmen' }).click();
        await waitFor(async () => !(await roundBoxes()).length, `the round ${state} is closed`, 60_000);
        for (const device of BOTH) await app.frameOf(device).locator(`[studio-element-${id}]`).waitFor();
        await overview(`${state}-picked`);
        await assertDrawn(app, id, background);
        assertSame(drawn, await paint({ [id]: BOTH }), `the picked ${state} looks like its alternative`);
      };
      const startSections = Object.fromEntries(onStart.map((id) => [id, BOTH]));

      await app.shows(texts.start);
      const startHtml = await read('pages/start/page.html');
      const startBefore = await paint(startSections);
      await app.open('Team', texts.team);
      const frameBefore = await paint(frame);
      const neighbourBefore = await paint({ [last]: BOTH });

      const css =
        ':host { display: block; padding: 48px 32px; background: rgb(190, 225, 200); } h2 { font-size: 40px; margin: 0; } p { font-size: 22px; margin: 0; }';
      await writeUnder(
        first,
        roundOf(`pages/team/${first}-round-1`, css, {
          a: { html: '<h2>Wer hier arbeitet</h2>', replace: true },
          b: { html: '<h2>Lern uns kennen</h2><p>Jeden Samstag um zehn</p>', replace: true },
          c: { html: '<h2>Komm vorbei</h2><p>Wir zeigen dir alles</p>', replace: true },
        }),
      );
      await pickRound('replace', first, { alternatives: 3, background: 'rgb(190, 225, 200)' });
      assertSame(frameBefore, await paint(frame), 'the frame after the replace');
      assertSame(neighbourBefore, await paint({ [last]: BOTH }), 'the section beside the replaced one');
      assert.match(await read('pages/team/content.html'), new RegExp(` studio-element-${first} `, 'u'));

      const section = { id: 'dazu', name: 'Dazu', after: last };
      await writeUnder(
        last,
        roundOf('pages/team/new-sections-round-1', css.replace('190, 225, 200', '250, 215, 120'), {
          a: { html: '<h2>Dazu schmal</h2>', section },
          b: { html: '<h2>Schreib uns</h2><p>Wir antworten am selben Tag</p>', section },
        }),
      );
      await pickRound('new', 'dazu', { alternatives: 2, background: 'rgb(250, 215, 120)' });
      assertSame(frameBefore, await paint(frame), 'the frame after the new section');
      const ids = [...(await read('pages/team/content.html')).matchAll(/data-section="([^"]+)"/gu)].map(([, id]) => id);
      assert.deepEqual(ids, [first, last, 'dazu']);

      const flat =
        ':host { display: block; padding: 4px 32px; background: rgb(190, 225, 200); } h2 { font: 20px/24px serif; margin: 0; } p { font: 14px/20px serif; margin: 0; }';
      const bottom = 'leiste' in frame ? 'leiste' : 'fuss';
      for (const [number, at, id, color] of [
        [2, 'kopf', 'davor', '225, 200, 240'],
        [3, bottom, 'danach', '200, 220, 245'],
      ]) {
        const its = { section: { id, name: id[0].toUpperCase() + id.slice(1), after: at } };
        await writeUnder(
          at,
          roundOf(`pages/team/new-sections-round-${number}`, flat.replace('190, 225, 200', color), {
            a: { html: '<h2>Schmal</h2>', ...its },
            b: { html: `<h2>Neu nach ${at}</h2><p>Nur auf dieser Seite</p>`, ...its },
          }),
        );
        await pickRound(`new-${at}`, id, { alternatives: 2, background: `rgb(${color})` });
        assertSame(frameBefore, await paint(frame), `the frame after the new section at ${at}`);
      }
      const placed = [...(await read('pages/team/content.html')).matchAll(/data-section="([^"]+)"/gu)];
      assert.deepEqual(
        placed.map(([, id]) => id),
        ['davor', first, last, 'dazu', 'danach'],
      );

      assert.equal(await read('pages/start/page.html'), startHtml);
      await app.open('Startseite', texts.start);
      assertSame(startBefore, await paint(startSections), 'the start page');
      await overview('start');
    },
  );
}
