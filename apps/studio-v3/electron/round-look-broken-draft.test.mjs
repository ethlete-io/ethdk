import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { adoptOption } from './adopt.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { alternativeOf, CASES } from './fixtures/further-studio.mjs';
import { writeFiles } from './fixtures/section-pick.mjs';
import {
  AGAIN,
  FAILED_B,
  FAILS,
  FAULTY,
  htmlOf,
  LOOK,
  MEANWHILE,
  PLACES,
  ROUND,
  studioWith,
  until,
  WISH,
} from './fixtures/look-studio.mjs';
import { REPAIR_TEXT } from './pick-repair.mjs';

const UNREADABLE = [
  ['json', '{ "name": "Weg b", ', 'b'],
  ['html', '', 'Weg b'],
];

const HEAD_WISH = 'Mach den Kopf neu.';
const DRAWN = { html: '<p>Neu</p>', css: 'p { margin: 0; }' };

const sectionRoundOf = async (t, one, { files, script = [] }) => {
  const { id: section } = one.header;
  const studio = await studioWith(t, one, {
    render: () => [],
    prepare: async (product) => {
      await adoptOption(product, { step: 'startseite', round: 1, id: 'seite' });
      askAbout(product, [section]);
    },
    script: [{ when: HEAD_WISH, say: 'Gezeichnet.', files: files(`pages/start/${section}-round-1`) }, ...script],
  });

  return {
    ...studio,
    shown: () =>
      studio.events
        .findLast(({ type }) => type === 'start')
        ?.sectionRounds.find((round) => round.section === section && round.number === 1)?.alternatives ?? null,
    asks: async (error) => (await studio.turns()).filter((turn) => turn.includes(error)).length,
    isIdle: () => studio.events.findLast(({ type }) => type === 'busy')?.busy === false,
    errorLines: () => studio.events.filter(({ type }) => type === 'error').map(({ text }) => text),
  };
};

