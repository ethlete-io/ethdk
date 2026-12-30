import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun, editOutside } from './fixtures/state-steps-studio.mjs';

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
  test(`${one.id}: an edit from outside is a state as soon as the page shows it, more saves join it until the person does something`, async (t) => {
    const studio = await begun(t, one);
    const outside = async () => (await studio.history()).states.filter(({ isOutside }) => isOutside);
    const told = () => studio.events.findLast(({ type }) => type === 'stands')?.states ?? [];
    const base = await studio.settled();
    await editOutside(studio.folder, 'eins');
    await until(async () => (await outside()).length === 1, 'the state of the edit');
    const [edit] = await outside();
    assert.equal((await studio.history()).current, edit.id);
    await until(() => told().some(({ id, isCurrent }) => id === edit.id && isCurrent), 'the window has the state');
    for (const name of ['zwei', 'drei']) {
      const known = studio.events.length;
      await editOutside(studio.folder, name);
      await until(() => studio.events.slice(known).some(({ type }) => type === 'stands'), `the save ${name}`);
    }
    const edited = await studio.settled();
    assert.deepEqual(
      (await outside()).map(({ id }) => id),
      [edit.id],
    );
    await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), base, 'one step takes all saves');
    await studio.call('state:redo');
    assert.deepEqual(await studio.settled(), edited);

    await studio.pickType();
    const { current: picked } = await studio.history();
    await editOutside(studio.folder, 'vier');
    await until(async () => (await outside()).length === 2, 'the edit after the pick');
    const { states, current } = await studio.history();
    assert.equal(states.find(({ id }) => id === current).parent, picked);
  });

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
    const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"/>\n');
    const swap = (more = '') =>
      studio.call('image:swap', { id: 'platz', name: 'foto.png', bytes: Buffer.concat([bytes, Buffer.from(more)]) });
    const writers = {
      'image:swap': () => swap(),
      'data:row': () => studio.call('data:row', { id: 'liste', shown: [], at: null, fields: { titel: 'Zwei' } }),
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

    const unswapped = await studio.settled();
    await swap('\n');
    const base = await studio.settled();
    await editOutside(studio.folder, 'state-undo');
    const edited = await studio.settled();
    await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), base, 'state:undo');
    await studio.call('state:redo');
    assert.deepEqual(await studio.settled(), edited, 'state:undo');
    for (const files of [base, unswapped]) {
      await studio.call('state:undo');
      assert.deepEqual(await studio.settled(), files, 'state:undo');
    }
  });
}
