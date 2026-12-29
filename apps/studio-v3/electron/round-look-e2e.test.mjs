import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { alternativeOf, CASES, studioOf, wishOf } from './fixtures/further-studio.mjs';
import { OPEN_ROUND, rewrittenOf, STANDING, withThird } from './fixtures/open-round.mjs';

const shotDir = process.env['STUDIO_V3_FLOW_SHOTS'];
const LOOK = 'So sieht deine Variante gerendert aus';
const FAULTY = 'h1 { margin: 24px; width: 1100px; font-size: 40px; }';
const REPAIRED = 'h1 { margin: 24px; font-size: 32px; }';

const [lager, tischlerei] = CASES;
const ROUNDS = [
  { one: tischlerei, what: 'start page round 2', page: 'start', number: 2, wish: 'Zeig mir die Seite ruhiger.' },
  { one: lager, what: 'the first round of a further page', page: 'schichten', number: 1, name: 'Schichten' },
];

for (const { one, what, page: pageId, number, wish, name } of ROUNDS) {
  test(`${one.id}: ${what} lands only after its agent saw and repaired it`, { timeout: 600_000 }, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-round-look-'));
    const log = join(dir, 'turns.log');
    const gate = join(dir, 'repair');
    process.env.FAKE_AGENT_TURN_LOG = log;
    const studio = await studioOf(t, one).finally(() =>
      t.after(async () => {
        delete process.env.FAKE_AGENT_TURN_LOG;
        await rm(dir, { recursive: true, force: true });
      }),
    );
    const { page, shows } = studio;
    const round = `pages/${pageId}/layouts-round-${number}`;
    const shared = pageId === 'start' ? ' data-shared' : '';
    const html = `<section data-section="gruss" data-name="Gruß"${shared}><h1 style="margin: 0">Werktags sind wir ab sieben Uhr in der Halle</h1></section>`;
    const more = name ? { page: { name } } : {};
    await studio.script([
      { when: LOOK, say: 'Repariert.', gate, files: { [`${round}/a.css`]: REPAIRED } },
      {
        said: wish ?? wishOf(name),
        say: 'Zwei Wege gezeichnet.',
        files: {
          ...alternativeOf(round, 'a', { html, css: FAULTY, more }),
          ...alternativeOf(round, 'b', { html: html.replace('sieben', 'acht'), css: REPAIRED, more }),
        },
      },
    ]);
    if (!wish) {
      await studio.take('r1:seite');
      await shows('page:phone', '');
    } else await shows('r1:seite:phone', '');
    const before = await studio.boxes();
    if (wish) await studio.say(wish);
    else await studio.build(name);

    const looks = async () =>
      (await readFile(log, 'utf8'))
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
        .filter((text) => text.includes(LOOK));
    await waitFor(async () => (await looks()).length, 'the shots reach the chat session', 90_000);
    const [text] = await looks();
    assert.match(
      text,
      /Variante „Weg a“:\nStudio hat deine Variante nicht übernommen:\n- Mobil, .*ragt über den Rand/u,
    );
    assert.match(text, /Variante „Weg b“:\nSo sieht deine Variante gerendert aus/u);
    const shots = [...text.matchAll(/px\): (.+\.png)$/gmu)].map(([, path]) => path);
    assert.equal(shots.length, 6, 'desktop, phone and the first phone screen of both variants');
    for (const path of shots) assert.equal((await readFile(path)).subarray(1, 4).toString('latin1'), 'PNG');
    if (shotDir) {
      await mkdir(shotDir, { recursive: true });
      await copyFile(
        shots.find((path) => path.endsWith('a-phone.png')),
        join(shotDir, `${one.id}-agent-sees.png`),
      );
    }

    await page.waitForTimeout(1_500);
    assert.deepEqual(await studio.boxes(), before, 'nothing new on the canvas while the look runs');
    await studio.shot('1-faulty-not-shown');

    await writeFile(gate, '');
    await studio.take(`r${number}:a`);
    await studio.shot('2-repaired-picked');
    await shows('page:phone', 'Werktags');
    await studio.phoneShot('3-repaired-390');
    assert.match(await studio.read(`${round}/a.css`).catch(() => REPAIRED), /font-size: 32px/u);
    const { width, scroll } = await studio
      .box('page:phone')
      .locator('[data-section="gruss"] h1')
      .evaluate((title) => ({ width: title.offsetWidth, scroll: title.scrollWidth }));
    assert.ok(width <= 390 && scroll <= 390, `the picked title is ${width} px wide`);
    const [, second, ...others] = await looks();
    assert.match(second, /Variante „Weg a“:[^]*Das ist die Seite nach deiner Änderung/u);
    assert.doesNotMatch(second, /Weg b/u, 'the unchanged variant is not sent again');
    assert.equal(others.length, 0, 'the limit of the first round holds');
  });
}

