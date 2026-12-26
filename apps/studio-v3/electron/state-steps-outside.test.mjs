import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun, editOutside } from './fixtures/state-steps-studio.mjs';
import { startStateOf } from './product-state.mjs';

const PRINCIPLE = 'Weniger ist genug.';
const LIST = { name: 'Liste', fields: { titel: 'Titel' }, rows: [{ titel: 'Eins' }] };

const withAllToWrite = async (folder, section) => {
  const page = join(folder, 'pages/start/layouts-round-1/seite.html');
  const html = await fs.readFile(page, 'utf8');
  const start = html.indexOf('>', html.indexOf(`data-section="${section}"`)) + 1;
  const picture = '<studio-media kind="image" asset="platz" label="Platz" purpose="Foto" aspect="4:3"></studio-media>';
  await fs.writeFile(page, `${html.slice(0, start)}${picture}${html.slice(start)}`);
  await fs.mkdir(join(folder, 'data'), { recursive: true });
  await fs.writeFile(join(folder, 'data/liste.json'), JSON.stringify(LIST));
  const brief = join(folder, 'start/brief.json');
  const stored = JSON.parse(await fs.readFile(brief, 'utf8').catch(() => '{}'));
  await fs.writeFile(brief, JSON.stringify({ ...stored, principles: [PRINCIPLE] }));
};

for (const one of CASES) {
  test(`${one.id}: an edit from outside while the names of a pick are open is not in the state of the pick`, async (t) => {
    const studio = await begun(t, one, { isOpen: false });
    await studio.open('chat');
    await studio.pickPage();
    await until(async () => (await studio.asked()).length === 1, 'the question');
    const { current: picked } = await studio.history();
    await editOutside(studio.folder);
    await studio.open('names');
    await until(studio.isNamed, 'the names');
    const edited = await studio.settled();
    const { states } = await studio.history();
    const after = states.slice(states.findIndex(({ id }) => id === picked) + 1);
    assert.deepEqual(
      after.map(({ isOutside }) => isOutside),
      [true],
    );
    await studio.call('state:undo');
    assert.equal('assets/images/fremd.svg' in (await studio.settled()), false);
    assert.equal((await studio.history()).current, picked);
    await studio.call('state:redo');
    assert.deepEqual(await studio.settled(), edited, 'the edit and the names are back');
    assert.ok('assets/images/fremd.svg' in edited);
    assert.ok(await studio.isNamed());
  });

  test(`${one.id}: an edit from outside before a redo is a state of its own, and nothing is left to redo`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickType();
    const typed = await studio.history();
    await studio.call('state:undo');
    await editOutside(studio.folder);
    const edited = await studio.settled();
    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
    assert.deepEqual(await studio.settled(), edited);
    const { states, current } = await studio.history();
    assert.equal(states.length, 3);
    assert.ok(states.some(({ id }) => id === typed.current));
    assert.equal(states.find(({ id }) => id === current).isOutside, true);
  });

  test(`${one.id}: an edit from outside before a pick is a state of its own, one step back takes only the pick`, async (t) => {
    const studio = await begun(t, one);
    for (const [name, pick] of [
      ['vor-der-schrift', () => studio.pickType()],
      ['vor-der-seite', () => studio.pickPage().then(() => until(studio.isNamed, 'the names'))],
    ]) {
      const base = await studio.settled();
      const known = (await studio.history()).states.length;
      await editOutside(studio.folder, name);
      const edited = await studio.settled();
      await pick();
      const picked = await studio.settled();
      assert.deepEqual(
        (await studio.history()).states.slice(known).map(({ isOutside }) => isOutside),
        [true, false],
      );
      await studio.call('state:undo');
      assert.deepEqual(await studio.settled(), edited);
      await studio.call('state:undo');
      assert.deepEqual(await studio.settled(), base);
      for (const files of [edited, picked]) {
        await studio.call('state:redo');
        assert.deepEqual(await studio.settled(), files);
      }
    }
  });

  test(`${one.id}: an edit from outside before every other change of the person is a state of its own`, async (t) => {
    const { section } = one;
    const studio = await begun(t, one, { add: (folder) => withAllToWrite(folder, section) });
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    await studio.settled();
    const { sections } = (await startStateOf(studio.folder)).page;
    const at = sections.findIndex(({ name }) => name === 'Neuer Bereich');
    const { id } = sections[at];
    const delta = at === sections.length - 1 ? -1 : 1;
    const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"/>\n');
    const move = () => studio.call('section:move', { section: id, delta, text: 'Verschoben.' });
    const writers = {
      'section:move': move,
      'section:drop': () => studio.call('section:drop', { section: id, text: 'Weggelassen.' }),
      'image:swap': () => studio.call('image:swap', { id: 'platz', name: 'foto.png', bytes }),
      'data:rows': () => studio.call('data:rows', { id: 'liste', rows: [{ titel: 'Zwei' }] }),
      'principle:remove': () => studio.call('principle:remove', { text: PRINCIPLE }),
    };
    for (const [channel, write] of Object.entries(writers)) {
      const base = await studio.settled();
      await editOutside(studio.folder, channel.replace(':', '-'));
      const edited = await studio.settled();
      await write();
      assert.notDeepEqual(await studio.settled(), edited, channel);
      await studio.call('state:undo');
      assert.deepEqual(await studio.settled(), edited, channel);
      await studio.call('state:undo');
      assert.deepEqual(await studio.settled(), base, channel);
    }

    const unmoved = await studio.settled();
    await move();
    const base = await studio.settled();
    await editOutside(studio.folder, 'state-undo');
    const edited = await studio.settled();
    await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), base, 'state:undo');
    await studio.call('state:redo');
    assert.deepEqual(await studio.settled(), edited, 'state:undo');
    for (const files of [base, unmoved]) {
      await studio.call('state:undo');
      assert.deepEqual(await studio.settled(), files, 'state:undo');
    }
  });
}
