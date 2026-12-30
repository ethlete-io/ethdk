import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { alternativeOf, CASES, studioOf } from './fixtures/further-studio.mjs';
import { inMain } from './fixtures/in-main.mjs';

const launcher = fileURLToPath(new URL('./fixtures/notice-studio.mjs', import.meta.url));
const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const PARTS = {
  lagerleitstand: { section: 'kennzahlen', starts: '<span>{{ text() }}</span>' },
  tischlerei: { section: 'fragen', starts: '<summary' },
};
const PAGE_WISH = 'Zeichne die ganze Seite noch einmal neu.';
const ROUND_WISH = { section: 'Zeig mir zwei Entwürfe dafür.', component: 'Und zwei Entwürfe für das kleine Teil.' };

/** Two variants of the part that stands in `folder` of the product, as files of its first round. */
const roundOf = async (product, { folder, dir }) => {
  const id = folder.split('/').at(-1);
  const [html, css, source] = await Promise.all(
    ['html', 'css', 'component.ts'].map((type) =>
      readFile(join(product, folder, `${id}.${type}`), 'utf8').catch((error) => {
        if (type === 'html') throw error;

        return '';
      }),
    ),
  );
  const variant = (key, look) => alternativeOf(dir, key, { html, css: `${css}\n:host { ${look} }`, source });

  return { ...variant('a', 'opacity: 0.9;'), ...variant('b', 'border: 4px solid rgb(200 40 40);') };
};

/** The id of the component whose html begins with `starts`: Studio gives every component a new id when the page is picked. */
const componentThat = async (product, starts) => {
  for (const id of await readdir(join(product, 'components')))
    if ((await readFile(join(product, 'components', id, `${id}.html`), 'utf8')).startsWith(starts)) return id;

  return assert.fail(`no component begins with ${starts}`);
};

const writeAll = async (product, files) => {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(product, path)), { recursive: true });
    await writeFile(join(product, path), text);
  }
};

/** The frames of the canvas of `page` that are drawn and stand in sight. */
const inSight = (page) =>
  page
    .frames()
    .find((frame) => frame.url().includes('canvas.html'))
    .evaluate(() =>
      [...document.querySelectorAll('[data-frame-box]')]
        .filter((frame) => {
          const { left, top, right, bottom } = frame.getBoundingClientRect();
          const [x, y] = [(left + right) / 2, (top + bottom) / 2];

          return (
            frame.checkVisibility() &&
            !!frame.querySelector('[data-ready]') &&
            x > 0 &&
            y > 0 &&
            x < innerWidth &&
            y < innerHeight
          );
        })
        .map((frame) => frame.dataset.frameBox),
    )
    .catch(() => []);

const settledSight = async (page) => {
  let last = null;
  let same = 0;
  await waitFor(
    async () => {
      await page.waitForTimeout(500);
      const next = JSON.stringify(await inSight(page));
      same = next === last && next !== '[]' ? same + 1 : 0;
      last = next;

      return same >= 5;
    },
    'the canvas stands still',
    60_000,
  );

  return JSON.parse(last);
};

const isRound = (id) => /:r1:[ab]:/u.test(id);
const isNewSection = (id) => id.startsWith('new:');

/** Studio on `one` with a second product beside it, and the ways between the two. */
const wayBackOf = async (t, one) => {
  const inspect = await freePort();
  const studio = await studioOf(t, one, {
    launcher,
    args: [`--inspect=${inspect}`],
    prepare: async (product) => {
      const other = join(dirname(product), 'produkt-b');
      await cp(product, other, { recursive: true });
      await writeFile(join(other, 'product.json'), JSON.stringify({ name: 'Produkt B' }));
    },
  });
  const { page, product } = studio;
  const main = (body) => inMain(inspect, `(() => { ${body} })()`);
  const noticeCount = () => main('return globalThis.notices.length');
  const choose = async (name) => {
    const select = page.locator('et-select').first();
    await select.click();
    await page.locator('et-select-option').filter({ hasText: name }).first().click();
    await waitFor(async () => (await select.innerText()).includes(name), `${name} is chosen`);
  };
  const goAway = async () => {
    await choose('Produkt B');
    await waitFor(() => studio.box('r1:zweite:desktop').locator('[data-ready]').count(), 'Produkt B', 60_000);
    await page.waitForTimeout(1_000);
  };
  const comeBack = async (by) => {
    if (by === 'notice') {
      await main("globalThis.notices.at(-1).emit('click'); return 1");
      await waitFor(
        async () => (await page.locator('et-select').first().innerText()).includes('Produkt A'),
        'the notice leads to Produkt A',
      );
    } else await choose('Produkt A');
    await waitFor(
      async () => (await studio.boxes()).every((id) => !id.startsWith('r1:')),
      'the frames of Produkt B are gone',
      60_000,
    );

    return settledSight(page);
  };
  const pickFirst = async () => {
    await studio.script([{ files: {}, say: 'Gut.' }]);
    await waitFor(async () => (await inSight(page)).length, 'the first round', 90_000);
    await studio.take('r1:seite');
    await waitFor(async () => (await inSight(page)).includes('page:desktop'), 'the picked page', 90_000);
    await waitFor(() => noticeCount(), 'the turn after the pick has ended', 90_000);
  };

  return { studio, page, product, noticeCount, goAway, comeBack, pickFirst };
};