test(
  `${lager.id}: after a picked start page, its next round and round 2 of a further page land only after the look`,
  { timeout: 900_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-round-look-'));
    const log = join(dir, 'turns.log');
    process.env.FAKE_AGENT_TURN_LOG = log;
    const studio = await studioOf(t, lager).finally(() =>
      t.after(async () => {
        delete process.env.FAKE_AGENT_TURN_LOG;
        await rm(dir, { recursive: true, force: true });
      }),
    );
    const { page } = studio;
    const drawn = (pageId, number, title, more = {}) => {
      const [section, name, shared] = pageId === 'start' ? ['gruss', 'Gruß', ' data-shared'] : ['dienst', 'Dienst', ''];
      const html = `<section data-section="${section}" data-name="${name}"${shared}><h1 style="margin: 0">${title}</h1></section>`;
      const round = `pages/${pageId}/layouts-round-${number}`;

      return {
        say: 'Zwei Wege gezeichnet.',
        files: {
          ...alternativeOf(round, 'a', { html, css: REPAIRED, more }),
          ...alternativeOf(round, 'b', { html: html.replace('</h1>', ' heute</h1>'), css: REPAIRED, more }),
        },
      };
    };
    const further = { page: { name: 'Schichten' } };
    const gated = [
      ['start', 2],
      ['schichten', 2],
    ].map(([pageId, number]) => ({ path: `pages/${pageId}/layouts-round-${number}/a.html`, gate: join(dir, pageId) }));
    const startWish = 'Zeig mir die Startseite ruhiger.';
    const pageWish = 'Zeig mir diese Seite auch ruhiger.';
    await studio.script([
      ...gated.map(({ path, gate }) => ({ when: path, say: 'Passt so.', gate, files: {} })),
      { when: startWish, ...drawn('start', 2, 'Guten Morgen in der Halle') },
      { said: wishOf('Schichten'), ...drawn('schichten', 1, 'Wer früh da ist', further) },
      { when: pageWish, ...drawn('schichten', 2, 'Wer spät da ist', further) },
    ]);
    const looksAt = async (path) =>
      (await readFile(log, 'utf8')).split('\n').filter((line) => line.includes(LOOK) && line.includes(path)).length;
    const landsAfterTheLook = async ({ path, gate }) => {
      await waitFor(() => looksAt(path), `the look at ${path}`, 90_000);
      await page.waitForTimeout(1_500);
      const ids = await studio.boxes();
      assert.ok(!ids.some((id) => id.startsWith('r2:')), `${path} is not shown while the look runs: ${ids}`);
      await writeFile(gate, '');
      await studio.take('r2:a');
    };

    await studio.take('r1:seite');
    await studio.say(startWish);
    await landsAfterTheLook(gated[0]);
    await studio.shows('page:phone', 'Guten Morgen');
    await studio.build('Schichten');
    await studio.take('r1:a');
    await studio.shows('page:phone', 'Wer früh da ist');
    await studio.say(pageWish);
    await landsAfterTheLook(gated[1]);
    await studio.shows('page:phone', 'Wer spät da ist');
  },
);

