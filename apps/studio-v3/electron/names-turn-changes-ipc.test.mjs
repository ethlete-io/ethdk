import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';

const rowsOf = (words, tag) =>
  `<h2>${words[0]}</h2><ul>${words.map((word) => `<li class="zeile"><${tag}>${word}</${tag}><${tag}>${word} mehr</${tag}></li>`).join('')}</ul>`;
const NEW_SECTIONS = {
  a: rowsOf(['Eins', 'Zwei', 'Drei'], 'strong'),
  b: `<h2>Weiter</h2><div>${['Vier', 'Fünf'].map((word) => `<p class="spalte"><img src="x.png" alt="${word}" /><em>${word}</em></p>`).join('')}</div>`,
};
const NEW_CSS = 'h2 { margin: 0; } .zeile { border-bottom: 1px solid currentColor; }';
const inputsIn = (source) => [...source.matchAll(/(\w+) = input/gu)].map(([, name]) => name);

for (const one of CASES) {
  const sectionOf = ({ folder }) => readFile(join(folder, `elements/${one.section}/${one.section}.json`), 'utf8');
  const withNewSections = async (t, { answer } = {}) => {
    const studio = await studioWith(t, { ...one, answer });
    await studio.open('chat');
    const sourceOf = (id) => readFile(join(studio.folder, `components/${id}/${id}.component.ts`), 'utf8');

    return {
      ...studio,
      sourceOf,
      inputs: async (id) => inputsIn(await sourceOf(id)),
      /** The write removes the old folders last. */
      settled: async (names = []) => {
        const left = async () =>
          (await studio.ids()).components.filter((id) => !names.includes(id) && !/^baustein(?:-\d+)?$/u.test(id));
        await until(async () => (await left()).length === 0, 'no component is called after a class');
      },
      propose: async (after = one.section) => {
        const dir = join(studio.folder, 'pages/start/new-sections-round-1');
        await mkdir(dir, { recursive: true });
        for (const [id, html] of Object.entries(NEW_SECTIONS)) {
          await writeFile(join(dir, `${id}.html`), html);
          await writeFile(join(dir, `${id}.css`), NEW_CSS);
          const section = { id: `neu-${id}`, name: `Neu ${id}`, after };
          await writeFile(join(dir, `${id}.json`), JSON.stringify({ name: id, why: 'Weil.', section }));
        }
      },
      wish: async () => {
        const dir = join(studio.folder, `pages/start/${one.section}-round-1`);
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, 'a.html'), NEW_SECTIONS.a);
        await writeFile(join(dir, 'a.css'), NEW_CSS);
        await writeFile(join(dir, 'a.json'), JSON.stringify({ name: 'Neue Reihe', why: 'Weil.', direct: true }));
      },
      take: async (id) => {
        const before = (await studio.ids()).components;
        await studio.pick(1, { section: 'new-sections', after: true, id });

        return (await studio.ids()).components.filter((component) => !before.includes(component));
      },
    };
  };

  test(`${one.id}: the pick of a new section names its component and its numbered input`, async (t) => {
    const studio = await withNewSections(t);
    await studio.pick(1);
    await studio.open('names');
    await until(async () => studio.logged.some((line) => line.endsWith(': named')), 'the names of the start page');
    await studio.propose();
    await studio.close('names');
    const asked = (await studio.asked()).length;
    const [id, ...others] = await studio.take('a');
    assert.deepEqual(others, []);
    assert.match(id, /^baustein-\d+$/u);
    const numbered = (await studio.inputs(id)).filter((input) => /\d$/u.test(input));
    assert.equal(numbered.length, 1);
    await studio.answer({ [`components/${id}`]: 'Ware', [`components/${id}.${numbered[0]}`]: 'Zusatz' });
    await studio.open('names');
    await until(
      async () => (await studio.inputs('ware').catch(() => [])).includes('zusatz'),
      'the names of the new component and its input',
    );
    assert.equal((await studio.asked()).length, asked + 1);
  });

  test(`${one.id}: a direct change names its component and its numbered input`, async (t) => {
    const studio = await withNewSections(t);
    await studio.pick(1);
    await studio.open('names');
    await until(async () => studio.logged.some((line) => line.endsWith(': named')), 'the names of the start page');
    await until(studio.chatIdle, 'the chat idle');
    await studio.close('names');
    const asked = (await studio.asked()).length;
    const before = (await studio.ids()).components;
    const noted = new Set(studio.events.map(({ changeId }) => changeId));
    await studio.wish();
    await studio.call('chat:send', { text: 'Mach daraus eine Reihe.' });
    await until(
      () => studio.events.some(({ type, changeId }) => type === 'noted' && changeId && !noted.has(changeId)),
      'the change in the page',
    );
    const [id, ...others] = (await studio.ids()).components.filter((component) => !before.includes(component));
    assert.deepEqual(others, []);
    const numbered = (await studio.inputs(id)).filter((input) => /\d$/u.test(input));
    assert.equal(numbered.length, 1);
    await studio.answer({ [`components/${id}`]: 'Ware', [`components/${id}.${numbered[0]}`]: 'Zusatz' });
    await studio.open('names');
    await until(
      async () => (await studio.inputs('ware').catch(() => [])).includes('zusatz'),
      'the names of the new component and its input',
    );
    assert.equal((await studio.asked()).length, asked + 1);
  });

  test(`${one.id}: a direct change is taken over once when the ends of two turns overlap`, async (t) => {
    const studio = await withNewSections(t);
    await studio.pick(1);
    await studio.open('names');
    await until(async () => studio.logged.some((line) => line.endsWith(': named')), 'the names of the start page');
    await until(studio.chatIdle, 'the chat idle');
    await studio.close('chat');
    const from = studio.events.length;
    const asked = (await studio.chats()).length;
    await studio.wish();
    await Promise.all([
      studio.call('chat:send', { text: 'Mach daraus eine Reihe.' }),
      studio.call('chat:send', { key: 'zweiter', text: 'Und noch etwas.' }),
    ]);
    await until(async () => (await studio.chats()).length === asked + 2, 'two turns at work');
    await studio.open('chat');
    const later = () => studio.events.slice(from);
    await until(() => later().some(({ type, changeId }) => type === 'noted' && changeId), 'the change in the page');
    await until(
      () => ['tomflix', 'zweiter'].every((key) => later().some((event) => event.key === key && event.busy === false)),
      'both chats idle',
    );
    await delay(1000);
    assert.equal(later().filter(({ type, changeId }) => type === 'noted' && changeId).length, 1);
    assert.deepEqual(
      later().filter(({ text }) => /hat nicht geklappt/u.test(text ?? '')),
      [],
    );
    assert.deepEqual(
      studio.logged.filter((line) => /is dropped/u.test(line)),
      [],
    );
  });

  test(`${one.id}: picks that follow each other fast lose no name, those of the start page included`, async (t) => {
    const studio = await withNewSections(t);
    await studio.propose();
    await studio.pick(1);
    const first = await studio.take('a');
    const second = await studio.take('b');
    assert.deepEqual([first.length, second.length], [1, 1]);
    await studio.answer({
      [`components/${one.component}`]: 'Neuer Name',
      [`elements/${one.section}`]: 'Neuer Bereich',
      [`components/${first[0]}`]: 'Ware',
      [`components/${second[0]}`]: 'Spalte',
    });
    await studio.open('names');
    await until(async () => (await studio.ids()).components.includes('ware'), 'the names');
    await until(
      async () => /"Neuer Bereich"/u.test(await sectionOf(studio)),
      'the label of the section, its id is in the round',
    );
    const names = ['neuer-name', 'ware', 'spalte'];
    await studio.settled(names);
    const { components } = await studio.ids();
    assert.ok(
      names.every((id) => components.includes(id)),
      String(components),
    );
  });

  test(`${one.id}: a failed names turn after a new section leaves no class and no numbered input`, async (t) => {
    const studio = await withNewSections(t, { answer: 'Das kann ich nicht.' });
    await studio.propose();
    await studio.pick(1);
    const [id] = await studio.take('a');
    await studio.open('names');
    await until(async () => (await studio.inputs(id)).every((input) => !/\d$/u.test(input)), 'inputs without a number');
    await studio.settled();
  });
}
