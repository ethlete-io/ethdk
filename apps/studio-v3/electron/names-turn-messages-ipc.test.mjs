import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';

/** What a message to the agent says about renamed parts: old key to key now. */
const renamesIn = (text) => new Map([...text.matchAll(/^- (\S+)\/ → (\S+)\/$/gmu)].map(([, from, to]) => [from, to]));
/** What it says about renamed inputs: `<component now>.<old name>` to the name now. */
const inputsIn = (text) =>
  new Map(
    [...text.matchAll(/^- (components\/[^.:\s]+): (\S+) → (\S+)$/gmu)].map(([, at, from, to]) => [`${at}.${from}`, to]),
  );

for (const one of CASES) {
  test(`${one.id}: a wish on a component from before the names reaches it as it is called now`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.open('names');
    await studio.pick(1);
    await until(() => studio.logged.some((line) => line.endsWith(': named')), 'the names');
    assert.ok(await studio.isNamed());

    await studio.call('chat:send', {
      text: 'Bitte ruhiger.',
      step: 'startseite',
      context: 'Startseite',
      contextComponent: one.component,
    });
    await until(async () => (await studio.chats()).some(({ text }) => text.includes('Bitte ruhiger.')), 'the wish');
    const { text } = (await studio.chats()).find((chat) => chat.text.includes('Bitte ruhiger.'));
    assert.match(text, /Komponente neuer-name/u);
    assert.doesNotMatch(text, new RegExp(`Komponente ${one.component}(?![\\w-])`, 'u'));
  });

  test(`${one.id}: a pin on a component from before the names stands on it as it is called now`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.open('names');
    await studio.pick(1);
    await until(() => studio.logged.some((line) => line.endsWith(': named')), 'the names');

    const comment = { step: 'startseite', round: null, option: 'aktuell', optionName: 'Aktuell', x: 1, y: 1 };
    await studio.call('comment:add', {
      comment: { ...comment, text: 'Hier.', componentId: one.component },
    });
    const [file] = await readdir(join(studio.folder, 'comments'));
    const pin = JSON.parse(await readFile(join(studio.folder, 'comments', file), 'utf8'));
    assert.equal(pin.componentId, 'neuer-name');
  });

  for (const renamesSeen of [0, 1])
    test(`${one.id}: a wish and a pin on a section keep its id on the page after ${renamesSeen} seen names`, async (t) => {
      const studio = await studioWith(t, one);
      await studio.open('chat');
      await studio.open('names');
      await studio.pick(1);
      await until(() => studio.logged.some((line) => line.endsWith(': named')), 'the names');
      assert.ok(await studio.isNamed());
      const { page } = studio.events.findLast(({ type }) => type === 'start');
      assert.ok(page.sections.some(({ id }) => id === one.section));

      await studio.call('chat:send', {
        text: 'Bitte ruhiger.',
        step: 'startseite',
        context: 'Startseite',
        contextSection: one.section,
        renamesSeen,
      });
      await until(async () => (await studio.chats()).some(({ text }) => text.includes('Bitte ruhiger.')), 'the wish');
      const { text } = (await studio.chats()).find((chat) => chat.text.includes('Bitte ruhiger.'));
      const comment = { step: 'startseite', round: null, option: 'aktuell', optionName: 'Aktuell', x: 1, y: 1 };
      await studio.call('comment:add', { comment: { ...comment, text: 'Hier.', sectionId: one.section }, renamesSeen });
      const [file] = await readdir(join(studio.folder, 'comments'));
      const pin = JSON.parse(await readFile(join(studio.folder, 'comments', file), 'utf8'));

      assert.deepEqual([/\(Abschnitt ([\w-]+)\)/u.exec(text)?.[1], pin.sectionId], [one.section, one.section]);
    });

  test(`${one.id}: a wish that knows the names stays on the component that took over an old id`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await until(async () => (await studio.asked()).length, 'the names turn');
    const other = (await studio.ids()).components.find((id) => id !== one.component);
    await studio.answer({ [`components/${one.component}`]: 'Neuer Name', [`components/${other}`]: one.component });
    await studio.open('names');
    const renamesNow = () => studio.events.findLast(({ type }) => type === 'start')?.renames ?? [];
    await until(() => renamesNow().length, 'the names in a start event');
    assert.equal(renamesNow()[0][`components/${other}`], one.component);
    await until(() => studio.logged.some((line) => line.endsWith(': named')), 'the names');

    await studio.call('chat:send', {
      text: 'Bitte ruhiger.',
      step: 'startseite',
      context: 'Startseite',
      contextComponent: one.component,
      renamesSeen: renamesNow().length,
    });
    await until(async () => (await studio.chats()).some(({ text }) => text.includes('Bitte ruhiger.')), 'the wish');
    const { text } = (await studio.chats()).find((chat) => chat.text.includes('Bitte ruhiger.'));
    assert.match(text, new RegExp(`Komponente ${one.component}(?![\\w-])`, 'u'));
  });

  test(`${one.id}: the next message tells the agent once what the parts are called now`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await until(async () => (await studio.asked()).length, 'the names turn');
    const messageOf = async (text) => {
      await studio.call('chat:send', { text });
      await until(async () => (await studio.chats()).some((chat) => chat.text.includes(text)), text);

      return JSON.parse((await studio.chats()).find((chat) => chat.text.includes(text)).text);
    };
    const { elements } = await studio.ids();
    const drawnOf = (ending) =>
      readFile(join(studio.folder, `elements/${one.section}/${one.section}.${ending}`), 'utf8').catch(() => null);
    const inputNamesOf = async (id) => {
      const source = await readFile(join(studio.folder, `components/${id}/${id}.component.ts`), 'utf8');

      return [...source.matchAll(/(\w+) = input\b/gu)].map(([, name]) => name);
    };
    const [before, code, inputsBefore] = await Promise.all([
      drawnOf('html'),
      drawnOf('component.ts'),
      inputNamesOf(one.component),
    ]);
    await studio.answer({
      [`components/${one.component}`]: 'Neuer Name',
      [`components/${one.component}.${inputsBefore[0]}`]: 'Neue Eingabe',
      [`elements/${one.section}`]: 'Neuer Bereich',
    });
    await until(studio.chatIdle, 'the chat idle');
    await studio.open('names');
    await until(() => studio.logged.some((line) => line.endsWith(': named')), 'the names');
    assert.ok(elements.includes(one.section) && (await studio.isNamed()));
    await studio.close('chat');

    const message = await messageOf('Etwas ruhiger.');
    const [told, toldInputs] = [renamesIn(message), inputsIn(message)];
    const nowOf = (key) => told.get(key)?.split('/')[1] ?? key.split('/')[1];
    const dir = join(studio.folder, `pages/start/${one.section}-round-1`);
    const html = before.replace(/<[a-z][^>]*studio-component-([\w-]+)[^>]*>/gu, (tag, id) => {
      const now = nowOf(`components/${id}`);

      return tag
        .replace(`studio-component-${id}`, `studio-component-${now}`)
        .replace(/([\s[])([A-Za-z]\w*)(?=\]?=")/gu, (_, start, name) => {
          return `${start}${toldInputs.get(`components/${now}.${name}`) ?? name}`;
        });
    });
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'a.html'), `${html}\n<p>Dazu.</p>`);
    if (code) await writeFile(join(dir, 'a.component.ts'), code);
    await writeFile(join(dir, 'a.css'), 'p { margin: 0; }');
    await writeFile(join(dir, 'a.json'), JSON.stringify({ name: 'Satz dazu', why: 'Weil.', direct: true }));
    await studio.open('chat');
    await until(
      () =>
        studio.events.some(
          ({ type, text }) => (type === 'noted' && /Satz dazu/u.test(text)) || /Satz dazu/u.test(text ?? ''),
        ),
      'the end of the change',
    );
    assert.deepEqual(
      studio.events.filter(({ text }) => /hat nicht geklappt/u.test(text ?? '')).map(({ text }) => text),
      [],
    );
    assert.equal(told.get(`components/${one.component}`), 'components/neuer-name');
    assert.equal(told.get(`elements/${one.section}`), 'elements/neuer-bereich');
    const inputsNow = await inputNamesOf('neuer-name');
    const renamedInputs = inputsBefore.flatMap((from, at) => (from === inputsNow[at] ? [] : [[from, inputsNow[at]]]));
    assert.ok(renamedInputs.some(([, to]) => to === 'neueEingabe'));
    for (const [from, to] of renamedInputs) assert.equal(toldInputs.get(`components/neuer-name.${from}`), to);
    const next = await messageOf('Und jetzt größer.');
    assert.deepEqual([...renamesIn(next), ...inputsIn(next)], []);
  });
}