for (const [one, { title, member }] of [
  [tischlerei, { title: 'Guten Morgen in der Werkstatt', member: 'holz' }],
  [lager, { title: 'Guten Morgen in der Halle', member: 'tor' }],
])
  test(`${one.id}: a page whose first state throws is drawn at rest`, { timeout: 600_000 }, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-v3-throwing-state-'));
    const log = join(dir, 'turns.log');
    process.env.FAKE_AGENT_TURN_LOG = log;
    const studio = await studioOf(t, one).finally(() =>
      t.after(async () => {
        delete process.env.FAKE_AGENT_TURN_LOG;
        await rm(dir, { recursive: true, force: true });
      }),
    );
    const round = 'pages/start/layouts-round-2';
    const html = `<section data-section="gruss" data-name="Gruß" data-shared><h1>${title}</h1><p>{{ ${member}().length }}</p></section>`;
    const css = `${REPAIRED} section { min-height: 300px; background: rgb(255, 0, 200); }`;
    const source = `export class Seite { protected ${member} = signal('Eiche'); }`;
    const wish = 'Zeig mir die Seite ruhiger.';
    await studio.script([
      { when: LOOK, say: 'Repariert.', files: { [`${round}/a.drawings.html`]: '<page data-drawing="Ruhe"></page>' } },
      {
        said: wish,
        say: 'Zwei Wege gezeichnet.',
        files: {
          ...alternativeOf(round, 'a', { html, css, source }),
          [`${round}/a.drawings.html`]: `<page data-drawing="Wirft" [${member}]="null"></page>`,
          ...alternativeOf(round, 'b', { html: html.replace('Morgen', 'Abend'), css, source }),
        },
      },
    ]);
    await studio.shows('r1:seite:phone', '');
    await studio.say(wish);
    const looks = async () =>
      (await readFile(log, 'utf8'))
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
        .filter((text) => text.includes(LOOK));
    await waitFor(async () => (await looks()).length, 'the look at the page', 120_000);
    const [text] = await looks();
    const own = text.split(/(?=Variante „Weg )/u).find((part) => part.startsWith('Variante „Weg a“')) ?? '';
    assert.match(own, /zeigt Studio nicht:\n- „Wirft“: /u, text);
    assert.doesNotMatch(own, /nicht übernommen/u);
    const shots = [...own.matchAll(/px\): (.+\.png)$/gmu)].map(([, path]) => path);
    assert.equal(shots.length, 3, own);
    for (const path of shots) {
      const { data } = PNG.sync.read(await readFile(path));
      let painted = 0;
      for (let at = 0; at < data.length; at += 4) if (data[at] > 240 && data[at + 1] < 15) painted++;
      assert.ok(painted > 10_000, `${path} shows the page`);
    }
    if (shotDir) {
      await mkdir(shotDir, { recursive: true });
      await copyFile(shots[0], join(shotDir, `${one.id}-throwing-state.png`));
    }
    await studio.take('r2:a');
    await studio.shows('page:phone', title);
  });