for (const one of CASES)
  for (const way of ['notice', 'choice'])
    test(
      `${one.id}: who comes back by the ${way} sees the new round once, a return without one shows the page`,
      { timeout: 400_000 },
      async (t) => {
        const { section, starts } = PARTS[one.id];
        const { studio, product, noticeCount, goAway, comeBack, pickFirst } = await wayBackOf(t, one);
        const gates = await mkdtemp(join(tmpdir(), 'studio-v3-way-back-'));
        t.after(() => rm(gates, { recursive: true, force: true }));
        const shows = { round: [], page: [] };
        const expectRound = async (what, ids) => {
          await studio.file(`${way}-${what}`);
          shows.round.push([what, ids.some(isRound), ids]);
        };
        const expectPage = async (what, ids) => {
          await studio.file(`${way}-${what}`);
          shows.page.push([what, ids.includes('page:desktop') && !ids.some(isRound), ids]);
        };

        await pickFirst();

        await goAway();
        await expectPage('return without a round', await comeBack('choice'));

        const component = await componentThat(product, starts);
        const rounds = {
          section: await roundOf(product, {
            folder: `elements/${section}`,
            dir: `pages/start/${section}-round-1`,
          }),
          component: await roundOf(product, {
            folder: `components/${component}`,
            dir: `components/${component}/${component}-round-1`,
          }),
        };
        await studio.script([
          ...Object.entries(rounds).map(([kind, files]) => ({
            when: ROUND_WISH[kind],
            steps: [{ gate: join(gates, kind), starts: Object.keys(files), files }],
            say: 'Zwei Entwürfe sind da.',
          })),
          { files: {}, say: 'Gut.' },
        ]);
        for (const kind of ['section', 'component']) {
          const isLate = kind === 'component' && way === 'choice';
          if (!isLate) await studio.say(ROUND_WISH[kind]);
          const before = await noticeCount();
          await goAway();
          if (isLate) await writeAll(product, rounds[kind]);
          else {
            await writeFile(join(gates, kind), '');
            await waitFor(async () => (await noticeCount()) > before, `the notice of the ${kind} round`, 90_000);
          }
          await expectRound(`${kind} round`, await comeBack(way));
          await goAway();
          await expectPage(`second return after the ${kind} round`, await comeBack('choice'));
        }

        const wrong = [...shows.round, ...shows.page].filter(([, isRight]) => !isRight);
        t.diagnostic(JSON.stringify(shows));
        assert.deepEqual(wrong, []);
      },
    );

for (const one of CASES)
  test(
    `${one.id}: who comes back sees the page round that came meanwhile, not the round of a new section that was open`,
    { timeout: 400_000 },
    async (t) => {
      const { section } = PARTS[one.id];
      const { studio, page, product, noticeCount, goAway, comeBack, pickFirst } = await wayBackOf(t, one);
      await pickFirst();
      const more = { section: { id: 'dazu', name: 'Dazu', after: section } };
      const added = (key, text) =>
        alternativeOf('pages/start/new-sections-round-1', key, { html: `<h2>${text}</h2>`, css: '', more });
      await writeAll(product, { ...added('a', 'Der erste Weg'), ...added('b', 'Der zweite Weg') });
      await waitFor(async () => (await inSight(page)).some(isNewSection), 'the round of the new section', 60_000);

      const from = join(PAGES, one.id, 'pages/start/layouts-round-1');
      const files = Object.fromEntries(
        await Promise.all(
          (await readdir(from)).map(async (name) => [
            `pages/start/layouts-round-2/${name}`,
            await readFile(join(from, name), 'utf8'),
          ]),
        ),
      );
      const gates = await mkdtemp(join(tmpdir(), 'studio-v3-way-back-'));
      t.after(() => rm(gates, { recursive: true, force: true }));
      const steps = [{ gate: join(gates, 'page'), starts: Object.keys(files), files }];
      await studio.script([
        { when: PAGE_WISH, steps, say: 'Die Seite ist neu gezeichnet.' },
        { files: {}, say: 'Gut.' },
      ]);
      await studio.say(PAGE_WISH);
      const before = await noticeCount();
      await goAway();
      await writeFile(join(gates, 'page'), '');
      await waitFor(async () => (await noticeCount()) > before, 'the notice of the page round', 90_000);
      const back = await comeBack('choice');
      await studio.file('page-round-beside-new-section');
      t.diagnostic(JSON.stringify({ back, all: await studio.boxes() }));
      assert.ok(back.some((id) => id.startsWith('r2:')));

      await goAway();
      const again = await comeBack('choice');
      assert.ok(!again.some((id) => id.startsWith('r2:')), `the round is shown once: ${again}`);
    },
  );