for (const one of CASES) {
  for (const [ext, broken, name] of UNREADABLE)
    test(`${one.id}: an alternative whose ${ext} file cannot be read leaves the round once the agent gave up`, async (t) => {
      const studio = await sectionRoundOf(t, one, {
        files: (dir) => ({
          ...alternativeOf(dir, 'a', DRAWN),
          ...alternativeOf(dir, 'b', DRAWN),
          [`${dir}/b.${ext}`]: broken,
        }),
      });
      const asks = () => studio.asks(`b.${ext} ist ungültig`);
      await studio.say(HEAD_WISH);
      await until(async () => (await asks()) === 1 && studio.shown() && studio.isIdle(), 'the round after the repairs');

      assert.deepEqual(
        studio.shown().map(({ id, recommended, inWork }) => [id, recommended, inWork]),
        [['a', false, false]],
      );
      assert.deepEqual(studio.errorLines(), [`„${name}“ ist nicht dabei, weil der Entwurf nicht gelungen ist.`]);

      await studio.say(MEANWHILE);
      await until(async () => (await studio.turns()).some((turn) => turn.includes(MEANWHILE)), 'the next message');
      await until(studio.isIdle, 'the end of the next turn');
      assert.equal(await asks(), 1, 'what the agent gave up does not go back to it');
    });

  test(`${one.id}: an alternative the agent broke stays in its round while the agent repairs it`, async (t) => {
    const breaking = 'Mach den zweiten Weg kräftiger.';
    const error = 'b.html ist ungültig';
    const dir = `pages/start/${one.header.id}-round-1`;
    const folder = await mkdtemp(join(tmpdir(), 'studio-v3-gate-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const gate = join(folder, 'open');
    const studio = await sectionRoundOf(t, one, {
      files: () => ({ ...alternativeOf(dir, 'a', DRAWN), ...alternativeOf(dir, 'b', DRAWN) }),
      script: [
        { when: error, say: 'Gut.', gate },
        { when: breaking, say: 'Kräftiger.', files: { [`${dir}/b.html`]: '' } },
      ],
    });
    const ids = () => studio.shown()?.map(({ id }) => id);
    await studio.say(HEAD_WISH);
    await until(() => ids()?.length === 2 && studio.isIdle(), 'the round of two');
    await studio.say(breaking);
    await until(async () => (await studio.asks(error)) === 1, 'the first repair');
    await studio.call('product:watch', studio.request);
    await delay(300);

    assert.deepEqual(ids(), ['a', 'b']);
    assert.deepEqual(studio.errorLines(), []);
    await writeFile(gate, '');
    await until(() => ids()?.length === 1 && studio.isIdle(), 'the round after the repairs');
    assert.deepEqual(ids(), ['a']);
  });

  test(`${one.id}: a round whose place Studio cannot carry out leaves once the agent gave up`, async (t) => {
    const place = { name: 'Weg a', why: 'Weil.', direct: true, after: 'nirgends' };
    const error = 'a.json ist ungültig';
    const studio = await sectionRoundOf(t, one, {
      files: (dir) => ({
        ...alternativeOf(dir, 'b', { ...DRAWN, more: { replace: true } }),
        [`${dir}/a.json`]: JSON.stringify(place),
      }),
    });
    await studio.say(HEAD_WISH);
    await until(async () => (await studio.asks(error)) === 1 && studio.isIdle(), 'the end of the repairs');
    await until(() => studio.errorLines().length === 2, 'the lines of the round');

    assert.equal(studio.shown(), null);
    assert.deepEqual(
      studio.errorLines(),
      ['Weg a', 'Weg b'].map((name) => `„${name}“ ist nicht dabei, weil der Entwurf nicht gelungen ist.`),
    );
  });
}

const openedBrokenOf = async (t, one, kind, { isRepaired = false } = {}) => {
  let place;
  const studio = await studioWith(t, one, {
    render: () => [],
    prepare: async (product) => {
      place = await PLACES[kind](product, one);
      const drawn = (id) => place.htmlOf?.(id) ?? `<p>${id}</p>`;
      for (const id of ['a', 'b'])
        await writeFiles(product, alternativeOf(place.dir, id, { html: drawn(id), css: 'p { margin: 0; }' }));
      place.drawn = drawn('b');
      await writeFile(
        join(product, `${place.dir}/b.html`),
        place.drawn.replace('</', `${FAILS['cannot be picked']}</`),
      );
    },
  });
  const broken = `${place.dir}/b.html, Variante`;
  await writeFile(
    join(studio.dir, 'script.json'),
    JSON.stringify([
      { when: broken, say: 'Gut.', files: isRepaired ? { [`${place.dir}/b.html`]: place.drawn } : {} },
      { when: AGAIN, say: 'Gern.' },
    ]),
  );
  const start = () => studio.events.findLast(({ type }) => type === 'start');
  const shown = () =>
    (place.kind === 'page'
      ? start()?.layoutRounds.at(-1)?.variants
      : start()?.sectionRounds.find(({ section }) => section === place.target)?.alternatives) ?? [];
  await until(() => shown().length, 'the round');

  return {
    ...studio,
    ids: () => shown().map(({ id }) => id),
    asks: async () => (await studio.turns()).filter((turn) => turn.includes(broken)).length,
    isIdle: () => studio.events.findLast(({ type }) => type === 'busy')?.busy === false,
    errorLines: () => studio.events.filter(({ type }) => type === 'error').map(({ text }) => text),
  };
};

for (const one of CASES)
  for (const kind of ['start page', 'section', 'component']) {
    test(`${one.id}: a draft of a ${kind} round that was broken when Studio opened goes to the agent with the next message, the chat names it once`, async (t) => {
      const studio = await openedBrokenOf(t, one, kind);
      await studio.call('product:watch', studio.request);
      await delay(500);
      assert.deepEqual(studio.ids(), ['a']);
      assert.deepEqual(studio.errorLines(), []);
      assert.equal(await studio.asks(), 0, 'no turn starts by itself');

      await studio.say(AGAIN);
      await until(async () => (await studio.asks()) === 1 && studio.isIdle(), 'the last repair');
      await until(() => studio.errorLines().length, 'the line in the chat');
      assert.deepEqual(studio.ids(), ['a']);

      await studio.say(MEANWHILE);
      await until(async () => (await studio.turns()).some((turn) => turn.includes(MEANWHILE)), 'the next message');
      await until(studio.isIdle, 'the end of the next turn');
      await studio.call('product:watch', studio.request);
      assert.equal(await studio.asks(), 1);
      assert.deepEqual(studio.errorLines(), [FAILED_B]);
    });

    test(`${one.id}: a draft of a ${kind} round that was broken when Studio opened is back once the agent repaired it`, async (t) => {
      const studio = await openedBrokenOf(t, one, kind, { isRepaired: true });
      assert.deepEqual(studio.ids(), ['a']);
      await studio.say(AGAIN);
      await until(() => studio.ids().length === 2 && studio.isIdle(), 'both drafts');
      assert.equal(await studio.asks(), 1);
      assert.deepEqual(studio.errorLines(), []);
    });
  }

const UNCUT = 'nicht in Bausteine zerlegen';
const errorLinesOf = ({ events }) => events.filter(({ type }) => type === 'error').map(({ text }) => text);

for (const one of CASES) {
  test(`${one.id}: a draft whose answer to the look cannot be cut is offered as it was before`, async (t) => {
    const path = `${ROUND}/b.html`;
    const uncut = (text) => ({ [path]: htmlOf(`${text} { offen`) });
    const studio = await studioWith(t, one, {
      render: () => [],
      files: uncut('Eins'),
      script: [
        { when: UNCUT, say: 'Gut.', files: { [path]: htmlOf('Zwei') } },
        { when: LOOK, say: 'Kräftiger.', files: uncut('Drei') },
      ],
    });
    await studio.say(WISH);
    await until(async () => (await studio.looks()).length, 'the look');
    await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the end of the look');

    assert.equal((await studio.turns()).filter((turn) => turn.includes(UNCUT)).length, 1);
    assert.equal(await readFile(join(studio.product, path), 'utf8'), htmlOf('Zwei'));
    assert.deepEqual(
      studio.variants().map(({ id, inWork }) => [id, inWork]),
      [
        ['a', false],
        ['b', false],
      ],
    );
    assert.deepEqual(errorLinesOf(studio), []);
    await studio.pick('b');
    assert.ok(studio.picked());
  });

  test(`${one.id}: a draft that cannot be cut before or after its repair stays out, the chat names it once`, async (t) => {
    const path = `${ROUND}/b.html`;
    const uncut = (text) => ({ [path]: htmlOf(`${text} { offen`) });
    const studio = await studioWith(t, one, {
      render: () => [],
      files: uncut('Eins'),
      script: [
        { when: UNCUT, say: 'Gut.', files: uncut('Zwei') },
        { when: LOOK, say: 'Passt.' },
      ],
    });
    const isIdle = () => studio.events.findLast(({ type }) => type === 'busy')?.busy === false;
    await studio.say(WISH);
    await until(async () => (await studio.looks()).length && isIdle(), 'the end of the look');

    assert.deepEqual(
      studio.variants().map(({ id }) => id),
      ['a'],
    );
    assert.deepEqual(errorLinesOf(studio), [FAILED_B]);

    await studio.say(MEANWHILE);
    await until(async () => (await studio.turns()).some((turn) => turn.includes(MEANWHILE)), 'the next message');
    await until(isIdle, 'the end of the next turn');
    assert.deepEqual(errorLinesOf(studio), [FAILED_B]);
  });

  for (const way of ['the look asks', 'the person writes during the look'])
    test(`${one.id}: a refused pick whose repair failed is told as left out once when ${way}`, async (t) => {
      const drawn = (dir, id, html, more) => alternativeOf(dir, id, { html, css: FAULTY, more });
      const isWriting = way !== 'the look asks';
      const folder = await mkdtemp(join(tmpdir(), 'studio-v3-gate-'));
      t.after(() => rm(folder, { recursive: true, force: true }));
      const [wish, answer] = ['wish', 'answer'].map((name) => join(folder, name));
      const looked = Promise.withResolvers();
      let isLooking = false;
      let page;
      const studio = await studioWith(t, one, {
        render: async () => {
          isLooking = true;
          if (isWriting) await looked.promise;

          return [];
        },
        prepare: async (product) => {
          page = await PLACES.page(product, one);
          for (const id of ['a', 'b'])
            await writeFiles(product, drawn(page.dir, id, page.htmlOf(id), { page: page.page }));
        },
        script: [
          { when: UNCUT, say: 'Gut.' },
          { when: LOOK, say: 'Passt.', gate: answer },
          { when: MEANWHILE, say: 'Ich kürze sie.', gate: answer },
          {
            when: WISH,
            say: 'Gezeichnet.',
            gate: wish,
            files: { ...drawn(ROUND, 'a', htmlOf('Morgen')), ...drawn(ROUND, 'b', htmlOf('Abend')) },
          },
        ],
      });
      const asks = async () => (await studio.turns()).filter((turn) => turn.includes(UNCUT)).length;
      const isIdle = () => studio.events.findLast(({ type }) => type === 'busy')?.busy === false;
      const heard = async () => (await studio.turns()).some((turn) => turn.includes(MEANWHILE));
      await writeFile(join(studio.product, `${page.dir}/b.html`), page.htmlOf('b {{ fehlt }}'));
      void studio.say(WISH);
      await until(async () => (await studio.turns()).length, 'the agent is at work');
      const { pageId } = page;
      await studio.call('option:adopt', {
        ...studio.request,
        ...{ step: 'startseite', round: 1, id: 'b', pageId, text: 'Weg b.' },
      });
      const said = studio.events.filter(({ type }) => type === 'text').map(({ text }) => text);
      assert.ok(said.includes(REPAIR_TEXT), 'the pick is refused');
      await writeFile(wish, '');
      if (isWriting) {
        await until(() => isLooking, 'the look');
        void studio.say(MEANWHILE);
        await until(heard, 'the message during the look');
        looked.resolve();
      } else await until(async () => (await studio.looks()).length, 'the ask of the look');
      await delay(500);
      await writeFile(answer, '');
      await until(isIdle, 'the end of the turns');
      await delay(1000);
      await until(isIdle, 'the end of the checks');
      assert.deepEqual(errorLinesOf(studio), [FAILED_B]);

      await studio.say(AGAIN);
      await until(async () => (await studio.turns()).some((turn) => turn.includes(AGAIN)), 'the next message');
      await until(isIdle, 'the end of the next turn');
      assert.deepEqual(errorLinesOf(studio), [FAILED_B]);
      assert.equal(await asks(), 1);
    });
}
