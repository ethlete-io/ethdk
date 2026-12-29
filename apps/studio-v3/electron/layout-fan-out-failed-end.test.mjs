import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  LOGO_PICK,
  TEST_LIMIT_MS,
  drawnOf,
  lastStart,
  studioWith,
  until,
  workersOf,
} from './fixtures/fan-out-studio.mjs';
import { fixtureLooks } from './fixtures/looks.mjs';

for (const { product, names, section } of [
  {
    product: 'lagerleitstand',
    names: { schicht: 'Schichtplan', tor: 'Torbelegung', halle: 'Hallenplan' },
    section: 'ankunft',
  },
  {
    product: 'tischlerei',
    names: { eiche: 'Eiche hell', werkbank: 'Werkbank', furnier: 'Furnier' },
    section: 'moebel',
  },
]) {
  const [planned, other, third] = Object.keys(names);
  const briefOf = (ids) => ({
    variants: ids.map((id, at) => ({
      id,
      name: names[id],
      direction: `${names[id]} steht vorn.`,
      why: `${names[id]} zuerst.`,
      recommended: id === planned,
      foundations: fixtureLooks()[at],
    })),
  });
  const html = (id) => `<main data-section="${section}"><h1>${names[id]}</h1></main>\n`;

  const startedRound = async (t, ids = [planned, other]) => {
    const studio = await studioWith({ brief: briefOf(ids), renderCheck: async () => ({ frames: [], findings: [] }) });
    t.after(() => studio.close());
    await writeFile(
      join(studio.dir, 'drafts.json'),
      JSON.stringify(Object.fromEntries(ids.map((id) => [id, [html(id)]]))),
    );
    await studio.call('product:watch', studio.request);
    await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
    await studio.open('parent-1');
    await until(
      async () => (await studio.turns()).filter(({ role }) => role === 'worker').length === ids.length,
      'workers',
    );

    return studio;
  };
  const isFree = ({ events }) => events.findLast(({ type }) => type === 'busy')?.busy === false;
  const textsOf = ({ events }, type) => events.filter((event) => event.type === type).map(({ text }) => text);
  const isDropped = ({ events }, id) =>
    events
      .findLast(({ type, round }) => type === 'status' && round)
      ?.round.variants.some(({ name, state }) => name === names[id] && state === 'abgebrochen');
  /** An unreadable journal: the finished version of a draft cannot be put back. */
  const journalOf = ({ folder }) => join(folder, 'start', 'replacing.json');

  const checkOnlyOther = async (studio) => {
    assert.ok(
      textsOf(studio, 'text').includes(
        `Eine Seite ist fertig: „${names[other]}“. „${names[planned]}“ ist nicht dabei, weil der Entwurf nicht gelungen ist.`,
      ),
    );
    assert.deepEqual(textsOf(studio, 'error'), []);
    assert.deepEqual(
      drawnOf(lastStart(studio.events)).map(({ id }) => id),
      [other],
    );
    assert.deepEqual(
      (await readdir(studio.roundDir)).filter((name) => name.startsWith(planned)),
      [],
    );
  };

  test(`${product}: a draft whose end fails leaves like a failed one`, { timeout: TEST_LIMIT_MS }, async (t) => {
    const studio = await startedRound(t);
    await mkdir(journalOf(studio), { recursive: true });
    await studio.open(`${planned}-1`);
    await until(() => isDropped(studio, planned), 'the draft counts as failed');
    await rm(journalOf(studio), { recursive: true });
    await studio.open(`${other}-1`);
    await until(() => isFree(studio), 'the chat is free');

    await checkOnlyOther(studio);
  });

  test(
    `${product}: a draft Studio cannot take over leaves like a failed one`,
    { timeout: TEST_LIMIT_MS },
    async (t) => {
      const studio = await startedRound(t);
      await mkdir(join(studio.roundDir, `${planned}.json`));
      await studio.open(`${planned}-1`);
      await until(() => isDropped(studio, planned), 'the draft counts as failed');
      await studio.open(`${other}-1`);
      await until(() => isFree(studio), 'the chat is free');

      await checkOnlyOther(studio);
    },
  );

  test(
    `${product}: a round in which every end fails closes and can start again`,
    { timeout: TEST_LIMIT_MS },
    async (t) => {
      const studio = await startedRound(t);
      await mkdir(journalOf(studio), { recursive: true });
      await Promise.all([planned, other].map((id) => studio.open(`${id}-1`)));
      await until(() => isFree(studio), 'the chat is free');

      assert.ok(textsOf(studio, 'error').includes('Die Entwürfe der Startseite sind nicht gelungen.'));
      await rm(journalOf(studio), { recursive: true });
      await studio.open('parent-2');
      await studio.call('chat:send', {
        ...studio.request,
        text: 'Zeichne die Startseite noch einmal.',
        step: 'startseite',
        context: null,
        contextSection: null,
        commentIds: [],
      });
      await until(async () => workersOf(await studio.launches()).length === 4, 'two new drafts');
    },
  );

  test(
    `${product}: a round closes when its next recommendation cannot be written`,
    { timeout: TEST_LIMIT_MS },
    async (t) => {
      const studio = await startedRound(t, [planned, other, third]);
      await Promise.all([other, third].map((id) => studio.open(`${id}-1`)));
      const { variants } = briefOf([other, third]);
      const isDone = ({ round }) =>
        variants.every(({ name }) => round.variants.some((one) => one.name === name && one.state === 'fertig'));
      await until(() => studio.events.some((event) => event.round && isDone(event)), 'two finished drafts');
      await rm(join(studio.roundDir, `${other}.json`));
      await mkdir(join(studio.roundDir, `${planned}.json`));
      await studio.open(`${planned}-1`);
      await until(() => isFree(studio), 'the chat is free');

      assert.deepEqual(textsOf(studio, 'error'), []);
      assert.ok(drawnOf(lastStart(studio.events)).some(({ id }) => id === third));
    },
  );
}
