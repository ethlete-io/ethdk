import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, ROUND, studioWith, until } from './fixtures/names-turn-studio.mjs';

const writeRound = async (folder, pageId, { html }) => {
  const dir = join(folder, `pages/${pageId}/layouts-round-1`);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'seite.html'), html);
  await writeFile(join(dir, 'seite.css'), 'h1 { margin: 0; }');
  await writeFile(
    join(dir, 'seite.json'),
    JSON.stringify({ name: 'Team', why: 'Weil.', recommended: true, page: { name: 'Team' } }),
  );
};

for (const one of CASES) {
  test(`${one.id}: the pick and the reading of a further page leave the names turn of the start page alone`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await until(async () => (await studio.asked()).length === 1, 'the question');
    for (const round of [1, 2]) {
      const dir = join(studio.folder, `pages/team/layouts-round-${round}`);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, 'seite.html'), one.further);
      await writeFile(join(dir, 'seite.css'), 'h1 { margin: 0; }');
      await writeFile(
        join(dir, 'seite.json'),
        JSON.stringify({ name: 'Team', why: 'Weil.', recommended: true, page: { name: 'Team' } }),
      );
      await studio.call('page:show', { pageId: 'team' });
      await until(
        () =>
          studio.events.some(
            ({ type, pageId, layoutRounds }) =>
              type === 'start' && pageId === 'team' && layoutRounds.some(({ number }) => number === round),
          ),
        'the round of the further page in a start event',
      );
      await studio.pick(round, { pageId: 'team' });
    }
    await delay(500);

    assert.deepEqual(await studio.ended(), []);
    assert.equal((await studio.asked()).length, 1);
    assert.match(await readFile(join(studio.folder, 'pages/team/content.html'), 'utf8'), /data-section="team"/u);
    await studio.open('names');
    await until(studio.isNamed, 'the names of the start page');
    assert.equal((await studio.asked()).length, 1);
    assert.deepEqual(
      studio.logged.filter((line) => line.includes('extraction of')),
      [],
    );
  });

  test(`${one.id}: a new pick of the start page still names what the pick of a further page brought`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await until(async () => (await studio.asked()).length === 1, 'the first question');
    await writeRound(studio.folder, 'team', {
      html: one.further.replace(
        '</section>',
        `${['Eins', 'Zwei'].map((word) => `<div class="tile"><h3>${word}</h3><p>${word} mehr</p></div>`).join('')}</section>`,
      ),
    });
    const before = (await studio.ids()).components;
    await studio.untilShown('team', 1);
    await studio.pick(1, { pageId: 'team' });
    const [added] = (await studio.ids()).components.filter((id) => !before.includes(id));
    assert.ok(added, `the further page brings a component: ${studio.logged}`);
    await until(async () => (await studio.asked()).length === 2, 'the question with the further page');
    await studio.answer({ [`components/${one.component}`]: 'Neuer Name', [`components/${added}`]: 'Platz' });
    await cp(join(studio.folder, `${ROUND}1`), join(studio.folder, `${ROUND}2`), { recursive: true });
    await studio.untilShown('start', 2);
    await studio.pick(2, { pageId: 'start' });
    await studio.open('names');

    await until(async () => (await studio.ids()).components.includes('platz'), 'the name of the further component');
    assert.ok((await studio.ids()).components.includes('neuer-name'));
  });
}