for (const one of CASES) {
  test(
    `${one.id}: rewritten variants of the open round stand as they were until the look is through`,
    { timeout: 600_000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'studio-v3-rewrite-'));
      const log = join(dir, 'turns.log');
      process.env.FAKE_AGENT_TURN_LOG = log;
      const studio = await studioOf(t, one).finally(() =>
        t.after(async () => {
          delete process.env.FAKE_AGENT_TURN_LOG;
          await rm(dir, { recursive: true, force: true });
        }),
      );
      const { page, shows } = studio;
      const chips = page.locator('[data-chip$=":desktop"]');
      const idsOf = async (selector) =>
        (
          await chips
            .filter({ has: page.locator(selector) })
            .evaluateAll((all) => all.map(({ dataset }) => dataset.chip))
        )
          .map((id) => id.split(':')[1])
          .sort();
      const pickable = () => idsOf('[role="button"]:not([aria-disabled])');
      const looks = async () => (await readFile(log, 'utf8')).split('\n').filter((line) => line.includes(LOOK));
      const textsNow = () => Promise.all(STANDING.map((id) => studio.box(`r1:${id}:phone`).innerText()));
      const standsStill = async (texts, what) => {
        await page.waitForTimeout(1_500);
        assert.deepEqual((await studio.boxes()).sort(), frames, `${what}: no further frame`);
        assert.deepEqual(await textsNow(), texts, `${what}: every variant as it was`);
      };
      const turnOf = (when, ids, title, css) => {
        const { starts, files } = rewrittenOf(ids, {
          html: (id) =>
            `<section data-section="gruss" data-name="Gruß" data-shared><h1>${title}, Weg ${id}</h1></section>`,
          css,
        });

        return { when, say: 'Neu gezeichnet.', steps: [{ starts }], gate: join(dir, when), files };
      };
      const ALL = 'Zeichne alle drei mit mehr Luft.';
      const ONE = 'Zeichne die dritte noch ruhiger.';
      await studio.script([
        {
          when: LOOK,
          say: 'Repariert.',
          gate: join(dir, 'repair'),
          files: { [`${OPEN_ROUND}/zweite.css`]: REPAIRED },
        },
        turnOf(ALL, STANDING, 'Guten Morgen', (id) => (id === 'zweite' ? FAULTY : REPAIRED)),
        turnOf(ONE, ['dritte'], 'Guten Abend', () => REPAIRED),
      ]);
      await withThird(studio.product);
      await waitFor(async () => (await pickable()).join() === STANDING.join(), 'the open round of three', 60_000);
      await shows('r1:seite:phone', '');
      const frames = (await studio.boxes()).sort();
      for (const id of STANDING) await shows(`r1:${id}:phone`, '');
      const old = await textsNow();
      assert.ok(old.every(Boolean), 'the pages are drawn before they are rewritten');
      await studio.fit();
      await page.locator('[data-chip="r1:seite:desktop"] [role="button"]').click();
      await studio.button('Übernehmen').waitFor();

      await studio.say(ALL);
      await standsStill(old, 'while all three are drawn');
      await studio.shot('1-all-during');
      await writeFile(join(dir, ALL), '');
      await waitFor(async () => (await looks()).length, 'the look at the rewritten round', 90_000);
      const [look] = await looks();
      for (const id of STANDING) assert.ok(look.includes(`${id}-phone.png`), `${id} is looked at`);
      await standsStill(old, 'while the look at all three runs');
      await studio.shot('2-all-look');
      await writeFile(join(dir, 'repair'), '');
      for (const id of STANDING) await shows(`r1:${id}:phone`, `Guten Morgen, Weg ${id}`);
      await waitFor(async () => (await pickable()).join() === STANDING.join(), 'the round can be picked', 90_000);
      assert.deepEqual((await studio.boxes()).sort(), frames);
      const landed = await textsNow();
      await studio.shot('3-all-after');

      const before = (await looks()).length;
      await studio.say(ONE);
      await standsStill(landed, 'while the third is drawn');
      await studio.shot('4-one-during');
      await writeFile(join(dir, ONE), '');
      await waitFor(async () => (await looks()).length > before, 'the look at the third', 90_000);
      const last = (await looks()).at(-1);
      assert.ok(last.includes('dritte-phone.png') && !/(?:seite|zweite)-phone\.png/u.test(last));
      await shows('r1:dritte:phone', 'Guten Abend, Weg dritte');
      assert.deepEqual((await studio.boxes()).sort(), frames);
      await shows('r1:seite:phone', 'Guten Morgen, Weg seite');
      await studio.shot('5-one-after');
      await studio.take('r1:dritte');
      await shows('page:phone', 'Guten Abend, Weg dritte');
    },
  );
}
